
import React,{StrictMode,useLayoutEffect,useState} from "react";import {createRoot} from "react-dom/client";
import {LocaleProvider} from "@/components/providers/LocaleProvider";
import {TpIconSprite} from "@/components/tempo/TpIcon";
import {HabitsScreen} from "@/components/habits/HabitsScreen";
import {HabitSheet,Kb61Gallery} from "@/components/habits/HabitSheet";
const params=new URLSearchParams(location.search);
function Harness(){const [open,setOpen]=useState(false);const [removed,setRemoved]=useState(false);
 window.__kb61.removeInCommit=()=>{setOpen(false);setRemoved(true)};
 useLayoutEffect(()=>{if(removed)window.__kb61.settle(true)},[removed]);
 return <main className="tp-page"><h1>Habit sheet</h1>
 <button id="open-sheet" className="tp-btn tp-btn--secondary" onClick={()=>setOpen(true)}>Open habit</button>
 {open?<HabitSheet id="fixture-habit" title="New habit" initial={{name:"",cadence:"daily"}}
 onSubmit={draft=>{const state=window.__kb61.state;state.calls.push({args:draft});
 if(state.throwNext){state.throwNext=false;throw Error("RAW_BACKEND_DETAIL")}
 return new Promise((resolve,reject)=>state.held.push({resolve,reject}));}}
 onClose={()=>{window.__kb61.state.closes++;setOpen(false)}}/>:null}</main>}
const view=params.get("mode")==="screen"?<main><HabitsScreen/></main>:
 params.get("mode")==="gallery"?<Kb61Gallery/>:<Harness/>;
createRoot(document.getElementById("app")).render(<StrictMode><LocaleProvider><TpIconSprite/>{view}</LocaleProvider></StrictMode>);
