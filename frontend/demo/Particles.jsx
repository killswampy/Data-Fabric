import React,{useEffect,useRef,useState} from "react";
import {animate,useReducedMotion} from "motion/react";
import {ArrowUp,RotateCcw,Play} from "lucide-react";
import {ThinkingOrbs} from "../src/ThinkingOrbs";

const names=["Чат → конструктор","Прогресс → данные","Таблицы → связи"];
const fields=["id","title","published_at","author_id"];
function Editor(){
  return <div className="panel editor">
    <div className="bar"><b>Редактор</b><span>Связи</span><span>YAML</span><strong>Новости</strong></div>
    <div className="cols"><aside><b>Таблицы</b><em>articles</em><span>authors</span></aside>
      <article><b>articles</b>{fields.map((f,i)=><div className="field" key={f}><span>{f}</span><small>{["integer","string","date","integer"][i]}</small></div>)}</article>
      <aside><b>Свойства</b><small>Строки</small><span className="field">100</span><small>Описание</small><span>Новости города</span></aside>
    </div>
  </div>
}
function Scene({kind}){
  if(kind==="chat")return <div className="chat"><h2>Какую базу данных создадим?</h2>
    <div className="input"><span>Создай таблицу новостей с авторами и датами публикации</span><i><ArrowUp size={19}/></i></div></div>;
  if(kind==="progress")return <div className="panel progress">
    <div className="bar"><ThinkingOrbs label="Завершаю генерацию…"/><strong>Новости</strong></div>
    <div className="meters"><b>120 / 120 <small>строк</small></b><div>{["articles","authors"].map(k=><div key={k} className="meter">{k}　100%</div>)}</div></div></div>;
  if(kind==="result")return <div className="panel"><div className="bar"><b>Набор готов</b><strong>120 строк</strong></div>
    {[["id","title","published_at"],["1","В городе открылся новый парк","12.05.2026"],["2","Начался фестиваль театров","14.05.2026"],["3","Стартовал полумарафон","18.05.2026"]].map(row=><div key={row[0]} className="row">{row.map(v=><span key={v}>{v}</span>)}</div>)}</div>;
  if(kind==="links")return <div className="graph"><div className="panel"><b>articles</b>{fields.map(f=><span key={f}>{f}</span>)}</div>
    <svg viewBox="0 0 100 80" preserveAspectRatio="none"><path d="M0 75H35Q50 75 50 60V30Q50 15 65 15H100" fill="none" stroke="#2887ed" strokeWidth="2"/></svg>
    <div className="panel"><b>authors</b><span>id</span><span>name</span></div></div>;
  return <Editor/>;
}

