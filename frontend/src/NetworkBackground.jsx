import React, {useEffect, useRef} from "react";

// Keep the original artwork as the texture, including its out-of-focus layer.
const vertex = `#version 300 es
out vec2 uv;
void main(){
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  uv = vec2(p.x, 1.0-p.y);
  gl_Position = vec4(2.0*p-1.0, 0.0, 1.0);
}`;

const fragment = `#version 300 es
precision highp float;
in vec2 uv;
uniform float time;
uniform sampler2D artwork;
out vec4 color;
void main(){
  float t = time * 0.32;
  // Anchor the perimeter so the texture never stretches beyond the canvas.
  vec2 envelope = 4.0*uv*(1.0-uv);
  vec2 drift = vec2(sin(uv.y*8.0+t)+0.4*sin(uv.x*13.0-t*1.3),
                    cos(uv.x*10.0-t*0.8)+0.4*sin(uv.y*11.0+t*1.4));
  vec2 p = uv + envelope*drift*vec2(0.016,0.023);
  vec3 base = texture(artwork,p).rgb;
  // Isolate fine blue edges so the light misses the pale background.
  vec2 d = 5.0/vec2(textureSize(artwork,0));
  float around = 0.25*(texture(artwork,p+d).r+texture(artwork,p-d).r+
                 texture(artwork,p+vec2(d.x,-d.y)).r+texture(artwork,p+vec2(-d.x,d.y)).r);
  float mask = smoothstep(0.015,0.19,around-base.r);
  float wave = 0.5+0.5*cos(p.x*30.0-p.y*12.0+sin(p.y*8.0)-time*1.35);
  vec3 light = mix(base,vec3(0.02,0.43,0.86),mask*pow(wave,8.0)*0.46);
  color = vec4(mix(light,vec3(247.,249.,252.)/255.,0.58),1.);
}`;

function shader(canvas, image) {
  const gl = canvas.getContext("webgl2",{alpha:false,antialias:false,depth:false});
  if (!gl) return;
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
    const stage = gl.createShader(type);
    gl.shaderSource(stage,source);
    gl.compileShader(stage);
    gl.attachShader(program,stage);
    gl.deleteShader(stage);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return;
  }
  gl.useProgram(program);
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D,texture);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
  const clock = gl.getUniformLocation(program,"time");
  return {
    draw(t) {
      gl.viewport(0,0,canvas.width,canvas.height);
      gl.uniform1f(clock,t);
      gl.drawArrays(gl.TRIANGLES,0,3);
    },
    dispose() {
      gl.deleteTexture(texture);
      gl.deleteProgram(program);
    }
  };
}

export function NetworkBackground() {
  const ref = useRef(null);
  useEffect(()=>{
    const canvas=ref.current;
    const reduced=matchMedia("(prefers-reduced-motion: reduce)");
    const image=new Image();
    let renderer,frame,last=0;
    function animate(now) {
      if(now-last>=32) {
        renderer.draw(now/1000);
        last=now;
      }
      frame=requestAnimationFrame(animate);
    }
    function sync() {
      cancelAnimationFrame(frame);
      canvas.hidden=!renderer || reduced.matches;
      if(canvas.hidden || document.hidden) return;
      const scale=Math.min(devicePixelRatio, 1920/canvas.clientWidth, 1200/canvas.clientHeight);
      canvas.width=Math.round(canvas.clientWidth*scale);
      canvas.height=Math.round(canvas.clientHeight*scale);
      renderer.draw(performance.now()/1000);
      frame=requestAnimationFrame(animate);
    }
    function start() {
      if(!renderer && !reduced.matches && image.naturalWidth) renderer=shader(canvas,image);
      sync();
    }
    function lost(event) {
      event.preventDefault();
      renderer=undefined;
      sync();
    }
    image.onload=start;
    image.src="/generator-background.png";
    reduced.addEventListener("change",start);
    document.addEventListener("visibilitychange",sync);
    window.addEventListener("resize",sync);
    canvas.addEventListener("webglcontextlost",lost);
    canvas.addEventListener("webglcontextrestored",start);
    return ()=>{
      image.onload=null;
      cancelAnimationFrame(frame);
      reduced.removeEventListener("change",start);
      document.removeEventListener("visibilitychange",sync);
      window.removeEventListener("resize",sync);
      canvas.removeEventListener("webglcontextlost",lost);
      canvas.removeEventListener("webglcontextrestored",start);
      renderer?.dispose();
    };
  },[]);
  return <canvas hidden className="network-canvas" ref={ref} aria-hidden="true"/>;
}

// The landing page uses its original SVG geometry so edges stay straight.
const points=[[22,68,4],[142,154,5],[230,31,3],[342,118,4],[456,44,5],[578,127,4],
  [738,43,3],[72,260,4],[194,365,5],[278,231,3],[378,340,4],[518,283,5],[690,354,4]];
const paths=[[0,1,2,3,4,5,6],[0,7,1,8,3,10,4,11,5,12,6],[7,8,9,10,11,12],[1,9,3,11,5]];

export function HeroNetwork() {
  const ref=useRef(null);
  useEffect(()=>{
    const svg=ref.current;
    const reduced=matchMedia("(prefers-reduced-motion: reduce)");
    const dots=svg.querySelectorAll("circle");
    const lines=svg.querySelectorAll("polyline");
    let frame,last=0;
    function animate(now) {
      if(now-last>=32) {
        const t=now/1000;
        const positions=points.map(([x,y],i)=>{
          const px=x+12*Math.sin(t*0.32+i*2.7);
          const py=y+10*Math.cos(t*0.39+i*1.7);
          dots[i].setAttribute("cx",px);
          dots[i].setAttribute("cy",py);
          return px+","+py;
        });
        paths.forEach((path,i)=>lines[i].setAttribute("points",path.map(n=>positions[n]).join(" ")));
        last=now;
      }
      frame=requestAnimationFrame(animate);
    }
    function sync(){
      cancelAnimationFrame(frame);
      if(!reduced.matches && !document.hidden) frame=requestAnimationFrame(animate);
    }
    sync();
    reduced.addEventListener("change",sync);
    document.addEventListener("visibilitychange",sync);
    return ()=>{
      cancelAnimationFrame(frame);
      reduced.removeEventListener("change",sync);
      document.removeEventListener("visibilitychange",sync);
    };
  },[]);
  return <div className="hero-network" aria-hidden="true">
    <svg ref={ref} viewBox="0 0 760 420" preserveAspectRatio="xMidYMid slice">
      <g className="network-lines">
        {paths.map((path,i)=><polyline key={i} points={path.map(n=>points[n].slice(0,2).join(",")).join(" ")}/>)}
      </g>
      <g className="network-points">
        {points.map(([x,y,r],i)=><circle key={i} cx={x} cy={y} r={r}/>)}
      </g>
    </svg>
  </div>;
}
