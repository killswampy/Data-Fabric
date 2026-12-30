import React, { useEffect, useMemo, useRef, useState } from "react";
import GenerationRules from "./GenerationRules";
import { parse, stringify } from "yaml";

const TYPES = ["string", "integer", "decimal", "boolean", "date", "datetime"];

function isObject(value) {
  return value && typeof value === "object" && !Array.isArray(value);
}

function incoming(tables, table, column) {
  return Object.values(tables).flatMap(t => Object.values(t.columns))
    .map(c => c.references)
    .filter(ref => ref?.table === table && (column === undefined || ref.column === column));
}

function targets(tables, source, field) {
  const blocked = new Set([source]);
  // Any table depending on the source would close a cycle.
  for (const name of blocked) {
    for (const [key, table] of Object.entries(tables)) {
      if (Object.values(table.columns).some(c => c.references?.table === name)) blocked.add(key);
    }
  }
  const needsDistinct = (field.primary_key || field.unique) && !field.nullable;
  const options = [];
  for (const [table, spec] of Object.entries(tables)) {
    if (blocked.has(table) || (needsDistinct && tables[source].rows > spec.rows)) continue;
    for (const [column, target] of Object.entries(spec.columns)) {
      if (target.type === field.type && (target.primary_key || target.unique) &&
          !target.nullable && !target.errors?.percent) options.push({table, column});
    }
  }
  return options;
}

function uniqueName(base, names) {
  if (!names.includes(base)) return base;
  let index = 2;
  while (names.includes(`${base}_${index}`)) index++;
  return `${base}_${index}`;
}

