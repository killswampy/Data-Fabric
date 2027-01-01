import React, {useEffect, useRef, useState} from "react";

export function Orbs() {
  return <span className="job-orbs" aria-hidden="true"><i/><i/><i/></span>;
}

export function Digits({value, width=0, locale}) {
  const current = useRef(0);
  const [number, setNumber] = useState(0);
  useEffect(() => {
    const start = current.current;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    if (motion.matches || value <= start) {
      setNumber(current.current = value);
      return;
    }
    const begin = performance.now();
    let frame;
    function tick(now) {
      const t = Math.min(1, Math.max(0, (now - begin) / 620));
      const next = Math.round(start + (value-start) * t * (2-t));
      if (next !== current.current) setNumber(current.current = next);
      if (t < 1 && next !== value) frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  const format = n => locale ? n.toLocaleString(locale) : String(n).padStart(width,"0");
  const label = format(number);
  return <span className="job-digits" aria-label={format(value)}>
    {Array.from(label, (char,i) => <span aria-hidden="true" key={label.length-i}>
      <span key={char}>{char}</span></span>)}
  </span>;
}

export function JobMeter({job, ru, compact=false}) {
  const {done,total,plan=[]} = job;
  let left = done;
  const tables = plan.map(([name,count]) => {
    const rows = Math.min(count,left);
    left -= rows;
    return {name, percent: count ? Math.floor(100*rows/count) : 100};
  });
  const active = tables.findIndex(t => t.percent < 100);
  const width = String(total).length;
  return <div className={'job-meter'+(compact?' compact':'')}>
    <div className="job-count" style={{'--places':width}}>
      <div><Digits value={done} width={width}/><span>/{total}</span></div>
      <small>{ru ? 'строк' : 'rows'}</small>
      {compact && <div className="job-track"><i style={{transform:'scaleX('+(done/(total||1))+')'}}/></div>}
    </div>
    <div className="job-tables">
      {tables.map(({name,percent},i) => <div key={name} ref={el => {
        if (el && i === (active < 0 ? tables.length-1 : active)) {
          const list = el.parentElement;
          const top = el.offsetTop;
          if (top < list.scrollTop || top + el.offsetHeight > list.scrollTop + list.clientHeight)
            list.scrollTop = top - el.offsetHeight;
        }
      }}>
        <div><span title={name}>{name}</span><b>{percent}%</b></div>
        <div className="job-track"><i style={{transform:'scaleX('+percent/100+')'}}/></div>
      </div>)}
    </div>
  </div>;
}
