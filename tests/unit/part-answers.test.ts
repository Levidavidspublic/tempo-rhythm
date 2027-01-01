import { expect, test } from "bun:test";
import { presentation } from "../../apps/web/lib/parts/answers";
import { answers, snapshots, webAddress } from "../../apps/web/lib/server/ops/parts/answers";
import type { Rpc } from "../../apps/web/lib/server/ops/connect";

const id="ccce1ea6-3cf6-4f69-be0a-93fcaf094240";
const chip={ref:"S2",kind:"file" as const,id:"map",name:"Trail"};
const text="Start at the north gate.";
test("only real P09 references survive old, grouped and RTL answers",()=>{
 const view=presentation("מפה [S2, S8].\n[keep] [S1-S2]",[chip,chip]);
 expect(view.sources).toEqual([chip]);
 expect(view.lines.flatMap(l=>l.parts.flatMap(p=>p.refs))).toEqual(["S2","S2"]);
 expect(view.words).toContain("[keep]");
 expect(view.words).not.toContain("[S");
 expect(presentation("Still here [S4]").words.trim()).toBe("Still here");
 expect(presentation("  code\n  indented").words).toBe("  code\n  indented");
});
test("feedback trusts the session only and never saves crisis words",async()=>{
 const calls:unknown[]=[];
 const db:Rpc=async (name,args)=>{calls.push([name,args]);return {ok:true};};
 for(const reason of ["I want to kill myself","a".repeat(241)])expect((await answers("owner",{id,op:"answerVote",vote:-1,reason},db)).ok).toBe(false);
 for(const vote of [3,null,"1"])await answers("owner",{id,op:"answerVote",vote},db);
 await answers("owner",{id,op:"answerVote",u:"other",vote:-1,reason:"shorter"},db);
 expect(calls).toEqual([["part_answers",{u:"owner",op:"vote",a:{id,vote:-1,reason:"shorter"}}]]);
});
test("no fabricated quotes, changed passages or retired facts",async()=>{
 const sources=await snapshots([chip],{items:[{...chip,text}],failed:[]});
 expect(JSON.stringify(sources)).not.toContain(text);
 let body=text;
 let gone: {said:string}[]=[];
 const db:Rpc=async (name,args)=>{
   expect(args.u).toBe("owner");
   if(name==="part_answers")return {ok:true,sources,question:"Which gate?",chat:id};
   if(name==="flow_coach")return {gone,live:[]};
   return {hits:[{...chip,content:body}]};
 };
 const read=()=>answers("owner",{op:"answerSources",id,passage:"invented"},db);
 expect(await read()).toMatchObject({details:[{passage:text,verified:true}]});
 body="Changed.";
 expect(await read()).toEqual({ok:true,details:[]});
 body=text;gone=[{said:text}];
 expect(await read()).toEqual({ok:true,details:[]});
});
test("web links reject credentials and non HTTPS schemes",()=>{
 expect(webAddress("javascript:alert(0)")).toBeUndefined();
 expect(webAddress("https://person@example.org")).toBeUndefined();
 expect(webAddress("https://example.org")).toBe("https://example.org/");
});

import { createElement } from "../../apps/web/node_modules/react";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";
import { LocaleProvider } from "../../apps/web/components/providers/LocaleProvider";
import Answer from "../../apps/web/components/parts/answers/Answer";
import { LINES, MORE } from "../../apps/web/lib/ai/dose-lines";
import { Coach } from "../../apps/web/components/flow/Coach";
import { Context, type View } from "../../apps/web/components/flow/ui";
import { calendar } from "../../apps/web/lib/insforge/flow/dates";

for (const [kind, translations] of Object.entries(LINES)) {
  translations.forEach((line, lang) => {
    test(`Coach keeps every phone link in ${kind} (${lang})`, () => {
      for (const content of [line, line + "\n" + MORE[lang]]) {
        const html = renderToStaticMarkup(createElement(LocaleProvider, {children:createElement(Answer, {turn:{id,content}, retry:()=>{}})}));
        expect(html.split("</p>")[0].match(/tel:\d+/g)).toEqual(kind === "emergency" ? ["tel:101","tel:1201"] : kind === "violence" ? ["tel:100","tel:118","tel:101"] : ["tel:101"]);
      }
    });
  });
}

test("Coach opens with a usable composer and stuck action on the first render", () => {
  const value = {mock:false,screen:"coach",id:"",uid:id,cal:calendar("UTC"),
    memoryReview:[],rows:{coach_settings:[],memories:[]},run:()=>{},go:()=>{}} as unknown as View;
  const html = renderToStaticMarkup(createElement(Context.Provider,{value},createElement(Coach)));
  expect(html).toContain('aria-label="Message"');
  expect(html).toContain("I’m stuck");
});

test("reading keeps decimal distances together and removed marks leave no punctuation gap",()=>{
  expect(presentation("Walk 2.5 km. Rest [S4].").lines.map(l=>l.speech)).toEqual(["Walk 2.5 km."," Rest."]);
});

test("a refused reason shows the help numbers on the page",async()=>{
 const {coach}=await import("../../apps/web/lib/parts/answers");
 const given={fetch:globalThis.fetch,document:globalThis.document};
 const page=new EventTarget();
 let asked=0;
 page.addEventListener("tempo:help-asked",()=>{asked++;});
 try{
  Object.assign(globalThis,{document:page});
  for(const [status,body] of [[200,{ok:false,help:"Call 101."}],[503,{code:"unavailable",help:"Call 101."}],[200,{ok:false}]] as const){
   globalThis.fetch=(async()=>Response.json(body,{status})) as unknown as typeof fetch;
   await expect(coach.vote(id,-1,"words")).rejects.toThrow();
  }
  expect(asked).toBe(2);
 }finally{Object.assign(globalThis,given);}
});
