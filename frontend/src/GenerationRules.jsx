import React, { useState } from "react";

export default function GenerationRules({field, fieldConfig, selectedTable, selectedField, updateColumn, ru}) {
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const limits = fieldConfig.constraints || {};
  const numeric = ["integer", "decimal"].includes(fieldConfig.type);
  const controls = [
    ...(numeric ? [["min", "Минимум", "Minimum"], ["max", "Максимум", "Maximum"]] : []),
    ...(fieldConfig.type === "decimal" ? [["decimal_places", "Знаков после запятой", "Decimal places"]] : []),
    ...(fieldConfig.type === "string" ? [["min_length", "Мин. длина", "Min length"], ["max_length", "Макс. длина", "Max length"]] : []),
  ];
  function setLimit(key, value) {
    updateColumn(column => {
      const rules = {...column.constraints};
      if (value === "") delete rules[key];
      else rules[key] = Number(value);
      if (Object.keys(rules).length) column.constraints = rules;
      else delete column.constraints;
    });
  }

  const values = Array.isArray(limits.allowed_values) ? limits.allowed_values : [];
  function setValues(next) {
    updateColumn(column => {
      const rules = {...column.constraints};
      if (next.length) rules.allowed_values = next;
      else delete rules.allowed_values;
      if (Object.keys(rules).length) column.constraints = rules;
      else delete column.constraints;
    });
  }
  function addValue() {
    const text = draft.trim();
    if (!text) return;
    let value = numeric ? Number(text) : text;
    if (fieldConfig.type === "boolean" && /^(true|false)$/i.test(text)) value = text.toLowerCase() === "true";
    if ((numeric && !Number.isFinite(value)) ||
        (fieldConfig.type === "integer" && !Number.isSafeInteger(value)) ||
        (fieldConfig.type === "boolean" && typeof value !== "boolean")) {
      setError(ru ? "Проверьте тип значения" : "Check the value type");
      return;
    }
    if (!values.includes(value)) setValues([...values, value]);
    setDraft("");
    setError("");
  }
  return (
    <div className="field-constraints">
      {!field ? <p>{ru ? "Выберите поле" : "Select a field"}</p> : <>
        <strong>{selectedTable}.{selectedField}</strong>
        <small>{fieldConfig.type} · constraints</small>
        {controls.map(([key, title, english]) => (
          <label key={key}>{ru ? title : english}
            <input type="number" step={fieldConfig.type === "decimal" && key !== "decimal_places" ? "any" : "1"}
              min={key.includes("_") ? 0 : undefined} value={limits[key] ?? ""}
              placeholder={ru ? "Без ограничения" : "No limit"}
              onChange={event => setLimit(key, event.target.value)}/>
          </label>
        ))}
        {!controls.length && <p>{ru ? "Для этого типа границы не задаются." : "This type has no numeric bounds."}</p>}
        <label>{ru ? "Допустимые значения" : "Allowed values"}
            <input value={draft} placeholder={ru ? "Введите значение" : "Enter value"}
              onChange={e => setDraft(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); addValue(); } }}/>
          </label>
          <button type="button" disabled={!draft.trim()} onClick={addValue}>{ru ? "+ Добавить" : "+ Add"}</button>
          {error && <small role="alert">{error}</small>}
          {values.map((value, i) => <button key={i} type="button"
            onClick={() => setValues(values.filter((_, n) => n !== i))}>{String(value)} ×</button>)}
        {!!Object.keys(limits).length && <button type="button" onClick={() => updateColumn(column => { delete column.constraints; })}>{ru ? "Сбросить ограничения" : "Clear constraints"}</button>}
      </>}
    </div>
  );
}
