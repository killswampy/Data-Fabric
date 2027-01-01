import {expandPanel, reveal} from "./workspaceMotion";
import {ParticleIcon} from "./ParticleIcon";
import {Globe, Ellipsis, Table2, X, PencilLine} from "lucide-react";
import {Profile, HistoryFilter, SegmentedControl} from "./WorkspaceControls";
import {ThinkingOrbs} from "./ThinkingOrbs";
import {JobMeter, runningLabel, searchSummary} from "./JobMeter";
import Picker from "./Picker";
import {openDialog} from "./openDialog";
import {NetworkBackground, HeroNetwork} from "./NetworkBackground";
import {useProject} from "./Projects";
import {localError} from "./errors";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "../styles.css";
import postgresMetadataSql from "./postgres.sql?raw";
import sqliteMetadataSql from "./sqlite.sql?raw";

import OnboardingWizard from "./OnboardingWizard";
import YamlHelp from "./YamlHelp";
import SchemaConstructor from "./SchemaConstructor";

let csrfToken;
let initialSession;

function connectionMessage(ru) {
  if (navigator.onLine === false) return ru ? "Нет подключения к интернету." : "You’re offline.";
  return ru ? "Не удалось связаться с сервером. Проверьте соединение и повторите попытку." : "Cannot reach the server. Check your connection and try again.";
}

async function api(path, body, method = body === undefined ? "GET" : "POST") {
  const lang = document.documentElement.lang === "en" ? "en" : "ru";
  const headers = {"Accept-Language": lang};
  if (method !== "GET") {
    if (!csrfToken) await api("auth/me/");
    headers["Content-Type"] = "application/json";
    headers["X-CSRFToken"] = csrfToken;
  }
  const response = await fetch("/api/" + path, {
    method, headers, credentials: "same-origin", body: JSON.stringify(body),
  }).catch(() => { throw new Error(connectionMessage(lang === "ru")); });
  const result = await response.json().catch(() => {
    if (response.status === 204) return {};
    if (!response.ok) return {};
    throw new Error(connectionMessage(lang === "ru"));
  });
  if (!response.ok) {
    if (result.error === "Регистрация временно закрыта") window.dispatchEvent(new Event("registration-closed"));
    if (response.status === 403 || response.status === 401) {
      csrfToken = null;
      window.dispatchEvent(new Event("session-expired"));
    }
    const first = Object.values(result.errors || {}).flat()[0];
    const fallback = response.status >= 500 ? "Сервис временно недоступен. Повторите позже." : "HTTP " + response.status;
    throw Object.assign(new Error(localError(result.error || first?.message || fallback, lang, response.status)), {
      errors:result.errors, status: response.status, item: result.item, captcha: result.captcha,
      retryAfter: Number(response.headers.get("Retry-After")) || 0,
    });
  }
  if (result.csrfToken) csrfToken = result.csrfToken;
  return result;
}

const translations = {
  ru: {
    mainNavigation: "Основная навигация",
    overview: "Обзор",
    history: "Название",
    archive: "Архив",
    brandAlt: "Фабрика данных",
    language: "Язык интерфейса",
    features: "Возможности",
    documentation: "Документация",
    signIn: "Войти",
    register: "Регистрация",
    heroEyebrow: "ИНСТРУМЕНТ ДЛЯ РАБОТЫ С ДАННЫМИ",
    heroTitle: "Сложные данные —\nпростые решения",
    heroDescription: "Описывайте структуру словами, импортируйте PostgreSQL и получайте готовую схему для работы.",
    getStarted: "Начать работу",
    seeFeatures: "Возможности сервиса",
    featureTitle: "Всё необходимое для работы со схемами",
    featureGeneration: "Генерация схем",
    featureGenerationDescription: "Опишите задачу обычным языком — получите структурированную YAML-схему.",
    featureImport: "Импорт PostgreSQL",
    featureImportDescription: "Перенесите структуру базы данных за пару шагов и продолжайте работу.",
    featureExport: "Удобный экспорт",
    featureExportDescription: "Сохраняйте результат и делитесь им в привычном формате.",
    heroVisualLabel: "Ваша схема данных",
    heroVisualStatus: "Структура готова",
    registerTitle: "Создайте аккаунт",
    signInTitle: "С возвращением",
    authDescription: "Начните работать со схемами данных уже сегодня.",
    nameLabel: "Ваше имя",
    emailLabel: "Электронная почта",
    passwordLabel: "Пароль",
    namePlaceholder: "Как к вам обращаться",
    emailPlaceholder: "name@example.com",
    passwordPlaceholder: "Не менее 8 символов",
    submitRegister: "Зарегистрироваться",
    submitSignIn: "Войти",
    switchToSignIn: "Уже есть аккаунт?",
    switchToRegister: "Нет аккаунта?",
    registrationUnavailable: "Форма пока не подключена к сервису регистрации.",
    openGenerator: "Открыть генератор",
    home: "На главную",
    headline: "Выполняй работу с нами - быстро и надежно!",
    promptPlaceholder: "Опишите схему, перетащите YAML или импортируйте из PostgreSQL",
    promptLabel: "Описание схемы",
    importButton: "Импортировать схему из PostgreSQL",
    attachFile: "Прикрепить файл",
    send: "Отправить",
    importTitle: "Импорт схемы",
    importDescription: "Выполните этот скрипт в вашей локальной СУБД и вставьте результат ниже",
    copySql: "Скопировать SQL",
    copied: "SQL скопирован",
    copyError: "Не удалось скопировать SQL. Проверьте доступ к буферу обмена.",
    queryPlaceholder: "Вставьте сюда результат запроса...",
    queryLabel: "Результат запроса",
    pasteResult: "Вставьте результат запроса.",
    analyze: "Анализировать схему",
    close: "Закрыть",
    closeModal: "Закрыть окно импорта",
    resultsTitle: "Результаты генерации",
    yamlTitle: "YAML-Редактор",
    saveSchema: "Сохранить схему",
    saved: "Схема сохранена",
    saveError: "Не удалось сохранить схему",
    savedButton: "Сохранено",
    yamlLabel: "YAML-редактор",
    resultsTabs: "Результаты",
    generatedTab: "Сгенерированный набор",
    validationTab: "Валидация",
    backHome: "На главный экран",
    tableRegion: "Таблица результатов, прокручиваемая по горизонтали",
    tableHeaders: ["Название", "Мастер-шаблон", "Тип", "Отрасль"],
    validationList: "Список ошибок валидации",
    errorRow: (rowNumber) => `№ ${rowNumber} строки с ошибкой`,
    showRow: "Показать данные строки",
    hideRow: "Скрыть данные строки",
    duplicateName: (rowNumber) => `Повторяющееся значение поля «Название» (строка ${rowNumber}).`,
    noErrors: "Ошибок не обнаружено.",
    download: "Скачать:",
  },
  en: {
    mainNavigation: "Main navigation",
    overview: "Overview",
    history: "Name",
    archive: "Archive",
    brandAlt: "Data Factory",
    language: "Interface language",
    features: "Features",
    documentation: "Documentation",
    signIn: "Sign in",
    register: "Sign up",
    heroEyebrow: "YOUR DATA WORKSPACE",
    heroTitle: "Complex data.\nClear decisions.",
    heroDescription: "Describe your structure, import PostgreSQL, and get a ready-to-use schema.",
    getStarted: "Get started",
    seeFeatures: "Explore features",
    featureTitle: "Everything you need to work with schemas",
    featureGeneration: "Schema generation",
    featureGenerationDescription: "Describe your task in plain language and get a structured YAML schema.",
    featureImport: "PostgreSQL import",
    featureImportDescription: "Bring in your database structure in just a few steps.",
    featureExport: "Easy export",
    featureExportDescription: "Save your results and share them in a familiar format.",
    heroVisualLabel: "Your data schema",
    heroVisualStatus: "Structure ready",
    registerTitle: "Create your account",
    signInTitle: "Welcome back",
    authDescription: "Start working with data schemas today.",
    nameLabel: "Your name",
    emailLabel: "Email address",
    passwordLabel: "Password",
    namePlaceholder: "How should we address you?",
    emailPlaceholder: "name@example.com",
    passwordPlaceholder: "At least 8 characters",
    submitRegister: "Create account",
    submitSignIn: "Sign in",
    switchToSignIn: "Already have an account?",
    switchToRegister: "New here?",
    registrationUnavailable: "Registration is not connected yet.",
    openGenerator: "Open generator",
    home: "Back to home",
    headline: "Get things done with us — quickly and reliably!",
    promptPlaceholder: "Describe a schema, drop a YAML file, or import from PostgreSQL",
    promptLabel: "Schema description",
    importButton: "Import schema",
    attachFile: "Attach file",
    send: "Send",
    importTitle: "Import schema",
    importDescription: "Run this script in your local database and paste the result below",
    copySql: "Copy SQL",
    copied: "SQL copied",
    copyError: "Could not copy SQL. Check clipboard access.",
    queryPlaceholder: "Paste the query result here...",
    queryLabel: "Query result",
    pasteResult: "Paste the query result first.",
    analyze: "Analyze schema",
    close: "Close",
    closeModal: "Close import dialog",
    resultsTitle: "Generation results",
    yamlTitle: "YAML Editor",
    saveSchema: "Save schema",
    saved: "Schema saved",
    saveError: "Could not save schema",
    savedButton: "Saved",
    yamlLabel: "YAML editor",
    resultsTabs: "Results",
    generatedTab: "Generated dataset",
    validationTab: "Validation",
    backHome: "Back to home",
    tableRegion: "Results table, scroll horizontally",
    tableHeaders: ["Name", "Master Template", "Type", "Industry"],
    validationList: "Validation error list",
    errorRow: (rowNumber) => `Error in row ${rowNumber}`,
    showRow: "Show row data",
    hideRow: "Hide row data",
    duplicateName: (rowNumber) => `Duplicate value in Name (row ${rowNumber}).`,
    noErrors: "No errors found.",
    download: "Download:",
  },
};

