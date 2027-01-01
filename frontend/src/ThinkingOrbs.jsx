import React, {memo, useEffect, useRef} from "react";
import {motion, useReducedMotion} from "motion/react";

const tau = Math.PI * 2;
const sphere = Array.from({length:150}, (_, i) => {
  const y = 1 - 2*i/149, r = Math.sqrt(1-y*y);
  return [Math.cos(i*2.399963)*r, y, Math.sin(i*2.399963)*r];
});

// Twinkle (4.6s) and Converge (4.8s), adapted from the supplied Skia loops.
// Keep the two clocks independent. Both share the same 150 particle identities.
export const chatMode = {pitch:.4, combined:true};
const meridians = sphere.map(([x,y,z],i)=>{
  const azimuth=Math.atan2(z,x);
  return [Math.acos(y),Math.cos(azimuth),Math.sin(azimuth),i*.61803398875%1];
});

export function project(t, size, mode, visit) {
  const tilt = Math.sin(mode.pitch), upright = Math.cos(mode.pitch);
  const a = Math.cos(tau*t), b = Math.sin(tau*t);
  const ring=.5-.5*Math.cos(tau*t);
  for (let i=0;i<sphere.length;i++) {
    const [polar,cos,sin,phase]=meridians[i];
    const angle=polar+(Math.PI/2-polar)*ring;
    const r=Math.sin(angle);
    const x=cos*r, y=Math.cos(angle), z=sin*r;
    const blink=(.5+.5*Math.sin(tau*(2*t*4.8/4.6+phase)))**6;
    const radius=mode.combined ? (.55+1.5*blink)*(1-ring)+1.3*ring : .8+.5*ring;
    const alpha=mode.combined ? (.2+.8*blink)*(1-ring)+.9*ring : .9;
    const back = x*b + z*a;
    const depth = (y*tilt + back*upright);
    const p = 3.5/(3.5-depth);
    const d = Math.min(1,Math.max(0,(depth+1.1)/2.2));
    const scale = size*.3*p;
    visit((x*a-z*b)*scale, (y*upright-back*tilt)*scale,
      (.4+1.6*d)*p*radius, (.07+.93*d**1.55)*alpha);
  }
}

export function fit(size,mode) {
  let extent = 0;
  for (let k=0;k<20;k++) project(k/20,size,mode,(x,y,r,alpha)=>{
    if (alpha>.05 && r>.15) extent=Math.max(extent, Math.max(Math.abs(x),Math.abs(y))+r*.5);
  });
  return Math.max(.55, Math.min(1.7, size*.415/extent));
}

const progressMode={pitch:.4,combined:false};
export const Ball = memo(function Ball({size=24}) {
  const mode = progressMode;
  const ref = useRef(null);
  const reduced = useReducedMotion();
  useEffect(()=>{
    const canvas = ref.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const ratio = Math.min(3,window.devicePixelRatio || 1);
    canvas.width = canvas.height = Math.round(size*ratio);
    ctx.scale(canvas.width/size,canvas.height/size);
    ctx.translate(size/2,size/2);
    ctx.fillStyle = getComputedStyle(canvas).color;
    const scale = fit(size,mode), radius = .4*(.55+.45*scale);
    // All points use the same ink, so their compositing order is immaterial.
    function dot(x,y,r,alpha) {
      ctx.globalAlpha=alpha;
      ctx.beginPath();
      ctx.arc(x*scale,y*scale,r*radius,0,tau);
      ctx.fill();
    }
    let frame;
    function draw(time) {
      ctx.clearRect(-size/2,-size/2,size,size);
      project(time/4800,size,mode,dot);
      if (!reduced) frame=requestAnimationFrame(draw);
    }
    draw(performance.now());
    return ()=>cancelAnimationFrame(frame);
  },[size,reduced,mode]);
  return <canvas aria-hidden="true" ref={ref} style={{width:size,height:size}}/>;
});

export function ThinkingOrbs({label}) {
  const reduced = useReducedMotion();
  return <span className="thinking-pill" role="status" title={label}>
    <Ball size={30}/>
    <motion.span key={label} initial={reduced ? false : {opacity:0,y:3}}
      animate={{opacity:1,y:0}} transition={{duration:.18}}>{label}</motion.span>
  </span>;
}
