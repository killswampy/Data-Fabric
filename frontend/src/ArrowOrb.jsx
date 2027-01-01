import React,{useLayoutEffect,useRef} from "react";
import {ArrowUp} from "lucide-react";
import {useReducedMotion} from "motion/react";
import {fit,project,chatMode} from "./ThinkingOrbs";

const smooth=x=>x<=0?0:x>=1?1:x*x*(3-2*x);
const mix=(a,b,t)=>a+(b-a)*t;
export function ArrowOrb({busy,compact,slow=false}) {
  const box=useRef(null), progress=useRef(0), origin=useRef(0);
  const reduce=useReducedMotion();
  const size=compact?35:42;
  useLayoutEffect(()=>{
    const canvas=box.current.querySelector("canvas");
    const icon=box.current.querySelector("svg");
    const ctx=canvas.getContext("2d");
    if (!ctx || (!busy && progress.current===0)) return;
    const pixel=Math.min(3,window.devicePixelRatio||1);
    canvas.width=canvas.height=Math.round(size*pixel);
    ctx.scale(canvas.width/size,canvas.width/size);
    ctx.translate(size/2,size/2);
    const paths=Array.from(icon.querySelectorAll("path,polyline,line"));
    const lengths=paths.map(path=>path.getTotalLength());
    const total=lengths.reduce((a,b)=>a+b,0);
    const factor=(compact?19:22)/24;
    const dots=Array.from({length:150},(_,i)=>{
      let distance=total*((i*47)%150)/150,j=0;
      while(j<paths.length-1 && distance>lengths[j]) distance-=lengths[j++];
      const pt=paths[j].getPointAtLength(distance);
      const angle=i*2.399963,reach=size*(.18+.21*((i*31)%71)/71);
      return {x:(pt.x-12)*factor,y:(pt.y-12)*factor,
        dx:Math.cos(angle)*reach,dy:Math.sin(angle)*reach,delay:(i*17%29)/29*.15};
    });
    const mode=chatMode,diameter=compact?29:34,scale=fit(diameter,mode);
    const from=progress.current,to=busy?1:0,start=performance.now();
    if (busy && !from) origin.current=start;
    const duration=(slow?1900:busy?650:440)*Math.abs(to-from);
    let frame, lastLight;
    function draw(now){
      const u=duration&&!reduce?Math.min(1,(now-start)/duration):1;
      const t=progress.current=mix(from,to,u);
      const light=smooth((t-.18)/.5);
      if (light!==lastLight) {
        box.current.parentElement.style.backgroundColor=light===0 ? "" :
          "rgb("+[mix(9,229,light),mix(108,241,light),mix(204,255,light)].join(",")+")";
        lastLight=light;
      }
      if (t<.2 || icon.style.opacity!=="0") icon.style.opacity=String(1-smooth(t/.18));
      ctx.clearRect(-size/2,-size/2,size,size);
      if(t===0)return;
      ctx.fillStyle=light<.46?"#fff":"#096ccc";
      let n=0;
      project(reduce?0:(now-origin.current)/4800,diameter,mode,(x,y,r,a)=>{
        const d=dots[n++];
        const k=smooth((t-d.delay)/.85),burst=Math.sin(Math.PI*k);
        const px=mix(d.x,x*scale,k)+d.dx*burst*.74;
        const py=mix(d.y,y*scale,k)+d.dy*burst*.74;
        ctx.globalAlpha=smooth(t/.09)*mix(1,a,k);
        ctx.beginPath();
        ctx.arc(px,py,mix(factor*1.2,r*.4*(.55+.45*scale),k)*(1-.35*burst),0,Math.PI*2);
        ctx.fill();
      });
      if(!reduce && (busy||u<1))frame=requestAnimationFrame(draw);
    }
    if(!duration||reduce)draw(start);
    else frame=requestAnimationFrame(draw);
    return ()=>cancelAnimationFrame(frame);
  },[busy,compact,slow,reduce,size]);
  return <span className="arrow-orb" ref={box} aria-hidden="true"><ArrowUp size={compact?19:22} strokeWidth={2.4}/><canvas style={{width:size,height:size}}/></span>;
}
