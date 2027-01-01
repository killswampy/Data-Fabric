import React,{useEffect,useRef,useState} from "react";
import {animate,useReducedMotion} from "motion/react";
import {MessageCircle,Table2,Globe,Search,FileCode2,Database,WifiOff,Wifi,CloudUpload,CloudCheck,Network} from "lucide-react";
import {ParticleIcon} from "../src/ParticleIcon";

const ideas=[
  ["Создание схемы","Сообщение → таблица",MessageCircle,Table2],
  ["Поиск в интернете","Глобус → лупа",Globe,Search],
  ["Импорт YAML","Файл → база",FileCode2,Database],
  ["Сеть восстановлена","Офлайн → онлайн",WifiOff,Wifi],
  ["Автосохранение","Облако → галочка",CloudUpload,CloudCheck],
  ["Связи","Таблица → граф",Table2,Network]
];

function sample(svg){
  const paths=Array.from(svg.querySelectorAll("path,rect,line,circle,polyline,polygon,ellipse"));
  const lengths=paths.map(p=>p.getTotalLength());
  const total=lengths.reduce((sum,n)=>sum+n,0);
  return Array.from({length:152},(_,i)=>{
    let d=i*total/152,j=0;
    while(j<paths.length-1&&d>lengths[j]) d-=lengths[j++];
    const p=paths[j].getPointAtLength(d);
    return [(p.x-12)*1.25,(p.y-12)*1.25];
  });
}
function Morph({idea,index,slow}){
  const [title,note,A,B]=idea;
  const ref=useRef(null),animation=useRef(null);
  const [flipped,set]=useState(false);
  const reduced=useReducedMotion();
  useEffect(()=>()=>animation.current?.stop(),[]);
  function play(){
    if(animation.current)return;
    const icons=ref.current.querySelectorAll("svg");
    const start=icons[Number(flipped)],end=icons[Number(!flipped)];
    if(reduced){set(!flipped);return;}
    const points=sample(start), targets=sample(end);
    const ctx=ref.current.querySelector("canvas").getContext("2d");
    ctx.setTransform(2,0,0,2,100,72);
    animation.current=animate(0,1,{duration:slow?1.95:.86,ease:"linear",onUpdate:t=>{
      ctx.clearRect(-50,-36,100,72);
      start.style.opacity=Math.max(0,1-t*6);
      end.style.opacity=Math.max(0,6*t-5);
      points.forEach(([x,y],i)=>{
        const [tx,ty]=targets[(i*53)%152];
        const f=Math.min(1,Math.max(0,(t-.15*(i%13)/12)/.85));
        const u=f*f*(3-2*f), wave=Math.sin(u*Math.PI),a=i*2.399963;
        const r=9+9*Math.sin(i*17)**2;
        const dx=[r*Math.cos(a),r*Math.cos(a+u*4),x*.5,0,x,Math.sign(x)*13][index];
        const dy=[r*Math.sin(a),r*Math.sin(a+u*4),13*Math.sin(a),-14*Math.cos(x/10),-14,Math.sign(y)*12][index];
        ctx.fillStyle=i%4?"#096ccc":"#49acec";
        ctx.globalAlpha=Math.min(1,t*6,(1-t)*6)*(.85-.27*wave);
        ctx.beginPath();
        ctx.arc(x+(tx-x)*u+wave*dx,y+(ty-y)*u+wave*dy,1.1-.44*wave,0,Math.PI*2);
        ctx.fill();
      });
    },onComplete:()=>{
      ctx.clearRect(-50,-36,100,72);
      animation.current=null;
      set(!flipped);
    }});
  }
  return <button className="sample" onClick={play} aria-pressed={flipped}>
    <span ref={ref} className="stage morph" aria-hidden="true">
      <A style={{opacity:flipped?0:1}}/><B style={{opacity:flipped?1:0}}/>
      <canvas width="200" height="144"/>
    </span>
    <strong>{title}</strong><small>{note}</small>
  </button>
}

function Approved({kind,title}){
  const [n,set]=useState(0);
  return <button className="sample" onClick={()=>set(n+1)}>
    <span className="stage" style={{color:kind==="favorite"?"#da8b0b":"#096ccc"}}>
      <ParticleIcon kind={kind} active={kind==="favorite"?!!(n%2):n} size={24}/>
    </span><strong>{title}</strong>
  </button>
}

export function Particles({slow}){
  return <section className="lab"><h2>Переходы из частиц</h2>
    <p>Нажмите на карточку, затем ещё раз для обратного перехода.</p>
    <div>{ideas.map((idea,index)=><Morph key={index} {...{idea,index,slow}}/>)}</div>
    <h2>Уже на сайте</h2>
    <div><Approved kind="favorite" title="Избранное"/><Approved kind="complete" title="Набор готов"/><Approved kind="download" title="Скачать"/></div>
  </section>
}
