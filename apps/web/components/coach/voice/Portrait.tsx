"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Aron from "./characters/Aron.json";
import Liora from "./characters/Liora.json";
import Juno from "./characters/Juno.json";

import Tavi from "./characters/Tavi.json";
import Idris from "./characters/Idris.json";
import Nilo from "./characters/Nilo.json";
import Bram from "./characters/Bram.json";
import Emil from "./characters/Emil.json";
import Tamsin from "./characters/Tamsin.json";
import Ayo from "./characters/Ayo.json";
import Marit from "./characters/Marit.json";
import Dalia from "./characters/Dalia.json";

export const cast = [Aron, Liora, Juno, Tavi, Idris, Nilo, Bram, Emil, Tamsin, Ayo, Marit, Dalia];
export type Guide = typeof Aron;
export const poses = ["Idle","Listening","Thinking","Speaking","Glad","Calm"] as const;
type Pose = typeof poses[number];
type Ink = CanvasRenderingContext2D;
const paths = new Map<string,Path2D>();

// Each layer uses palette indices, paper (w), fine cuts (p) or a contour (n).
function layer(c:Ink,g:Guide,lines:string[]) {
  for(const line of lines){
    const code=line[0];
    let path=paths.get(line);
    if(!path){ path=new Path2D(line.slice(1)); paths.set(line,path); }
    c.fillStyle=g.palette[+code] ?? "white";
    if(code!=="n" && code!=="p") c.fill(path);
    c.strokeStyle=code==="p"?"#ffffff99":g.palette[0];
    c.lineWidth=code==="p"?1:1.55;
    c.stroke(path);
  }
}

// Deterministic short cuts in the ink, with no external texture.
const grain = Array.from({length:680},(_,i)=>[i*73.37%200,i*i*1.173%200,1+i%6]);
export function draw(c:Ink,g:Guide,state:Pose,t:number,volume:number) {
  const [lean,width,height,build]=g.pose;
  const {breath,tilt,sway}=g.idle;
  const wave=Math.sin(t*1.65);
  const nod=state==="Listening"?6:state==="Thinking"?-8:state==="Glad"?-4:0;
  const smile=state==="Glad";
  const closed=state==="Calm" || (t+1)%4.1<.14;
  c.save();
  c.scale(c.canvas.width/200,c.canvas.height/200);
  c.fillStyle="white";c.fillRect(0,0,200,200);
  c.lineCap=c.lineJoin="round";
  const ink=(...lines:string[])=>layer(c,g,lines);
  c.translate(sway*Math.sin(t*.92),wave*breath);
  ink(...g.back);
  c.save();
  c.translate(100,0);c.scale(build,1);c.translate(-100,0);
  ink("1M81 93L79 130L62 145L104 177L135 135L117 125L117 96Z","0M81 102L118 100L116 121L94 131L79 119Z",...g.coat);
  c.restore();
  c.save();
  c.translate(100,114+nod*.55);
  c.rotate((lean+nod+tilt*wave)*Math.PI/180);
  c.scale(width,height);c.translate(-100,-114);
  ink("1M72 74Q57 64 63 84L74 96L129 95Q149 66 128 74Z",
    "1M67 63Q70 28 103 31Q139 33 132 75L126 98Q120 111 103 119L95 119Q78 111 73 97Z");
  c.fillStyle="#44244939";
  c.fill(new Path2D("M69 68L83 75L76 87L96 115L103 118L94 118L74 100Z M109 67L126 66L128 73L111 73Z M99 79L93 94L104 96Z"));
  c.fillStyle="#30214540";
  c.fill(new Path2D("M74 89L84 97L94 116L78 104Z M97 87L94 94L99 92Z"));
  ink("nM98 81L95 92L100 94L104 92M78 90l5 -2M113 88l5 2",...g.hair,...g.details);
  for(const side of [-1,1]){
    c.save();c.translate(100+side*15,79);c.scale(side,1);
    if(closed||smile) ink(smile?"0M-8 1Q1 -10 11 0Q1 -5 -8 1":"nM-8 0Q1 6 10 -1");
    else {
      ink("wM-8 1Q0 -7 10 -2Q4 6 -8 1Z","0M-8 1Q-1 -8 12 -4L9 -2Q0 -5 -8 1");
      c.save();c.translate(state==="Thinking"?-2*side:0,state==="Listening"?1:state==="Thinking"?-1:0);
      ink("0M-3 -3Q4 -6 3 1Q1 6 -3 2Z");
      c.fillStyle="white";c.fillRect(-2,-2,1.8,1.8);c.restore();
    }
    c.translate(0,smile?-3:state==="Thinking"?side*3:state==="Listening"?-2:0);
    ink("0M-9 -9Q2 -14 12 -9L3 -11L-8 -8Z");
    c.restore();
  }
  c.translate(100,104);
  const gap=state==="Speaking"?volume*10:smile?4:0;
  const bend=smile?7:state==="Thinking"?-2:3;
  c.fillStyle=g.palette[0];c.strokeStyle=c.fillStyle;
  c.beginPath();c.moveTo(-10,0);c.quadraticCurveTo(0,bend-gap,10,0);
  c.quadraticCurveTo(0,bend+gap, -10,0);c.fill();c.stroke();
  if(gap>3)ink("pM-4 0L4 0");
  c.restore();
  ink(...g.prop);
  c.restore();
  c.save();c.scale(c.canvas.width/200,c.canvas.height/200);
  c.beginPath();
  for(const [x,y,length] of grain){c.moveTo(x,y);c.lineTo(x+length,y-.55)}
  c.lineWidth=.48;c.strokeStyle="#ffffff38";c.stroke();c.restore();
}

// Connect the same analyser as the Pocket playback monitor. Read only the current frame.
export function meter(node:AnalyserNode) {
  const samples=new Float32Array(node.fftSize);
  return ()=>{
    node.getFloatTimeDomainData(samples);
    let sum=0;
    for(const v of samples)sum+=v*v;
    return Math.min(1,Math.sqrt(sum/samples.length)*32);
  };
}

export function Portrait({guide,state,monitor}:{guide:Guide;state:Pose;monitor?:AnalyserNode}) {
  const ref=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    const canvas=ref.current;
    const c=canvas?.getContext("2d");
    if(!c)return;
    const motion=matchMedia("(prefers-reduced-motion: reduce)");
    const level=monitor && meter(monitor);
    let id=0,last=-Infinity;
    function frame(ms:number){
      if(document.hidden||!c)return;
      const t=motion.matches?0:ms/1000;
      if(ms-last>=1000/30){
        draw(c,guide,state,t,motion.matches?.5:level?.()??(.5+.45*Math.sin(24*t)));
        last=ms;
      }
      if(!motion.matches)id=requestAnimationFrame(frame);
    }
    function reset(){cancelAnimationFrame(id);last=-Infinity;frame(performance.now())}
    reset();
    document.addEventListener("visibilitychange",reset);
    motion.addEventListener("change",reset);
    return ()=>{cancelAnimationFrame(id);document.removeEventListener("visibilitychange",reset);motion.removeEventListener("change",reset)};
  },[guide,state,monitor]);
  return <canvas aria-hidden="true" ref={ref} width={480} height={480} style={{width:"min(100%, 220px)",display:"block",height:"auto"}}/>;
}