function FieldActions({name, ru, select, rename, copy, remove}) {
  const [open, setOpen] = useState(false);
  const container = useRef(null);
  const trigger = useRef(null);
  useEffect(() => {
    if (!open) return;
    function dismiss(event) {
      if (!container.current?.contains(event.target)) setOpen(false);
    }
    function escape(event) {
      if (event.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  function run(action) {
    setOpen(false);
    action();
  }

  return (
    <div ref={container} className="field-actions">
      <button type="button" ref={trigger} className="field-more" aria-expanded={open}
        aria-label={ru ? `Действия с полем ${name}` : `Actions for ${name}`}
        onClick={() => { select(); setOpen(!open); }}>•••</button>
      {open && <div className="field-menu">
        <button type="button" onClick={() => run(rename)}>{ru ? "Переименовать" : "Rename"}</button>
        <button type="button" onClick={() => run(copy)}>{ru ? "Копировать" : "Copy"}</button>
        <button type="button" className="danger" onClick={() => run(remove)}>{ru ? "Удалить" : "Delete"}</button>
      </div>}
    </div>
  );
}

export default function SchemaConstructor({ text, language, onCancel, onSave }) {
  const ru = language === "ru";
  const [document, setDocument] = useState(null);
  const [error, setError] = useState("");
  const [dirty, setDirty] = useState(false);
  const [selectedTable, setSelectedTable] = useState("");
  const fieldNameInput = useRef(null);
  const [selectedField, setSelectedField] = useState("");
  const [tableQuery, setTableQuery] = useState("");
  const [fieldQuery, setFieldQuery] = useState("");
  const [constraintsOpen, setConstraintsOpen] = useState(false);
  const [tab, setTab] = useState("fields");

  useEffect(() => {
    try {
      const parsed = text.trim() ? parse(text, {maxAliasCount: 20}) : {};
      if (!isObject(parsed)) throw new Error(ru ? "YAML должен описывать объект схемы." : "YAML must describe a schema object.");
      if (parsed.tables !== undefined && (!isObject(parsed.tables))) throw new Error(ru ? "tables должен быть объектом." : "tables must be an object.");
      const next = parsed.tables ? structuredClone(parsed) : {...structuredClone(parsed), tables: {}};
      next.tables = isObject(next.tables) ? next.tables : {};
      next.version ??= 1;
      for (const table of Object.values(next.tables)) {
        if (!isObject(table) || !isObject(table.columns) ||
            Object.values(table.columns).some(col => typeof col?.type !== "string")) {
          throw Error(ru ? "Проверьте tables и columns" : "Check tables and columns");
        }
        table.rows ??= 10;
      }
      setDocument(next);
      setError("");
      setDirty(false);
      const first = Object.keys(next.tables)[0] || "";
      setSelectedTable(first);
      setSelectedField(first ? Object.keys(next.tables[first]?.columns || {})[0] || "" : "");
    } catch (parseError) {
      setDocument(null);
      setError(parseError?.reason || parseError?.message || (ru ? "Некорректный YAML." : "Invalid YAML."));
    }
  }, [text, ru]);

  const tables = isObject(document?.tables) ? document.tables : {};
  const tableNames = Object.keys(tables);
  const table = selectedTable ? tables[selectedTable] : null;
  const columns = isObject(table?.columns) ? table.columns : {};
  const fieldNames = Object.keys(columns);
  const filteredTables = tableNames.filter(name => name.toLowerCase().includes(tableQuery.toLowerCase()));
  const filteredFields = fieldNames.filter(name => name.toLowerCase().includes(fieldQuery.toLowerCase()));
  const typeOptions = useMemo(() => {
    const unknown = selectedField && columns[selectedField]
      ? [typeof columns[selectedField] === "object" ? columns[selectedField].type : columns[selectedField]]
      : [];
    return Array.from(new Set([...TYPES, ...unknown.filter(Boolean)]));
  }, [selectedField, columns]);

  function mutate(updater) {
    setDocument(current => {
      const next = structuredClone(current);
      updater(next);
      return next;
    });
    setDirty(true);
  }

  function selectTable(name) {
    setSelectedTable(name);
    setSelectedField(Object.keys(tables[name]?.columns || {})[0] || "");
  }

  function addTable() {
    const name = uniqueName("new_table", tableNames);
    mutate(next => {
      next.tables[name] = {rows: 10, columns: {id: {type: "integer", primary_key: true}}};
    });
    setSelectedTable(name);
    setSelectedField("id");
  }

  function copyTable() {
    if (!table) return;
    const name = uniqueName(`${selectedTable}_copy`, tableNames);
    mutate(next => { next.tables[name] = structuredClone(next.tables[selectedTable]); });
    selectTable(name);
  }

  function renameTable(name) {
    const nextName = name.trim();
    if (!nextName || nextName === selectedTable || tableNames.includes(nextName)) return;
    mutate(next => {
      for (const ref of incoming(next.tables, selectedTable)) ref.table = nextName;
      const entries = Object.entries(next.tables).map(([key, value]) => [key === selectedTable ? nextName : key, value]);
      next.tables = Object.fromEntries(entries);
    });
    setSelectedTable(nextName);
  }

  function deleteTable() {
    if (incoming(tables, selectedTable).length) {
      window.alert(ru ? "Сначала удалите входящие связи." : "Remove incoming references first.");
      return;
    }
    if (!table || !window.confirm(ru ? `Удалить таблицу "${selectedTable}"?` : `Delete table "${selectedTable}"?`)) return;
    mutate(next => { delete next.tables[selectedTable]; });
    const remaining = tableNames.filter(name => name !== selectedTable);
    selectTable(remaining[0] || "");
  }

  function addField() {
    if (!selectedTable) return;
    const name = uniqueName("new_field", fieldNames);
    mutate(next => {
      const currentTable = next.tables[selectedTable];
      currentTable.columns = isObject(currentTable.columns) ? currentTable.columns : {};
      currentTable.columns[name] = {type: "string"};
    });
    setSelectedField(name);
  }

  function copyField() {
    if (!selectedField) return;
    const name = uniqueName(`${selectedField}_copy`, fieldNames);
    mutate(next => {
      const copy = structuredClone(next.tables[selectedTable].columns[selectedField]);
      delete copy.primary_key;
      next.tables[selectedTable].columns[name] = copy;
    });
    setSelectedField(name);
  }

  function renameField(name) {
    const nextName = name.trim();
    if (!nextName || nextName === selectedField || fieldNames.includes(nextName)) return;
    mutate(next => {
      for (const ref of incoming(next.tables, selectedTable, selectedField)) ref.column = nextName;
      const entries = Object.entries(next.tables[selectedTable].columns).map(([key, value]) => [key === selectedField ? nextName : key, value]);
      next.tables[selectedTable].columns = Object.fromEntries(entries);
    });
    setSelectedField(nextName);
  }

  function deleteField() {
    if (incoming(tables, selectedTable, selectedField).length) {
      window.alert(ru ? "Сначала удалите входящие связи." : "Remove incoming references first.");
      return;
    }
    if (!selectedField || !window.confirm(ru ? `Удалить поле "${selectedField}"?` : `Delete field "${selectedField}"?`)) return;
    mutate(next => { delete next.tables[selectedTable].columns[selectedField]; });
    setSelectedField(fieldNames.find(name => name !== selectedField) || "");
  }

  function updateColumn(updater) {
    mutate(next => {
      const tableColumns = next.tables[selectedTable].columns;
      const current = tableColumns[selectedField];
      if (!isObject(current)) tableColumns[selectedField] = {type: String(current || "string")};
      updater(tableColumns[selectedField]);
    });
  }

  function updateTable(updater) {
    mutate(next => updater(next.tables[selectedTable]));
  }

  function cancel() {
    if (dirty && !window.confirm(ru ? "Несохранённые изменения будут потеряны. Закрыть конструктор?" : "Unsaved changes will be lost. Close the constructor?")) return;
    onCancel();
  }

  function save() {
    try {
      for (const [name, spec] of Object.entries(tables)) {
        if (!Number.isSafeInteger(spec.rows) || spec.rows < 1) {
          window.alert(ru ? `Укажите целое число строк от 1 для таблицы «${name}».` : `Enter a positive row count for ${name}.`);
          setTab("fields");
          selectTable(name);
          return;
        }
        for (const [key, col] of Object.entries(spec.columns)) {
          const rules = col.constraints || {};
          const bad = Object.entries(rules).some(([rule, value]) => {
            if (rule === "allowed_values") return false;
            if (["min", "max"].includes(rule)) return !["integer", "decimal"].includes(col.type) ||
              !Number.isFinite(value) || (col.type === "integer" && !Number.isInteger(value));
            return !Number.isInteger(value) || value < 0 ||
              (rule === "decimal_places" ? col.type !== "decimal" : col.type !== "string");
          });
          if (bad || rules.min > rules.max || rules.min_length > rules.max_length) {
            setTab("fields");
            setSelectedTable(name);
            setSelectedField(key);
            setConstraintsOpen(true);
            window.alert((ru ? "Проверьте ограничения поля " : "Check constraints for ") + name + "." + key);
            return;
          }
          const ref = col.references;
          if (!ref) continue;
          if (col.generation || col.errors?.percent || !targets(tables, name, col)
              .some(t => t.table === ref.table && t.column === ref.column)) {
            window.alert((ru ? "Проверьте связь поля " : "Check the reference on ") + name + "." + key);
            setTab("fields");
            setSelectedTable(name);
            setSelectedField(key);
            return;
          }
        }
      }
      onSave(stringify(document, {lineWidth: 0}));
      setDirty(false);
    } catch (saveError) {
      setError(saveError?.message || (ru ? "Не удалось сохранить YAML." : "Could not save YAML."));
    }
  }

  if (!document) {
    return (
      <div className="schema-constructor-backdrop">
        <section className="schema-constructor schema-constructor-error" role="dialog" aria-modal="true" aria-label={ru ? "Конструктор схемы" : "Schema constructor"}>
          <header><h2>{ru ? "Конструктор схемы" : "Schema constructor"}</h2><button type="button" onClick={onCancel}>×</button></header>
          <div className="schema-constructor-alert" role="alert">{error}</div>
          <footer><button type="button" onClick={onCancel}>{ru ? "Вернуться к YAML" : "Back to YAML"}</button></footer>
        </section>
      </div>
    );
  }

  const field = selectedField ? columns[selectedField] : null;
  const fieldConfig = isObject(field) ? field : {type: String(field || "string")};
  const options = field ? targets(tables, selectedTable, fieldConfig) : [];
  const ref = fieldConfig.references;
  const refIndex = options.findIndex(t => t.table === ref?.table && t.column === ref?.column);
  function changeReference(event) {
    const target = options[event.target.value];
    if (target && (fieldConfig.generation || fieldConfig.errors?.percent) &&
        !window.confirm(ru ? "Заменить собственную генерацию и ошибки поля связью?" : "Replace field generation and errors with a reference?")) return;
    updateColumn(current => {
      if (!target) {
        delete current.references;
        return;
      }
      delete current.generation;
      delete current.errors;
      current.references = {...target};
    });
  }


  return (
    <div className="schema-constructor-backdrop">
      <section className="schema-constructor" role="dialog" aria-modal="true" aria-label={ru ? "Конструктор схемы" : "Schema constructor"}>
        <header className="schema-constructor-topbar">
          <div>
            <p>Data Fabric</p>
            <h2>{ru ? "Конструктор схемы" : "Schema constructor"}</h2>
          </div>
          <div className="schema-constructor-status"><span className={dirty ? "is-dirty" : ""}>{dirty ? (ru ? "Есть несохранённые изменения" : "Unsaved changes") : (ru ? "Синхронизировано" : "In sync")}</span></div>
          <div className="schema-constructor-top-actions">
            <button type="button" onClick={cancel}>{ru ? "Отмена" : "Cancel"}</button>
            <button type="button" className="primary" onClick={save}>{ru ? "Сохранить" : "Save"}</button>
          </div>
        </header>
        <div className="schema-constructor-tabs" role="tablist">
          <button type="button" className={tab === "fields" ? "active" : ""} onClick={() => setTab("fields")}>{ru ? "Редактор" : "Editor"}</button>
          <button type="button" className={tab === "yaml" ? "active" : ""} onClick={() => setTab("yaml")}>{ru ? "YAML" : "YAML"}</button>
        </div>
        {tab === "fields" ? (
          <div className="schema-constructor-layout">
            <aside className="schema-constructor-tables">
              <div className="schema-constructor-panel-title"><strong>{ru ? "Таблицы" : "Tables"}</strong><span>{tableNames.length}</span></div>
              <input className="schema-constructor-search" value={tableQuery} onChange={event => setTableQuery(event.target.value)} placeholder={ru ? "Поиск таблиц…" : "Search tables…"} />
              <button type="button" className="schema-constructor-add" onClick={addTable}>＋ {ru ? "Новая таблица" : "New table"}</button>
              <div className="schema-constructor-table-list">
                {filteredTables.map(name => (
                  <button type="button" className={name === selectedTable ? "active" : ""} key={name} onClick={() => selectTable(name)}>
                    <span>▤</span><strong>{name}</strong><small>{Object.keys(tables[name]?.columns || {}).length} {ru ? "полей" : "fields"}</small>
                  </button>
                ))}
              </div>
              {!tableNames.length && <div className="schema-constructor-empty">{ru ? "Создайте первую таблицу" : "Create your first table"}</div>}
            </aside>
            <main className="schema-constructor-work">
              {!selectedTable ? (
                <div className="schema-constructor-empty-state"><h3>{ru ? "Схема пустая" : "Schema is empty"}</h3><p>{ru ? "Создайте таблицу, чтобы начать." : "Create a table to begin."}</p><button type="button" onClick={addTable}>＋ {ru ? "Создать таблицу" : "Create table"}</button></div>
              ) : (
                <>
                  <div className="schema-constructor-work-header">
                    <div><span>{ru ? "Таблица" : "Table"}</span><input key={selectedTable} defaultValue={selectedTable} onBlur={event => renameTable(event.target.value)} /></div>
                    <div className="schema-constructor-actions">
                      <button type="button" onClick={copyTable}>{ru ? "Копировать" : "Copy"}</button>
                      <button type="button" className="danger" onClick={deleteTable}>{ru ? "Удалить" : "Delete"}</button>
                    </div>
                  </div>
                  <div className="schema-constructor-field-toolbar">
                    <input value={fieldQuery} onChange={event => setFieldQuery(event.target.value)} placeholder={ru ? "Поиск полей…" : "Search fields…"} />
                    <button type="button" onClick={addField}>＋ {ru ? "Поле" : "Field"}</button>
                  </div>
                  <div className="schema-constructor-fields">
                    {filteredFields.map(name => {
                      const config = isObject(columns[name]) ? columns[name] : {type: String(columns[name] || "string")};
                      return (
                        <div className="field-row" key={name}>
                          <button type="button" className={name === selectedField ? "field-select active" : "field-select"} onClick={() => setSelectedField(name)}>
                            <span className="field-icon">#</span>
                            <strong>{name}</strong>
                            <small>{config.type || "string"}{config.primary_key ? " · PK" : ""}{config.references && ` · FK → ${config.references.table}.${config.references.column}`}</small>
                          </button>
                          <FieldActions name={name} ru={ru} select={() => setSelectedField(name)}
                            rename={() => { setConstraintsOpen(false); requestAnimationFrame(() => fieldNameInput.current?.select()); }}
                            copy={copyField} remove={deleteField}/>
                        </div>
                      );
                    })}
                    {!fieldNames.length && <div className="schema-constructor-empty">{ru ? "В таблице нет полей" : "No fields in this table"}</div>}
                  </div>
                </>
              )}
            </main>
            <aside className="schema-constructor-properties">
              {!selectedTable ? (
                <div className="schema-constructor-empty">{ru ? "Выберите таблицу" : "Select a table"}</div>
              ) : (
                <>
                  <div className="field-panels">
                    <button type="button" aria-pressed={!constraintsOpen} onClick={() => setConstraintsOpen(false)}>{ru ? "Свойства" : "Properties"}</button>
                    <button type="button" aria-pressed={constraintsOpen} onClick={() => setConstraintsOpen(true)}>{ru ? "Ограничения" : "Constraints"}</button>
                  </div>
                  {constraintsOpen ? <GenerationRules key={JSON.stringify([selectedTable, selectedField])}
                    {...{field, fieldConfig, selectedTable, selectedField, updateColumn, ru}}/> : <>

                  <label>{ru ? "Строки" : "Rows"}
                    <input type="number" min="1" value={table.rows} onChange={event => updateTable(current => { current.rows = event.target.value === "" ? "" : event.target.valueAsNumber; })}/>
                  </label>
                  <label>{ru ? "Описание таблицы" : "Table description"}
                    <textarea value={table.description || ""} onChange={event => updateTable(current => { current.description = event.target.value; })} />
                  </label>
                  {selectedField ? (
                    <div className="schema-constructor-field-properties">
                      <label>{ru ? "Название поля" : "Field name"}<input ref={fieldNameInput} key={selectedField} defaultValue={selectedField}
                        onKeyDown={event => {
                          if (event.key === "Escape") event.currentTarget.value = selectedField;
                          if (["Enter", "Escape"].includes(event.key)) event.currentTarget.blur();
                        }}
                        onBlur={event => renameField(event.target.value)} /></label>
                      <label>{ru ? "Тип" : "Type"}
                        <select value={fieldConfig.type || "string"} onChange={event => updateColumn(current => { current.type = event.target.value; })}>
                          {typeOptions.map(type => <option value={type} key={type}>{type}</option>)}
                        </select>
                      </label>
                      <label>{ru ? "Внешний ключ" : "Foreign key"}
                        <select value={ref ? String(refIndex) : ""} onChange={changeReference}>
                          <option value="">{ru ? "Без связи" : "No reference"}</option>
                          {ref && refIndex < 0 && <option disabled value="-1">⚠ {ref.table}.{ref.column}</option>}
                          {options.map((target, index) => <option key={index} value={index}>{target.table}.{target.column}</option>)}
                        </select>
                      </label>
                      <label className="schema-constructor-check"><input type="checkbox" checked={!!fieldConfig.primary_key} onChange={event => updateColumn(current => { current.primary_key = event.target.checked;
                        if (current.primary_key) { current.nullable = false; current.unique = true; delete current.errors; } })} />{ru ? "Первичный ключ" : "Primary key"}</label>
                      <label className="schema-constructor-check"><input type="checkbox" disabled={!!fieldConfig.primary_key} checked={!!fieldConfig.nullable} onChange={event => updateColumn(current => { current.nullable = event.target.checked; })} />Nullable</label>
                      <label className="schema-constructor-check"><input type="checkbox" disabled={!!fieldConfig.primary_key} checked={!!fieldConfig.unique || !!fieldConfig.primary_key} onChange={event => updateColumn(current => { current.unique = event.target.checked; })} />{ru ? "Уникальное" : "Unique"}</label>
                      <label>{ru ? "Ошибки, %" : "Errors, %"}
                        <input type="number" min="0" max="100" disabled={!!fieldConfig.primary_key || !!fieldConfig.references}
                          value={fieldConfig.errors?.percent ?? ""} onChange={event => updateColumn(current => {
                            if (event.target.value === "") delete current.errors;
                            else current.errors = {...current.errors, percent: Number(event.target.value)};
                          })}/>
                      </label>
                      <label>{ru ? "Описание" : "Description"}<textarea value={fieldConfig.description || ""} onChange={event => updateColumn(current => { current.description = event.target.value; })} /></label>
                      <div className="schema-constructor-property-actions">
                        <button type="button" onClick={copyField}>{ru ? "Копировать поле" : "Copy field"}</button>
                        <button type="button" className="danger" onClick={deleteField}>{ru ? "Удалить поле" : "Delete field"}</button>
                      </div>
                    </div>
                  ) : <div className="schema-constructor-empty">{ru ? "Выберите поле" : "Select a field"}</div>}
                  </>}
                </>
              )}
            </aside>
          </div>
        ) : (
          <div className="schema-constructor-yaml">
            <textarea value={stringify(document, {lineWidth: 0})} readOnly aria-label={ru ? "YAML схемы" : "Schema YAML"} />
          </div>
        )}
      </section>
    </div>
  );
}
