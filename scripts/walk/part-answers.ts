// Local only. Browser speech and authenticated HTTP responses are deterministic doubles.
import { chromium, expect } from "@playwright/test";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
const out=resolve(process.argv[2]??"../reports/kit/answers");
mkdirSync(out,{recursive:true});
const web=resolve("apps/web");
const folder=mkdtempSync(resolve(tmpdir(),"answers-walk-"));
const entry=folder+"/fixture.tsx";
writeFileSync(entry,`
import {createRoot} from "${web}/node_modules/react-dom/client";
import {createElement as h} from "${web}/node_modules/react";
import {Coach} from "${web}/components/flow/Coach";
import {Drafts,openDrafts} from "${web}/components/flow/Pages";
import {Context} from "${web}/components/flow/ui";
import {calendar} from "${web}/lib/insforge/flow/dates";
import "${web}/components/flow/flow.css";
import {NoticeOwner} from "${web}/lib/first-words-client";
const view={uid:"example",id:"",mock:false,screen:"coach",cal:calendar("UTC"),
  rows:{coach_settings:[],memories:[]},memoryReview:[],run:()=>{},go:()=>{}};
window.speechSynthesis.speak=u=>{window.spoken=u};
window.speechSynthesis.cancel=()=>{};
window.speechSynthesis.getVoices=()=>[];
createRoot(document.querySelector("#coach")).render(h(Context.Provider,{value:view},
  h(NoticeOwner.Provider,{value:view.uid},h(Drafts.Provider,{value:openDrafts(view.uid)},h(Coach)))));
`);
const result=await Bun.build({entrypoints:[entry],target:"browser",tsconfig:web+"/tsconfig.json",define:{"process.env":"{}","process.env.NEXT_PUBLIC_TEMPO_PART_ANSWERS":'"1"',"process.env.NODE_ENV":'"production"'}});
if(!result.success)throw new AggregateError(result.logs,result.logs.join("\n"));
const css=readFileSync(web+"/app/globals.css","utf8").match(/--tp-[\w-]+:\s*[^;{}]+;/g)??[];
const vars=new Map<string,string>();
for(const prop of css){const key=prop.split(":")[0];if(!vars.has(key))vars.set(key,prop);}
const browser=await chromium.launch({args:["--no-sandbox"]});
try{
 for(const width of [390,1280,768,1440]){
   const page=await browser.newPage({viewport:{width,height:760},reducedMotion:"reduce",permissions:["clipboard-read","clipboard-write"]});
   page.on("pageerror",e=>console.error(e.stack));
   page.setDefaultTimeout(7500);
   const rtl=width===768;
   const turn={id:"ccce1ea6-3cf6-4f69-be0a-93fcaf094240",content:rtl?"אפשר להתחיל בשער הצפוני [S1]. אחר כך לפנות שמאלה.":"Start at the north gate [S1]. Then follow the blue trail to the lake [S2].", sources:[
 {ref:"S1",id:"a",kind:"file",name:rtl?"מפת הפארק":"Park map"},
 {ref:"S2",id:"b",kind:"link",name:"Trail guide"}]};
   const votes:unknown[]=[];
   await page.route("**/*",route=>{
     const req=route.request();
     if(req.url()==="http://localhost/")return route.fulfill({contentType:"text/html",body:`<!doctype html><html dir="${width===768?"rtl":"ltr"}"><style>:root{${[...vars.values()].join("")}}*{box-sizing:border-box}.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}body{font:18px system-ui;margin:0;color:var(--tp-ink)}</style><body class="tf" data-tempo-flow data-screen="coach"><aside class="rail"></aside><main><header class="topbar"></header><div class="content"><fieldset id="coach"></fieldset></div></main><nav class="dock"></nav></body></html>`});
     if(req.method()!=="POST")return route.abort();
     const data=req.postDataJSON();
     if(data.op==="first_words")return route.fulfill({json:{...data,allowed:true}});
     if(data.op==="threads")return route.fulfill({json:{chats:data.archived?[]:[{id:turn.id,title:"Trail chat",updatedAt:Date.now()}]}});
     if(data.op==="open")return route.fulfill({json:{chat:{turns:[
       {id:"question",role:"user",content:"Which trail?"},{...turn,role:"assistant"}
     ]}}});
     if(data.op==="proposals.list")return route.fulfill({json:{proposals:[]}});
     if(data.op==="ask")return route.fulfill({json:{answerId:turn.id,text:turn.content,sources:turn.sources,
       meta:{intensity:"fast",byok:false},saved:true,proposals:[],forget:[]}});
     if(data.op==="answerVote")votes.push(data);
     return route.fulfill({json:{ok:true,details:[
      {ref:"S1",id:"a",kind:"file",verified:true,date:1798000000000,passage:"The walk starts at the north gate. A bench is nearby."},
      {ref:"S2",id:"b",kind:"link",verified:true,date:1798100000000,passage:"Blue signs lead to the lake.",url:"https://example.org/"}
     ]}});
   });
   async function loadCoach(){
   await page.goto("http://localhost/");
   for(const file of result.outputs)if(file.path.endsWith(".css"))await page.addStyleTag({content:await file.text()});
   await page.addScriptTag({type:"module",content:await result.outputs[0].text()});
   }
   await loadCoach();
   const button=(name:string)=>page.getByRole("button",{name,exact:true});
   const fits=async()=>expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
   const message=page.getByRole("textbox",{name:"Message",exact:true});
   const sheet=page.getByRole("dialog");
   await message.fill("Which trail?");
   await button("Send").click();
   await button("Copy").waitFor();
   const row=page.getByRole("group",{name:"Answer actions"});
   const positions=await row.locator(":scope > button, summary").evaluateAll(nodes=>nodes.map(node=>{
     const {x,y,bottom}=node.getBoundingClientRect();
     return {x,y,bottom};
   }));
   console.log(width,positions);
   expect(positions).toHaveLength(6);
   expect(new Set(positions.map(p=>p.y)).size).toBe(1);
   const top=await page.locator('[data-component="Composer"]').evaluate(el=>el.getBoundingClientRect().top);
   for(const p of positions)expect(p.bottom).toBeLessThanOrEqual(top);
   await expect(row).toBeInViewport({ratio:1});
   await fits();
   await page.screenshot({path:out+"/"+width+".png"});
   await button("Copy").click();
   await expect(page.getByText("Copied.")).toBeVisible();
   expect(await page.evaluate(()=>navigator.clipboard.readText())).not.toContain("[S");
   await button("Source 1").press("Enter");
   await expect(page.locator("blockquote").first()).toBeVisible();
   await expect(page.locator("blockquote").first()).toContainText("A bench is nearby.");
   await fits();
   if(width===390)await page.screenshot({path:out+"/sources.png"});
   await page.keyboard.press("Escape");
   await expect(button("Source 1")).toBeFocused();
   await page.getByLabel("More answer options").click();
   await button("Voice and speed").click();
   await page.getByRole("combobox",{name:"Speed",exact:true}).selectOption("1.5");
   await button("Save").click();
   await button("Read aloud").click();
   await expect(page.locator("mark")).toBeVisible();
   expect(await page.evaluate(()=>Reflect.get(window,"spoken").rate)).toBe(1.5);
   await button("Stop reading").click();
   await expect(page.locator("mark")).toHaveCount(0);
   await button("Helpful").click();
   await expect(button("Helpful")).toHaveAttribute("aria-pressed","true");
   await button("Helpful").click();
   await expect(button("Helpful")).toHaveAttribute("aria-pressed","false");
   await button("Not helpful").click();
   await sheet.getByRole("button",{name:"Help is available"}).click();
   await expect(sheet.getByRole("alert")).toBeVisible();
   await sheet.getByRole("alert").getByRole("button",{name:"Close"}).click();
   await sheet.locator("textarea").fill("I want to kill myself");
   await expect(sheet.getByText("Help is available")).toBeVisible();
   expect(votes.length).toBe(2);
   await expect(sheet.getByRole("alert")).toHaveCount(1);
   await expect(button("Save feedback")).toHaveCount(0);
   await sheet.getByRole("alert").getByRole("button",{name:"Close"}).click();
   await expect(sheet).toHaveCount(0);
   await button("Not helpful").click();
   const reason=sheet.locator("textarea");
   await expect(reason).toHaveValue("I want to kill myself");
   await reason.fill("Shorter");
   await page.keyboard.press("Escape");
   await message.fill("Keep my draft");
   await button("Try again").click();
   await expect(message).toHaveValue("Keep my draft");
   await loadCoach();
   await expect(message).toHaveValue("Keep my draft");
   await button("Your chats").click();
   await page.getByTitle("Trail chat",{exact:true}).click();
   await button("Not helpful").click();
   await expect(reason).toHaveValue("Shorter");
   await reason.fill("I’m dying after leg day");
   await sheet.getByRole("alert").getByRole("button",{name:"Close"}).click();
   await button("Save feedback").click();
   await expect(button("Not helpful")).toHaveAttribute("aria-pressed","true");
   expect(votes.at(-1)).toMatchObject({vote:-1,reason:"I’m dying after leg day"});
   await button("Not helpful").click();
   await expect(button("Not helpful")).toHaveAttribute("aria-pressed","false");
   await button("Not helpful").click();
   await reason.fill("Shorter");
   await button("Save feedback").click();
   await expect(button("Not helpful")).toHaveAttribute("aria-pressed","true");
   expect(votes.at(-1)).toMatchObject({vote:-1,reason:"Shorter"});
   await message.fill("");
   await page.getByLabel("More answer options").click();
   await button("Try again").click();
   await expect(message).toHaveValue("Which trail?");
   await page.close();
   console.log(width,"passed");
 }
}finally{await browser.close();}