function LanguageSwitcher({ language, onLanguageChange, label }) {
  return <SegmentedControl className="language-switcher" label={label}
    value={language} onChange={onLanguageChange} options={[["ru","RU"],["en","EN"]]}/>;
}

function SidebarBrand() {
  return (
    <div className="brand-mark--sidebar">
      <img className="sidebar-brand-image" src="/datafabrick-mark.png" alt="Фабрика данных" />
    </div>
  );
}

function Sidebar({ onExit, user, budget, t, navigate, language, active = "overview" }) {
  const ru = language === "ru";
  const items = [
    ["overview", ru ? "Конструктор" : "Editor", "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z"],
    ["projects", ru ? "Мои схемы" : "My schemas", "M3 5h7l2 3h9v12H3z"],
    ["history", ru ? "История" : "History", "M3 4h18v16H3z M3 9h18 M3 14h18 M9 9v11"],
    ["help", t.documentation, "M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15"],
  ];
  return (
    <aside className="sidebar" aria-label={t.mainNavigation}>
      {user && <Profile user={user} budget={budget} language={language} onExit={onExit}/>}
      <nav className="sidebar-menu">
        {items.map(([key, label, path]) => (
          <button className={`sidebar-item ${active === key ? "sidebar-item-active" : ""}`} type="button" onClick={() => navigate(key)} aria-label={label} key={key}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={path}></path></svg>
            <span>{label}</span>
          </button>
        ))}
      </nav>
    </aside>
  );
}

function HeaderBrand({ language, onLanguageChange, onHome, t }) {
  return (
    <>
      <header className="header">
        <button type="button" className="brand-home" onClick={onHome} aria-label={t.home} title={t.home}>
          <img
            className="header-brand-image"
            src={language === "ru" ? "/datafabrick-logo-ru.png" : "/datafabrick-logo-en.png"}
            alt={t.brandAlt}
          />
        </button>
      </header>
      <LanguageSwitcher language={language} onLanguageChange={onLanguageChange} label={t.language} />
    </>
  );
}

function RegistrationDialog({ recovery, registrationOpen, initialMode, onClose, onSuccess, t }) {
  const dialogRef = useRef(null);
  const [mode, setMode] = useState(initialMode);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const [captcha, setCaptcha] = useState(null);
  const [deadline, setDeadline] = useState(0);
  const [now, setNow] = useState(Date.now);
  const remaining = Math.max(0, Math.ceil((deadline - now) / 1000));
  const ru = t === translations.ru;

  useEffect(() => {
    if (!deadline) return;
    const timer = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= deadline) {
        setDeadline(0);
        setNotice("");
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [deadline]);

  const [recipient, setRecipient] = useState("");
  const [cooldown, cool] = useState(0);
  const [fields, setFields] = useState({});
  const reset = mode==="recover" || mode==="reset";
  useEffect(()=>{
    if(!cooldown)return;
    const timer=setTimeout(()=>cool(n=>n-1),1000);
    return ()=>clearTimeout(timer);
  },[cooldown]);
  const lastMail = useRef(null);
  function switchMode(next) {
    setRecipient("");
    setFields({}); setMode(next);
    setNotice("");
    setCaptcha(null);
    setDeadline(0);
  }

  useEffect(() => {
    const dialog = dialogRef.current;
    openDialog(dialog);
    return () => {
      if (dialog?.open) {
        dialog.close();
      }
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className="auth-modal"
      aria-labelledby="auth-modal-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!recipient && !pending) onClose();
      }}
      onClick={(event) => {
        if (recipient || pending || event.target !== event.currentTarget) return;
        const rect = event.currentTarget.getBoundingClientRect();
        const { clientX: x, clientY: y } = event;
        if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) onClose();
      }}
    >
      <div className="auth-modal-brand">
        <img src="/datafabrick-mark.png" alt="" />
      </div>
      {registrationOpen && !recipient && !reset && <SegmentedControl tabs className="auth-modal-tabs"
        label={t.register} value={mode} disabled={pending} onChange={switchMode}
        options={[["register",t.register],["signIn",t.signIn]]}/>}
      <h2 id="auth-modal-title">{reset?(ru?"Восстановление пароля":"Password recovery"):recipient ? (ru ? "Подтвердите почту" : "Verify your email") : mode === "register" ? t.registerTitle : t.signInTitle}</h2>
      {!recipient && !reset && <p className="auth-modal-description">{t.authDescription}</p>}
      <form
        className="auth-form"
        onSubmit={async (event) => {
          event.preventDefault();
          if (pending || remaining) return;
          setFields({});
          const data = Object.fromEntries(new FormData(event.currentTarget));
          const address = data.email.trim().toLowerCase();
          if (mode === "register" && !recipient && lastMail.current?.address === address
              && lastMail.current.expires > Date.now()) {
            setNotice("");
            setRecipient(data.email);
            return;
          }
          setPending(true);
          try {
            if(reset) {
              await api("auth/password/reset/",data);
              if(mode==="recover") {
                switchMode("reset");
                setNotice(ru?"Если аккаунт существует, код отправлен на почту. Он действует 15 минут.":"If the account exists, a token was sent. It expires in 15 minutes.");
              } else {
                switchMode("signIn");
                setNotice(ru?"Пароль изменён. Войдите снова.":"Password changed. Sign in again.");
              }
              return;
            }
            if (event.nativeEvent.submitter?.value === "resend") delete data.code;
            const response = await api(mode === "register" ? "auth/register/" : "auth/login/", data);
            if (response.verificationRequired) {
              cool(60);
              lastMail.current = { address, expires: Date.now() + 600000 };
              setRecipient(data.email);
              setNotice("");
              if (event.target.elements.code) event.target.elements.code.value = "";
              return;
            }
            onSuccess(response.user);
          } catch (error) {
            // The mail quota does not prevent verification of an existing code.
            if (mode === "register" && !recipient && error.status === 429 && !error.retryAfter) {
              setRecipient(data.email);
              setNotice(ru ? "Отправка ограничена. Введите код из последнего письма." : "Sending is limited. Enter the code from your latest email.");
              return;
            }
            setCaptcha(error.captcha || null);
            if (error.retryAfter) {
              const start = Date.now();
              setNow(start);
              setDeadline(start + error.retryAfter * 1000);
            }
            const errors={};
            for(const [name, entries] of Object.entries(error.errors||{})){
              const key=name.includes("password")?"password":name==="username"?"email":name;
              errors[key]=localError(entries[0].message,ru?"ru":"en",400);
            }
            setFields(errors);
            setNotice(!recipient && (errors.name||errors.email||errors.password)?"":error.message);
          } finally { setPending(false); }
        }}
      >
        <div style={{display: recipient ? "none" : "contents"}}>
        {mode === "register" && (
          <label className="auth-field">
            <span>{t.nameLabel}</span>
            <input autoComplete="name" name="name" placeholder={t.namePlaceholder} required />{fields.name&&<small role="alert">{fields.name}</small>}
          </label>
        )}
        <label className="auth-field">
          <span>{t.emailLabel}</span>
          <input autoComplete="email" name="email" placeholder={t.emailPlaceholder} required type="email" readOnly={mode==="reset"}/>{fields.email&&<small role="alert">{fields.email}</small>}
        </label>
        {mode==="reset" && <label className="auth-field"><span>{ru?"Код из письма":"Email token"}</span><input name="token" autoComplete="one-time-code" required/></label>}
        {mode!=="recover" && <label className="auth-field" key={mode}>
          <span>{reset?(ru?"Новый пароль":"New password"):t.passwordLabel}</span>
          <input
            autoComplete={reset || mode === "register" ? "new-password" : "current-password"}
            minLength="8"
            name="password"
            placeholder={t.passwordPlaceholder}
            required
            type="password"
          />{fields.password&&<small role="alert">{fields.password}</small>}
        </label>}
        </div>
        {recipient && <>
          <label className="auth-field">
            <span>{ru ? "Код из письма на " : "Code sent to "}{recipient} · 10 {ru ? "мин" : "min"}</span>
            <input name="code" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required autoFocus/>
          </label>
        </>}
        {mode === "signIn" && captcha && <label className="auth-field" key={captcha.token}>
          <span>{ru ? "Проверка" : "Verification"} · {captcha.question}</span>
          <input type="hidden" name="captcha_token" value={captcha.token}/>
          <input name="captcha_answer" required inputMode="numeric" autoComplete="off"/>
        </label>}
        <button className="auth-submit" disabled={pending || remaining > 0} type="submit">
          {reset?(mode==="recover"?(ru?"Получить код":"Send token"):(ru?"Сменить пароль":"Change password")):recipient ? (ru ? "Подтвердить" : "Verify") : mode === "register" ? t.submitRegister : t.submitSignIn}
        </button>
        {recipient && (
          <div className="auth-switch verification-actions">
            <button type="submit" value="resend" formNoValidate disabled={pending||cooldown>0}>{ru ? "Отправить ещё раз" : "Resend code"}{cooldown>0?" · "+cooldown+(ru?" с":" s"):""}</button>
            <button type="button" disabled={pending} onClick={() => switchMode("register")}>{ru ? "Назад" : "Back"}</button>
          </div>
        )}
        {recovery && (reset || mode==="signIn") && <div className="auth-switch">
          <button type="button" disabled={pending} onClick={()=>switchMode(reset?"signIn":"recover")}>{reset?(ru?"Назад":"Back"):(ru?"Забыли пароль?":"Forgot password?")}</button>
        </div>}
        {remaining > 0 ? <p className="auth-notice" role="timer">
          {ru ? "Повторите через" : "Try again in"} {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, "0")}
        </p> : notice && <p className="auth-notice" role="status">{notice}</p>}
      </form>
    </dialog>
  );
}

