import {useLayoutEffect,useRef} from "react";
import {animate} from "motion";

// Trace visible geometry only, with bounded work even for very large previews.
function trace(root, selector) {
  const points=[];
  const nodes=root.querySelectorAll(selector);
  for(let i=0;i<Math.min(nodes.length,72);i++){
    const node=nodes[i], {left,top,width,height}=node.getBoundingClientRect();
    if(!width||!height||top>innerHeight||top+height<0||left>innerWidth||left+width<0)continue;
    const w=Math.min(width,innerWidth),h=Math.min(height,innerHeight);
    const count=Math.min(190,Math.ceil((w+h)/4));
    for(let j=0;j<count;j++){
      const d=(j+.5)/count*2*(w+h);
      const x=left+(d<w?d:d<w+h?w:d<2*w+h?2*w+h-d:0);
      const y=top+(d<w?0:d<w+h?d-w:d<2*w+h?h:2*(w+h)-d);
      if(x>=0&&x<innerWidth&&y>=0&&y<innerHeight)points.push([x,y]);
    }
    const text=(node.value||node.textContent||"").trim().slice(0,60);
    if(!text||height>130&&node.tagName!=="TEXTAREA")continue;
    const style=getComputedStyle(node),font=parseFloat(style.fontSize)||14;
    const pad=parseFloat(style.paddingLeft)||0;
    const len=Math.min(w-pad,text.length*font*.54);
    const x=left+(style.textAlign==="center"?(w-len)/2:pad);
    const y=top+(node.tagName==="TEXTAREA"?font*.6:h/2);
    for(let j=0;j<len;j+=2)points.push([x+j,y+Math.sin(j*23)*font*.35]);
  }
  return points.sort((a,b)=>a[0]-b[0]);
}

const scenes={
  chat:[".ai-input,.ai-stage h2,.ai-input textarea,.ai-go",".schema-constructor-layout",".schema-constructor-panel-title,.field-select,.schema-constructor-table-list button,.schema-constructor-layout input"],
  data:[".job-count,.job-track,.job-tables span,.job-state",".preview-scroll",".preview-heading strong,.preview-grid th,.preview-grid td"],
  graph:[".schema-constructor-table-list button,.field-select,.schema-constructor-layout input",".er-canvas",".er-table,.er-row,.er-grip"]
};
const smooth=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
function flow(root,source,kind) {
  const [,panel,selector]=scenes[kind];
  let frame,player,fade,canvas,stopped=false;
  const start=performance.now();
  function stop(){
    stopped=true;
    cancelAnimationFrame(frame);
    player?.stop();fade?.cancel();canvas?.remove();
    for(const event of ["resize","pointerdown","wheel","keydown","touchstart"])window.removeEventListener(event,stop,true);
  }
  function show(){
    if(stopped||!root.isConnected)return stop();
    const target=root.querySelector(panel);
    if(!target||!root.querySelector(selector)){
      if(performance.now()-start>600)return stop();
      frame=requestAnimationFrame(show);return;
    }
    const dest=trace(root,selector);
    if(!dest.length)return stop();
    canvas=document.createElement("canvas");
    const ctx=canvas.getContext("2d");
    if(!ctx)return stop();
    canvas.width=innerWidth;canvas.height=innerHeight;
    canvas.setAttribute("aria-hidden","true");
    canvas.style.cssText="position:fixed;inset:0;pointer-events:none;z-index:90";
    document.body.append(canvas);
    const n=Math.min(1450,Math.round(innerWidth*1.7));
    const dots=Array.from({length:n},(_,i)=>{
      const u=i/n, a=i*2.399963;
      const [x,y]=source[Math.floor(u*source.length)];
      const [tx,ty]=dest[Math.floor(Math.max(0,Math.min(.999,u+.04*Math.cos(a)))*dest.length)];
      return {x,y,tx,ty,dx:Math.sin(a)*26,dy:Math.cos(a)*22+(kind==="chat"?45:0),
        delay:.12*(kind==="graph"?u:y/innerHeight)+.08*(i%9)/9,size:1+i%4*.32};
    });
    fade=target.animate([{clipPath:kind==="graph"?"inset(0 100% 0 0)":"inset(0 0 100% 0)",opacity:0},
      {clipPath:"inset(0)",opacity:1}],{delay:165,duration:465,easing:"ease-out",fill:"backwards"});
    player=animate(0,1,{duration:.67,ease:"linear",onComplete:stop,onUpdate:t=>{
      ctx.clearRect(0,0,canvas.width,canvas.height);
      for(const d of dots){
        const f=(t-d.delay)/.8,k=smooth(f),arc=Math.sin(Math.PI*k);
        if(k===1)continue;
        ctx.globalAlpha=.72*(1-smooth((f-.62)/.38));
        ctx.fillStyle=d.dx>13?"#8562e7":d.dx<0?"#2381e8":"#2abce4";
        ctx.fillRect(d.x+(d.tx-d.x)*k+arc*d.dx,d.y+(d.ty-d.y)*k+arc*d.dy,d.size,d.size);
      }
    }});
  }
  for(const event of ["resize","pointerdown","wheel","keydown","touchstart"])window.addEventListener(event,stop,{capture:true,passive:true});
  frame=requestAnimationFrame(show);
  return stop;
}

export function useParticleTransition(ref,key){
  const pending=useRef(null);
  useLayoutEffect(()=>{
    const next=pending.current;
    pending.current=null;
    if(next&&ref.current&&performance.now()-next.time<750)return flow(ref.current,next.points,next.kind);
  },[key,ref]);
  return kind=>{
    if(!ref.current||document.hidden||matchMedia("(prefers-reduced-motion: reduce)").matches)return;
    const points=trace(ref.current,scenes[kind][0]);
    if(points.length)pending.current={kind,points,time:performance.now()};
  };
}
