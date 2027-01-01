import React,{useEffect,useRef,useState} from "react";
import {Star,Check,Download} from "lucide-react";
import {motion,useReducedMotion} from "motion/react";
import "./particle-icon.css";

export function ParticleIcon({kind,active,size=18}) {
  const star=kind==="favorite", ready=kind==="complete";
  const Icon=star?Star:ready?Check:Download;
  const reduced=useReducedMotion();
  const previous=useRef(ready?false:active);
  const [burst,setBurst]=useState(false);
  useEffect(()=>{
    const trigger=active && previous.current!==active;
    previous.current=active;
    if(!trigger || reduced) {setBurst(false);return;}
    setBurst(true);
    const timer=setTimeout(()=>setBurst(false),850);
    return ()=>clearTimeout(timer);
  },[active,reduced]);
  const glyph=<Icon size={size} fill={star&&active?"currentColor":"none"}/>;
  return <span aria-hidden="true" className={"particle-icon "+kind} style={{width:size,height:size}}>
    {!burst?glyph:<React.Fragment key={String(active)}>
      <motion.span initial={ready?{opacity:0,scale:.55}:false}
        animate={{opacity:1,scale:ready?1:[1,.8,1.14,1],y:kind==="download"?[0,4,0]:0}}
        transition={{duration:.38,delay:ready?.4:0}}>{glyph}</motion.span>
      <svg className="particle-field" viewBox="-50 -36 100 72">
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
      </svg>
    </React.Fragment>}
  </span>;
}
