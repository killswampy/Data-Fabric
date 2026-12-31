import React, {useMemo, useState} from "react";

const PAGE_SIZE = 20;

export default function Diagram({tables, jump, ru}) {
  const [query, search] = useState("");
  const [page, changePage] = useState(0);
  const entries = useMemo(() => {
    const links = Object.entries(tables).flatMap(([name,table]) =>
      Object.entries(table.columns).filter(([,c])=>c.references?.table).map(([field,c])=>({
        name, field, target:String(c.references.table), key:String(c.references.column)
      })));
    const linked = new Set(links.flatMap(link=>[link.name,link.target]));
    for (const [name,table] of Object.entries(tables)) {
      if (!linked.has(name)) links.push({name,field:Object.keys(table.columns)[0] || ""});
    }
    return links;
  },[tables]);
  const term = query.trim().toLowerCase();
  const matches = term ? entries.filter(({name,field,target,key}) =>
    [name+"."+field, target ? target+"."+key : ""].some(v=>v.toLowerCase().includes(term))) : entries;
  const start = Math.min(page*PAGE_SIZE,Math.floor(Math.max(0,matches.length-1)/PAGE_SIZE)*PAGE_SIZE);
  function node(name, field, kind) {
    return <button disabled={!Object.hasOwn(tables,name)} onClick={()=>jump(name,field)}>
      <b>{name}</b><span>{kind} · {field}</span>
    </button>;
  }
  return <div className="df-diagram">
    {entries.length>6 && <header>
      <input type="search" className="df-search" aria-label={ru?"Поиск связей":"Search relationships"}
        placeholder={ru?"Таблица или поле…":"Table or field…"} value={query}
        onChange={event=>{search(event.target.value);changePage(0);}}/>
      {matches.length>PAGE_SIZE && <>
        <button disabled={!start} aria-label={ru?"Назад":"Previous"} onClick={()=>changePage(start/PAGE_SIZE-1)}>‹</button>
        <span aria-live="polite">{start+1}–{Math.min(start+PAGE_SIZE,matches.length)} / {matches.length}</span>
        <button disabled={start+PAGE_SIZE>=matches.length} aria-label={ru?"Далее":"Next"} onClick={()=>changePage(start/PAGE_SIZE+1)}>›</button>
      </>}
    </header>}
    {!matches.length && <p role="status">{ru?"Совпадений нет":"No matches"}</p>}
    {matches.slice(start,start+PAGE_SIZE).map(({name,field,target,key},i)=><div key={start+i}>
      {node(name,field,target?"FK":"▤")}
      {target ? <>
        <svg width="100%" height="24" aria-label={ru?"Ссылается на":"References"}>
          <path d="M0 12H1000" stroke="currentColor" fill="none"/>
          <path d="M0 4L12 12 0 20" fill="none" stroke="currentColor"/>
          <circle cx="95%" cy="12" r="4" fill="currentColor"/>
        </svg>
        {node(target,key,tables[target]?.columns?.[key]?.primary_key?"PK":"UQ")}
      </> : <small>{ru?"Без связей":"No links"}</small>}
    </div>)}
  </div>;
}
