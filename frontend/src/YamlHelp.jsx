import Picker from "./Picker";
import {ArrowLeft} from "lucide-react";
import React, { useEffect, useRef, useState } from "react";
import { highlight } from "./YamlEditor";

const users = `version: 1
tables:
  users:
    rows: 10
    columns:
      id:
        type: integer
        primary_key: true
        generation: {strategy: sequence, start: 1}
      name:
        type: string
        generation: {strategy: semantic, kind: person.full_name}`;

const constraintExample = `version: 1
tables:
  payments:
    rows: 20
    columns:
      status:
        type: string
        constraints:
          allowed_values: ["ok", "no"]
      amount:
        type: decimal
        constraints:
          min: 1
          max: 500
          decimal_places: 2`;

const relations = `version: 1
tables:
  users:
    rows: 5
    columns:
      id: {type: integer, primary_key: true}
  orders:
    rows: 10
    columns:
      user_id:
        type: integer
        references:
          table: users
          column: id`;

const errors = `version: 1
error_seed: 42
tables:
  customers:
    rows: 10
    columns:
      age:
        type: integer
        constraints: {min: 18, max: 100}
        errors: {percent: 20}`;

function Example({ source, ru, openExample }) {
  const code = useRef(null);
  const [message, setMessage] = useState("");
  const timeout = useRef();
  useEffect(() => () => clearTimeout(timeout.current), []);
  async function copy() {
    try {
      await navigator.clipboard.writeText(source);
      setMessage(ru ? "Скопировано" : "Copied");
    } catch {
      window.getSelection().selectAllChildren(code.current);
      setMessage(ru ? "Скопируйте вручную" : "Copy manually");
    }
    clearTimeout(timeout.current);
    timeout.current = setTimeout(() => setMessage(""), 2500);
  }
  return (
    <div className="yaml-example">
      <div>YAML{openExample && <button onClick={()=>openExample(source)}>{ru?"Открыть в редакторе":"Open in editor"}</button>}<button type="button" onClick={copy} aria-live="polite">
        {message || (ru ? "Копировать" : "Copy")}
      </button></div>
      <pre ref={code}>{highlight(source)}</pre>
    </div>
  );
}

