import React, { useEffect, useMemo, useState } from "react";
import { parseDocument } from "yaml";

export default function GenerationRules({ text, language, apply, busy }) {
  const ru = language === "ru";
  const schema = useMemo(() => {
    try {
      const doc = parseDocument(text);
      if (!doc.errors.length) return doc.toJS({maxAliasCount: 20});
    } catch {}
    return null;
  }, [text]);
  const tables = schema?.tables ?? {};
  const rules = {};
  for (const [table, spec] of Object.entries(tables)) {
    for (const [field, column] of Object.entries(spec?.columns ?? {})) {
      const {min, max} = column?.constraints ?? {};
      if (min != null || max != null) rules[JSON.stringify([table, field])] = {table, field, min, max};
    }
  }
  const tableNames = Object.keys(tables);
  const [tableName, setTableName] = useState(tableNames[0] || "");
  const [fieldName, setFieldName] = useState("");
  const [minimum, setMinimum] = useState("");
  const [maximum, setMaximum] = useState("");
  const [validationError, setValidationError] = useState("");
  const [editingKey, setEditingKey] = useState("");

  useEffect(() => {
    if (!tableNames.includes(tableName)) setTableName(tableNames[0] || "");
  }, [tableNames.join("|"), tableName]);

  useEffect(() => {
    setEditingKey("");
    setMinimum("");
    setMaximum("");
    setValidationError("");
  }, [text]);

  const fields = useMemo(() => {
    const table = tables[tableName];
    if (!table?.columns || typeof table.columns !== "object" || Array.isArray(table.columns)) return [];
    return Object.entries(table.columns).flatMap(([name, config]) => {
      const type = typeof config === "object" && config ? config.type : config;
      return ["integer", "decimal"].includes(type) ? [name] : [];
    });
  }, [tables, tableName]);

  useEffect(() => {
    if (!fields.includes(fieldName)) setFieldName(fields[0] || "");
  }, [fields.join("|"), fieldName]);

  function addRule(event) {
    event.preventDefault();
    if (!tableName || !fieldName) return;
    if (minimum !== "" && maximum !== "" && Number(minimum) > Number(maximum)) {
      setValidationError(ru ? "Минимум не может быть больше максимума." : "Minimum cannot be greater than maximum.");
      return;
    }
    setValidationError("");
    if (!fields.includes(fieldName) || (editingKey && editingKey !== JSON.stringify([tableName, fieldName]))) return;
    updateRule(tableName, fieldName, minimum, maximum);
  }

  function updateRule(table, field, min, max) {
    try {
      const doc = parseDocument(text);
      const path = ["tables", table, "columns", field, "constraints"];
      for (const [key, value] of Object.entries({min, max})) {
        if (value !== "") doc.setIn([...path, key], Number(value));
        else if (doc.hasIn([...path, key])) doc.deleteIn([...path, key]);
      }
      if (doc.getIn(path)?.items?.length === 0) doc.deleteIn(path);
      apply(doc.toString());
    } catch (error) {
      setValidationError(error.message);
      return;
    }
    setEditingKey("");
    setMinimum("");
    setMaximum("");
  }

  function editRule(key, rule) {
    setEditingKey(key);
    setTableName(rule.table);
    setFieldName(rule.field);
    setMinimum(rule.min ?? "");
    setMaximum(rule.max ?? "");
  }

  return (
    <fieldset disabled={busy} className="generation-rules" aria-labelledby="generation-rules-title">
      <div className="generation-rules-heading">
        <div>
          <h2 id="generation-rules-title">{ru ? "Правила генерации" : "Generation rules"}</h2>
          <p>{ru ? "Границы записываются в YAML в разделе constraints." : "Bounds are written to YAML under constraints."}</p>
        </div>
      </div>
      <form className="generation-rules-form" onSubmit={addRule}>
        <label>{ru ? "Таблица" : "Table"}
          <select value={tableName} disabled={!!editingKey} onChange={event => setTableName(event.target.value)}>
            {!tableNames.length && <option value="">{ru ? "Нет таблиц" : "No tables"}</option>}
            {tableNames.map(name => <option value={name} key={name}>{name}</option>)}
          </select>
        </label>
        <label>{ru ? "Числовое поле" : "Numeric field"}
          <select value={fieldName} disabled={!!editingKey} onChange={event => setFieldName(event.target.value)}>
            {!fields.length && <option value="">{ru ? "Нет числовых полей" : "No numeric fields"}</option>}
            {fields.map(name => <option value={name} key={name}>{name}</option>)}
          </select>
        </label>
        <label>{ru ? "Минимум" : "Minimum"}<input type="number" step={tables[tableName]?.columns?.[fieldName]?.type === "decimal" ? "any" : "1"} value={minimum} onChange={event => setMinimum(event.target.value)} /></label>
        <label>{ru ? "Максимум" : "Maximum"}<input type="number" step={tables[tableName]?.columns?.[fieldName]?.type === "decimal" ? "any" : "1"} value={maximum} onChange={event => setMaximum(event.target.value)} /></label>
        <button type="submit" disabled={!tableName || !fieldName}>{editingKey ? (ru ? "Обновить правило" : "Update rule") : (ru ? "Сохранить правило" : "Save rule")}</button>
        {editingKey && <button type="button" onClick={() => { setEditingKey(""); setMinimum(""); setMaximum(""); }}>{ru ? "Отмена" : "Cancel"}</button>}
      </form>
      {validationError && <p className="generation-rules-error" role="alert">{validationError}</p>}
      <div className="generation-rules-list">
        {!Object.keys(rules).length && <p>{ru ? "Правила ещё не настроены." : "No rules configured."}</p>}
        {Object.entries(rules).map(([key, rule]) => (
          <div className="generation-rule" key={key}>
            <strong>{rule.table}.{rule.field}</strong>
            <span>min: {rule.min ?? "—"} · max: {rule.max ?? "—"}</span>
            <button type="button" onClick={() => editRule(key, rule)}>{ru ? "Изменить" : "Edit"}</button>
            <button type="button" onClick={() => updateRule(rule.table, rule.field, "", "")}>{ru ? "Удалить" : "Delete"}</button>
          </div>
        ))}
      </div>
    </fieldset>
  );
}
