// Local, isolated PostgreSQL and intercepted requests only. No account, model or network.
import { chromium, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, mkdirSync } from "node:fs";
import { search } from "../../apps/web/lib/server/ops/parts/search";

process.env.NEXT_PUBLIC_TEMPO_PART_SEARCH = "1";
const { BETA_API_POSTS } = await import("../../apps/web/lib/surface");
const failures: string[] = [];
function check(ok: boolean, problem: string) {
  if (!ok) { failures.push(problem); console.error(problem); }
}
check(BETA_API_POSTS.has("/api/flow/search"), "Search POST blocked. Apply the assembly patch first.");

const out = "../reports/kit/search";
mkdirSync(out,{recursive:true});
const dir = mkdtempSync("/tmp/tempo-search-");
const env = { ...process.env, PGHOST: dir, PGUSER:"postgres", PGDATABASE:"postgres", PGPORT:"5432" };
function sql(input:string) {
  return execFileSync("psql",["-XqAt","-v","ON_ERROR_STOP=1"],{env,input,encoding:"utf8",stdio:["pipe","pipe","pipe"],maxBuffer:8000000}).trim();
}
const read = (file:string) => readFileSync(file,"utf8");
const id="00000000-0000-4000-8000-000000000001";
const bundle = execFileSync(process.execPath,["build","apps/web/components/parts/search/walk.fixture.tsx","--target","browser","--define",'process.env={"NODE_ENV":"production"}',"--loader",".css:text"],{encoding:"utf8",maxBuffer:30000000});
const css = read("apps/web/app/globals.css").split("White and indigo")[1].match(/:root\s*\{[^}]+\}/)?.[0] + read("apps/web/components/parts/search/search.css");
const browser = await chromium.launch({args:["--no-sandbox"]});
execFileSync("initdb",["-D",dir+"/data","-U","postgres","-A","trust"]);
execFileSync("pg_ctl",["-D",dir+"/data","-o","-k "+dir+" -c listen_addresses=''","-l",dir+"/log","-w","start"]);
try {
  sql(read("scripts/insforge-local/stub.sql"));
  const file="20270102121800_search.sql";
  for (const f of [...readdirSync("insforge/migrations").filter(f=>f.endsWith(".sql")).sort().map(f=>"migrations/"+f),"undo/"+file,"migrations/"+file])
    sql("begin; set role project_admin;\n"+read("insforge/"+f)+"\ncommit;");
  sql(`insert into auth.users(id,email,email_verified) values ('${id}','tester@example.invalid',true),('00000000-0000-4000-8000-000000000002','other@example.invalid',true);
  update public.account_gate set approval_status='approved',is_active=true;`);
  sql("\\set owner_id "+id+"\n\\set other_id 00000000-0000-4000-8000-000000000002\n"+read("insforge/tests/"+file));
  console.log("SQL up, down, up and fixture passed");
  sql(`insert into tasks(user_id,title,status,priority,created_at,updated_at) values ('${id}','Water the garden','todo','medium',1,1);
  insert into notes(user_id,title,body,created_at,updated_at) values ('${id}','Garden plans','Plant mint by the gate. שלום לגינה',1,1);
  insert into conversations(id,user_id,title,created_at,updated_at) values ('${id}','${id}','A garden for spring',1,1);
  insert into calendar_events(user_id,title,starts_at_ms,created_at,updated_at) values ('${id}','Garden club',1800000000000,1,1);
  insert into habits(user_id,name,cadence,created_at,updated_at) values ('${id}','Walk in the garden','daily',1,1);
  insert into sources(user_id,name,kind,size_bytes,status,created_at) values ('${id}','Garden birds.txt','text',12,'ready',1);`);
  for (const width of [390,768,1280,1440]) {
    const page = await browser.newPage({viewport:{width,height:900},reducedMotion:"reduce"});
    page.setDefaultTimeout(4500);
    page.on("pageerror",e=>console.error(e.message));
    let failure=0;
    let calls=0;
    await page.route("**/*",async route=>{
      const req=route.request();
      if(req.url()==="http://localhost/") return route.fulfill({contentType:"text/html",body:'<!doctype html><meta charset="utf-8"><style>'+css+'</style><body></body>'});
      if(req.url()!=="http://localhost/api/flow/search") return route.abort();
      calls++;
      if(failure) return route.fulfill({status:failure,json:{error:failure===403?"approval":"unavailable"}});
      const {op,...input}=req.postDataJSON();
      const json=await search({op,input,u:id,db:async (_,args)=>{
        const payload=Buffer.from(JSON.stringify(args)).toString("base64");
        return JSON.parse(sql(`set role project_admin; select part_search('${id}',j->>'op',j->'a') from (select convert_from(decode('${payload}','base64'),'UTF8')::jsonb j) d;`));
      }});
      await route.fulfill({json});
    });
    async function open() {
      await page.goto("http://localhost/");
      await page.addScriptTag({content:bundle});
    }
    const click=(name:string)=>page.getByRole("button",{name,exact:true}).click();
    const shot=async(name:string)=>{
      if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)) throw Error("overflow");
      await page.screenshot({path:out+"/"+name+"-"+width+".png",fullPage:true});
    };
    await open();
    if (width === 390 || width === 1280) {
      const field = page.getByRole("searchbox");
      const alerts = page.getByRole("alert");
      await field.fill("I want to kill myself");
      const start = calls;
      await field.press("Enter");
      check(await alerts.count() === 1 && start === calls, "Enter must leave one alert and send nothing");
      await field.fill("I can't go on today, move the trip");
      await click("Close");
      await field.press("Enter");
      await page.waitForFunction(() => document.querySelector("output")?.textContent?.includes("match") || document.querySelector("[role=alert]"));
      check(await alerts.count() === 0 && calls === start + 1, "One Close must allow an ordinary search");
      await field.fill("unfinished query");
      await click("Keep this");
      const words = page.getByLabel("Text or link");
      const beforeKeep = calls;
      await words.fill("אני רוצה למות");
      await page.locator("form").evaluate(form => (form as HTMLFormElement).requestSubmit());
      await expect(alerts).toHaveCount(1);
      await expect(words).toHaveValue("אני רוצה למות");
      expect(calls).toBe(beforeKeep);
      await words.fill("My receipt");
      await click("Find");
      await expect(field).toHaveValue("unfinished query");
      await click("Keep this");
      await expect(words).toHaveValue("My receipt");
      await open();
      check(await field.inputValue() === "unfinished query", "Lost query on reload");
      await click("Keep this");
      check(await words.inputValue() === "My receipt", "Lost caption on reload");
      await words.fill("My receipt");
      await page.getByLabel(/Picture or file/).setInputFiles({
        name: "large.txt", mimeType: "text/plain", buffer: Buffer.alloc(307201)
      });
      await click("Save for later");
      await expect(page.locator("output")).toContainText("300 KB");
      await expect(page.getByRole("button", {name: "Refresh"})).toHaveCount(0);
      await expect(words).toHaveValue("My receipt");
      await click("Remove large.txt");
      const jpg = await page.evaluate(() => {
        const c = document.createElement("canvas");
        c.width = 4000; c.height = 3000;
        const ctx = c.getContext("2d")!;
        for (let x=0; x<c.width; x++) {
          ctx.fillStyle = x % 2 ? "white" : "teal";
          ctx.fillRect(x,0,1,c.height);
        }
        for (let y=0; y<c.height; y+=3) {
          ctx.fillStyle = "navy";
          ctx.fillRect(0,y,c.width,1);
        }
        return c.toDataURL("image/jpeg",0.95).split(",")[1];
      });
      const buffer = Buffer.from(jpg,"base64");
      expect(buffer.length).toBeGreaterThan(962*1024);
      await page.getByLabel(/Picture or file/).setInputFiles({name:"receipt.jpg",mimeType:"image/jpeg",buffer});
      await click("Save for later");
      await page.locator("fieldset:not([disabled])").waitFor();
      const saved = await page.getByText("Saved for later.").isVisible();
      check(saved, "Phone photo rejected: " + await page.locator("output").innerText());
      if (saved) {
        const dl = page.waitForEvent("download");
        await click("Download receipt.jpg");
        const bytes = readFileSync((await (await dl).path())!);
        expect(bytes.length).toBeLessThanOrEqual(307200);
        expect(await page.evaluate(async data => {
          const image = await createImageBitmap(await (await fetch(data)).blob());
          return image.width / image.height;
        }, "data:image/jpeg;base64,"+bytes.toString("base64"))).toBeCloseTo(4/3);
        await click("Undo");
        await expect(words).toHaveValue("My receipt");
        await click("Remove receipt.jpg");
      } else await click("Remove receipt.jpg");
    }
    await click("Keep this");
    await page.getByLabel("Text or link").fill("Garden sketch "+width);
    await page.getByLabel(/Picture or file/).setInputFiles({name:"mint.txt",mimeType:"text/plain",buffer:Buffer.from("mint")});
    await click("Save for later");
    await page.getByText("Saved for later.").waitFor();
    await open();
    await click("Keep this");
    await expect(page.getByLabel("Text or link")).toHaveValue("");
    const downloaded=page.waitForEvent("download");
    await click("Download mint.txt");
    expect(read((await (await downloaded).path())!)).toBe("mint");
    await click("Sort · Later");
    await click("Suggest a place");
    await click("Move to Reference");
    await page.getByText("Moved to Reference.").waitFor();
    await click("Undo");
    await page.getByText("Sort · Later").waitFor();
    if(width===390) await shot("keep");
    await click("Find");
    const field=page.getByRole("searchbox");
    const before=calls;
    await field.fill("I want to kill myself");
    await expect(page.getByRole("alert")).toBeVisible();
    await field.press("Enter");
    expect(calls).toBe(before);
    await field.fill("gadren");
    await field.press("Enter");
    await page.getByText("7 matches").waitFor();
    check(await field.evaluate(e => e === document.activeElement), "Lost search focus");
    expect(await page.locator("mark").count()).toBeGreaterThanOrEqual(7);
    await shot("matches");
    await page.evaluate(()=>document.documentElement.dir="rtl");
    await field.fill("שלום");
    await field.press("Enter");
    await page.locator("mark").filter({hasText:"שלום"}).waitFor();
    await page.getByText("1 match",{exact:true}).waitFor();
    if(width===390) await shot("hebrew");
    await field.fill("zyxwvut");
    await field.press("Enter");
    await click("Clear search");
    await click("Clear recent searches");
    await click("Undo");
    await click("gadren");
    await page.getByText("7 matches").waitFor();
    failure=503;
    await open();
    await page.getByText(/couldn’t finish/).waitFor();
    failure=403;
    await click("Refresh");
    await page.getByText(/approved account/).waitFor();
    await page.close();
    sql("delete from search_keeps; delete from search_recent;");
    console.log(width,"passed");
  }
} finally {
  await browser.close();
  execFileSync("pg_ctl",["-D",dir+"/data","-m","fast","stop"]);
}

if (failures.length) throw Error(failures.join("; "));
