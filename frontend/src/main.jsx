import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "../styles.css";
import postgresMetadataSql from "./postgres.sql?raw";
import sqliteMetadataSql from "./sqlite.sql?raw";

const CHAT_ENABLED = false;

let csrfToken;
let initialSession;

async function api(path, body, method = body === undefined ? "GET" : "POST") {
  const headers = {};
  if (method !== "GET") {
    if (!csrfToken) await api("auth/me/");
    headers["Content-Type"] = "application/json";
    headers["X-CSRFToken"] = csrfToken;
  }
  const response = await fetch("/api/" + path, {
    method, headers, credentials: "same-origin", body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 403 || response.status === 401) {
      csrfToken = null;
      window.dispatchEvent(new Event("session-expired"));
    }
    const first = Object.values(result.errors || {}).flat()[0];
    throw Object.assign(new Error(result.error || first?.message || ("HTTP " + response.status)), {status: response.status, item: result.item});
  }
  if (result.csrfToken) csrfToken = result.csrfToken;
  return result;
}

const translations = {
  ru: {
    mainNavigation: "Основная навигация",
    overview: "Обзор",
    history: "История",
    bookmarks: "Закладки",
    archive: "Архив",
    brandAlt: "Фабрика данных",
    language: "Язык интерфейса",
    features: "Возможности",
    howItWorks: "Как это работает",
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
    closeAuth: "Закрыть окно регистрации",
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
    history: "History",
    bookmarks: "Bookmarks",
    archive: "Archive",
    brandAlt: "Data Factory",
    language: "Interface language",
    features: "Features",
    howItWorks: "How it works",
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
    closeAuth: "Close registration dialog",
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
  return (
    <div className="language-switcher" role="group" aria-label={label}>
      {["ru", "en"].map((option) => (
        <button
          className={`language-switch-button ${language === option ? "is-active" : ""}`}
          type="button"
          key={option}
          aria-pressed={language === option}
          onClick={() => onLanguageChange(option)}
        >
          {option.toUpperCase()}
        </button>
      ))}
    </div>
  );
}

function SidebarBrand() {
  return (
    <div className="brand-mark--sidebar">
      <img className="sidebar-brand-image" src="/datafabrick-mark.png" alt="Фабрика данных" />
    </div>
  );
}

function Sidebar({ t, navigate }) {
  return (
    <aside className="sidebar" aria-label={t.mainNavigation}>
      <SidebarBrand />
      <nav className="nav">
        <button className="nav-button" type="button" title={t.overview} onClick={() => navigate("overview")} aria-label={t.overview}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="3.5" y="3.5" width="6" height="6" rx="1.2"></rect>
            <rect x="14.5" y="3.5" width="6" height="6" rx="1.2"></rect>
            <rect x="3.5" y="14.5" width="6" height="6" rx="1.2"></rect>
            <rect x="14.5" y="14.5" width="6" height="6" rx="1.2"></rect>
          </svg>
        </button>
        <button className="nav-button" type="button" title={t.history} onClick={() => navigate("history")} aria-label={t.history}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4.5 4.5v5h5"></path>
            <path d="M5.2 9.1A8 8 0 1 1 6.8 17"></path>
          </svg>
        </button>
        <button className="nav-button" type="button" title={t.bookmarks} onClick={() => navigate("bookmarks")} aria-label={t.bookmarks}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6.5 3.5h11v17l-5.5-3.7-5.5 3.7z"></path>
          </svg>
        </button>
        <button className="nav-button" type="button" title={t.archive} onClick={() => navigate("archive")} aria-label={t.archive}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="3.5" y="7" width="17" height="13" rx="2"></rect>
            <path d="M3.5 7V4.5h17V7"></path>
            <path d="M9 11h6"></path>
          </svg>
        </button>
      </nav>
    </aside>
  );
}

function HeaderBrand({ language, onLanguageChange, t }) {
  return (
    <>
      <header className="header">
        <img className="header-brand-image" src="/datafabrick-logo.png" alt={t.brandAlt} />
      </header>
      <LanguageSwitcher language={language} onLanguageChange={onLanguageChange} label={t.language} />
    </>
  );
}

function RegistrationDialog({ initialMode, onClose, onSuccess, t }) {
  const dialogRef = useRef(null);
  const [mode, setMode] = useState(initialMode);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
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
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <button className="auth-modal-close" type="button" aria-label={t.closeAuth} onClick={onClose}>
        ×
      </button>
      <div className="auth-modal-brand">
        <img src="/datafabrick-mark.png" alt="" />
      </div>
      <div className="auth-modal-tabs" role="tablist" aria-label={t.register}>
        {["register", "signIn"].map((item) => (
          <button
            key={item}
            className={`auth-tab ${mode === item ? "is-active" : ""}`}
            type="button"
            role="tab"
            aria-selected={mode === item}
            onClick={() => {
              setMode(item);
              setNotice("");
            }}
          >
            {t[item]}
          </button>
        ))}
      </div>
      <h2 id="auth-modal-title">{mode === "register" ? t.registerTitle : t.signInTitle}</h2>
      <p className="auth-modal-description">{t.authDescription}</p>
      <form
        className="auth-form"
        onSubmit={async (event) => {
          event.preventDefault();
          if (pending) return;
          setPending(true);
          try {
            const data = Object.fromEntries(new FormData(event.currentTarget));
            const response = await api(mode === "register" ? "auth/register/" : "auth/login/", data);
            onSuccess(response.user);
          } catch (error) {
            setNotice(error.message);
          } finally { setPending(false); }
        }}
      >
        {mode === "register" && (
          <label className="auth-field">
            <span>{t.nameLabel}</span>
            <input autoComplete="name" name="name" placeholder={t.namePlaceholder} required />
          </label>
        )}
        <label className="auth-field">
          <span>{t.emailLabel}</span>
          <input autoComplete="email" name="email" placeholder={t.emailPlaceholder} required type="email" />
        </label>
        <label className="auth-field">
          <span>{t.passwordLabel}</span>
          <input
            autoComplete={mode === "register" ? "new-password" : "current-password"}
            minLength="8"
            name="password"
            placeholder={t.passwordPlaceholder}
            required
            type="password"
          />
        </label>
        <button className="auth-submit" disabled={pending} type="submit">
          {mode === "register" ? t.submitRegister : t.submitSignIn}
        </button>
        <p className="auth-switch">
          {mode === "register" ? t.switchToSignIn : t.switchToRegister}{" "}
          <button
            type="button"
            onClick={() => {
              setMode(mode === "register" ? "signIn" : "register");
              setNotice("");
            }}
          >
            {mode === "register" ? t.signIn : t.register}
          </button>
        </p>
        {notice && <p className="auth-notice" role="status">{notice}</p>}
      </form>
    </dialog>
  );
}

