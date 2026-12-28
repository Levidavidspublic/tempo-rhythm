import { ChatArtifactView } from "../chat/ChatArtifact";
import { Checkbox } from "../ui/checkbox";
import { type Data, type Item } from "../../lib/dashboards/data";
import type { Block, Dashboard, Source } from "../../lib/dashboards/definition";
import { labels, steps, words as w } from "../../lib/dashboards/words";
import { shift } from "../../lib/insforge/flow/dates";
import { Button, useFlow } from "./ui";
import type { Screen } from "./routes";

const screens:Record<Source,Screen> = {
  open:"tasks",today:"plan",week:"plan",late:"tasks",minutes:"tracking",habits:"habits",checks:"habits",
  projects:"projects",goals:"goals",energy:"energy",events:"calendar",approvals:"rooms",agents:"agentMap",
  notes:"notes",artifacts:"chat",cards:"study",launch:"projects",
};
function weekday(d:string) {
  return new Date(d).toLocaleDateString("en",{weekday:"short",day:"numeric",timeZone:"UTC"});
}

function Contents({block,items}:{block:Block;items:Item[]}) {
  const {tick,run,day,go}=useFlow();
  const shown=items.slice(0,block.settings.limit);
  const done=items.filter(i=>i.done).length;
  switch(block.kind){
    case "number":
      return <strong className="text-6xl font-normal tabular-nums">{block.source==="minutes"?items.reduce((sum,i)=>sum+(i.value??0),0):items.length}</strong>;
    case "progress":
      return <div className="grid gap-3"><span className="text-4xl">{done} / {items.length} {w.done}</span>
        <progress className="w-full accent-(--tp-accent)" aria-label={labels[block.source]} value={done} max={items.length}/></div>;
    case "chart":{
      const max=Math.max(...items.map(i=>i.value??0));
      return <ul className="grid gap-2">{items.map(i=><li key={i.text} className="flex items-center gap-3">
        <span className="w-16 shrink-0">{weekday(i.text)}</span>
        <span className="grow"><span className="block h-3 rounded-full bg-(--tp-accent)" style={{width:100*(i.value??0)/max+"%"}}/></span>
        <span>{i.value}</span></li>)}</ul>;
    }
    case "calendar":
      return <ol className="grid gap-3 md:grid-cols-7">{Array.from({length:7},(_,i)=>{
        const date=shift(day,i);
        return <li key={date} className="min-w-0 border-t border-(--tp-line) pt-2"><strong>{weekday(date)}</strong>
          {items.filter(e=>e.value===i).map((e,j)=><p key={j}>{e.text}</p>)}</li>;
      })}</ol>;
    case "checklist":
      return <ul>{shown.map(({task,text,detail})=>task&&<li key={task._id}>
        <label className="flex min-h-11 cursor-pointer items-center gap-3">
          <Checkbox checked={task.status==="done"} onCheckedChange={()=>run(()=>tick(task))}/>
          <span className={task.status==="done"?"line-through":""}>{text}</span>
          {detail&&<small className="ml-auto shrink-0">{weekday(detail)}</small>}
        </label></li>)}</ul>;
    case "artifact":
      return <>{shown.map((i,n)=>i.artifact&&<ChatArtifactView key={n+i.artifact.program} artifact={i.artifact}/>)}</>;
    case "note":
      return <>{shown.map((i,n)=><article key={n}><strong>{i.text}</strong><p className="whitespace-pre-line">{i.detail}</p></article>)}</>;
    case "timeline":
      return <ol className="grid gap-3 border-l-2 border-(--tp-accent) pl-4">{shown.map((i,n)=><li key={n}><small>{i.detail}</small><div>{i.text}</div></li>)}</ol>;
    case "needs":
    case "agent":
    case "list":
      return <><ul className="grid gap-3">{shown.map((i,n)=><li key={n}>{block.source==="cards"?<details><summary>{i.text}</summary>{i.detail}</details>:
        <><strong>{i.text}</strong>{i.detail&&<p>{i.detail}</p>}</>}</li>)}</ul>
        {(block.kind!=="list"||items.length>shown.length)&&<Button onClick={()=>go(block.kind==="needs"?"needsYou":screens[block.source])}>{block.kind==="needs"?w.review:w.more}</Button>}</>;
  }
}

export function Board({board,data}:{board:Dashboard;data:Data}){
  const {go}=useFlow();
  const first=board.blocks[0].source;
  const visible=board.blocks.filter(b=>data[b.source].length||b.kind==="needs");
  return <section lang="en" className="grid min-w-0 gap-5 wrap-anywhere">
    <header><h2>{board.name}</h2><p>{board.purpose}</p></header>
    {!board.blocks.some(b=>data[b.source].length)?
      <div><Button className="primary" onClick={()=>go(screens[first])}>{steps[first]}</Button></div>:
      <div className={board.layout==="columns"?"grid gap-6 md:grid-cols-2":"grid gap-6"}>
        {visible.map((block,i)=><section key={i+block.source} className={"grid min-w-0 content-start justify-items-stretch gap-3 "+(i===0?"col-span-full rounded-3xl bg-(--tp-accent-wash) p-5 md:p-8":block.kind==="calendar"?"col-span-full":"")}>
          <h3>{labels[block.source]}</h3>
          {data[block.source].length?<Contents block={block} items={data[block.source]}/>:<p>{w.none}</p>}
        </section>)}
      </div>}
  </section>;
}