// Sample the current layout once. Never read or move the DOM in the particle loop.
function points(el,frame){
  const c=document.createElement("canvas");
  c.width=frame.width;c.height=frame.height;
  const g=c.getContext("2d",{willReadFrequently:true});
  g.textBaseline="middle";
  for(const node of el.querySelectorAll("*")){
    const r=node.getBoundingClientRect(),s=getComputedStyle(node);
    const x=r.left-frame.left,y=r.top-frame.top;
    if(parseFloat(s.borderTopWidth)||parseFloat(s.borderBottomWidth)){
      g.beginPath();g.roundRect(x+1,y+1,r.width-2,r.height-2,Math.min(14,r.height/2));g.stroke();
    }
    if(!node.children.length&&node.textContent){
      g.font=s.fontWeight+" "+s.fontSize+" "+s.fontFamily;
      g.fillText(node.textContent,x+parseFloat(s.paddingLeft),y+r.height/2,r.width);
    }
  }
  const pixels=g.getImageData(0,0,c.width,c.height).data, list=[];
  for(let x=0;x<c.width;x+=2)for(let y=0;y<c.height;y++)
    if(pixels[(y*c.width+x)*4+3]>64)list.push([x,y]);
  return list.length?list:[[c.width/2,c.height/2]];
}
const ease=v=>v<0?0:v>1?1:v*v*(3-2*v);
function Transition({pair,slow}){
  const reduced=useReducedMotion(),box=useRef(null),animation=useRef(null);
  const [end,setEnd]=useState(false),[busy,setBusy]=useState(false);
  const kinds=[["chat","editor"],["progress","result"],["editor","links"]][pair];
  useEffect(()=>()=>animation.current?.stop(),[]);
  function play(){
    if(busy)return;
    if(reduced){setEnd(!end);return;}
    const stage=box.current,rect=stage.getBoundingClientRect();
    const [a,b,canvas]=stage.children,from=end?b:a,to=end?a:b;
    const source=points(from,rect),target=points(to,rect);
    const n=Math.min(1700,Math.floor(rect.width*2.7));
    const dots=Array.from({length:n},(_,i)=>{
      const u=i/n, jitter=Math.sin(i*12.7);
      const [x,y]=source[Math.floor(u*source.length)];
      const [tx,ty]=target[Math.floor(Math.max(0,Math.min(.999,u+jitter*.035))*target.length)];
      return {x,y,tx,ty,lag:.18*(pair===2?u:y/rect.height)+.065*(i%9)/9,
        dx:Math.cos(i*2.4)*21,dy:jitter*22,r:.65+(i%7)*.13};
    });
    const ctx=canvas.getContext("2d");
    canvas.width=rect.width*2;canvas.height=rect.height*2;ctx.scale(2,2);
    setBusy(true);
    function finish(){
      ctx.clearRect(0,0,rect.width,rect.height);
      from.style.opacity=0;to.style.opacity=1;
      from.style.maskImage=to.style.maskImage="";
      setEnd(!end);setBusy(false);
    }
    animation.current=animate(0,1,{duration:slow?2.45:.94,ease:"linear",onComplete:finish,onUpdate:t=>{
      const dir=pair===2?"right":"bottom";
      const cut=(t/.36)*130-15, reveal=((t-.48)/.52)*130-15;
      from.style.maskImage='linear-gradient(to '+dir+',transparent '+(cut-15)+'%,black '+(cut+15)+'%)';
      to.style.maskImage='linear-gradient(to '+dir+',black '+(reveal-15)+'%,transparent '+(reveal+15)+'%)';
      to.style.opacity=1;
      ctx.clearRect(0,0,rect.width,rect.height);
      for(const d of dots){
        const f=(t-d.lag)/.755,k=ease(f);
        if(k===0||k===1)continue;
        const arc=Math.sin(Math.PI*k);
        let x=d.x+(d.tx-d.x)*k+arc*d.dx, y=d.y+(d.ty-d.y)*k+arc*d.dy;
        if(pair===0)y+=arc*(end?-1:1)*32;
        if(pair===1)x+=arc*Math.sin(d.y*.06)*32;
        if(pair===2)y+=arc*(rect.height*.5-y)*.78;
        ctx.globalAlpha=ease(f*5)*ease((1-f)*3.2)*.82;
        ctx.fillStyle=d.dx>10?"#8164ea":d.dx<0?"#2687ed":"#2abce4";
        ctx.fillRect(x,y,d.r,d.r);
      }
    }});
  }
  return <><div className="stage" ref={box} onClick={play} aria-hidden="true">
    {kinds.map((kind,i)=><div className="scene" key={kind} style={{opacity:i===Number(end)?1:0}}><Scene kind={kind}/></div>)}
    <canvas/>
  </div><button className="go" disabled={busy} onClick={play}>{end?<RotateCcw size={15}/>:<Play size={15}/>}{end?"Обратно":"Показать переход"}</button></>;
}
export function Particles({slow}){
  const [pair,choose]=useState(0);
  return <><nav>{names.map((name,i)=><button key={name} aria-pressed={i===pair} onClick={()=>choose(i)}>{name}</button>)}</nav>
    <Transition key={pair} pair={pair} slow={slow}/></>;
}
