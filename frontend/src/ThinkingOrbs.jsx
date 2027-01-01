import React, {memo, useEffect, useRef, useState} from "react";
import {motion, useReducedMotion} from "motion/react";

// SwiftUI ThinkingOrbsBall, style 0, with the supplied default camera and motion.
const tau = Math.PI * 2;
// Pick once per request, keeping the same movement as the status changes.
export const motions = [
  {speed:1, pitch:.36, waves:1, spread:.22},
  {speed:-.85, pitch:1.15, waves:2, spread:.42},
  {speed:.75, pitch:-.58, waves:2, spread:0},
];
const sphere = Array.from({length:150}, (_, i) => {
  const y = 1 - 2*i/149, r = Math.sqrt(1-y*y);
  return [Math.cos(i*2.399963)*r, y, Math.sin(i*2.399963)*r];
});

export function project(t, size, mode, visit) {
  const tilt = Math.sin(mode.pitch), upright = Math.cos(mode.pitch);
  const a = Math.cos(tau*t), b = Math.sin(tau*t);
  for (const [x,y,z] of sphere) {
    const wave = 1 + .13*Math.sin(tau*(mode.waves*t-mode.spread*(y+1)));
    const back = x*b + z*a;
    const depth = (y*tilt + back*upright)*wave;
    const p = 3.5/(3.5-depth);
    const d = Math.min(1,Math.max(0,(depth+1.1)/2.2));
    const scale = size*.3*wave*p;
    visit((x*a-z*b)*scale, (y*upright-back*tilt)*scale,
      (.4+1.6*d)*p*.85, (.07+.93*d**1.55)*.9);
  }
}

export function fit(size,mode) {
  let extent = 0;
  for (let k=0;k<20;k++) project(k/20,size,mode,(x,y,r,alpha)=>{
    if (alpha>.05 && r>.15) extent=Math.max(extent, Math.max(Math.abs(x),Math.abs(y))+r*.5);
  });
  return Math.max(.55, Math.min(1.7, size*.415/extent));
}

export const Ball = memo(function Ball({size=24}) {
  const [mode] = useState(()=>motions[Math.floor(Math.random()*motions.length)]);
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
      project(time*mode.speed/3600,size,mode,dot);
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
    <Ball size={26}/>
    <motion.span key={label} initial={reduced ? false : {opacity:0,y:3}}
      animate={{opacity:1,y:0}} transition={{duration:.18}}>{label}</motion.span>
  </span>;
}