function useSchemaLimits(docs, enabled = true) {
  const [limits, setLimits] = useState(null);
  useEffect(() => {
    if (!enabled) return;
    let current = true;
    api("schemas/limits/").then(data => { if (current) setLimits(data); }).catch(() => {
      if (current) setLimits(null);
    });
    return () => { current = false; };
  }, [docs, enabled]);
  return limits;
}

function LandingPage({ docs, setDocs, user, onExit, language, onLanguageChange, onOpenAuth, onOpenGenerator, t }) {
  const [demo, setDemo] = useState(false);
  const limits = useSchemaLimits(docs, docs);
  if (docs) return <main className="public-docs">
    <YamlHelp limits={limits} language={language} onBack={() => setDocs(false, true)}/>
  </main>;
  const docsButton = <button className="docs-link" type="button" onClick={() => setDocs(true)}>{t.documentation}</button>;
  return (
    <main className="landing-page">
      <header className="landing-header">
        <a className="landing-logo" href="#home" aria-label={t.brandAlt}>
          <img
            src={language === "ru" ? "/datafabrick-logo-ru.png" : "/datafabrick-logo-en.png"}
            alt={t.brandAlt}
          />
        </a>
        <nav className="landing-nav" aria-label={t.mainNavigation}>
          <a href="#features">{t.features}</a>
          {docsButton}
        </nav>
        <div className="landing-header-actions">
          <LanguageSwitcher language={language} onLanguageChange={onLanguageChange} label={t.language} />
          <button className="landing-login" type="button" onClick={user ? onExit : () => onOpenAuth("signIn")}>
            {user ? (language === "ru" ? "Выйти" : "Sign out") : t.signIn}
          </button>
        </div>
      </header>

      <section className="landing-hero" id="home">
        <HeroNetwork/>
        <div className="hero-content">
          <p className="hero-eyebrow"><span />{t.heroEyebrow}</p>
          <h1>{t.heroTitle.split("\n").map((line) => <React.Fragment key={line}>{line}<br /></React.Fragment>)}</h1>
          <p className="hero-description">{t.heroDescription}</p>
          <div className="hero-actions">
            <button className="hero-primary" type="button" onClick={onOpenGenerator}>
              {t.getStarted}<span aria-hidden="true">↗</span>
            </button>
            <a className="hero-secondary" href="#features">{t.seeFeatures}<span aria-hidden="true">↓</span></a>
          </div>
          <div className="hero-proof">
            <span className="proof-icon" aria-hidden="true">✓</span>
            <span>{t.heroVisualStatus}</span>
            <span className="proof-divider" />
            <span>YAML · PostgreSQL · SQLite → CSV · SQL · JSON</span>
          </div>
        </div>
        <div className="hero-visual" aria-label={t.heroVisualLabel}>
          <div className="visual-orbit orbit-one" />
          <div className="visual-orbit orbit-two" />
          <div className="schema-window">
            <div className="schema-window-top">
              <span className="window-dots"><i /><i /><i /></span>
              <span>schema.yaml</span>
              <span className="window-live">●</span>
            </div>
            <div className="schema-body">
              <button className="df-demo" onClick={()=>setDemo(!demo)}>{language==="ru"?(demo?"✦ Библиотека с выдачей книг":"✦ Магазин с заказами"):(demo?"✦ Book lending":"✦ Shop with orders")} ⇄</button>
              <div className="schema-line"><span className="code-blue">tables:</span></div>
              <div className="schema-table">
                <span className="table-icon">▦</span>
                <span><b>{demo?"books":"customers"}</b><small>{demo?"id · title · author":"id · email · created_at"}</small></span>
                <span className="table-check">✓</span>
              </div>
              <div className="schema-connector" />
              <div className="schema-table">
                <span className="table-icon">▦</span>
                <span><b>{demo?"loans":"orders"}</b><small>{demo?"id · book_id · due_date":"id · customer_id · total"}</small></span>
                <span className="table-check">✓</span>
              </div>
              <div className="schema-footer"><span /> {t.heroVisualStatus}</div>
            </div>
          </div>
          <div className="floating-chip chip-one"><span>↗</span> PostgreSQL</div>
          <div className="floating-chip chip-two"><span>✓</span> YAML</div>
        </div>
        <a className="hero-scroll" href="#features" aria-label={t.seeFeatures}><span /></a>
      </section>

      <section className="features-section" id="features">
        <div className="features-heading">
          <p className="section-eyebrow">{t.features}</p>
          <h2>{t.featureTitle}</h2>
        </div>
        <div className="feature-grid">
          <article className="feature-card">
            <span className="feature-icon feature-icon-blue" aria-hidden="true">⌘</span>
            <h3>{t.featureGeneration}</h3>
            <p>{t.featureGenerationDescription}</p>
          </article>
          <article className="feature-card">
            <span className="feature-icon feature-icon-violet" aria-hidden="true">↗</span>
            <h3>{t.featureImport}</h3>
            <p>{t.featureImportDescription}</p>
          </article>
          <article className="feature-card">
            <span className="feature-icon feature-icon-teal" aria-hidden="true">⇩</span>
            <h3>{t.featureExport}</h3>
            <p>{t.featureExportDescription}</p>
          </article>
        </div>
        <div className="generator-cta">
          <span>{t.heroDescription}</span>
          <button type="button" onClick={onOpenGenerator}>{t.openGenerator}<span aria-hidden="true">↗</span></button>
        </div>
      </section>
      <footer className="landing-footer">
        {docsButton}
        <img src="/datafabrick-mark.png" alt="" />
        <span>{t.brandAlt}</span>
        <span>© 2026</span>
      </footer>
    </main>
  );
}

