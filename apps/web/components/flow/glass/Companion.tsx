import { useEffect, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { Quiet } from "./Quiet";
import { Sheet } from "./Sheet";
import { Answers } from "./Answers";

import { Mic, Square } from "lucide-react";
import { useVoice } from "@/lib/guide/voice";
import { useFlow } from "../ui";
import { DEFAULT_MODEL_ID, type ModelOption } from "@/lib/ai/models";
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
  const [models, list] = useState<ModelOption[]>([]);
  const [selected, active] = useState<string>();
  const current = selected ?? models[0]?.id ?? DEFAULT_MODEL_ID;
  const model = models.find(m => m.id === current);
  useEffect(() => {
    if (!head || mock) return;
    const controller = new AbortController();
    fetch("/api/chat", {
      method:"POST",
      headers:{"content-type":"application/json","x-tempo-session":"1"},
      body:JSON.stringify({op:"models"}),
      signal:controller.signal,
    }).then(async response => {
      if (!response.ok) return;
      const result = await response.json();
      if (!controller.signal.aborted && Array.isArray(result.models)) list(result.models);
    }).catch(()=>{ /* The standard Settings picker stays available. */ });
    return () => controller.abort();
  }, [head, mock]);
  const [choices, save] = useState<Record<string,string>>({});
  const selector = ".coach-scroll .coach-tools + label [role=combobox][data-value]";
  // The shared chat owns the model. Apply a preset only through its enabled
  // picker, leaving Settings open for manual selection if the list changed.
  function apply(id: string) {
    if (id === current) return open(null);
    flushSync(() => { open(null); options(); });
    const picker = head?.parentElement?.querySelector<HTMLButtonElement>(selector);
    if (!picker?.isConnected || picker.matches(":disabled")) return;
    picker.focus();
    picker.dispatchEvent(new KeyboardEvent("keydown", {key:"ArrowDown", bubbles:true}));
    requestAnimationFrame(() => {
      if (!picker.isConnected || picker.matches(":disabled") || picker.getAttribute("aria-expanded") !== "true") return;
      const list = document.getElementById(picker.getAttribute("aria-controls") ?? "");
      const items = list?.querySelectorAll<HTMLElement>('[role=option]:not([aria-disabled=true])');
      Array.from(items ?? []).find(item => item.dataset.value === id)?.click();
    });
  }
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
      const select = node?.parentElement?.querySelector<HTMLElement>(selector);
      if(select?.textContent && select.dataset.value) {
        active(select.dataset.value);
      }
    }
    sync();
    const observer=new MutationObserver(sync);
    observer.observe(parent,{subtree:true,childList:true,attributes:true,attributeFilter:["hidden","data-value"]});
    return ()=>observer.disconnect();
  },[storageKey]);
  return <>
    <span ref={marker} hidden />
    {head && createPortal(<div className="print-head">
      <Quiet aria-label={"Choose a portrait, "+name} onClick={()=>open("people")}>
        <img src={portrait(name)} alt="" width="62" height="62" />
        <span>{name}</span>
      </Quiet>
      <Quiet onClick={()=>open("answers")}><strong>{mock ? "Practice" : current === DEFAULT_MODEL_ID ? "Tempo AI" : model?.label ?? current}</strong></Quiet>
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
      {panel==="answers" && <Answers models={models} current={current} choices={choices} apply={apply}
        save={(job,id)=>save(previous=>({...previous,[job]:id}))}
        close={()=>open(null)} options={()=>{open(null);options();}}/>}
    </div>,head)}
  </>;
}
