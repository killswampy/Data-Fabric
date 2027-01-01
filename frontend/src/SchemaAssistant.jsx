import {Ball} from "./ThinkingOrbs";
import Picker from "./Picker";
import {openDialog} from "./openDialog";
import React, {useEffect, useRef, useState} from "react";
import {motion, stagger, useReducedMotion} from "motion/react";

const WelcomeTitle = React.memo(function WelcomeTitle({children}) {
  const reduced = useReducedMotion();
  if (reduced) return <h2>{children}</h2>;
  return <motion.h2 key={children} aria-label={children} initial="hidden" animate="shown"
    variants={{shown:{transition:{delayChildren:stagger(.009)}}}}>
    {children.split(" ").map((word,i) => <React.Fragment key={i}>
      {i > 0 && " "}
      <span aria-hidden="true" style={{whiteSpace:"nowrap"}}>
        {Array.from(word, (letter, index) =>
          <motion.span key={index} style={{display:"inline-block"}}
            variants={{hidden:{opacity:0,y:"0.16em"},shown:{opacity:1,y:"0em"}}}
            transition={{duration:.19,ease:"easeOut"}}>
            {letter}
          </motion.span>
        )}
      </span>
    </React.Fragment>)}
  </motion.h2>;
});

const labels = {
  add_table: ["Добавить таблицу", "Add table"], remove_table: ["Удалить таблицу", "Remove table"],
  rename_table: ["Переименовать таблицу", "Rename table"], set_rows: ["Изменить число строк", "Change rows"],
  add_column: ["Добавить поле", "Add field"], remove_column: ["Удалить поле", "Remove field"],
  update_column: ["Изменить поле", "Update field"], rename_column: ["Переименовать поле", "Rename field"]
};

function ChangeValue({value, ru}) {
  let column;
  try { column=JSON.parse(value); } catch { return value; }
  if(!column?.type || typeof column.type!=="string") return value;
  const {type,constraints,...other}=column;
  const {allowed_values:choices,...rules}=constraints || {};
  const rest=Object.entries({...other,...rules});
  return <>{type}{Array.isArray(choices) && (ru?" · варианты: ":" · choices: ")+choices.join(", ")}
    {rest.map(([name,v])=><span key={name}> · {name} = {JSON.stringify(v)}</span>)}</>;
}

function Spark() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M10 3Q11 12 20 13Q11 14 10 23Q9 14 0 13Q9 12 10 3M19 0Q19.5 4.5 24 5Q19.5 5.5 19 10Q18.5 5.5 14 5Q18.5 4.5 19 0"/>
  </svg>;
}

