import {randomUUID} from "node:crypto";
import {createRequire} from "node:module";
import {join,resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {checkout,verifiedOrigin} from "./run.mjs";

const stop = message => { throw new Error(message); };
const operatorWait = 10*60_000;

export function checkAttended(mode,env) {
  if (!["first-setup","private-notes"].includes(mode)) stop("Choose first-setup or private-notes.");
  if (!env.DISPLAY && !env.WAYLAND_DISPLAY) stop("An operator-visible Linux cloud browser display is required.");
  if (!env.TEMPO_E2E_FIXTURE_UID) stop("The first approved fixture identity is required.");
  if (mode==="private-notes" && (!env.TEMPO_E2E_SECOND_UID || env.TEMPO_E2E_SECOND_UID===env.TEMPO_E2E_FIXTURE_UID))
    stop("Two distinct approved fixture identities are required.");
  if (env.TEMPO_E2E_AUTH_BYPASS || env.NEXT_PUBLIC_TEMPO_E2E_AUTH_BYPASS) stop("Disable authentication bypass variables.");
}

async function identity(page,origin,expected) {
  if (new URL(page.url()).origin!==origin) stop("The browser left the verified preview.");
  const response=await page.context().request.post(origin+"/api/auth/insforge/refresh",{
    headers:{"X-Tempo-Session":"1"},maxRedirects:0,timeout:15000,
  });
  if (response.status()!==200 || (await response.json()).user?.id!==expected) stop("Fixture identity did not match.");
}

async function login(page,origin,uid,next,label) {
  await page.bringToFront();
  await page.goto(origin+"/sign-in?"+new URLSearchParams({next}));
  console.log("Operator: complete the normal email and OTP sign-in for fixture "+label+" in the cloud browser.");
  await page.waitForURL(url=>url.origin===origin&&!url.pathname.startsWith("/sign-in"),{timeout:operatorWait});
  await identity(page,origin,uid);
}

async function newPage(browser) {
  const context=await browser.newContext({locale:"en-US",viewport:{width:1280,height:900}});
  await context.addInitScript(()=>localStorage.setItem("tempo-lang","en"));
  return context.newPage();
}

async function setup(page,origin,uid,expect) {
  await login(page,origin,uid,"/plan","A (approved, setup incomplete)");
  for (let step=1;step<=5;step++) {
    await expect(page.locator("#s"+step+"-title")).toBeVisible();
    if (step===2) await page.locator("#onboarding-name").fill("Tempo fixture");
    await page.locator("form.ob-form button[type=submit], form.tp-form button[type=submit]").click();
  }
  await expect(page).toHaveURL(origin+"/plan");
  await expect(page.getByTestId("plan-day")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("plan-day")).toBeVisible();
  await page.goto(origin+"/onboarding?next=%2Fplan");
  await expect(page).toHaveURL(origin+"/plan");
  await expect(page.getByTestId("plan-day")).toBeVisible();
  await identity(page,origin,uid);
}

async function list(page,origin,own,other,expect) {
  await page.goto(origin+"/notes");
  await expect(page.getByRole("heading",{name:"My pages",exact:true})).toBeVisible();
  await expect(page.getByRole("link",{name:own,exact:true})).toBeVisible();
  if (other) await expect(page.getByRole("link",{name:other,exact:true})).toHaveCount(0);
}

async function addNote(page,origin,title,expect) {
  await page.goto(origin+"/notes/new");
  await page.getByRole("button",{name:"Start a plain note",exact:true}).click();
  await page.getByLabel("Plain note",{exact:true}).fill(title+" draft");
  await page.getByRole("button",{name:"Save page",exact:true}).click();
  await expect(page).toHaveURL(/\/notes\/[a-f0-9-]{36}$/);
  await page.getByLabel("Title",{exact:true}).fill(title);
  await page.getByLabel("Page text",{exact:true}).fill(title+" edited");
  await page.getByRole("button",{name:"Save changes",exact:true}).click();
  await expect(page.getByRole("status")).toHaveText("Saved");
  await page.reload();
  await expect(page.getByLabel("Page text",{exact:true})).toHaveValue(title+" edited");
  return new URL(page.url()).pathname;
}

async function peerLink(page,origin,peerPath,ownTitle,expect) {
  if (!/^\/notes\/[a-f0-9-]{36}$/.test(peerPath)) stop("Missing test-note link for the other fixture.");
  await page.goto(origin+peerPath);
  await expect(page.getByRole("heading",{name:"Page not found",exact:true})).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByLabel("Page text",{exact:true})).toHaveCount(0);
  await page.getByRole("link",{name:"All pages",exact:true}).click();
  await page.getByRole("link",{name:ownTitle,exact:true}).click();
  await expect(page.getByLabel("Page text",{exact:true})).toHaveValue(ownTitle+" edited");
}