function SchemaImportModal({ onClose, onAnalyze, t }) {
  const dialogRef = useRef(null);
  const [engine, setEngine] = useState("postgres");
  const sql = engine === "sqlite" ? sqliteMetadataSql : postgresMetadataSql;
  const [queryResult, setQueryResult] = useState("");
  const [feedback, setFeedback] = useState("");

  useEffect(() => {
    const dialog = dialogRef.current;
    openDialog(dialog);
    return () => {
      if (dialog?.open) {
        dialog.close();
      }
    };
  }, []);

  const copySql = async () => {
    try {
      await navigator.clipboard.writeText(sql);
      setFeedback("copied");
    } catch {
      setFeedback("copyError");
    }
  };

  const analyzeSchema = async () => {
    if (!queryResult.trim()) {
      setFeedback("pasteResult");
      return;
    }
    try {
      const result = await api("schemas/" + engine + "/", {metadata: queryResult.trim()});
      onAnalyze(result);
    } catch (error) { setFeedback(error.message); }
  };

  return (
    <dialog
      ref={dialogRef}
      className="postgres-import-modal"
      aria-labelledby="postgres-import-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <button
        className="postgres-modal-close-icon"
        type="button"
        aria-label={t.closeModal}
        onClick={onClose}
      >
        ×
      </button>
      <h2 id="postgres-import-title">{t.importTitle} <Picker aria-label={t.importTitle} value={engine}
        onChange={e => { setEngine(e.target.value); setQueryResult(""); setFeedback(""); }}>
        <option value="postgres">PostgreSQL</option>
        <option value="sqlite">SQLite</option>
      </Picker></h2>
      <p className="postgres-modal-description">{t.importDescription}</p>
      <div className="postgres-sql-card">
        <pre>{sql}</pre>
        <button className="copy-sql-button" type="button" onClick={copySql}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="8" y="8" width="12" height="13" rx="2"></rect>
            <path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h3"></path>
          </svg>
          {feedback === "copied" ? t.copied : t.copySql}
        </button>
      </div>
      <textarea
        className="postgres-result-input"
        aria-label={t.queryLabel}
        placeholder={t.queryPlaceholder}
        value={queryResult}
        onChange={(event) => {
          setQueryResult(event.target.value);
          setFeedback("");
        }}
      />
      {feedback && <span className="postgres-modal-feedback" role="status">{t[feedback] ?? feedback}</span>}
      <div className="postgres-modal-actions">
        <button className="analyze-schema-button" type="button" onClick={analyzeSchema}>
          {t.analyze}
        </button>
        <button className="close-import-button" type="button" onClick={onClose}>
          {t.close}
        </button>
      </div>
    </dialog>
  );
}

function stateLabel(item, ru) {
  const labels = ru
    ? {running: "В работе", queued: "В очереди", complete: "Готово", saved: "Схема", failed: "Ошибка", cancelled: "Отменено"}
    : {running: "Running", queued: "Queued", complete: "Complete", saved: "Schema", failed: "Failed", cancelled: "Cancelled"};
  const rows = item.total && ["queued", "running"].includes(item.state) ? " · " + item.done + " / " + item.total : "";
  if(item.state==="draft") return ru?"Черновик":"Draft";
  return (labels[item.state] || "—") + rows;
}

function TableSelector({names,value,ru,onChange}) {
  const label=ru?"Таблица":"Table";
  if(names.length<=4 && names.every(key=>key.length<=18) && names.join("").length<=40)
    return <SegmentedControl className="table-selector" label={label} value={value}
      options={names.map(key=>[key,key])} onChange={onChange}/>;
  return <Picker aria-label={label} value={value} onChange={e=>onChange(e.target.value)}>
    {names.map(key=><option key={key}>{key}</option>)}
  </Picker>;
}

