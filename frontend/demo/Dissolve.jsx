import React,{useLayoutEffect,useRef} from "react";
import {ArrowUp} from "lucide-react";
import {useReducedMotion} from "motion/react";
import {chatMode,fit,project} from "../src/ThinkingOrbs";

const ease=x=>x<=0?0:x>=1?1:x*x*(3-2*x);
const mix=(x,y,t)=>x+(y-x)*t;
const disk=Array.from({length:600},(_,i)=>{
  const angle=i*2.399963,reach=20*Math.sqrt((i+.5)/600);
  return [reach*Math.cos(angle),reach*Math.sin(angle),Math.sin(i*17),Math.cos(i*13)];
});

export function Dissolve({busy,slow,diameter}){
  const box=useRef(null),phase=useRef(0),origin=useRef(0);
  const reduce=useReducedMotion();
  useLayoutEffect(()=>{
    const canvas=box.current.querySelector("canvas");
    const button=box.current.querySelector("i");
    const ctx=canvas.getContext("2d");
    if(!ctx)return;
    const paths=Array.from(button.querySelectorAll("path,line,polyline"));
    const arrow=Array.from({length:150},(_,i)=>{
      const path=paths[i%paths.length];
      const p=path.getPointAtLength(path.getTotalLength()*((i*47)%150)/150);
      return [(p.x-12)*.92,(p.y-12)*.92];
    });
    ctx.setTransform(2,0,0,2,68,68);
    const scale=fit(diameter,chatMode);
    const start=performance.now(),from=phase.current,to=Number(busy);
    if(busy&&!from)origin.current=start;
    let frame;
    function draw(now){
      const duration=(slow?1900:busy?720:520)*Math.abs(to-from);
      const u=duration&&!reduce?Math.min(1,(now-start)/duration):1;
      const t=phase.current=mix(from,to,u);
      button.style.opacity=1-ease(t/.25);
      ctx.clearRect(-34,-34,68,68);
      if(!t){if(busy)frame=requestAnimationFrame(draw);return;}
      const dot=(x,y,r,alpha)=>{
        ctx.globalAlpha=alpha;
        ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
      };
      let n=0;
      const targets=[];
      project(reduce?0:(now-origin.current)/4800,diameter,chatMode,(x,y,r,a)=>{
        targets.push([x*scale,y*scale,r*.43*(.55+.45*scale),a]);
      });
      ctx.fillStyle="#1476d4";
      for(let i=0;i<(t===1?150:600);i++){
        const [x,y,dx,dy]=disk[(i*71)%600], [tx,ty,r,a]=targets[i%150];
        const k=ease((t-.18*(i%13)/12)/.82),scatter=Math.sin(Math.PI*k);
        const opacity=i<150?mix(1,a,k):1-ease(k/.9);
        dot(mix(x,tx,k)+dx*scatter*8,mix(y,ty,k)+dy*scatter*8,
          mix(1.13,r,k)*(1-.32*scatter),opacity*ease(t/.18));
      }
      if(t<.87){
        ctx.fillStyle=t<.36?"#fff":"#1476d4";
        for(const [x,y] of arrow){
          const [tx,ty]=targets[n],k=ease(t/.87),spread=Math.sin(Math.PI*k)*8;
          dot(mix(x,tx,k)+spread*disk[n][2],mix(y,ty,k)+spread*disk[n][3],
            1.05-.48*k,ease(t/.12)*(1-k));
          n++;
        }
      }
      if(!reduce&&(busy||u<1))frame=requestAnimationFrame(draw);
    }
    draw(start);
    return ()=>cancelAnimationFrame(frame);
  },[busy,slow,diameter,reduce]);
  return <span className="dissolve" ref={box} aria-hidden="true"><i><ArrowUp size={22} strokeWidth={2.4}/></i><canvas width={136} height={136}/></span>;
}
