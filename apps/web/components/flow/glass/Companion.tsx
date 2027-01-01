import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Quiet } from "./Quiet";
import { Sheet } from "./Sheet";
import { Answers } from "./Answers";

import { Mic, Square } from "lucide-react";
import { useVoice } from "@/lib/guide/voice";
import { useFlow } from "../ui";
import { companions, portrait } from "./portraits";
// Keep the recognizer in the same consent boundary as the existing Coach.
// Results go into the current draft. Only the composer can send it.
function Dictate({head, append}: {head: HTMLElement; append: (words: string) => void}) {
  const latest = useRef(append);
  latest.current = append;
  const [unavailable, explain] = useState(false);
  const {canTalk, listening, talk, stop, error} = useVoice(words => {
    if (head.isConnected && !document.hidden && !document.querySelector('a[href^="tel:"]')) latest.current(words);
  });
  useEffect(() => {
    function pause() {
      if (document.hidden || !head.isConnected || document.querySelector('a[href^="tel:"]')) stop();
    }
    const observer = new MutationObserver(pause);
    observer.observe(document.body, {subtree:true, childList:true});
    document.addEventListener("visibilitychange", pause);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", pause);
      stop();
    };
  }, [head, stop]);
  return <>
    <Quiet aria-label={listening ? "Stop dictation" : "Talk"}
      title="Dictate with your browser. Review the words before sending."
      onClick={() => canTalk ? void talk() : explain(true)}>
      {listening ? <Square/> : <Mic/>}
    </Quiet>
    {(unavailable || error) && <output>Dictation unavailable. You can still type.</output>}
  </>;
}

export function Companion({storageKey, options, append}: {
  storageKey:string; options:()=>void; append:(words:string)=>void;
}) {
  const marker = useRef<HTMLSpanElement>(null);
  const [head, mount] = useState<HTMLElement | null>(null);
  const [panel, open] = useState<"people" | "answers" | null>(null);
  const [name, pick] = useState("Liora");
  const {mock} = useFlow();
  useEffect(()=>{
    try {
      const n = localStorage.getItem(storageKey+".portrait");
      if (n && companions.includes(n)) pick(n);
    } catch { /* The portrait can still change for this session. */ }
    const parent=marker.current?.parentElement;
    if (!parent || document.documentElement.dataset.look !== "glass") return;
    function sync(){
      const node=parent?.querySelector<HTMLElement>(".coach-space:not([hidden]) .coach-head");
      mount(node ?? null);
      if(!node) open(null);
    }
    sync();
    const observer=new MutationObserver(sync);
    observer.observe(parent,{subtree:true,childList:true,attributes:true,attributeFilter:["hidden"]});
    return ()=>observer.disconnect();
  },[storageKey]);
  return <>
    <span ref={marker} hidden />
    {head && createPortal(<div className="print-head">
      <Quiet aria-label={"Choose a portrait, "+name} onClick={()=>open("people")}>
        <img src={portrait(name)} alt="" width="62" height="62" />
        <span>{name}</span>
      </Quiet>
      <Quiet onClick={()=>open("answers")}><strong>{mock ? "Practice" : "Your providers"}</strong></Quiet>
      <Dictate head={head} append={append}/>
      {panel==="people" && <Sheet title="Who sits with you?" close={()=>open(null)}>
        <div className="print-folk">
          {companions.map(n=><Quiet key={n} aria-pressed={name===n} onClick={(event)=>{
            pick(n);
            try {localStorage.setItem(storageKey+".portrait",n);} catch { /* Session only. */ }
            event.currentTarget.closest("dialog")?.close();
          }}><img src={portrait(n)} alt="" loading="lazy" width="160" height="160" />{n}</Quiet>)}
        </div>
      </Sheet>}
      {panel==="answers" && <Answers close={()=>open(null)} options={()=>{open(null);options();}}/>}
    </div>,head)}
  </>;
}
