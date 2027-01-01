import React,{useState} from "react";
import {flushSync} from "react-dom";
import {motion,useReducedMotion} from "motion/react";
import {Play,RotateCcw} from "lucide-react";
import {Ball} from "../src/ThinkingOrbs";
import {ParticleIcon} from "../src/ParticleIcon";
import "./result.css";

const rows=["Открытие городского парка","Фестиваль уличных театров","Весенний полумарафон","Выставка в музее истории","Новый маршрут трамвая"];
function Progress(){
  return <div className="counts"><strong>120 / 120 <small>строк</small></strong>
    <div>{["articles","authors"].map((name,i)=><div key={name}>{i+1}. {name}<span>100%</span></div>)}</div>
  </div>
}
function Data(){
  return <div className="records">
    <div><b>articles</b>　 authors</div>
    <table><thead><tr><th>id</th><th>title</th><th>published_at</th></tr></thead>
    <tbody>{rows.map((name,i)=><tr key={name}><td>{i+1}</td><td>{name}</td><td>{12+i}.05.2026</td></tr>)}</tbody></table>
  </div>
}
export function ResultDemo({slow}){
  const [native,choose]=useState(false),[done,set]=useState(false);
  const reduced=useReducedMotion(),duration=reduced?0:slow?1.6:.55;
  const supported=typeof document.startViewTransition==="function";
  function toggle(){
    if(!native||!supported||reduced){set(!done);return}
    document.documentElement.style.setProperty("--stretch",duration+"s");
    document.startViewTransition(()=>flushSync(()=>set(!done)));
  }
  return <section className="comparison">
    <div className="title"><h1>От генерации к таблице</h1><a href="http://127.0.0.1:8081/editor/" target="_blank" rel="noopener">Открыть сайт ↗</a></div>
    <div className="controls">
      <nav aria-label="Вариант перехода">{["А · Одна карточка","Б · View Transition"].map((text,i)=>
        <button key={text} disabled={i===1&&!supported} aria-pressed={native===!!i} onClick={()=>{choose(!!i);set(false)}}>{text}</button>)}</nav>
      <button className="launch" onClick={toggle}>{done?<RotateCcw size={16}/>:<Play size={16}/>}{done?"Сначала":"Завершить"}</button>
    </div>
    <p>{!supported?"В этом браузере доступен только вариант А.":native?"Браузер плавно совмещает две формы по их границам.":"Подложка остаётся на месте и растёт вниз. Строки раскрываются внутри."}</p>
    <div className={"sheet"+(native?" native":"")} key={native?"native"+done:"shared"}>
      <div className="sheet-head"><span>{done?<ParticleIcon kind="complete" active size={22}/>:<Ball size={30}/>}</span>
        <span role="status">{done?"Набор готов":"Завершаю генерацию…"}</span><b>Новости</b></div>
      {native?(done?<Data/>:<Progress/>):<div className="stack">
        <motion.div initial={false} animate={{opacity:done?0:1}} transition={{duration:duration*.26,delay:done?0:duration*.65}}><Progress/></motion.div>
        <motion.div initial={false} animate={{height:done?"auto":0,opacity:done?1:0}}
          transition={{duration,ease:[.22,.75,.22,1],opacity:{duration:duration*.42,delay:done?duration*.22:0}}}
          style={{overflow:"hidden"}} aria-hidden={!done}><Data/></motion.div>
      </div>}
    </div>
  </section>
}