function PreviewGrid({record, tables, ru, onSaved}) {
  const [name, select] = useState(Object.keys(tables)[0]);
  const [page, changePage] = useState(0);
  const {columns, rows: source} = tables[name];
  const [query, search] = useState("");
  const [sort, order] = useState(null);
  const [cell, inspect] = useState("");
  const [target, setTarget] = useState(null);
  const [nullValue, setNull] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState("");
  async function saveCell() {
    setSaving(true);
    try {
      const updated = await api("jobs/"+record.id+"/cell/", {
        ...target, revision:record.revision, value:nullValue ? null : cell
      }, "PATCH");
      onSaved(updated);
      modal.current.close();
    } catch (error) {setProblem(error.message);}
    finally {setSaving(false);}
  }
  const [copied, mark] = useState(false);
  const modal = useRef(null);
  const rows = React.useMemo(()=>{
    const key=query.trim().toLowerCase();
    const filtered=key ? source.filter(row=>row.some(v=>String(v??"NULL").toLowerCase().includes(key))) : source;
    if(!sort) return filtered;
    const collator=new Intl.Collator(ru?"ru":"en",{numeric:true});
    const value=row=>row[sort.column]??"";
    const numeric=filtered.every(row=>/^-?\d+(\.\d+)?$/.test(value(row)));
    return [...filtered].sort((a,b)=>sort.direction*(numeric ?
      Number(value(a))-Number(value(b)) || collator.compare(value(a),value(b)) :
      collator.compare(value(a),value(b))));
  },[source,query,sort,ru]);
  const grid = useRef(null);
  const term = query.trim().toLowerCase();
  const match = v => term && String(v??"NULL").toLowerCase().includes(term);
  useLayoutEffect(()=>{
    const pane = grid.current;
    if(!pane)return;
    pane.scrollTop=0;
    if(term && rows.length) {
      const col=rows[page * Math.max(1,Math.min(100,Math.floor(4000/columns.length)))]?.findIndex(match);
      if(col>=0) pane.scrollLeft=columns.length>64 ? Math.max(0,(col-1)*180) :
        Math.max(0,(pane.querySelectorAll("th")[col]?.offsetLeft || 0)-(pane.querySelector("th")?.offsetWidth || 0));
    } else if(!term) pane.scrollLeft=0;
  },[rows,term,page,columns]);
  const size = Math.max(1, Math.min(100, Math.floor(4000 / columns.length)));
  const start = page * size;
  // Keep the first column and overscan both sides of very wide results.
  const [offset, setOffset] = useState(0);
  const wide = columns.length>64;
  const first = wide ? Math.max(1,Math.min(columns.length-1,offset-5)) : 1;
  const end = wide ? Math.min(columns.length,first+40) : columns.length;
  const visible = [0,...Array.from({length:end-first},(_,i)=>i+first)];
  function cells(tag, render) {
    const Spacer=tag;
    const space=(key,count)=>count>0?<Spacer key={key} aria-hidden="true" style={{width:count*180,minWidth:count*180,maxWidth:count*180,padding:0,border:0}}/>:null;
    return <>{render(0)}{space("left",first-1)}{visible.slice(1).map(render)}{space("right",columns.length-end)}</>;
  }
  return <>
    <div className="preview-pages">
      <TableSelector names={Object.keys(tables)} value={name} ru={ru} onChange={next=>{
        if(next===name) return;
        select(next); setOffset(0); order(null); search(""); changePage(0);
      }}/>
      <small>{ru?"Нажмите ячейку для правки":"Click a cell to edit"}</small>
      <input type="search" className="df-search" placeholder={ru?"Найти значение…":"Find value…"} aria-label={ru?"Поиск значений":"Find values"} value={query} onChange={e=>{search(e.target.value);changePage(0);}}/>
      {term && <span role="status">{ru?"Найдено строк":"Matching rows"} · {rows.length}</span>}
      {rows.length > size && <>
      <button disabled={!page} onClick={() => changePage(page-1)} aria-label={ru ? "Назад" : "Previous"}>‹</button>
      <span>{rows.length ? start+1 : 0}–{Math.min(start+size, rows.length)} / {rows.length}</span>
      <button disabled={start+size >= rows.length} onClick={() => changePage(page+1)} aria-label={ru ? "Далее" : "Next"}>›</button>
      </>}
    </div>
    <dialog className="cell-preview" ref={modal} onCancel={e=>{if(saving)e.preventDefault();}}>
      <strong>{target?.table} · {target?.column} · {ru?"строка":"row"} {(target?.row??0)+1}</strong>
        <textarea value={cell} disabled={saving || nullValue} aria-label={ru?"Значение":"Value"}
          onChange={e=>{inspect(e.target.value);setProblem("");mark(false);}}/>
        <label><input type="checkbox" checked={nullValue} disabled={saving}
          onChange={e=>setNull(e.target.checked)}/> NULL</label>
        {problem && <p role="alert">{problem}</p>}
        <button disabled={saving} onClick={saveCell}>{ru?"Сохранить":"Save"}</button>
      <button onClick={async()=>{try{await navigator.clipboard.writeText(nullValue?"NULL":cell);mark(true);}catch{modal.current.querySelector("textarea")?.select();}}}>{copied?"✓":ru?"Копировать":"Copy"}</button>
      <button disabled={saving} onClick={()=>modal.current.close()}>{ru?"Закрыть":"Close"}</button>
    </dialog>
    {!rows.length && <p>{ru?"Совпадений нет":"No matches"}</p>}
    <div ref={grid} className="preview-grid" key={name} onScroll={wide?e=>setOffset(Math.floor(e.currentTarget.scrollLeft/180)):undefined}>
      <table className={"result-table data-grid generated-table"+(wide?" df-wide":"")} aria-colcount={columns.length}>
        <thead><tr>{cells("th",i => <th aria-colindex={i+1} key={i} aria-sort={sort?.column===i?(sort.direction===1?"ascending":"descending"):"none"}>
          <button onClick={()=>{order({column:i,direction:sort?.column===i?-sort.direction:1});changePage(0);}}>{columns[i]} {sort?.column===i?(sort.direction===1?"↑":"↓"):"↕"}</button></th>)}</tr></thead>
        <tbody>{rows.slice(start,start+size).map((row,i) => <tr key={i}>
          {cells("td",j => <td key={j} className={match(row[j])?"found-cell":""} aria-colindex={j+1} title={row[j] ?? "NULL"}><button onClick={()=>{setTarget({table:name,row:source.indexOf(row),column:columns[j]});inspect(row[j]??"");setNull(row[j]===null);setProblem("");mark(false);openDialog(modal.current);}}>{row[j]??"NULL"}</button></td>)}
        </tr>)}</tbody>
      </table>
    </div>
  </>;
}

