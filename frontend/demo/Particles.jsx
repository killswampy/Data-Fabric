import React,{useState} from "react";
import {Star,Check,Download,Table2} from "lucide-react";
import {motion,useReducedMotion} from "motion/react";

const examples=[
  ["Избранное","Искры вокруг звезды",Star],
  ["Набор готов","Из точек в галочку",Check],
  ["Скачать","Поток в лоток",Download]
];

function Sample({index,title,subtitle,Icon}){
  const [run,play]=useState(0);
  const reduced=useReducedMotion();
  const star=index===0, ready=index===1;
  const active=star&&run%2===1;
  const ink=star?"#da8b0b":ready?"#148864":"#086bce";
  const Glyph=ready&&!run?Table2:Icon;
  const duration=reduced?0:.46;
  return <button className="sample" onClick={()=>play(v=>v+1)}>
    <span className="stage" style={{color:ink}}>
      <motion.span key={run} initial={run?{opacity:ready?0:1,scale:ready?.55:1}:false}
        animate={{opacity:1,scale:!run||ready?1:[1,.8,1.14,1],y:run&&index===2?[0,5,0]:0}}
        transition={{duration,delay:ready&&run&&!reduced?.43:0}}>
        <Glyph size={24} fill={active?ink:"none"}/>
      </motion.span>
      {run>0&&!reduced&&<svg key={'fx'+run} viewBox="-50 -36 100 72" aria-hidden="true">
        {Array.from({length:ready?38:20},(_,i)=>{
          const u=i/(ready?37:19), angle=2.4*i;
          const radius=23+11*Math.sin(i*7)**2;
          const x=Math.cos(angle)*radius,y=Math.sin(angle)*radius;
          const checkX=-9+u*18,checkY=u<.36?u*18-1:5.48-(u-.36)*18;
          const lane=(i*17%19)-9;
          const path=ready?{cx:[x,checkX,checkX],cy:[y,checkY,checkY]}:
            star?{cx:[x*.28,x,x*1.1],cy:[y*.28,y,y*1.1+3]}:
              {cx:[lane*1.6,lane*.35,lane],cy:[-29,-4,9]};
          return <motion.circle key={i} r={.8+i%4*.23} fill="currentColor"
            initial={{opacity:0}} animate={{...path,opacity:[0,1,0]}}
            transition={{duration:ready?.66:.52,delay:(i%7)*.023,times:[0,ready?.68:.5,1],ease:"easeOut"}}/>
        })}
      </svg>}
    </span>
    <strong>{title}</strong><small>{subtitle}</small>
  </button>
}
export function Particles(){
  return <section className="lab"><h2>Ещё три эффекта</h2><p>Нажмите на карточку, чтобы проиграть анимацию.</p>
    <div>{examples.map(([title,subtitle,Icon],index)=><Sample key={title} {...{title,subtitle,Icon,index}}/>)}</div>
  </section>
}
