import { useEffect, useState } from "react";
import type { ProviderRow } from "@/lib/server/ops/flow/keys";
import type { FlowArea } from "@/lib/insforge/flow/contract";
import { callFlow } from "@/lib/insforge/flow/operations";
import { WritingInput } from "@/components/coach-crisis/WritingField";
import { useFlow } from "../ui";
import { Quiet } from "./Quiet";
import { useNewLook } from "@/components/look/mark";
import { Sheet } from "./Sheet";

// Keep server-only provider code out of the web bundle. This is the same
// safe metadata the existing AI providers screen receives, never key values.
export function Answers({close, options}: {
  close:()=>void;
  options:()=>void;
}) {
  const {mock,go} = useFlow();
  const fresh = useNewLook();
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
  const filter=query.trim().toLowerCase();
  return <Sheet title={fresh ? "Your AI" : "Your providers"} close={close}>
    {mock ? <p>Practice sends no words to a model. Provider choices are available after sign-in.</p>
    : <div className="print-answers">
      {/* One screen decides who answers. A second choice here would have no effect. */}
      <Quiet onClick={()=>{close();go("aiKeys");}}>Choose who answers</Quiet>
      <Quiet onClick={options}>Settings</Quiet>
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
      </>}
      <p>Local models need a connected desktop runtime. None is connected here.</p>
    </div>}
  </Sheet>;
}