export default function SchemaAssistant({waiting, setWaiting, ru, text, onChange, busy, addTable, empty, api, limits, onFile, onImport, notify}) {
  const [prompt, setPrompt] = useState("");
  const [error, setError] = useState("");
  const [proposal, setProposal] = useState(null);
  const [picked, pick] = useState([]);
  const [preview, update] = useState(null);
  const upload = useRef(null);
  const active = useRef(false);
  const modal = useRef(null);
  const t = (a,b) => ru ? a : b;
  const title = t("Помощь нейросети", "AI assistant");
  useEffect(() => {
    if (proposal && !modal.current.open) {
      openDialog(modal.current);
    }
  }, [proposal]);
  useEffect(() => {
    active.current = true;
    setError("");
    return () => { active.current = false; };
  }, []);
  useEffect(()=>{
    if (!proposal) return;
    if (picked.every(Boolean)) { update(proposal); return; }
    if (!picked.some(Boolean)) { update(null); return; }
    let current=true;
    const timer=setTimeout(()=>{
      api("schemas/select/", {yaml:proposal.before, operations:proposal.operations.filter((_,i)=>picked[i])})
        .then(value=>{if(current)update(value);})
        .catch(e=>{if(current)update({error:e.message});});
    },250);
    return ()=>{current=false;clearTimeout(timer);};
  },[picked, proposal]);
  async function submit(e) {
    e.preventDefault();
    if (busy || waiting || !prompt.trim()) return;
    setError("");
    setWaiting(true);
    try {
      const result = await api("schemas/assist/", {text: prompt.trim(), yaml: empty ? "" : text});
      if (!active.current) return;
      if (empty) {
        onChange(result.yaml, result.title);
        notify(t("Создана схема · токенов: ","Schema created · tokens: ")+result.tokens);
      } else {
        pick(result.changes.map(()=>true)); update(result); setProposal({...result, before:text});
      }
    } catch (problem) {
      setError(problem.message);
    } finally { setWaiting(false); }
  }
  const placeholder = empty
    ? t("Например, магазин электроники с товарами, клиентами и заказами…", "For example, an electronics store with products, customers and orders…")
    : t("Что изменить в текущей схеме?", "What would you like to change?");
  const action = empty ? t("Создать схему", "Create schema") : t("Предложить изменения", "Suggest edits");
  return <div className={empty ? "ai-stage" : "ai-strip"}>
    <div className="ai-content">
      {empty && <><div className="ai-label"><Spark/>{title}</div>
        <WelcomeTitle>{t("Какую базу данных создадим?", "What database should we build?")}</WelcomeTitle>
        <p>{t("Опишите задачу и нужные поля. Сначала вы получите схему. Поиск в интернете можно включить перед генерацией данных.", "Describe the task and fields. Review the schema first, then enable web search before generating data.")}</p></>}
      <form className="ai-input" onSubmit={submit} aria-busy={waiting}>
        {!empty && <span className="ai-label"><Spark/>{title}</span>}
        <textarea rows={empty ? 3 : 1} aria-label={placeholder} placeholder={placeholder}
          maxLength={limits?.prompt} value={prompt} disabled={waiting || busy}
          onChange={e => {setPrompt(e.target.value); setError("");}}
          onKeyDown={e => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault(); e.currentTarget.form.requestSubmit();
            }
          }}/>
        <div className="ai-footer">
          {empty && <small>{limits && prompt.length + " / " + limits.prompt}</small>}
          <button type="submit" className="ai-go" aria-busy={waiting} disabled={busy || waiting || !prompt.trim() || (limits && prompt.length > limits.prompt)} aria-label={action} title={action}>
            {empty && action}<span className="ai-send-icon">{waiting ? <Ball size={24}/> : <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10 17V3M4 9l6-6 6 6"/></svg>}</span>
          </button>
        </div>
      </form>
      <small className="df-hint" role="status">{waiting
        ? <motion.span initial={{opacity:0}} animate={{opacity:1}} transition={{duration:.16}}>{t("Думаю…","Thinking…")}</motion.span>
        : <>Enter ↵ · Shift + Enter {t("для новой строки","for newline")}</>}</small>
      {error && <div className="ai-error" role="alert">{error} <button className="ai-text" onClick={submit} disabled={busy||waiting}>{t("Повторить","Retry")}</button></div>}
      {empty && <>
        <div className="df-start">
        <button type="button" className="ai-manual" disabled={busy || waiting} onClick={addTable}><svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><rect x="2" y="3" width="16" height="14" rx="2"/><path d="M2 8h16M8 8v9"/></svg>{t("Создать схему вручную", "Create a schema manually")}</button>
        <input hidden ref={upload} type="file" accept=".yaml,.yml" onChange={e=>{onFile(e.target.files[0]);e.target.value="";}}/>
        <Picker className="df-import" aria-label={t("Импорт","Import")} disabled={busy||waiting} value="" onChange={e=>e.target.value==="yaml"?upload.current.click():onImport()}>
          <option value="" disabled>{t("Импорт схемы","Import schema")}</option>
          <option value="yaml">YAML</option><option value="db">PostgreSQL / SQLite</option>
        </Picker></div>
      </>}
    </div>
    {proposal && <dialog ref={modal} className="ai-preview" onCancel={() => setProposal(null)} aria-labelledby="ai-preview-title">
      <h2 id="ai-preview-title">{t("Предложенные изменения","Suggested changes")}</h2>
      <p>{t("Выбрано","Selected")} {picked.filter(Boolean).length} / {picked.length} · {t("Токены","Tokens")} {proposal.tokens}</p>
      {proposal.changes.map((op,i) => <label key={i} className={"df-change "+op.action.split("_")[0]}>
        <input type="checkbox" checked={!!picked[i]} onChange={()=>{update(null);pick(picked.map((v,k)=>i===k?!v:v));}}/>
        <span>{labels[op.action][ru ? 0 : 1]} <b>{op.table}{op.column && "." + op.column}{op.name && " → " + op.name}</b>
          {op.before && <del>− <ChangeValue value={op.before} ru={ru}/></del>}
          {op.after && <ins>＋ <ChangeValue value={op.after} ru={ru}/></ins>}
        </span>
      </label>)}
      {proposal.changes.some((op,i)=>picked[i] && op.action.startsWith("remove")) &&
        <p className="ai-error">{t("Внимание! Выбраны удаления.","Warning! Selection includes deletions.")}</p>}
      {preview?.error && <p className="ai-error" role="alert">{preview.error}</p>}
      {preview?.yaml && <details><summary>{t("Показать YAML","Show YAML")}</summary><pre>{preview.yaml}</pre></details>}
      {text !== proposal.before && <p role="alert">{t("Схема изменилась. Повторите запрос.", "Schema changed. Please retry.")}</p>}
      <div className="ai-footer">
        <button type="button" className="ai-text" onClick={() => setProposal(null)}>{t("Отклонить", "Discard")}</button>
        <button type="button" className="ai-go" disabled={busy || !preview?.yaml || text !== proposal.before} onClick={() => {
          onChange(preview.yaml); setProposal(null); setPrompt("");
        }}>{t("Применить","Apply")}</button>
      </div>
    </dialog>}
  </div>;
}
