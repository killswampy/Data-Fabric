import React, {useState} from "react";
import NumberFlow from "@number-flow/react";

export function Orbs() {
  return <span className="job-orbs" aria-hidden="true"><i/><i/><i/></span>;
}

const timing = {duration:520, easing:"cubic-bezier(.22,.7,.25,1)"};

export function Digits({value, width=1, locale}) {
  return <NumberFlow value={value} locales={locale || "en"}
    format={{minimumIntegerDigits:width, useGrouping:!!locale}}
    transformTiming={timing} spinTiming={timing} />;
}

export function JobMeter({job, ru, status, running, action, children}) {
  const {done,total,plan=[]} = job;
  const [collapsed,setCollapsed] = useState(false);
  const [all,setAll] = useState(false);
  const small = collapsed || job.generated;
  let left = done;
  const tables = plan.map(([name,count]) => {
    const rows = Math.min(count,left);
    left -= rows;
    return {name, percent: count ? Math.floor(100*rows/count) : 100};
  });
  const active = tables.findIndex(t => t.percent < 100);
  const start = Math.max(0, Math.min(active < 0 ? tables.length : active-1, tables.length-3));
  const visible = all ? tables : tables.slice(start,start+3);
  const toggle = small ? (ru?'Развернуть':'Expand') : (ru?'Свернуть':'Collapse');
  return <div className={'job-progress job-card'+(small?' folded':'')}>
    <div className="job-head">
      <div className="job-state" role="status">{running && <Orbs/>}<span key={status}>{status}</span></div><strong title={job.title}>{job.title}</strong>
      {small && <span><Digits value={done}/>/{total} {ru?'строк':'rows'}</span>}
      {!job.generated && <button className="job-fold" aria-expanded={!small} aria-label={toggle}
        title={toggle} onClick={()=>setCollapsed(!collapsed)}>{small?'⌄':'⌃'}</button>}
      {action}
    </div>
    {!small && <>
      <div className="job-meter">
        <div className="job-count">
          <div><Digits value={done} width={String(total).length}/><span>/{total}</span></div>
          <small>{ru ? 'строк' : 'rows'}</small>
          <div className="job-track"><i style={{transform:'scaleX('+(done/(total||1))+')'}}/></div>
          {tables.length>3 && <button className="job-list-toggle" aria-expanded={all}
            onClick={()=>setAll(!all)}>{all ? (ru?'К текущей':'Show current') : (ru?'Все таблицы':'All tables')+' · '+tables.length}</button>}
        </div>
        <div className="job-tables" key={String(all)} tabIndex={all?0:undefined}>
          {visible.map(({name,percent}) => <div key={name}>
            <div><span title={name}>{name}</span><b><Digits value={percent}/>%</b></div>
            <div className="job-track"><i style={{transform:'scaleX('+percent/100+')'}}/></div>
          </div>)}
        </div>
      </div>
      {children}
    </>}
  </div>;
}
