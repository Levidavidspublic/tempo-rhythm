import { useEffect, useState } from "react";
import { DEFAULT_MODEL_ID, type ModelOption } from "@/lib/ai/models";
import type { ProviderRow } from "@/lib/server/ops/flow/keys";
import type { FlowArea } from "@/lib/insforge/flow/contract";
import { callFlow } from "@/lib/insforge/flow/operations";
import { WritingInput } from "@/components/coach-crisis/WritingField";
import { useFlow } from "../ui";
import { Quiet } from "./Quiet";
import { Sheet } from "./Sheet";

const jobs = ["Chat","Plans","Voice","Agents"];
// Keep server-only provider code out of the web bundle. This is the same
// safe metadata the existing AI providers screen receives, never key values.
export function Answers({close, options, apply, current, choices, save, models}: {
  close:()=>void;
  options:()=>void;
  apply:(id:string)=>void;
  current:string;
  models:ModelOption[];
  choices:Record<string,string>;
  save:(job:string,id:string)=>void;
}) {
  const {mock,go} = useFlow();
  const [job,choose]=useState(jobs[0]);
  const [query,search]=useState("");
  const [rows,set]=useState<ProviderRow[]>();
  const [failed,fail]=useState(false);
  useEffect(()=>{
    if(mock) return;
    let active=true;
    callFlow<{providers:ProviderRow[]}>("keys" as FlowArea,"providers").then(
      result=>{if(active)set(result.providers);},
      ()=>{if(active)fail(true);},
    );
    return ()=>{active=false;};
  },[mock]);
  const selected = choices[job] ?? (job === "Chat" ? current : models[0]?.id ?? DEFAULT_MODEL_ID);
  const known = models.some(m => m.id === selected);
  const filter=query.trim().toLowerCase();
  return <Sheet title="Who answers?" close={close}>
    <fieldset className="print-jobs" aria-label="Job">
      {jobs.map(j=><Quiet key={j} aria-pressed={j===job} onClick={()=>choose(j)}>{j}</Quiet>)}
    </fieldset>
    {mock ? <p>Practice sends no words to a model. Provider choices are available after sign-in.</p>
    : <div className="print-answers">
      <label>{job} model
        <select autoComplete="off" value={selected} onChange={event=>save(job,event.target.value)}>
          {!models.length && <option value={DEFAULT_MODEL_ID}>Waiting for model list…</option>}
          {models.length > 0 && !known && <option value={selected} disabled>Unavailable</option>}
          {models.map(m=>
            <option key={m.id} value={m.id}>{m.id === DEFAULT_MODEL_ID ? "Tempo AI" : m.label}{m.byok ? " · your key" : ""}</option>)}
        </select>
      </label>
      <Quiet disabled={!known} onClick={()=>apply(selected)}>Use for {job} in Coach</Quiet>
      <Quiet onClick={options}>Settings</Quiet>
      <details>
        <summary>How this works</summary>
        <p>These choices apply to your next Coach messages. Reloading clears the presets. Background jobs keep their own settings.</p>
        <p>Tempo uses its configured model unless you select a model on your own key.</p>
      </details>
      <h3>Your providers</h3>
      {failed ? <p>Couldn’t load your providers.</p> : !rows ? <output>Loading providers…</output> : <>
        <label>Find a provider or saved model
          <WritingInput type="search" autoComplete="off" value={query} onChange={e=>search(e.target.value)}/>
        </label>
        {rows.map(row=>{
          const all = row.name.toLowerCase().includes(filter);
          const models = row.keys.flatMap(key=>key.models.filter(m=>all || m.toLowerCase().includes(filter)).map(m=>({model:m,key:key.label})));
          if(!all && !models.length)return null;
          return <details key={row.id} open={filter ? true : undefined}>
            <summary>{row.name} · {row.connected ? "Key saved" : "No key"}</summary>
            {models.map(({model,key},i)=><p key={i}>{key} · {model}</p>)}
            <p>{row.id==="custom" ? "The address you configure receives the words." : "When selected, "+row.name+" receives the words."}</p>
          </details>;
        })}
        <Quiet onClick={()=>{close();go("aiKeys");}}>Manage keys and compatible addresses</Quiet>
      </>}
      <p>Local models need a connected desktop runtime. None is connected here.</p>
    </div>}
  </Sheet>;
}
