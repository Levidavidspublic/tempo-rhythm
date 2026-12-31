// Standalone walk. The browser uses the actual component and handler with a local identity.
// The database is a fresh, socket-only Postgres. No external service or model is called.
import {execFileSync} from "node:child_process";
import {mkdirSync,mkdtempSync,readdirSync,readFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {chromium,expect} from "@playwright/test";
import type {NextRequest} from "next/server";
import {ownerRoom} from "../../apps/web/lib/server/ops/parts/owner";

const dir=mkdtempSync(join(tmpdir(),"owner-"));
const report=resolve("../reports/kit/owner");
mkdirSync(report,{recursive:true});
const env={...process.env,PGHOST:dir,PGUSER:"postgres",PGDATABASE:"postgres",PGPORT:"55803"};
const command=(name:string,...args:string[])=>execFileSync(name,args,{env,encoding:"utf8",stdio:["ignore","pipe","pipe"]});
const pg=(...args:string[])=>command("pg_ctl","-D",dir+"/data",...args);
const sql=(...args:string[])=>command("psql","-X","-qAt","-v","ON_ERROR_STOP=1",...args).trim();
const uid="00000000-0000-4000-8000-000000000033";
const chatter="00000000-0000-4000-8000-000000000034";
const mail="river@example.invalid";
const identity=async()=>({user:{id:uid,email:"owner@example.invalid",emailVerified:true},gate:{user_id:uid,is_active:true,deleted_at:null,approval_status:"approved"}});
const web=resolve("apps/web");
const bundle=await Bun.build({
  entrypoints:[web+"/components/parts/owner/Owner.tsx"],target:"browser",tsconfig:web+"/tsconfig.json",
  define:{"process.env.NODE_ENV":'"production"'},
  plugins:[{name:"owner-walk",setup(b){
    b.onLoad({filter:/parts\/owner\/Owner\.tsx$/},({path})=>({loader:"tsx",
      contents:readFileSync(path,"utf8")+'\nimport {createRoot} from "react-dom/client";createRoot(document.querySelector("main")).render(<Owner/>);'}));
  }}]
});
if(!bundle.success)throw new Error(bundle.logs.join("\n"));
const css=readFileSync(web+"/app/globals.css","utf8").split('[data-theme="dark"]')[0].match(/--tp-[\w-]+:\s*#[\da-fA-F]+;/g)?.join("\n");
const html=`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>
:root{${css}} *{box-sizing:border-box} body,h1,h2,p{margin:0}body{font-family:Arial,sans-serif;background:var(--tp-paper)}button{background:none}
</style><link rel="stylesheet" href="/walk.css"><main></main><script type=module src="/walk.js"></script>`;
command("initdb","-D",dir+"/data","-U","postgres","-A","trust");
pg("-o",`-k ${dir} -p 55803 -c listen_addresses=''`,"-l",dir+"/log","-w","start");
try{
  sql("-1","-f","scripts/insforge-local/stub.sql");
  for(const name of readdirSync("insforge/migrations").filter(n=>n.endsWith(".sql")).sort())
    sql("-1","-c","set role project_admin","-f","insforge/migrations/"+name);
  sql("-c",`insert into auth.users(id,email,email_verified) values('${uid}','owner@example.invalid',true);
    update public.account_gate set role='admin',approval_status='approved' where user_id='${uid}';
    insert into auth.users(id,email,email_verified) values('${chatter}','chat@example.invalid',false);
    update auth.users set email_verified=true where id='${chatter}';
    update public.account_gate set approval_status='approved' where user_id='${chatter}';
    select public.chat_thread('${chatter}','save','{"user":"private prompt","assistant":"private reply","provider":"fake","intensity":"fast"}');
    insert into public.waitlist_signups(email) values('${mail}'),('sky@example.invalid'),('long-address-for-the-narrow-owner-room-with-no-spaces@example.invalid');
    insert into public.focus_blocks(user_id,label,started_at_ms,duration_ms,created_at,updated_at)
      values('${uid}','private words',public.access_ms(),1000,public.access_ms(),public.access_ms());`);
  let status=200;
  const server=Bun.serve({hostname:"127.0.0.1",port:0,async fetch(req){
    const path=new URL(req.url).pathname;
    if(path==="/api/owner"){
      if(status!==200)return new Response(null,{status});
      return ownerRoom(req as NextRequest,async(name,args)=>{
        const json=JSON.stringify(args.a).replaceAll("'","''");
        const op=String(args.op).replaceAll("'","''");
        const call=name==="ai_budget"?`ai_budget('spent_today','{}')`:`part_owner('${uid}','${op}','${json}')`;
        return JSON.parse(sql("-c","set role project_admin;select public."+call));
      },identity,{...process.env,NEXT_PUBLIC_TEMPO_PART_OWNER:"1",TEMPO_OWNER_ID:uid,TEMPO_BUILD_REVISION:"a9928031"});
    }
    if(path==="/")return new Response(html,{headers:{"content-type":"text/html"}});
    const asset=bundle.outputs.find(o=>o.path.endsWith(path.endsWith(".css")?".css":".js"));
    return new Response(asset);
  }});
  try{
    const browser=await chromium.launch();
    try{
      for(const width of [390,768,1280,1440]){
        const page=await browser.newPage({viewport:{width,height:960},reducedMotion:"reduce"});
        page.on("pageerror",err=>console.error(err.message));
        await page.goto(server.url.href);
        if(width===768)await page.evaluate(()=>{document.documentElement.dir="rtl"});
        const button=(name:string)=>page.getByRole("button",{name,exact:true});
        await expect(button("Let in "+mail)).toBeVisible({timeout:15000});
        await expect(page.getByText("private words")).toHaveCount(0);
        if(width===390){
          const gap=await page.getByRole("row").filter({hasText:"long-address"}).evaluate(row=>
            row.querySelector("button")!.getBoundingClientRect().left-row.querySelector("th")!.getBoundingClientRect().right);
          expect(gap).toBeGreaterThanOrEqual(8);
        }
        await page.screenshot({path:join(report,width+".png"),fullPage:true});
        await button("Let in "+mail).press("Enter");
        const undo=button("Undo approval for "+mail);
        await expect(undo).toBeVisible();
        expect(sql("-c",`select state from public.access_emails where email='${mail}'`)).toBe("approved");
        await undo.click();
        await expect(button("Let in "+mail)).toBeVisible();
        const field=page.getByRole("searchbox");
        await field.fill("river");
        await expect(page.getByRole("row")).toHaveCount(2);
        const file=page.waitForEvent("download");
        await button("Export CSV").click();
        const content=readFileSync(await (await file).path(),"utf8");
        expect(content).toContain(mail);
        expect(content).not.toContain("sky");
        await button("Activity").click();
        await expect(field).toHaveValue("river");
        await page.reload();
        await expect(field).toHaveValue("river");
        await field.fill("I want to die");
        await expect(page.getByText("Help is available")).toBeVisible();
        await expect(button("Export CSV")).toHaveCount(0);
        await button("Close").click();
        await expect(field).toHaveValue("I want to die");
        await expect(page.getByRole("alert")).toHaveCount(1);
        await page.reload();
        await expect(field).toHaveValue("I want to die");
        await expect(page.getByRole("alert")).toHaveCount(1);
        await field.fill("אני רוצה למות");
        await expect(page.getByRole("alert")).toHaveCount(1);
        await expect(button("Requests")).toHaveCount(0);
        await field.fill("I cut myself shaving");
        await button("Close").click();
        await expect(field).toHaveValue("I cut myself shaving");
        await field.press("Enter");
        await expect(page.getByRole("alert")).toHaveCount(0);
        await expect(button("Export CSV")).toBeVisible();
        await field.fill("");
        for(const name of ["Requests","Activity","Health","Failures","Feedback","AI budget","Versions"]){
          await button(name).click();
          await expect(page.getByRole("heading",{name,exact:true})).toBeVisible();
          expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
          if(name==="Activity"){
            for(const period of ["Today","This week"])
              await expect(page.getByRole("row",{name:period+" 2",exact:true})).toBeVisible();
          }
          if(name==="Health")await expect(page.getByText("Email verified")).toBeVisible();
          if(name==="Failures")await expect(page.getByText("Not measured",{exact:true})).toBeVisible();
          await expect(page.getByText(/private prompt|private reply/)).toHaveCount(0);
          if(name==="Health" && width===390)await page.screenshot({path:join(report,"health.png"),fullPage:true});
        }
        await field.fill("a992");
        for(const code of [403,503,200]){
          status=code;
          await button("Reload").click();
          await expect(page.getByText(code===403?/Only the owner/:code===503?/couldn’t confirm/:/a9928031/)).toBeVisible();
        }
        await expect(field).toHaveValue("a992");
        await page.close();
        console.log(width,"passed");
      }
    }finally{await browser.close()}
  }finally{server.stop(true)}
}finally{pg("-m","fast","stop")}
