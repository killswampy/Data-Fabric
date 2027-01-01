import {ChevronUp} from "lucide-react";
import React, {useState} from "react";
import {AnimatePresence, motion, useReducedMotion} from "motion/react";
import NumberFlow from "@number-flow/react";

import {ThinkingOrbs} from "./ThinkingOrbs";

export function searchSummary(count, ru) {
  if (!count) return "";
  if (!ru) return "Results from "+count+(count===1?" site":" sites");
  return "Найдены материалы на "+count+(count%10===1 && count%100!==11?" сайте":" сайтах");
}

export function runningLabel(job,ru) {
  const phase = job.phase || "";
  if (phase==="Подбираю источники") return ru?"Подбираю источники…":"Choosing sources…";
  if (phase.startsWith("Поиск")) return (ru?"Ищу в интернете…":"Searching the web…") + (phase.includes(" · ")? " · "+phase.split(" · ")[1]:"");
  return job.done ? (ru?"Генерирую данные…":"Generating data…") : (ru?"Думаю…":"Thinking…");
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
  const reduced = useReducedMotion();
  const rowHeight = 36;
  const small = collapsed || job.generated;
  let left = done;
  const tables = plan.map(([name,count]) => {
    const rows = Math.min(count,left);
    left -= rows;
    return {name, percent: count ? Math.floor(100*rows/count) : 100};
  });
  const active = tables.findIndex(t => t.percent < 100);
  const start = Math.max(0, Math.min(active < 0 ? tables.length : active-1, tables.length-3));
  const visible = tables.slice(start,start+3);
  const toggle = small ? (ru?'Развернуть':'Expand') : (ru?'Свернуть':'Collapse');
  return <div className={'job-progress job-card'+(small?' folded':'')}>
    <div className="job-head">
      <div className="job-state">{running ? <ThinkingOrbs label={status}/> : <span role="status">{status}</span>}
        {job.site_count>0 && <span className="job-sites">{searchSummary(job.site_count,ru)}</span>}
      </div><strong title={job.title}>{job.title}</strong>
      {small && <span><Digits value={done}/>/{total} {ru?'строк':'rows'}</span>}
      {!job.generated && <button className="job-fold" aria-expanded={!small} aria-label={toggle}
        title={toggle} onClick={()=>setCollapsed(!collapsed)}><motion.span animate={{rotate:small?180:0}} initial={false} transition={{duration:reduced?0:.2}}>
          <ChevronUp size={18} aria-hidden="true"/>
        </motion.span></button>}
      {action}
    </div>
    {!small && <>
      <div className="job-meter">
        <div className="job-count">
          <div><Digits value={done} width={String(total).length}/><span>/{total}</span></div>
          <small>{ru ? 'строк' : 'rows'}</small>
          <div className="job-track"><i style={{transform:'scaleX('+(done/(total||1))+')'}}/></div>
        </div>
        <div className="job-tables" style={{height:visible.length*rowHeight}}>
          <AnimatePresence initial={false}>
            {visible.map(({name,percent},i) => (
              <motion.div key={name} style={{height:rowHeight}}
                aria-current={start+i === active ? "step" : undefined}
                initial={{opacity:0,y:(i+1)*rowHeight}}
                animate={{opacity:1,y:i*rowHeight}}
                exit={{opacity:0,y:-rowHeight}}
                transition={{duration:reduced ? 0 : .46,ease:[.22,.7,.25,1]}}>
                <div><span title={name}>{start+i+1}. {name}</span><b><Digits value={percent}/>%</b></div>
                <div className="job-track"><i style={{transform:'scaleX('+percent/100+')'}}/></div>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </div>
      {children}
    </>}
  </div>;
}
