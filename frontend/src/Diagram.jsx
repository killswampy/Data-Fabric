import React from "react";

export default function Diagram({tables, jump, ru}) {
  const links = Object.entries(tables).flatMap(([name,table]) =>
    Object.entries(table.columns).filter(([,c])=>c.references?.table).map(([field,c])=>({
      name, field, target:String(c.references.table), key:String(c.references.column)
    })));
  const linked = new Set(links.flatMap(l=>[l.name,l.target]));
  function node(name, field, kind) {
    return <button disabled={!Object.hasOwn(tables,name)} onClick={()=>jump(name,field)}>
      <b>{name}</b><span>{kind} · {field}</span>
    </button>;
  }
  return <div className="df-diagram">
    {links.map(({name,field,target,key},i)=><div key={i}>
      {node(name,field,"FK")}<svg width="100%" height="24" aria-label={ru?"Ссылается на":"References"}>
        <path d="M0 12H1000" stroke="currentColor" fill="none"/>
        <path d="M0 4L12 12 0 20" fill="none" stroke="currentColor"/>
        <circle cx="95%" cy="12" r="4" fill="currentColor"/>
      </svg>{node(target,key,"PK / UQ")}
    </div>)}
    {Object.keys(tables).filter(n=>!linked.has(n)).map(name=><div key={name}>
      {node(name,Object.keys(tables[name].columns)[0]||"","▤")}
      <small>{ru?"Без связей":"No links"}</small></div>)}
  </div>;
}
