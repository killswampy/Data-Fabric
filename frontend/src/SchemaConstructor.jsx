import {useParticleTransition} from "./particleTransition";
import {reveal} from "./workspaceMotion";
import {Ellipsis} from "lucide-react";
import {motion, useReducedMotion} from "motion/react";
import {SegmentedControl} from "./WorkspaceControls";
import Picker from "./Picker";
import SchemaAssistant from "./SchemaAssistant";
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import YamlEditor from "./YamlEditor";
import GenerationRules from "./GenerationRules";
import { parse, parseDocument, stringify } from "yaml";

const Diagram = React.lazy(() => import("./Diagram"));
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
        onClick={() => { select(); setOpen(!open); }}><Ellipsis size={20} aria-hidden="true"/></button>
      {open && <div className="field-menu">
        <button type="button" onClick={() => run(rename)}>{ru ? "Переименовать" : "Rename"}</button>
        <button type="button" onClick={() => run(copy)}>{ru ? "Копировать" : "Copy"}</button>
        <button type="button" className="danger" onClick={() => run(remove)}>{ru ? "Удалить" : "Delete"}</button>
      </div>}
    </div>
  );
}

export default function SchemaConstructor({generating, text, language, onChange, busy, onFile, api, limits, history, step, onImport, notify, title, children}) {
  const ru = language === "ru";
  function fieldCount(count) {
    const form = new Intl.PluralRules(language).select(count);
    return count + " " + (ru ? ({one:"поле",few:"поля",many:"полей"}[form] || "полей") : count===1?"field":"fields");
  }
  const [widths, resize] = useState({left:210,right:300});
  function splitter(side) {
    const adjust = delta => resize(w=>({...w,[side]:Math.min(400,Math.max(side==="left"?155:230,w[side]+delta))}));
    return <span role="separator" aria-orientation="vertical" tabIndex={0} aria-valuenow={widths[side]} className="df-resize" aria-label={ru?"Изменить ширину панели":"Resize panel"}
      onKeyDown={e=>{if(["ArrowLeft","ArrowRight"].includes(e.key))adjust((e.key==="ArrowLeft"?-10:10)*(side==="left"?1:-1));}}
      onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))adjust(e.movementX*(side==="left"?1:-1));}}/>;
  }
  function jump(name,field) {
    setTableQuery(""); setFieldQuery(""); selectTable(name); setSelectedField(field); setTab("fields");
    requestAnimationFrame(()=>window.document.querySelector(".field-select.active")?.scrollIntoView({block:"nearest"}));
  }
  const [tableChoice, setSelectedTable] = useState("");
  const diagramView = useRef({});
  const fieldNameInput = useRef(null);
  const [fieldChoice, setSelectedField] = useState("");
  const [tableQuery, setTableQuery] = useState("");
  const [fieldQuery, setFieldQuery] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [tab, setTab] = useState("fields");

  const {document, error} = useMemo(() => {
    try {
      const parsed = text.trim() ? parse(text, {maxAliasCount: 0}) : {};
      if (!isObject(parsed)) throw new Error(ru ? "YAML должен описывать объект схемы." : "YAML must describe a schema object.");
      if (parsed.tables !== undefined && (!isObject(parsed.tables))) throw new Error(ru ? "tables должен быть объектом." : "tables must be an object.");
      const next = parsed;
      next.tables ??= {};
      next.version ??= 1;
      for (const table of Object.values(next.tables)) {
        if (!isObject(table) || !isObject(table.columns) ||
            Object.values(table.columns).some(col => typeof col?.type !== "string")) {
          throw Error(ru ? "Проверьте tables и columns" : "Check tables and columns");
        }
        table.rows ??= 10;
      }
      return {document: next};
    } catch (problem) {
      return {error: problem.message};
    }
  }, [text, ru]);

  const tables = isObject(document?.tables) ? document.tables : {};
  const tableNames = Object.keys(tables);
  const empty = !tableNames.length;
  const panelRef = useRef(null);
  const transition = useParticleTransition(panelRef,empty?"start":tab);
  function openTab(next) {
    if (tab==="fields" && next==="diagram") transition("graph");
    setTab(next);
  }
  function applyAssistant(yaml,title) {
    if(empty) transition("chat");
    onChange(yaml,title);
  }
  const mcp = document?.mcp === true;
  function toggleSearch() {
    if (!document || busy || empty) return;
    const source = parseDocument(text);
    source.set("mcp", !mcp);
    onChange(source.toString({lineWidth: 0}));
  }
  const reducedMotion = useReducedMotion();
  const arrows = <div className="schema-history">
    {[-1, 1].map(delta => {
      const label = delta < 0 ? (ru ? "Отменить" : "Undo") : (ru ? "Повторить" : "Redo");
      return <button key={delta} type="button" aria-label={label} title={label}
        disabled={busy || history.items[history.index + delta] === undefined} onClick={() => step(delta)}>
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path transform={delta > 0 ? "translate(24 0) scale(-1 1)" : undefined} d="M9 5 4 10l5 5M4 10h10a6 6 0 0 1 6 6v2"/>
        </svg>
      </button>;
    })}
  </div>;
  const selectedTable = tableNames.includes(tableChoice) ? tableChoice : tableNames[0] || "";
  const table = selectedTable ? tables[selectedTable] : null;
  const columns = isObject(table?.columns) ? table.columns : {};
  const fieldNames = Object.keys(columns);
  const selectedField = fieldNames.includes(fieldChoice) ? fieldChoice : fieldNames[0] || "";
  const selectedTableRow = useRef(null);
  const selectedFieldRow = useRef(null);
  const fieldsPanel = useRef(null);
  const previous = useRef(null);
  useLayoutEffect(() => {
    const last = previous.current;
    if (last && tab === "fields" && last.tab === tab) {
      if (tableNames.length > last.tables) reveal(selectedTableRow.current);
      if (selectedTable !== last.table) {
        if (last.table) reveal(fieldsPanel.current);
      } else if (fieldNames.length > last.fields) {
        reveal(selectedFieldRow.current);
      }
    }
    previous.current = {tab,table:selectedTable,tables:tableNames.length,fields:fieldNames.length};
  }, [tab, selectedTable, tableNames.length, fieldNames.length]);
  const otherTables = tableNames.filter(name => name !== selectedTable);
  const maxRows = limits && Math.max(0, Math.min(
    limits.table_rows,
    limits.rows - otherTables.reduce((sum, key) => sum + (+tables[key].rows || 0), 0),
    Math.floor((limits.cells - otherTables.reduce((sum, key) =>
      sum + (+tables[key].rows || 0) * Object.keys(tables[key].columns).length, 0)) / Math.max(1, fieldNames.length))
  ));
  const filteredTables = tableNames.filter(name => name.toLowerCase().includes(tableQuery.trim().toLowerCase()));
  const filteredFields = fieldNames.filter(name => name.toLowerCase().includes(fieldQuery.trim().toLowerCase()));
  const typeOptions = useMemo(() => {
    const unknown = selectedField && columns[selectedField]
      ? [typeof columns[selectedField] === "object" ? columns[selectedField].type : columns[selectedField]]
      : [];
    return Array.from(new Set([...TYPES, ...unknown.filter(Boolean)]));
  }, [selectedField, columns]);

  function mutate(updater) {
    if (busy || !document) return;
    const next = structuredClone(document);
    updater(next);
    onChange(stringify(next, {lineWidth: 0, compat: "yaml-1.1"}));
  }

  function selectTable(name) {
    setFieldQuery("");
    setSelectedTable(name);
    setSelectedField(Object.keys(tables[name]?.columns || {})[0] || "");
  }

  function addTable() {
    setTableQuery(""); setFieldQuery("");
    const name = uniqueName("new_table", tableNames);
    mutate(next => {
      next.tables[name] = {rows: Math.min(10, limits?.table_rows ?? 10), columns: {id: {type: "integer", primary_key: true}}};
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
      notify(ru ? "Сначала удалите входящие связи." : "Remove incoming references first.");
      return;
    }
    if (!table || !window.confirm(ru ? `Удалить таблицу "${selectedTable}"?` : `Delete table "${selectedTable}"?`)) return;
    if (tableNames.length === 1) {
      setTableQuery("");
      setFieldQuery("");
      onChange("");
      return;
    }
    mutate(next => { delete next.tables[selectedTable]; });
    const remaining = tableNames.filter(name => name !== selectedTable);
    selectTable(remaining[0] || "");
  }

  function addField() {
    setFieldQuery("");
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
      notify(ru ? "Сначала удалите входящие связи." : "Remove incoming references first.");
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
    <section ref={panelRef} className={`schema-constructor inline-constructor ${tab === "fields" && document && !empty ? "with-assistant" : ""}`} aria-label={ru ? "Конструктор схемы" : "Schema constructor"}
      onDragOver={e => e.preventDefault()} onDrop={e => {
        e.preventDefault();
        if (!busy && e.dataTransfer.files.length) onFile(e.dataTransfer.files[0]);
      }}>
      {(!document || !empty || tab === "yaml") && <div className="constructor-controls">
        <div className="constructor-navigation">
          {arrows}
          <SegmentedControl className="editor-modes" label={ru?"Режим редактора":"Editor mode"}
            value={document ? tab : "yaml"} onChange={openTab}
            options={[["fields",ru?"Редактор":"Editor",!document],
              ["diagram",ru?"Связи":"Diagram",!document || empty],["yaml","YAML"]]}/>
        </div>
        {title}
        {children(mcp, toggleSearch, !document || empty, waiting)}
      </div>}
      {tab === "fields" && document && <SchemaAssistant key={empty ? "create" : "edit"} {...{ru, text, onChange:applyAssistant, waiting, setWaiting, busy:busy || generating, addTable, empty, api, limits, onFile, onImport, notify}}/>}
      {tab==="diagram" && document ? (
        <React.Suspense fallback={<div role="status">{ru?"Загрузка диаграммы…":"Loading diagram…"}</div>}>
          <Diagram {...{tables,jump,ru}} view={diagramView} selectedTable={selectedTable}/>
        </React.Suspense>
      ) : tab === "fields" && document ? !empty && (
          <motion.div className="schema-constructor-layout" inert={busy}
            initial={reducedMotion ? false : {opacity:0,y:6}}
            animate={{opacity:1,y:0}} transition={{duration:.22,ease:"easeOut"}}
            style={{"--left":widths.left+"px","--right":widths.right+"px"}}>
            <aside className="schema-constructor-tables">
              <div className="schema-constructor-panel-title"><strong>{ru ? "Таблицы" : "Tables"}</strong><span>{tableNames.length}</span></div>
              <input className="schema-constructor-search" value={tableQuery} onChange={event => setTableQuery(event.target.value)} placeholder={ru ? "Поиск таблиц…" : "Search tables…"} />
              <button type="button" className="schema-constructor-add" onClick={addTable}>＋ {ru ? "Новая таблица" : "New table"}</button>
              <div className="schema-constructor-table-list">
                {filteredTables.map(name => (
                  <button type="button" ref={name === selectedTable ? selectedTableRow : null} className={name === selectedTable ? "active" : ""} key={name} onClick={() => selectTable(name)}>
                    <span>▤</span><strong>{name}</strong><small>{fieldCount(Object.keys(tables[name]?.columns || {}).length)}</small>
                  </button>
                ))}
              </div>
              {!!tableNames.length && !filteredTables.length && <small role="status">{ru?"Таблицы не найдены":"No matching tables"}</small>}
              {!tableNames.length && <div className="schema-constructor-empty">{ru ? "Создайте первую таблицу" : "Create your first table"}</div>}
            </aside>
            {splitter("left")}
            <div className="schema-constructor-work">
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
                  <div ref={fieldsPanel} className="schema-constructor-fields">
                    {filteredFields.map(name => {
                      const config = isObject(columns[name]) ? columns[name] : {type: String(columns[name] || "string")};
                      return (
                        <div className="field-row" ref={name === selectedField ? selectedFieldRow : null} key={name} onContextMenu={e=>{e.preventDefault();e.currentTarget.querySelector(".field-more").click();}}>
                          <button type="button" className={name === selectedField ? "field-select active" : "field-select"} onClick={() => setSelectedField(name)}>
                            <span className="field-icon">#</span>
                            <strong>{name}</strong>
                            <small>{config.type || "string"}{config.primary_key ? " · PK" : ""}{config.references && ` · FK → ${config.references.table}.${config.references.column}`}</small>
                          </button>
                          {config.references && Object.hasOwn(tables,config.references.table) && <button className="df-jump" aria-label={(ru?"Перейти к ":"Go to ")+config.references.table} onClick={()=>jump(config.references.table,config.references.column)}>↗</button>}
                          <FieldActions name={name} ru={ru} select={() => setSelectedField(name)}
                            rename={() => { requestAnimationFrame(() => fieldNameInput.current?.select()); }}
                            copy={copyField} remove={deleteField}/>
                        </div>
                      );
                    })}
                    {!!fieldNames.length && !filteredFields.length && <small role="status">{ru?"Поля не найдены":"No matching fields"}</small>}
                    {!fieldNames.length && <div className="schema-constructor-empty">{ru ? "В таблице нет полей" : "No fields in this table"}</div>}
                  </div>
                </>
              )}
            </div>
            {splitter("right")}
            <aside className="schema-constructor-properties">
              {!selectedTable ? (
                <div className="schema-constructor-empty">{ru ? "Выберите таблицу" : "Select a table"}</div>
              ) : (
                <>
                  <details className="table-settings" open>
                    <summary>{ru ? "Свойства таблицы" : "Table properties"}<small title={selectedTable}>{selectedTable}</small></summary>
                    <label>{ru ? "Строки" : "Rows"}{limits && (ru ? " · до " : " · up to ") + maxRows.toLocaleString(language)}
                      <input type="number" min="1" max={maxRows ?? undefined} value={table.rows} onChange={event => updateTable(current => { current.rows = event.target.value === "" ? "" : event.target.valueAsNumber; })}/>
                    </label>
                    <label>{ru ? "Описание таблицы" : "Table description"}
                      <textarea value={table.description || ""} onChange={event => updateTable(current => { current.description = event.target.value; })} />
                    </label>
                  </details>
                  {selectedField ? (
                    <div className="schema-constructor-field-properties">
                      <div className="schema-constructor-panel-title">
                        <strong>{ru ? "Свойства поля" : "Field properties"}</strong>
                        <small title={selectedField}>{selectedField}</small>
                      </div>
                      <div className="schema-constructor-property-actions">
                        <button type="button" onClick={copyField}>{ru ? "Копировать поле" : "Copy field"}</button>
                        <button type="button" className="danger" onClick={deleteField}>{ru ? "Удалить поле" : "Delete field"}</button>
                      </div>
                      <label>{ru ? "Название поля" : "Field name"}<input ref={fieldNameInput} key={selectedField} defaultValue={selectedField}
                        onKeyDown={event => {
                          if (event.key === "Escape") event.currentTarget.value = selectedField;
                          if (["Enter", "Escape"].includes(event.key)) event.currentTarget.blur();
                        }}
                        onBlur={event => renameField(event.target.value)} /></label>
                      <label>{ru ? "Тип" : "Type"}
                        <Picker aria-label={ru?"Тип":"Type"} value={fieldConfig.type || "string"} onChange={event => {
                          const type = event.target.value;
                          if (fieldConfig.constraints && !window.confirm(ru ? "Сменить тип и сбросить ограничения поля?" : "Change type and clear field constraints?")) return;
                          updateColumn(current => { current.type = type; delete current.constraints; });
                        }}>
                          {typeOptions.map(type => <option value={type} key={type}>{type}</option>)}
                        </Picker>
                      </label>
                      <label>{ru ? "Внешний ключ" : "Foreign key"}
                        <Picker aria-label={ru?"Внешний ключ":"Foreign key"} value={ref ? String(refIndex) : ""} onChange={changeReference}>
                          <option value="">{ru ? "Без связи" : "No reference"}</option>
                          {ref && refIndex < 0 && <option disabled value="-1">⚠ {ref.table}.{ref.column}</option>}
                          {options.map((target, index) => <option key={index} value={index}>{target.table}.{target.column}</option>)}
                        </Picker>
                      </label>
                      <label className="schema-constructor-check"><input type="checkbox" checked={!!fieldConfig.primary_key} onChange={event => updateColumn(current => { current.primary_key = event.target.checked;
                        if (current.primary_key) { current.nullable = false; current.unique = true; delete current.errors; } })} />{ru ? "Первичный ключ" : "Primary key"}</label>
                      <label className="schema-constructor-check"><input type="checkbox" disabled={!!fieldConfig.primary_key} checked={!!fieldConfig.nullable} onChange={event => updateColumn(current => { current.nullable = event.target.checked; })} />{ru ? "Допускает NULL" : "Nullable"}</label>
                      <label className="schema-constructor-check"><input type="checkbox" disabled={!!fieldConfig.primary_key} checked={!!fieldConfig.unique || !!fieldConfig.primary_key} onChange={event => updateColumn(current => { current.unique = event.target.checked; })} />{ru ? "Уникальное" : "Unique"}</label>
                      <label>{ru ? "Ошибки, %" : "Errors, %"}
                        <input type="number" min="0" max="100" disabled={!!fieldConfig.primary_key || !!fieldConfig.references}
                          value={fieldConfig.errors?.percent ?? ""} onChange={event => updateColumn(current => {
                            if (event.target.value === "") delete current.errors;
                            else current.errors = {...current.errors, percent: Number(event.target.value)};
                          })}/>
                      </label>
                      <label>{ru ? "Описание" : "Description"}<textarea value={fieldConfig.description || ""} onChange={event => updateColumn(current => { current.description = event.target.value; })} /></label>
                    </div>
                  ) : <div className="schema-constructor-empty">{ru ? "Выберите поле" : "Select a field"}</div>}
                  {field && <GenerationRules key={JSON.stringify([selectedTable, selectedField, fieldConfig.type])}
                    {...{fieldConfig, updateColumn, ru}}/>}
                </>
              )}
            </aside>
          </motion.div>
        ) : (
          <div className="source-panel">
            {error && <div role="alert" className="source-error">{error}</div>}
            <YamlEditor aria-label={ru ? "YAML схемы" : "Schema YAML"} value={text} readOnly={busy}
              onChange={event => { setTab("yaml"); onChange(event.target.value); }}/>
          </div>
        )}
    </section>
  );
}