async function signOut(page,origin,expect) {
  let button=page.getByRole("button",{name:"Sign out",exact:true}).first();
  if (!await button.isVisible()) {
    await page.goto(origin+"/settings/profile");
    button=page.getByRole("button",{name:"Sign out",exact:true}).first();
  }
  await expect(button).toBeVisible();
  await button.click();
  await page.waitForURL(url=>url.origin===origin&&url.pathname==="/sign-in");
  const response=await page.context().request.post(origin+"/api/auth/insforge/refresh",{
    headers:{"X-Tempo-Session":"1"},maxRedirects:0,timeout:15000,
  });
  if (response.status()!==401) stop("The server still accepts the session after sign-out.");
  await page.goto(origin+"/notes");
  await page.waitForURL(url=>url.origin===origin&&url.pathname==="/sign-in");
}

export async function main([mode,target],env=process.env) {
  checkAttended(mode,env);
  const {root,sha}=await checkout();
  const origin=await verifiedOrigin(target,sha);
  const {chromium,expect}=createRequire(join(root,"package.json"))("@playwright/test");
  const browserEnv=Object.fromEntries(Object.entries(env).filter(([k])=>[
    "PATH","HOME","LANG","TMPDIR","DISPLAY","WAYLAND_DISPLAY","XDG_RUNTIME_DIR","XAUTHORITY",
    "DBUS_SESSION_BUS_ADDRESS","XDG_CONFIG_HOME","XDG_CACHE_HOME","PLAYWRIGHT_BROWSERS_PATH",
  ].includes(k)));
  const browser=await chromium.launch({headless:false,env:browserEnv});
  const passed=[];
  let stage=mode;
  async function step(name,fn) {
    stage=name;
    if (await verifiedOrigin(target,sha)!==origin) stop("Preview changed before this stage.");
    await fn();
    if (await verifiedOrigin(target,sha)!==origin) stop("Preview changed during this stage.");
    passed.push(name);
    console.log("Passed: "+name);
  }
  try {
    const a=await newPage(browser),uid=env.TEMPO_E2E_FIXTURE_UID;
    if (mode==="first-setup") {
      await step("fresh OTP, five setup steps, planner and returning setup",()=>setup(a,origin,uid,expect));
    } else {
      const b=await newPage(browser);
      const run=randomUUID();
      const titleA="Tempo fixture A "+run, titleB="Tempo fixture B "+run;
      await step("A authenticated",()=>login(a,origin,uid,"/notes","A"));
      await step("B authenticated",()=>login(b,origin,env.TEMPO_E2E_SECOND_UID,"/notes","B"));
      let aPath,bPath;
      await step("A created, edited and reloaded its note",async()=>{ aPath=await addNote(a,origin,titleA,expect); });
      await step("B created, edited and reloaded its note",async()=>{ bPath=await addNote(b,origin,titleB,expect); });
      await step("A and B each see only their marker in normal note lists",async()=>{
        await list(a,origin,titleA,titleB,expect);
        await list(b,origin,titleB,titleA,expect);
      });
      await step("A sees Page not found for B's test link and can reopen A's note",()=>peerLink(a,origin,bPath,titleA,expect));
      await step("B sees Page not found for A's test link and can reopen B's note",()=>peerLink(b,origin,aPath,titleB,expect));
      await step("A signed out through UI and its session is rejected",()=>signOut(a,origin,expect));
      await step("A reauthenticated with OTP and reopened its persisted note",async()=>{
        await login(a,origin,uid,"/notes","A again");
        await list(a,origin,titleA,titleB,expect);
        await a.getByRole("link",{name:titleA,exact:true}).click();
        await expect(a.getByLabel("Page text",{exact:true})).toHaveValue(titleA+" edited");
      });
    }
    console.log(JSON.stringify({mode,revision:sha,origin,passed}));
  } catch {
    console.error(JSON.stringify({mode,revision:sha,origin,passed,failed:stage}));
    stop("Attended journey incomplete.");
  } finally { await browser.close(); }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url)
  main(process.argv.slice(2)).catch(e=>{
    console.error(e.constructor===Error && e.stack?.split("\n")[1]?.includes("at stop ") ? e.message : "Attended preview preflight failed.");
    process.exitCode=1;
  });