function LandingPage({ user, onExit, language, onLanguageChange, onOpenAuth, onOpenGenerator, t }) {
  return (
    <main className="landing-page">
      <header className="landing-header">
        <a className="landing-logo" href="#home" aria-label={t.brandAlt}>
          <img src="/datafabrick-logo.png" alt={t.brandAlt} />
        </a>
        <nav className="landing-nav" aria-label={t.mainNavigation}>
          <a href="#features">{t.features}</a>
          <a href="#how-it-works">{t.howItWorks}</a>
        </nav>
        <div className="landing-header-actions">
          <LanguageSwitcher language={language} onLanguageChange={onLanguageChange} label={t.language} />
          <button className="landing-login" type="button" onClick={user ? onExit : () => onOpenAuth("signIn")}>
            {user ? (language === "ru" ? "Выйти" : "Sign out") : t.signIn}
          </button>
          <button className="landing-register" type="button" onClick={user ? onOpenGenerator : () => onOpenAuth("register")}>
            {user ? t.openGenerator : t.register}
          </button>
        </div>
      </header>

      <section className="landing-hero" id="home">
        <div className="hero-network" aria-hidden="true">
          <svg viewBox="0 0 760 420" preserveAspectRatio="xMidYMid slice">
            <g className="network-lines">
              <path d="M22 68 142 154 230 31 342 118 456 44 578 127 738 43M22 68 72 260 142 154 194 365 342 118 378 340 456 44 518 283 578 127 690 354 738 43M72 260 194 365 278 231 378 340 518 283 690 354M142 154 278 231 342 118 518 283 578 127" />
            </g>
            <g className="network-points">
              <circle cx="22" cy="68" r="4" /><circle cx="142" cy="154" r="5" /><circle cx="230" cy="31" r="3" />
              <circle cx="342" cy="118" r="4" /><circle cx="456" cy="44" r="5" /><circle cx="578" cy="127" r="4" />
              <circle cx="738" cy="43" r="3" /><circle cx="72" cy="260" r="4" /><circle cx="194" cy="365" r="5" />
              <circle cx="278" cy="231" r="3" /><circle cx="378" cy="340" r="4" /><circle cx="518" cy="283" r="5" />
              <circle cx="690" cy="354" r="4" />
            </g>
          </svg>
        </div>
        <div className="hero-content" id="how-it-works">
          <p className="hero-eyebrow"><span />{t.heroEyebrow}</p>
          <h1>{t.heroTitle.split("\n").map((line) => <React.Fragment key={line}>{line}<br /></React.Fragment>)}</h1>
          <p className="hero-description">{t.heroDescription}</p>
          <div className="hero-actions">
            <button className="hero-primary" type="button" onClick={user ? onOpenGenerator : () => onOpenAuth("register")}>
              {t.getStarted}<span aria-hidden="true">↗</span>
            </button>
            <a className="hero-secondary" href="#features">{t.seeFeatures}<span aria-hidden="true">↓</span></a>
          </div>
          <div className="hero-proof">
            <span className="proof-icon" aria-hidden="true">✓</span>
            <span>{t.heroVisualStatus}</span>
            <span className="proof-divider" />
            <span>YAML · PostgreSQL</span>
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
              <div className="schema-line"><span className="code-blue">database:</span> <span>analytics</span></div>
              <div className="schema-line"><span className="code-blue">tables:</span></div>
              <div className="schema-table">
                <span className="table-icon">▦</span>
                <span><b>customers</b><small>id · email · created_at</small></span>
                <span className="table-check">✓</span>
              </div>
              <div className="schema-connector" />
              <div className="schema-table">
                <span className="table-icon">▦</span>
                <span><b>orders</b><small>id · customer_id · total</small></span>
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
    dialog?.showModal();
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
      <h2 id="postgres-import-title">{t.importTitle} <select aria-label={t.importTitle} value={engine}
        onChange={e => { setEngine(e.target.value); setQueryResult(""); setFeedback(""); }}>
        <option value="postgres">PostgreSQL</option>
        <option value="sqlite">SQLite</option>
      </select></h2>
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
  return (labels[item.state] || "—") + rows;
}

function ResultTable({ record, section, items, onSelect, onToggle, t, language }) {
  const ru = language === "ru";
  const action = (label, run, item) => (
    <td tabIndex={0} role="button" onClick={run} title={label}
        onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); run(); } }}>
      {label}
      {item && <strong className={"history-state " + item.state}>{stateLabel(item, ru)}</strong>}
    </td>
  );
  return (
    <div className="result-table-wrap" role="region" aria-label={t.tableRegion} tabIndex={0}
         style={{overflowY: "auto"}}>
      {section && (
        <table className="result-table">
          <thead><tr>{[t[section], ru ? "Дата" : "Date", t.bookmarks, t.archive].map((h,i) => <th key={i}>{h}</th>)}</tr></thead>
          <tbody>
            {!items.length && <tr><td colSpan={4}>{ru ? "Пока нет записей" : "No entries yet"}</td></tr>}
            {items.map(item => (
              <tr key={item.id}>
                {action(item.title, () => onSelect(item), item)}
                <td>{new Date(item.created).toLocaleString(language)}</td>
                {action(item.bookmarked ? (ru ? "Убрать" : "Remove") : (ru ? "Добавить" : "Add"),
                        () => onToggle(item, "bookmarked"))}
                {action(item.archived ? (ru ? "Восстановить" : "Restore") : (ru ? "В архив" : "Archive"),
                        () => onToggle(item, "archived"))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {!section && Object.entries(record?.tables || {}).map(([name, table]) => (
        <table className="result-table" key={name} style={{tableLayout:"auto"}}>
          <thead>
            <tr><th colSpan={table.columns.length}>{name} ({table.rows.length})</th></tr>
            <tr>{table.columns.map(header => <th key={header}>{header}</th>)}</tr>
          </thead>
          <tbody>
            {table.rows.map((row, i) => <tr key={i}>
              {row.map((cell, j) => <td key={j} title={cell ?? "NULL"}>{cell ?? "NULL"}</td>)}
            </tr>)}
          </tbody>
        </table>
      ))}
    </div>
  );
}

function ResultsScreen({ initial, language, onLanguageChange, onBackHome, onRecord }) {
  const t = translations[language];
  const [importing, setImporting] = useState(false);
  const [record, setRecord] = useState(initial);
  const [section, setSection] = useState(initial.section);
  const [items, setItems] = useState(initial.items || []);
  const [yaml, setYaml] = useState(initial.yaml || "");
  const [saveStatus, setSaveStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const ru = language === "ru";
  const fresh = !section && record.generated && record.yaml === yaml;
  async function run(fn) {
    if (busy) return;
    setBusy(true);
    try { await fn(); } catch (error) { window.alert(error.message); }
    finally { setBusy(false); }
  }
  function show(next) {
    setSection(null);
    setRecord(next);
    if (next.state === "running" || next.state === "queued") {
      setOffline(false);
      submitted.current = next.yaml;
      setJob(next);
    } else if (next.state === "failed" || next.state === "cancelled") {
      setJob(prev => ["queued", "running"].includes(prev?.state) ? prev : next);
    }
    setYaml(next.yaml);
    onRecord(next);
    setSaveStatus("");
  }
  const fileRef = useRef(null);
  function loadFile(file) {
    if (!file) return;
    run(async () => {
      if (file.size > 262144) throw new Error("YAML ≤ 256 KB");
      show({yaml: await file.text()});
    });
  }
  function browse(key) {
    if (!key) return setSection(null);
    run(async () => {
      setItems((await api("jobs/?section=" + key)).items);
      setSection(key);
    });
  }
  function saveSchema() {
    run(async () => {
      const saved = await api("schemas/", {yaml});
      if (!fresh) show(saved);
      setSaveStatus("saved");
    });
  }
  const [job, setJob] = useState(null);
  const [queueError, setQueueError] = useState("");
  const [offline, setOffline] = useState(false);
  const submitted = useRef(null);
  const active = job?.state === "queued" || job?.state === "running";
  const progressPath = id => "jobs/" + id + "/progress/";

  async function checkActive() {
    const data = await api("jobs/?section=active");
    if (!data.available) throw new Error("Очередь недоступна");
    return data.item;
  }

  useEffect(() => {
    if (active) return;
    let alive = true;
    async function refresh() {
      try {
        const item = await checkActive();
        if (!alive) return;
        setQueueError("");
        if (item) { setOffline(false); setJob(item); }
      } catch {
        if (alive) setQueueError(ru ? "Нет связи с очередью. Проверьте запуск serve.py и Redis." : "Queue unavailable. Check serve.py and Redis.");
      }
    }
    refresh();
    const timer = setInterval(refresh, 10000);
    return () => { alive = false; clearInterval(timer); };
  }, [active, ru]);

  useEffect(() => {
    if (!section) return;
    let alive = true;
    const timer = setInterval(async () => {
      try {
        const data = await api("jobs/?section=" + section);
        if (alive) setItems(data.items);
      } catch { /* The active job has a separate connection indicator. */ }
    }, 4000);
    return () => { alive = false; clearInterval(timer); };
  }, [section]);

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
          show(result);
        }
        setJob(next);
        if (next.state !== "running" && next.state !== "queued") return;
      } catch (error) {
        if (!alive) return;
        if (error.status === 404) return setJob(null);
        setOffline(true);
      }
      timer = setTimeout(poll, 1200);
    }
    poll();
    return () => { alive = false; clearTimeout(timer); };
  }, [job?.id, active, yaml, section]);

  function generate() {
    if (fresh || active || !yaml.trim()) return;
    run(async () => {
      const current = await checkActive();
      if (current) return setJob(current);
      let next;
      try {
        next = await api("jobs/", {yaml, background: true});
      } catch (error) {
        if (error.item) return setJob(error.item);
        throw error;
      }
      if (next.generated) return show(next);
      submitted.current = yaml;
      setOffline(false);
      setJob(next);
    });
  }
  function cancel() {
    run(async () => setJob(await api(progressPath(job.id), {cancel: true})));
  }
  const percent = job?.total ? Math.min(job.generated ? 100 : 99, Math.floor(100 * job.done / job.total)) : 0;
  const status = offline && active ? (ru ? "Восстанавливаем связь…" : "Reconnecting…")
    : active && job.available === false ? (ru ? "Обработчик остановлен" : "Worker stopped")
    : job?.state === "queued" ? (ru ? "В очереди · впереди заданий: " : "Queued · earlier waiting jobs: ") + job.ahead
    : job?.state === "cancelled" ? (ru ? "Отменено" : "Cancelled")
    : job?.state === "failed" ? job.error
    : job?.generated ? (ru ? "Готово" : "Complete")
    : job?.done === job?.total ? (ru ? "Завершение обработки" : "Finishing")
    : (ru ? "В работе" : "Running");
  function toggle(item, key) {
    run(async () => {
      await api("jobs/" + item.id + "/", {[key]: !item[key]}, "PATCH");
      setItems((await api("jobs/?section=" + section)).items);
    });
  }
  function exportRows(format) {
    if (fresh) window.location.assign("/api/jobs/" + record.id + "/export/?format=" + format);
  }
  return (
    <main className="results-screen">
      <button
        className="back-home-button"
        type="button"
        aria-label={t.backHome}
        title={t.backHome}
        disabled={busy} onClick={onBackHome}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M19 12H5M12 19l-7-7 7-7"></path>
        </svg>
      </button>
      <HeaderBrand language={language} onLanguageChange={onLanguageChange} t={t} />
      <section className="results-stage" aria-label={t.resultsTitle}>
        <article className="yaml-panel">
          <div className="yaml-panel-header">
            <h1>{t.yamlTitle}</h1>
            <button type="button" className="save-schema-button" disabled={busy || !yaml.trim()} onClick={saveSchema}>
              {saveStatus === "saved" ? t.savedButton : t.saveSchema}
            </button>
            <span className="save-status" role="status">
              {saveStatus === "saved" ? t.saved : saveStatus === "saveError" ? t.saveError : ""}
            </span>
          </div>
          <div className="editor-actions">
            <button type="button" disabled={busy} onClick={() => setImporting(true)}>{t.importTitle}</button>
            <button type="button" disabled={busy} onClick={() => fileRef.current.click()}>+ YAML</button>
            <input hidden ref={fileRef} type="file" accept=".yaml,.yml"
              onChange={e => { loadFile(e.target.files[0]); e.target.value = ""; }} />
            <select aria-label={t.history} disabled={busy} value={section || ""}
              onChange={e => browse(e.target.value)}>
              <option value="">{t.overview}</option>
              {["history", "bookmarks", "archive"].map(key => <option key={key} value={key}>{t[key]}</option>)}
            </select>
          </div>
          {importing && <SchemaImportModal t={t} onClose={() => setImporting(false)}
            onAnalyze={next => { show(next); setImporting(false); }} />}
          <textarea
            onDragOver={e => e.preventDefault()}
            onDrop={e => { if (e.dataTransfer.files.length) { e.preventDefault(); loadFile(e.dataTransfer.files[0]); } }}
            className="yaml-editor"
            aria-label={t.yamlLabel}
            value={yaml}
            readOnly={busy}
            onChange={(event) => { setYaml(event.target.value); setSaveStatus(""); setSection(null); }}
          />
        </article>

        <article className="data-panel">
          <div className="data-panel-header" role="tablist" aria-label={t.resultsTabs}>
            <button
              type="button"
              role="tab"
              aria-selected={true}
              className="result-tab is-active"
              onClick={generate} disabled={!!queueError || active || busy || !!section || fresh || !yaml.trim()}
            >
              {busy ? (ru ? "Обработка…" : "Working…") : active && !section ? (ru ? "Выполняется задание" : "Job in progress") : section ? t[section] : fresh ? t.generatedTab : (ru ? "Сгенерировать набор" : "Generate dataset")}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={false}
              className="result-tab"
              disabled
            >
              {t.validationTab}
            </button>
          </div>
          <div className="data-panel-content">
            {queueError && !active && <div className="job-progress" role="alert">{queueError}</div>}
            {job && <div className="job-progress">
              <strong className="job-title">{job.title}</strong>
              <div role="status">{status} · {job.done} / {job.total} {ru ? "строк" : "rows"} · {percent}%</div>
              {active ? <button disabled={busy} onClick={cancel}>{ru ? "Отменить" : "Cancel"}</button>
                : <button aria-label={t.close} onClick={() => setJob(null)}>×</button>}
              {active && <div className="job-info">
                {ru ? "Прошло " : "Elapsed "}{Math.floor(job.elapsed / 60)}:{String(job.elapsed % 60).padStart(2, "0")}
                {job.phase && " · " + job.phase + (ru ? " · ждём ответ модели" : " · waiting for model")}
                {job.state === "queued" && (ru ? " · ожидаем запуска" : " · waiting for worker")}
              </div>}
              <progress max="100" value={percent} aria-label={status} />
              {active && (section || submitted.current !== yaml) &&
                <button disabled={busy} onClick={() => run(async () => show(await api("jobs/" + job.id + "/")))}>
                  {ru ? "Вернуться к заданию" : "Resume job"}
                </button>}
              {job.generated && (!fresh || record.id !== job.id) &&
                <button onClick={() => run(async () => show(await api("jobs/" + job.id + "/")))}>
                  {ru ? "Открыть результат" : "Open result"}
                </button>}
            </div>}
            <ResultTable record={fresh ? record : null} t={t} section={section} items={items.map(item => item.id === job?.id ? {...item, state: job.state, done: job.done, total: job.total} : item)}
                         language={language} onToggle={toggle}
                         onSelect={item => run(async () => show(await api("jobs/" + item.id + "/")))} />
            <div className="download-bar">
              <span>{t.download}</span>
              {["csv", "json", "sql"].map((format) => (
                <button
                  type="button"
                  className="export-button"
                  key={format}
                  disabled={!fresh || busy} onClick={() => exportRows(format)}
                >
                  <svg viewBox="0 0 16 16" aria-hidden="true">
                    <path d="M8 2.5v7"></path>
                    <path d="m5.5 7 2.5 2.5L10.5 7"></path>
                    <path d="M3 10.5v3h10v-3"></path>
                  </svg>
                  .{format}
                </button>
              ))}
            </div>
          </div>
        </article>
      </section>
    </main>
  );
}

function App() {
  const promptRef = useRef(null);
  const [language, setLanguage] = useState("ru");
  const [result, setResult] = useState(null);
  const [last, setLast] = useState(null);
  const [showPostgresModal, setShowPostgresModal] = useState(false);
  const [showWorkspace, setShowWorkspace] = useState(false);
  const [authMode, setAuthMode] = useState(null);
  const [user, setUser] = useState(null);
  const [busy, setBusy] = useState(false);
  const t = translations[language];

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  // The landing page uses auto height. The existing workspace panels need a definite parent height.
  useEffect(() => {
    document.getElementById("root").style.height = showWorkspace ? "100vh" : "";
  }, [showWorkspace]);

  function leave() {
    setUser(null);
    setResult(null);
    setLast(null);
    setShowWorkspace(false);
    setShowPostgresModal(false);
    setBusy(false);
  }
  useEffect(() => {
    let active = true;
    initialSession ??= api("auth/me/");
    initialSession.then(data => { if (active) setUser(data.user); }).catch(() => { initialSession = null; });
    const expired = () => { leave(); setAuthMode("signIn"); };
    window.addEventListener("session-expired", expired);
    return () => { active = false; window.removeEventListener("session-expired", expired); };
  }, []);

  async function work(fn) {
    if (busy) return;
    setBusy(true);
    try { await fn(); } catch (error) { window.alert(error.message); }
    finally { setBusy(false); }
  }
  function open(record) {
    setShowPostgresModal(false);
    setResult(record);
    if (!record.section) setLast(record);
  }
  function navigate(section) {
    if (section === "overview") {
      if (last) open(last);
      else promptRef.current?.focus();
    } else {
      work(async () => open({section, items: (await api("jobs/?section=" + section)).items}));
    }
  }
  function attach(file) {
    if (!file) return;
    work(async () => {
      if (file.size > 262144) throw new Error("YAML ≤ 256 KB");
      const yaml = await file.text();
      open({yaml});
    });
  }
  function selectFile() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".yaml,.yml";
    input.onchange = () => attach(input.files[0]);
    input.click();
  }
  function send() {
    const text = promptRef.current.innerText.trim();
    if (!text) { promptRef.current.focus(); return; }
    work(async () => {
      const yamlInput = /^(?:version|tables)\s*:/m.test(text) || text.startsWith("{");
      if (yamlInput) open(await api("jobs/", {yaml: text}));
      else open(await api("schemas/from-text/", {text}));
    });
  }

  if (result || (showWorkspace && !CHAT_ENABLED)) {
    return (
      <ResultsScreen
        initial={result || {}} onRecord={setLast}
        language={language}
        onLanguageChange={setLanguage}
        onBackHome={() => { setResult(null); if (!CHAT_ENABLED) setShowWorkspace(false); }}
      />
    );
  }

  if (!showWorkspace) {
    return (
      <>
        <LandingPage
          language={language}
          onLanguageChange={setLanguage}
          onOpenAuth={setAuthMode}
          user={user}
          onExit={() => work(async () => { await api("auth/logout/", {}); leave(); })}
          onOpenGenerator={() => user ? setShowWorkspace(true) : setAuthMode("signIn")}
          t={t}
        />
        {authMode && (
          <RegistrationDialog
            initialMode={authMode}
            onSuccess={account => { setUser(account); setAuthMode(null); setShowWorkspace(true); }}
            onClose={() => setAuthMode(null)}
            t={t}
          />
        )}
      </>
    );
  }

  return (
    <div className="app">
      <Sidebar t={t} navigate={navigate} />
      <main className="main">
        <button className="workspace-home-link" type="button" disabled={busy} onClick={() => setShowWorkspace(false)}>
          ← {t.home}
        </button>
        <HeaderBrand language={language} onLanguageChange={setLanguage} t={t} />
        <section className="workspace" aria-labelledby="workspace-title">
          <h1 id="workspace-title">{t.headline}</h1>
          <div className="prompt-card">
            <div
              ref={promptRef}
              className="prompt-input"
              contentEditable={busy ? false : "plaintext-only"}
              onDragOver={e => e.preventDefault()}
              onDrop={e => { e.preventDefault(); attach(e.dataTransfer.files[0]); }}
              suppressContentEditableWarning
              role="textbox"
              aria-label={t.promptLabel}
              data-placeholder={t.promptPlaceholder}
            />
            <div className="prompt-actions">
              <button
                className="import-button"
                type="button"
                disabled={busy} onClick={() => setShowPostgresModal(true)}
              >
                {t.importButton}
              </button>
              <div className="prompt-actions-right">
                <button
                  className="attach-button"
                  type="button"
                  aria-label={t.attachFile}
                  disabled={busy} onClick={selectFile}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M8.5 12.7l6.8-6.8a3.4 3.4 0 014.8 4.8l-8.4 8.4a5 5 0 01-7.1-7.1l8.2-8.2"></path>
                  </svg>
                  {t.attachFile}
                </button>
                <button
                  className="send-button"
                  type="button"
                  disabled={busy} onClick={send}
                >
                  {busy ? "…" : t.send}
                </button>
              </div>
            </div>
          </div>
        </section>
        {showPostgresModal && (
          <SchemaImportModal
            onClose={() => setShowPostgresModal(false)}
            t={t}
            onAnalyze={open}
          />
        )}
      </main>
    </div>
  );
}

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
