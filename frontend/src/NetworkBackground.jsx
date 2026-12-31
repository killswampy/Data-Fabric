import React, {useEffect, useRef} from "react";

const workspace = [
  [27,26],[24,73],[253,222],[585,122],[643,70],[291,314],[750,225],
  [177,490],[386,488],[556,470],[580,546],[18,587],[109,628],[354,717],
  [516,706],[954,614],[1050,712],[340,854],[114,887],[202,1060],[343,1085],
  [604,1032],[1000,998],[706,1148],[205,1247],[381,1317],[485,1350],
  [985,1211],[50,1148],[40,1234],[381,1388],[503,1462],[1265,882],
  [1130,808],[1650,1070],[1320,1500],[-100,342],[-55,997],[77,1510]
];
const landing = [[22,68],[142,154],[230,31],[342,118],[456,44],[578,127],
  [738,43],[72,260],[194,365],[278,231],[378,340],[518,283],[690,354]];

function draw(ctx, hero, time) {
  const width=hero?760:2560, height=hero?420:1463;
  const scale=hero?Math.max(ctx.canvas.width/width,ctx.canvas.height/height):0;
  ctx.setTransform(scale||ctx.canvas.width/width,0,0,scale||ctx.canvas.height/height,
    hero?(ctx.canvas.width-width*scale)/2:0,hero?(ctx.canvas.height-height*scale)/2:0);
  ctx.clearRect(0,0,width,height);
  const points=(hero?landing:workspace).map(([x,y],i)=>{
    const phase=i*2.39996;
    const a=phase+time*(0.19+0.022*(i*7%11));
    const b=phase*1.72+time*(0.17+0.025*(i*3%10));
    const amplitude=(hero?33:86)*(0.65+0.35*Math.sin(phase)**2);
    return {
      x:x+amplitude*(Math.sin(a)+0.3*Math.cos(b*1.6)),
      y:y+amplitude*(Math.cos(b)+0.33*Math.sin(a*1.3)),
      opacity:hero?1:Math.max(0.06,1-x/1540)*(0.58+0.42*Math.sin(phase+1)**2)
    };
  });
  const reach=hero?265:475;
  ctx.lineWidth=hero?1.15:4;
  ctx.strokeStyle=hero?"#138bd6":"#096cb9";
  points.forEach((p,i)=>{
    for(let j=0;j<i;j++){
      const q=points[j];
      const distance=Math.hypot(p.x-q.x,p.y-q.y);
      if(distance>=reach) continue;
      const f=Math.min(1,(reach-distance)/(reach*0.56));
      ctx.globalAlpha=f*f*(3-2*f)*Math.sqrt(p.opacity*q.opacity)*(hero?1:0.66);
      ctx.beginPath();
      ctx.moveTo(p.x,p.y);
      ctx.lineTo(q.x,q.y);
      ctx.stroke();
    }
  });
  points.forEach(({x,y,opacity},i)=>{
    const r=hero?3+i%3:5+(i*7%9);
    ctx.globalAlpha=opacity;
    ctx.fillStyle=hero?"#0876d9":"#0052a6";
    ctx.beginPath();
    ctx.arc(x,y,r,0,2*Math.PI);
    ctx.fill();
    if(!hero){
      ctx.globalAlpha=opacity*0.2;
      ctx.beginPath();
      ctx.arc(x-3,y+3,r*1.55,0,2*Math.PI);
      ctx.fill();
    }
  });
}

export function NetworkBackground({hero=false}) {
  const ref=useRef(null);
  useEffect(()=>{
    const canvas=ref.current;
    const ctx=canvas.getContext("2d");
    if(!ctx)return;
    const reduced=matchMedia("(prefers-reduced-motion: reduce)");
    let frame,last=0;
    function animate(now){
      if(now-last>=32){
        draw(ctx,hero,now/1000);
        last=now;
      }
      frame=requestAnimationFrame(animate);
    }
    function sync(){
      cancelAnimationFrame(frame);
      if(document.hidden||!canvas.clientWidth||!canvas.clientHeight)return;
      const ratio=Math.min(devicePixelRatio,1920/canvas.clientWidth,1200/canvas.clientHeight);
      canvas.width=Math.round(canvas.clientWidth*ratio);
      canvas.height=Math.round(canvas.clientHeight*ratio);
      draw(ctx,hero,reduced.matches?0:performance.now()/1000);
      if(!reduced.matches)frame=requestAnimationFrame(animate);
    }
    const observer=new ResizeObserver(sync);
    observer.observe(canvas);
    reduced.addEventListener("change",sync);
    document.addEventListener("visibilitychange",sync);
    return ()=>{
      observer.disconnect();
      cancelAnimationFrame(frame);
      reduced.removeEventListener("change",sync);
      document.removeEventListener("visibilitychange",sync);
    };
  },[hero]);
  return <canvas ref={ref} className={hero?"hero-canvas":"network-canvas"} aria-hidden="true"/>;
}

export function HeroNetwork(){
  return <div className="hero-network" aria-hidden="true"><NetworkBackground hero/></div>;
}