function ResultTable({ onSaved, record, section, items, busy, onSelect, onToggle, onEdit, t, language }) {
  const ru = language === "ru";
  const favoriteLabel = marked => marked
    ? (ru ? "Убрать из избранного" : "Remove from favorites")
    : (ru ? "Добавить в избранное" : "Add to favorites");
  return (
    <div className={section ? "result-table-wrap" : "result-table-wrap preview-scroll"} role="region" aria-label={t.tableRegion} tabIndex={0}
         style={{overflowY: "auto"}}>
      {section && (
        <table className="result-table">
          <thead><tr>{[ru?"Название":"Name", ru ? "Дата" : "Date",ru?"Сведения":"Details"].map((h,i) => <th key={i}>{h}</th>)}</tr></thead>
          <tbody>
            {!items.length && <tr><td colSpan={3}>{ru ? "Пока нет записей" : "No entries yet"}</td></tr>}
            {items.map(item => (
              <tr key={item.id}>
                <td><div className="schema-entry">
                  <button className="schema-open" type="button" onClick={()=>onSelect(item)}>
                    {item.title}<strong className={"history-state "+item.state}>{stateLabel(item,ru)}</strong>
                  </button>
                </div></td>
                <td>{new Date(section==="projects"?item.updated:item.created).toLocaleString(language)}</td>
                <td><div className="schema-row-actions"><span>{item.table_count ? [item.table_count+(ru?" табл.":" tables"),item.total+(ru?" строк":" rows"),item.tokens+(ru?" ток.":" tokens")].join(" · ") : "—"}</span>
                  <button className="schema-star" type="button" disabled={busy}
                    aria-pressed={item.bookmarked} title={favoriteLabel(item.bookmarked)}
                    aria-label={favoriteLabel(item.bookmarked)+" — "+item.title}
                    onClick={()=>onToggle(item,"bookmarked")}>
                    <ParticleIcon kind="favorite" active={item.bookmarked} size={21}/>
                  </button>
                  <Picker className="row-more" icon={<Ellipsis size={20} aria-hidden="true"/>} aria-label={(ru?"Действия — ":"Actions — ")+item.title} value="" onChange={e=>{
                  if(e.target.value==="edit") onEdit(item);
                  else if(e.target.value==="yaml") window.location.assign("/api/jobs/"+item.id+"/export/?format=yaml");
                  else if(e.target.value==="archived") onToggle(item,"archived");
                }}>
                  <option value="" disabled>{ru?"Действия":"Actions"}</option>
                  <option value="edit">{ru?"Открыть в редакторе":"Open in editor"}</option>
                  <option value="yaml">{ru?"Скачать YAML":"Download YAML"}</option>
                  <option value="archived">{item.archived?(ru?"Восстановить":"Restore"):(ru?"В архив":"Archive")}</option>
                </Picker>
                </div></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {!section && Object.keys(record?.tables || {}).length > 0 &&
        <PreviewGrid onSaved={onSaved} record={record} key={record.id} tables={record.tables} ru={ru}/>}
    </div>
  );
}


function ResultsScreen({docs, setDocs, onExit, user, language, onLanguageChange, onBackHome}) {
  const [budget, setBudget] = useState(null);
  function openMenu() {
    openDialog(menu.current);
    reveal(menu.current, "drawer");
    setBudget(null);
    api("auth/budget/").then(setBudget).catch(() => setBudget(null));
  }
  const menu = useRef(null);
  const workspace = useRef(null);
  const [dialog, setDialog] = useState(null);
  const limits = useSchemaLimits(docs);
  const [draftId, setDraftId] = useState(0);
  const [validation, setValidation] = useState(null);
  const [query, setQuery] = useState("");
  const initial = {};
  const t = translations[language];
  const [importing, setImporting] = useState(false);
  const [record, setRecord] = useState(initial);
  const [section, setSection] = useState(initial.section);
  const [filter, setFilter] = useState("history");
  const resultsPanel = useRef(null);
  const progressHeight = useRef(0);
  useLayoutEffect(() => {
    const from = progressHeight.current;
    progressHeight.current = 0;
    if (!record.generated || section) return;
    const panel = resultsPanel.current;
    if (from) return expandPanel(panel, from, panel?.querySelector(".preview-scroll"));
    reveal(panel);
  }, [record.id, record.generated, section]);
  const [items, setItems] = useState(initial.items || []);
  const favoriteRequests = useRef(new Map());
  const favoriteRevision = useRef(0);
  const draftKey = "fabric.draft." + user.id;
  const [history, setHistory] = useState(() => {
    let draft = "";
    try { draft = sessionStorage.getItem(draftKey) || ""; } catch {}
    return {items: [draft], index: 0};
  });
  const yaml = history.items[history.index];
  useEffect(() => {
    try {
      if (yaml.trim()) sessionStorage.setItem(draftKey, yaml);
      else sessionStorage.removeItem(draftKey);
    } catch { notify(language === "ru" ? "Черновик не сохранён" : "Draft not saved"); }
  }, [draftKey, yaml, language]);
  function resetHistory(value) {
    setHistory({items: [value], index: 0});
  }
  function step(delta) {
    setHistory(h => ({...h, index: Math.max(0, Math.min(h.index + delta, h.items.length - 1))}));

  }

  const [busy, setBusy] = useState(false);
  const ru = language === "ru";
  const project = useProject(api, draftKey, yaml, ru);
  const [notice, notify] = useState("");
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(()=>notify(""),6000);
    return ()=>clearTimeout(timer);
  },[notice]);
  const previewOpen = !section && record.generated;
  const fresh = previewOpen;
  useLayoutEffect(() => {
    if (previewOpen || section) workspace.current.scrollTop = 0;
  }, [record, section, previewOpen]);
  // Django validates the exact YAML that will be submitted, including imported schemas.
  useEffect(() => {
    if (section || !yaml.trim() || fresh) return;
    let current = true;
    const timeout = setTimeout(async () => {
      try {
        await api("schemas/validate/", {yaml});
        if (current) setValidation({yaml, error: ""});
      } catch (error) {
        if (current) setValidation(error.status === 400 ? {yaml, error: error.message, invalid:true} : null);
      }
    }, 650);
    return () => { current = false; clearTimeout(timeout); };
  }, [yaml, section, fresh, language]);
  const check = validation?.yaml === yaml ? validation : null;
  async function run(fn) {
    if (busy) return;
    setBusy(true);
    try { await fn(); } catch (error) { notify(error.message); }
    finally { setBusy(false); }
  }
  function show(next) {
    if (!next.generated && (next.imported || next.yaml !== yaml || next.state === "draft" || next.state === "saved")) {
      project.open(next);
      setDraftId(n=>n+1);
    }
    setSection(null);
    setRecord(next);
    if (next.state === "running" || next.state === "queued") {
      setOffline(false);
      submitted.current = next.yaml;
      setJob(next);
    } else if (next.state === "failed" || next.state === "cancelled") {
      setJob(prev => ["queued", "running"].includes(prev?.state) ? prev : next);
    }
    if (!next.generated) resetHistory(next.yaml);


  }
  const fileRef = useRef(null);
  function loadFile(file) {
    if (!file) return;
    run(async () => {
      if (file.size > 262144) throw new Error("YAML ≤ 256 KB");
      const source = (await file.text()).replace(/^\uFEFF/, "");
      if (!source.trim()) throw new Error(ru?"Файл пуст":"Empty file");
      await api("schemas/validate/", {yaml:source});
      await project.flush();
      show({yaml:source, title:file.name.replace(/\.ya?ml$/i,"").slice(0,180), imported:true});
      notify(ru?"Схема импортирована":"Schema imported");
    });
  }
  function listPath(scope, view) {
    return "jobs/?scope=" + scope + "&section=" + view;
  }
  function browse(key, view="history") {
    if (key === "help") return setDocs(true);
    if (docs && key !== "home") setDocs(false);
    if (key !== section) setQuery("");
    if (key === "home") return run(async()=>{await project.flush();onBackHome();});
    if (key === "overview") {setRecord({}); return setSection(null);}
    run(async () => {
      await project.flush();
      await Promise.all(favoriteRequests.current.values());
      setItems((await api(listPath(key, view))).items);
      setFilter(view);
      setSection(key);
    });
  }
  function fileAction(action) {
    if (action === "load") fileRef.current.click();
    if (action === "save") downloadSchema();
    if (action === "import") setImporting(true);
    if (action === "new") run(async()=>{await project.flush();if (docs) setDocs(false);newGeneration();});
    if (action === "copy") run(async()=>{
      if (!project.error) await project.flush();
      project.open({title:(project.title + (ru?" — копия":" — copy")).slice(0,180)});
      setRecord({});
    });
  }
  const [preparing, prepare] = useState(false);
  const [job, setJob] = useState(null);
  const [download, setDownload] = useState(0);
  const [completed, setCompleted] = useState(null);
  useEffect(()=>{
    if (!completed) return;
    const timer=setTimeout(()=>setCompleted(null),1200);
    return ()=>clearTimeout(timer);
  },[completed]);
  const [queueError, setQueueError] = useState("");
  const [offline, setOffline] = useState(false);
  const submitted = useRef(null);
  const active = job?.state === "queued" || job?.state === "running";
  const progressPath = id => "jobs/" + id + "/progress/";

  async function checkActive() {
    const data = await api("jobs/?section=active");
    if (data.available === false) throw new Error(ru ? "Генерация временно недоступна. Попробуйте позже." : "Generation is temporarily unavailable. Try again later.");
    if (data.available !== true) throw new Error(connectionMessage(ru));
    return data.item;
  }

  useEffect(() => {
    if (active) return;
    let alive = true;
    let version = 0;
    async function refresh() {
      const current = ++version;
      if (!navigator.onLine) return setQueueError(connectionMessage(ru));
      try {
        const item = await checkActive();
        if (!alive || current !== version) return;
        setQueueError("");
        if (item) { setOffline(false); setJob(item); }
      } catch (error) {
        if (alive && current === version) setQueueError(error.message);
      }
    }
    refresh();
    const timer = setInterval(refresh, 10000);
    window.addEventListener("online", refresh);
    window.addEventListener("offline", refresh);
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener("online", refresh);
      window.removeEventListener("offline", refresh);
    };
  }, [active, ru]);

  useEffect(() => {
    if (docs || !section || busy) return;
    let alive = true;
    const timer = setInterval(async () => {
      if (favoriteRequests.current.size) return;
      const revision = favoriteRevision.current;
      try {
        const data = await api(listPath(section, filter));
        if (alive && revision === favoriteRevision.current) setItems(data.items);
      } catch { /* The active job has a separate connection indicator. */ }
    }, 4000);
    return () => { alive = false; clearInterval(timer); };
  }, [docs,section,filter,busy]);

  useEffect(() => {
    if (!active) return;
    let alive = true;
    let timer;
    async function poll() {
      try {
        const next = await api(progressPath(job.id));
        if (!alive) return;
        setOffline(false);
        if (next.generated && submitted.current === yaml && !section) {
          const result = await api("jobs/" + job.id + "/");
          if (!alive) return;
          const panel = resultsPanel.current;
          if (panel?.querySelector(".job-card")) progressHeight.current = panel.offsetHeight;
          show(result);
        }
        if (next.generated) setCompleted(next.id);
        setJob(next);
        if (next.state !== "running" && next.state !== "queued") return;
      } catch (error) {
        if (!alive) return;
        if (error.status === 404) return setJob(null);
        setOffline(error.message);
      }
      timer = setTimeout(poll, 1200);
    }
    poll();
    return () => { alive = false; clearTimeout(timer); };
  }, [job?.id, active, yaml, section]);

  function generate() {
    if (fresh || active || !yaml.trim()) return;
    run(async () => {
      prepare(true);
      try {
      const current = await checkActive();
      if (current) return setJob(current);
      let next;
      try {
        await project.flush();
        next = await api("jobs/", {yaml, title:project.title, background: true});
      } catch (error) {
        if (error.item) return setJob(error.item);
        throw error;
      }
      if (next.generated) return show(next);
      submitted.current = yaml;
      setOffline(false);
      setJob(next);
      } finally {prepare(false);}
    });
  }
  function resumeJob() {
    run(async () => {
      const next = await api("jobs/"+job.id+"/resume/", {});
      if (job.yaml === yaml) submitted.current = yaml;
      setOffline(false);
      setJob(next);
    });
  }
  function cancel() {
    run(async () => setJob(await api(progressPath(job.id), {cancel: true})));
  }
  const status = offline && active ? offline
    : active && job.available === false ? (ru ? "Генерация временно недоступна" : "Generation temporarily unavailable")
    : job?.state === "queued" ? (ru ? "В очереди · впереди заданий: " : "Queued · earlier waiting jobs: ") + job.ahead
    : job?.state === "cancelled" ? (ru ? "Отменено" : "Cancelled")
    : job?.state === "failed" ? localError(job.error, language)
    : job?.generated ? (ru ? "Готово" : "Complete")
    : job?.done === job?.total ? (ru ? "Завершение обработки" : "Finishing")
    : runningLabel(job || {},ru);
  function reopenJob() {
    run(async () => {
      await project.flush();
      show(await api("jobs/" + job.id + "/"));
    });
  }
  const dismissJob = <button type="button" className="job-dismiss" aria-label={t.close} title={t.close}
    onClick={() => setJob(null)}><X size={17} aria-hidden="true"/></button>;
  function toggle(item, key) {
    if (busy) return;
    async function changeFlag() {
      const value = !item[key];
      const update = next => setItems(list => list.map(row =>
        row.id === item.id ? {...row, [key]:next} : row));
      update(value);
      try {
        await api("jobs/" + item.id + "/", {[key]:value}, "PATCH");
        if (key === "archived" || (filter === "bookmarks" && !value)) {
          setItems(list => list.filter(row => row.id !== item.id));
        }
      } catch (error) {
        update(item[key]);
        throw error;
      }
    }
    if (key !== "bookmarked") return run(changeFlag);
    if (favoriteRequests.current.has(item.id)) return;
    favoriteRevision.current += 1;
    const request = changeFlag().catch(error => notify(error.message)).finally(() => {
      favoriteRequests.current.delete(item.id);
    });
    favoriteRequests.current.set(item.id, request);
  }
  function newGeneration() {
    project.open();
    setSection(null);
    submitted.current = null;
    if (!active) setJob(null);
    setRecord({});
    setValidation(null);
    resetHistory("");

    setDraftId(id => id + 1);
    workspace.current.scrollTop = 0;
  }
  function exportRows(format) {
    if (!previewOpen) return;
    setDownload(n=>n+1);
    window.location.assign("/api/jobs/" + record.id + "/export/?format=" + format);
  }

  function edit(text, suggestedTitle) {
    if (suggestedTitle) {
      project.rename(current => ["Новая схема", "New schema", ""].includes(current.trim()) ? suggestedTitle : current);
    }
    if (!text.trim()) project.open();
    setHistory(h => {
      if (text === h.items[h.index]) return h;
      if (!text.trim() || !h.items[h.index].trim()) return {items: [text], index: 0};
      const items = [...h.items.slice(0, h.index + 1), text].slice(-51);
      return {items, index: items.length - 1};
    });

    setSection(null);
  }
  function downloadSchema() {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([yaml], {type:"application/yaml"}));
    link.download = "schema.yaml";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  return <div className="app">
    <button className="menu-toggle" type="button" aria-label={t.mainNavigation} aria-haspopup="dialog"
      onClick={openMenu}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M3 5h18M3 12h18M3 19h18"/></svg>
    </button>
    <dialog className="nav-drawer" ref={menu} aria-label={t.mainNavigation}
      onClick={e => { if (e.target === menu.current) menu.current.close(); }}>
      <button className="drawer-close" aria-label={t.close} onClick={() => menu.current.close()}>×</button>
      <Sidebar onExit={()=>run(async()=>{menu.current.close();await project.flush();await onExit();})} user={user} budget={budget} t={t} navigate={key => { menu.current.close(); browse(key); }} language={language} active={docs ? "help" : section || "overview"}/>
    </dialog>
    <main className="main" ref={workspace}>
      <NetworkBackground/>
      <HeaderBrand onHome={()=>browse("home")} language={language} onLanguageChange={onLanguageChange} t={t}/>
      <section className="workspace generator-workspace">
        {docs && <YamlHelp language={language} limits={limits} onBack={() => setDocs(false, true)}
          openExample={source=>run(async()=>{await project.flush();show({yaml:source});setDocs(false);})}/>}
        <div className="legacy-generator" hidden={docs}>
          {notice && <button className="df-toast" role="status" onClick={()=>notify("")}>{notice} ×</button>}
          {(section || previewOpen || job || queueError || preparing) && <div ref={resultsPanel} className={section ? "templates-card history-list" : "templates-card preview-panel"}>
            {!section && queueError && !active && <div className="job-progress" role="alert">{queueError}</div>}
            {!section && preparing && <div className="job-progress" role="status"><ThinkingOrbs label={ru?"Проверяю схему…":"Checking schema…"}/></div>}
            {!section && !preparing && job && !job.generated && <JobMeter key={"progress-"+job.id} job={job} ru={ru} status={status}
              running={active && !offline && job.available !== false}
              action={active ? <button disabled={busy} onClick={cancel}>{ru ? "Отменить" : "Cancel"}</button>
                : <>{job.can_resume && <button className="resume-job" disabled={busy} onClick={resumeJob}>
                  {ru?"Продолжить":"Resume"} · {job.done}/{job.total}
                </button>}{dismissJob}</>}>
              {active && <div className="job-info">
                {ru ? "Прошло " : "Elapsed "}{Math.floor(job.elapsed / 60)}:{String(job.elapsed % 60).padStart(2, "0")}
                {job.phase && !/^(Подбираю источники|Поиск)/.test(job.phase) && <span className="phase-label" key={job.phase}> · {job.phase}</span>}
                {job.state === "queued" && (ru ? " · ожидаем запуска" : " · waiting for worker")}
              </div>}
            </JobMeter>}
            {!section && !preparing && active && submitted.current !== yaml &&
              <button className="resume-job" disabled={busy} onClick={reopenJob}>
                {ru ? "Вернуться к заданию" : "Resume job"}
              </button>}
            {!section && !preparing && job?.generated && (!previewOpen || record.id !== job.id) &&
              <div className="finished-job">
                <span role="status"><ParticleIcon kind="complete" active={completed===job.id}/>{status}</span>
                <strong title={job.title}>{job.title}</strong>
                <span>{job.total.toLocaleString(language)} {ru ? "строк" : "rows"}</span>
                <button type="button" className="open-result" disabled={busy} onClick={reopenJob}>
                  <Table2 size={16} aria-hidden="true"/>{ru ? "Открыть результат" : "Open result"}
                </button>
                {dismissJob}
              </div>}
            {section && <div className="generation-toolbar">
              <h2>{section==="projects" ? (ru?"Мои схемы":"My schemas") : (ru?"История":"History")}</h2>
              <HistoryFilter ru={ru} section={filter} busy={busy} browse={view=>browse(section,view)}/>
              <input type="search" aria-label={ru ? "Поиск" : "Search"} placeholder={ru ? "Поиск…" : "Search…"} value={query} onChange={e => setQuery(e.target.value)}/>
            </div>}
            {previewOpen && <div className="preview-heading">
              <ParticleIcon kind="complete" active={completed===record.id}/>
              <strong>{t.generatedTab} · {record.title}</strong>
              <span>{Object.keys(record.tables).length} {ru?"табл.":"tables"} · {record.total} {ru?"строк":"rows"}</span>
              {record.site_count>0 && <span className="job-sites">{searchSummary(record.site_count,ru)}</span>}
              <button className="edit-result" onClick={()=>{if(record.yaml===yaml)setRecord({});else show({...record,generated:false,state:"saved"});}}><PencilLine size={16} aria-hidden="true"/>{ru?"К схеме":"Edit schema"}</button>
              <Picker prefix={<ParticleIcon kind="download" active={download}/>} className="schema-files" value="" aria-label={ru?"Скачать":"Download"} onChange={e=>exportRows(e.target.value)}>
                <option disabled value="">{ru?"Скачать":"Download"}</option>
                {["csv","sql","json","sqlite"].map(f=><option key={f} value={f}>{f.toUpperCase()}</option>)}
              </Picker>
            </div>}
            {(section || previewOpen) && <ResultTable onSaved={setRecord} key={section ? section + filter : "result-"+record.id} record={previewOpen ? record : null} t={t} section={section} items={items.filter(item => (filter !== "bookmarks" || item.bookmarked) && item.title.toLowerCase().includes(query.trim().toLowerCase())).map(item => item.id === job?.id ? {...item, state: job.state, done: job.done, total: job.total} : item)}
                         language={language} busy={busy} onToggle={toggle} onEdit={item=>run(async()=>{
                           const next=await api("jobs/"+item.id+"/");
                           show({...next,generated:false,state:next.state==="draft"?"draft":"saved"});
                         })}
                         onSelect={item => run(async () => show(await api("jobs/" + item.id + "/")))} />}
          </div>}
          {!section && !previewOpen && <SchemaConstructor generating={active || preparing} onImport={()=>setImporting(true)} notify={notify} history={history} step={step} api={api} limits={limits} key={draftId} language={language} text={yaml} onChange={edit} busy={busy} onFile={loadFile}
              title={<label className="df-title">
                <input aria-label={ru?"Название схемы":"Schema name"} title={project.title} value={project.title} maxLength={180} onChange={e=>project.rename(e.target.value)}/>
                <small role="status">{project.status}</small>
              </label>}>
              {(search, toggleSearch, unavailable, waiting) => <>
              <div className="schema-actions">
                {project.error && <button onClick={project.retry}>{ru?"Повторить":"Retry"}</button>}
                <Picker className="schema-files" aria-label={ru ? "Файл" : "File"} disabled={busy} value="" onChange={e=>fileAction(e.target.value)}>
                  <option value="" disabled>{ru ? "Файл" : "File"}</option>
                  <option value="new">{ru?"＋ Новая схема":"＋ New schema"}</option>
                  <option value="copy">{ru?"Создать копию":"Duplicate"}</option>
                  <option value="load">{ru ? "Открыть YAML" : "Open YAML"}</option>
                  <option value="save" disabled={!yaml.trim()}>{ru ? "Скачать YAML" : "Download YAML"}</option>
                  <option value="import">{t.importTitle}</option>
                </Picker>
                <button disabled={busy || waiting || active || !yaml.trim()} onClick={() => run(async () => {
                  await api("schemas/validate/", {yaml});
                  notify(ru ? "Схема корректна" : "Valid schema");
                })}>{ru ? "Проверить" : "Validate"}</button>
                <button type="button" className="dataset-search" aria-pressed={search}
                  aria-label={ru ? "Поиск в интернете при генерации данных" : "Web search during data generation"}
                  title={ru ? (search ? "Выключить поиск при генерации данных" : "Включить поиск при генерации данных")
                            : (search ? "Disable web search for generation" : "Enable web search for generation")}
                  disabled={busy || waiting || active || unavailable} onClick={toggleSearch}>
                  <Globe size={19} strokeWidth={1.9} aria-hidden="true"/>
                </button>
                <button className="send-button" onClick={generate} disabled={!!queueError || waiting || active || busy || check?.invalid || fresh || !yaml.trim()}>
                  {ru ? "Сгенерировать набор" : "Generate dataset"}
                </button>
              </div>
              {check?.error && !fresh && <div className="validation-message" role="alert">{check.error}</div>}
              </>}
          </SchemaConstructor>}
        </div>
      </section>
      <input hidden ref={fileRef} type="file" accept=".yaml,.yml" onChange={e=>{loadFile(e.target.files[0]);e.target.value="";}}/>
      {dialog === "intro" && <OnboardingWizard language={language} onClose={() => setDialog(null)}
        onOpenHelp={() => {setDialog(null); setDocs(true);}} onOpenVisualEditor={() => setDialog(null)}
        onOpenImport={() => { setDialog(null); setImporting(true); }}/>}
      {importing && <SchemaImportModal t={t} onClose={() => setImporting(false)} onAnalyze={next => run(async()=>{await project.flush();show(next);setImporting(false);})}/>}
    </main>
  </div>;
}

function App() {
  const [language, setLanguage] = useState(() => {
    try { return localStorage.getItem("fabric.lang") === "en" ? "en" : "ru"; } catch { return "ru"; }
  });
  const [docs, showDocs] = useState(location.hash === "#docs");
  function setDocs(open, back=false) {
    if (open === docs) return;
    if (back && window.history.state?.fromWorkspacePage) return window.history.back();
    const path = location.pathname + location.search;
    if (open) window.history.pushState({fromWorkspacePage:true}, "", path + "#docs");
    else window.history.replaceState(null, "", path);
    showDocs(open);
  }
  const [showWorkspace, show] = useState(location.pathname === "/editor/");
  const [recovery, allowRecovery] = useState(false);
  const [registrationOpen, setRegistrationOpen] = useState(false);
  function setShowWorkspace(open) {
    const path = open ? "/editor/" : "/";
    showDocs(false);
    if (location.pathname !== path || location.hash) window.history.pushState(null, "", path);
    show(open);
  }
  useEffect(() => {
    const sync = () => {
      show(location.pathname === "/editor/");
      showDocs(location.hash === "#docs");
    };
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);
  const [authMode, setAuthMode] = useState(null);
  const [user, setUser] = useState(null);
  const [busy, setBusy] = useState(false);
  const t = translations[language];
  useLayoutEffect(() => {
    document.documentElement.lang = language;
    try { localStorage.setItem("fabric.lang", language); } catch {}
  }, [language]);

  // The landing page uses auto height. The existing workspace panels need a definite parent height.
  useEffect(() => {
    document.getElementById("root").style.height = showWorkspace && user ? "100vh" : "";
  }, [showWorkspace, user]);

  function leave() {
    setUser(null);
    setShowWorkspace(false);
    setBusy(false);
  }
  useEffect(() => {
    let active = true;
    initialSession ??= api("auth/me/");
    initialSession.then(data => { if (active) { allowRecovery(data.passwordRecovery); setUser(data.user); if(data.user && location.pathname==="/" && location.hash!=="#docs") setShowWorkspace(true); setRegistrationOpen(data.registrationOpen); } }).catch(() => { initialSession = null; });
    const expired = () => { leave(); setAuthMode("signIn"); };
    const closed = () => { setRegistrationOpen(false); setAuthMode("signIn"); };
    window.addEventListener("registration-closed", closed);
    window.addEventListener("session-expired", expired);
    return () => { active = false; window.removeEventListener("registration-closed", closed); window.removeEventListener("session-expired", expired); };
  }, []);

  async function work(fn) {
    if (busy) return;
    setBusy(true);
    try { await fn(); } catch (error) { window.alert(error.message); }
    finally { setBusy(false); }
  }
  const signOut = () => work(async () => {
    const response = await api("auth/logout/", {});
    try { sessionStorage.removeItem("fabric.draft." + user.id); sessionStorage.removeItem("fabric.draft." + user.id + ".info"); } catch {}
    setRegistrationOpen(response.registrationOpen);
    leave();
  });
  if (!showWorkspace || !user) {
    return (
      <>
        <LandingPage docs={docs} setDocs={setDocs}
          language={language}
          onLanguageChange={setLanguage}
          onOpenAuth={setAuthMode}
          user={user}
          onExit={signOut}
          onOpenGenerator={() => user ? setShowWorkspace(true) : setAuthMode("signIn")}
          t={t}
        />
        {authMode && (
          <RegistrationDialog recovery={recovery} key={String(registrationOpen)}
            registrationOpen={registrationOpen} initialMode={authMode}
            onSuccess={account => { setUser(account); setAuthMode(null); setShowWorkspace(true); }}
            onClose={() => setAuthMode(null)}
            t={t}
          />
        )}
      </>
    );
  }


  return <ResultsScreen docs={docs} setDocs={setDocs} key={user.id} onExit={signOut} user={user} language={language} onLanguageChange={setLanguage} onBackHome={() => setShowWorkspace(false)}/>;
}

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