export default function YamlHelp({ language, onBack, limits, openExample }) {
  const ru = language === "ru";
  const content = useRef(null);
  const [query, search] = useState("");
  useEffect(()=>{
    for(const node of content.current.children) node.hidden=!node.textContent.toLowerCase().includes(query.trim().toLowerCase());
    content.current.scrollTop=0;
  },[query, language, limits]);
  const sections = [
    [ru ? "Лимиты генерации" : "Generation limits", limits ? <>
      <div className="help-limits">{[
        [ru ? "Таблиц за запуск" : "Tables per run", limits.tables],
        [ru ? "Строк всего" : "Total rows", limits.rows],
        [ru ? "Ячеек всего" : "Total cells", limits.cells],
        [ru ? "Строк в таблице" : "Rows per table", limits.table_rows],
        [ru ? "Столбцов в таблице" : "Columns per table", limits.columns],
        [ru ? "Размер YAML, КБ" : "YAML size, KB", limits.yaml_kb],
        [ru ? "Символов в запросе" : "Prompt characters", limits.prompt],
      ].map(([label, value]) => <div key={label}>{label}<strong>{value.toLocaleString(language)}</strong></div>)}</div>
      <p>{ru ? "Все ограничения действуют одновременно. Число ячеек — сумма произведений строк и столбцов каждой таблицы." : "All limits apply together. Multiply rows by columns in each table and add the results."}</p>
      <p>{ru ? "Помощник отправляет запрос и структуру схемы в DeepSeek. Не указывайте секреты. Запрос расходует токены даже при отклонении правок." : "Your request and schema are sent to DeepSeek. Omit secrets. Discarding changes does not refund tokens."}</p>
    </> : <p>{ru ? "Лимиты пока недоступны" : "Limits unavailable"}</p>],
    [ru ? "Работа в редакторе" : "Using the editor", <>
      <p>{ru ? "Опишите нужные таблицы и связи или нажмите «Создать схему вручную». Для загрузки выберите «Импорт схемы» на старте или в редакторе «Файл» → «Открыть YAML» или «Импорт схемы»." : "Describe your tables and relationships or create a schema manually. In the editor, choose File → Open YAML or Import schema."}</p>
      <p>{ru ? "Изменения от помощника можно проверить перед применением. Черновики автоматически сохраняются в разделе «Мои схемы». Перед выходом дождитесь отметки «Сохранено»." : "Review suggested changes before applying them. Drafts are saved to My schemas. Wait for the Saved indicator before leaving."}</p>
    </>],
    [ru?"Помощник и правки":"Assistant and edits", <p>{ru?"Назовите таблицу и поле. Например, «Добавь статусы заказа: новый, выполнен». Проверьте удаления, снимите галочки с ненужных правок. Зависимые изменения выбирайте вместе.":"Specify a table and field. Try “Add order statuses: new, completed”. Review removals and select dependent changes together."}</p>],
    [ru?"Импорт и экспорт":"Import and export", <p>{ru?"Импортируйте YAML или структуру базы из результата запроса PostgreSQL или SQLite. После генерации выберите CSV, SQL, SQLite или JSON в меню «Скачать».":"Import YAML or query metadata from PostgreSQL or SQLite. Download generated results as CSV, SQL, SQLite or JSON."}</p>],
    [ru ? "Первая схема" : "First schema", <>
      <p>{ru ? "Скопируйте пример и вставьте его во вкладку YAML вместо текущего текста. Готовый файл .yaml или .yml можно открыть через «Файл» → «Открыть YAML». Нажмите «Проверить», затем «Сгенерировать набор»." :
        "Copy the example and replace the text in the YAML tab. To load a .yaml or .yml file, use File → Open YAML. Validate the schema before generating the dataset."}</p>
      <p>{ru ? "Эта схема создаёт 10 пользователей с номерами от 1 до 10 и полными именами. В tables задайте имя таблицы, в rows — число строк, в columns — поля и их типы." :
        "This creates 10 users with IDs from 1 to 10 and full names. Name each table under tables, set its row count in rows and define fields and types under columns."}</p>
      <Example openExample={openExample} source={users} ru={ru}/>
      <p>{ru ? "Для вложенных строк добавляйте по два пробела. Пожелания к данным пишите в description для всей схемы, таблицы или поля. Комментарии после # генератор игнорирует." :
        "Indent each level with two spaces. Use description for instructions about the schema, table or field. The generator ignores comments after #."}</p>
    </>],
    [ru ? "Типы и свойства полей" : "Field types and properties", <>
      <p>{ru ? "У каждого поля должен быть type. Числа и логические значения пишите без кавычек, даты и похожие на числа строки — в кавычках." :
        "Each field needs a type. Leave numbers and booleans unquoted. Quote dates and numeric strings."}</p>
      <dl>{[
        ["integer", ru ? "Целое число" : "Integer", "42"],
        ["decimal", ru ? "Дробное число" : "Decimal", "19.95"],
        ["boolean", ru ? "Логическое значение" : "Boolean", "true / false"],
        ["string", ru ? "Текст" : "Text", '"007"'],
        ["date", ru ? "Дата" : "Date", '"2026-03-15"'],
        ["datetime", ru ? "Дата и время с часовым поясом" : "Date and time with zone", '"2026-03-15T12:00:00Z"'],
      ].map(([type, label, value]) => <div key={type}><dt>{type}</dt><dd>{label} · <code>{value}</code></dd></div>)}</dl>
      <p>{ru ? "На одном уровне с type можно добавить свойства поля." : "These optional properties go at the same level as type."}</p>
      <ul>
        <li><code>primary_key: true</code> — {ru ? "уникальный обязательный ключ, один на таблицу." : "one unique, required key per table."}</li>
        <li><code>unique: true</code> — {ru ? "непустые значения не повторяются." : "non-null values must be distinct."}</li>
        <li><code>nullable: true</code> — {ru ? "разрешает пустое значение null." : "allows null values."}</li>
      </ul>
    </>],
    [ru ? "Ограничения" : "Constraints", <>
      <p>{ru ? "В этом примере статус принимает только два значения, а сумма лежит в диапазоне от 1 до 500. Для текста задайте длину через min_length и max_length. Все элементы allowed_values должны подходить по типу и длине." :
        "Here the status has two possible values and the amount ranges from 1 to 500. Use min_length and max_length for text. Every item in allowed_values must match the type and length limits."}</p>
      <Example openExample={openExample} source={constraintExample} ru={ru}/>
      <p>{ru ? "Заключайте строки вроде «no» в кавычки. При unique: true для 20 обязательных строк понадобится хотя бы 20 разных значений." :
        'Quote strings such as "no". With unique: true, 20 required rows need at least 20 distinct values.'}</p>
    </>],
    [ru ? "Связи таблиц" : "Table relationships", <>
      <p>{ru ? "Каждый заказ получит номер одного из пяти пользователей. В references укажите таблицу и поле, из которого нужно взять значение. Типы обоих полей должны совпадать." :
        "Each order gets an ID from one of five users. Set references to the source table and column. Both fields must have the same type."}</p>
      <Example openExample={openExample} source={relations} ru={ru}/>
      <p>{ru ? "Ссылайтесь на первичный ключ или уникальное обязательное поле. Уберите generation у поля со ссылкой и проверьте, что связи не образуют цикл." :
        "Reference a primary key or a unique, required field. Omit generation on the referencing field and avoid circular references."}</p>
    </>],
    [ru ? "Поиск в интернете · MCP" : "Web search · MCP", <>
      <p>{ru ? "Чат создаёт только схему. Проверьте описания таблиц и полей, добавьте обязательные условия, регион и период, если они важны." : "Chat only designs the schema. Review table and field descriptions, including any required time period or location."}</p>
      <p>{ru ? "Для реальных данных ИИ может сам включить глобус при создании схемы. Перед запуском вы можете изменить выбор. Синий глобус разрешает поиск, серый отключает его. В YAML этому соответствует параметр в корне схемы." : "AI may enable the globe for real data when creating a schema. You can change it before generation. Blue enables search and grey turns it off. This setting is stored at the top level of the YAML."}</p>
      <pre><code>{"version: 1\nmcp: true"}</code></pre>
      <p>{ru ? "После запуска ИИ выбирает источник по описаниям. MCP подключает Wikipedia и OpenStreetMap, DeepSeek Web Tools ищет публикации и читает ссылки. Поисковые запросы могут передаваться сторонним сервисам. Не вводите секреты." : "After launch, AI chooses Wikipedia or OpenStreetMap via MCP, or web search and URL reading via DeepSeek Web Tools. External services may receive search terms. Keep secrets out of descriptions."}</p>
      <p>{ru ? "Поиск даёт контекст. Модель может дополнить недостающие данные. Для проверки публикаций добавьте поле со ссылкой. Чтобы отключить поиск, задайте mcp: false или уберите параметр." : "Search provides context. AI may fill gaps. Include a URL field to check publications. Use mcp: false or omit it to disable search."}</p>
    </>],
    [ru ? "Намеренные ошибки" : "Intentional errors", <>
      <p>{ru ? "Чтобы проверить свой валидатор, задайте errors.percent. Здесь генератор заменит возраст в двух строках из десяти. error_seed позволяет повторить выбор строк. Для обычных данных пропустите эти настройки." :
        "To test your validator, set errors.percent. This replaces ages in two of ten rows. Use error_seed to repeat the row selection. Skip these settings for ordinary data."}</p>
      <Example openExample={openExample} source={errors} ru={ru}/>
    </>],
    [ru ? "Проверка схемы" : "Schema validation", <ul>
      <li>{ru ? "Проверьте version: 1, отступы без табуляции и одинаковое написание имён в ссылках." : "Check version: 1, indent with spaces and match names in references exactly."}</li>
      <li>{ru ? "Для каждой таблицы укажите положительное целое rows и хотя бы одно поле с type." : "Each table needs a positive integer in rows and at least one field with a type."}</li>
      <li>{ru ? "Путь в ошибке читается слева направо. Например, tables.users.columns.name.constraints.allowed_values[1] указывает на второе значение в списке поля name таблицы users." : "Read error paths from left to right. For example, tables.users.columns.name.constraints.allowed_values[1] points to the second list item for the name field in users."}</li>
    </ul>],
  ];

  function jump(event) {
    const panel = content.current;
    const target = panel.children[event.target.value];
    panel.scrollTop += target.getBoundingClientRect().top - panel.getBoundingClientRect().top;
    panel.focus({ preventScroll: true });
  }

  return (
    <section className="docs-page" aria-labelledby="yaml-help-title">
      <header>
        <button type="button" className="docs-back" onClick={onBack}>
          <ArrowLeft size={17} aria-hidden="true"/>{ru ? "Назад" : "Back"}
        </button>
        <h2 id="yaml-help-title">{ru ? "Документация" : "Documentation"}</h2>
        <input className="df-search" type="search" aria-label={ru?"Поиск":"Search"} placeholder={ru?"Поиск…":"Search…"} value={query} onChange={e=>search(e.target.value)}/>
        <Picker disabled={!!query} aria-label={ru ? "Перейти к разделу" : "Jump to section"} value="" onChange={jump}>
          <option value="" disabled>{ru ? "К разделу…" : "Jump to…"}</option>
          {sections.map(([title], i) => <option key={title} value={i}>{title}</option>)}
        </Picker>
      </header>
      <div className="yaml-help-content" ref={content} tabIndex={0}>
        {sections.map(([title, body]) => <article key={title}><h3>{title}</h3>{body}</article>)}
      </div>
    </section>
  );
}
