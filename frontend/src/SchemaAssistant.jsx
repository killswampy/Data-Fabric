import React, {useEffect, useRef, useState} from "react";

const labels = {
  add_table: ["Добавить таблицу", "Add table"], remove_table: ["Удалить таблицу", "Remove table"],
  rename_table: ["Переименовать таблицу", "Rename table"], set_rows: ["Изменить число строк", "Change rows"],
  add_column: ["Добавить поле", "Add field"], remove_column: ["Удалить поле", "Remove field"],
  update_column: ["Изменить поле", "Update field"], rename_column: ["Переименовать поле", "Rename field"]
};

function Spark() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M10 3Q11 12 20 13Q11 14 10 23Q9 14 0 13Q9 12 10 3M19 0Q19.5 4.5 24 5Q19.5 5.5 19 10Q18.5 5.5 14 5Q18.5 4.5 19 0"/>
  </svg>;
}

export default function SchemaAssistant({ru, text, onChange, busy, addTable, empty, api, limits}) {
  const [prompt, setPrompt] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState("");
  const [proposal, setProposal] = useState(null);
  const active = useRef(false);
  const modal = useRef(null);
  const t = (a,b) => ru ? a : b;
  const title = t("Помощь нейросети", "AI assistant");
  useEffect(() => {
    if (proposal && !modal.current.open) modal.current.showModal();
  }, [proposal]);
  useEffect(() => {
    active.current = true;
    setError("");
    return () => { active.current = false; };
  }, []);
  async function submit(e) {
    e.preventDefault();
    if (busy || waiting || !prompt.trim()) return;
    setError("");
    setWaiting(true);
    try {
      const result = await api("schemas/assist/", {text: prompt.trim(), yaml: empty ? "" : text});
      if (!active.current) return;
      if (empty) onChange(result.yaml);
      else setProposal({...result, before: text});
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
        <h2>{t("Какую базу данных создадим?", "What database should we build?")}</h2>
        <p>{t("Опишите задачу, и нейросеть создаст таблицы, поля и связи между ними.", "Describe your idea to get tables, fields and relationships.")}</p></>}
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
          <button type="submit" className="ai-go" disabled={busy || waiting || !prompt.trim() || (limits && prompt.length > limits.prompt)} aria-label={action} title={action}>
            {waiting ? t("Думаю…","Working…") : <>{empty && action}<svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10 17V3M4 9l6-6 6 6"/></svg></>}
          </button>
        </div>
      </form>
      {error && <div className="ai-error" role="alert">{error}</div>}
      {empty && <>
        <button type="button" className="ai-manual" disabled={busy || waiting} onClick={addTable}><svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><rect x="2" y="3" width="16" height="14" rx="2"/><path d="M2 8h16M8 8v9"/></svg>{t("Создать таблицу вручную", "Create a table manually")}</button>
      </>}
    </div>
    {proposal && <dialog ref={modal} className="ai-preview" onCancel={() => setProposal(null)} aria-labelledby="ai-preview-title">
      <h2 id="ai-preview-title">{t("Предложенные изменения","Suggested changes")}</h2>
      <ul>{proposal.changes.map((op,i) => <li key={i} className={op.action.startsWith("remove") ? "ai-error" : ""}>
        {labels[op.action][ru ? 0 : 1]} <b>{op.table}{op.column && "." + op.column}{op.name && " → " + op.name}</b>
      </li>)}</ul>
      <pre>{proposal.yaml}</pre>
      {text !== proposal.before && <p role="alert">{t("Схема изменилась. Повторите запрос.", "Schema changed. Please retry.")}</p>}
      <div className="ai-footer">
        <button type="button" className="ai-text" onClick={() => setProposal(null)}>{t("Отклонить", "Discard")}</button>
        <button type="button" className="ai-go" disabled={busy || text !== proposal.before} onClick={() => {
          onChange(proposal.yaml); setProposal(null); setPrompt("");
        }}>{t("Применить","Apply")}</button>
      </div>
    </dialog>}
  </div>;
}
