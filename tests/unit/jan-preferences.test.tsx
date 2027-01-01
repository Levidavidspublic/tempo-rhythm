import { afterAll, beforeAll, expect, test } from "bun:test";
import { chromium, type Browser, type Page } from "@playwright/test";
import { mkdtempSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";

const flow = resolve(import.meta.dir, "../../apps/web/components/flow");
const web = resolve(flow, "../..");
const scratch = mkdtempSync(resolve(tmpdir(), "preferences-"));
const switches = ["START", "PLAY", "SKILLS", "LOCAL", "ACCOUNTS", "PLANS", "LOOKS", "CONTROLS", "OWNER", "MEDTIMES", "WAYS", "MODES", "STYLE"];
const names = ["Resume Start", "Play settings", "Skills", "Accounts", "Plans", "Looks", "Controls", "Medicine times"];

// An in-memory document only. All reads, including the owner decision, are fixtures.
const fixture = `
import {createRoot} from "react-dom/client";
import {ThemeProvider} from "${web}/components/providers/ThemeProvider";
import {LocaleProvider} from "${web}/components/providers/LocaleProvider";
import {Workspace} from "${flow}/App";
import {practice} from "${web}/lib/insforge/flow/practice";
import {defaults} from "${web}/lib/parts/looks/model";
import {empty} from "${web}/lib/parts/play/book";
const root = createRoot(document.body);
let current;
window.calls = [];
window.fetch = async (path, opts) => {
  const cmd = JSON.parse(opts?.body || "{}");
  window.calls.push(path);
  if(path === "/api/owner") return Response.json({version:"sample"}, {status:current==="one"?200:404});
  if(path === "/api/flow/looks") {
    if (current==="two") await new Promise(r=>window.resume=r);
    return Response.json({...defaults,theme:current==="one"?"dark":"light",highContrast:current==="one"});
  }
  if(path === "/api/flow/play" && cmd.op==="read") return Response.json({version:1,data:empty});
  if(path === "/api/ai-keys") return Response.json({keys:[],choices:{},fresh:[]});
  if(path === "/api/flow/reach") return Response.json({settings:{}});
  return Response.json({error:"unavailable"},{status:503});
};
window.draw = (uid="one",path="/settings") => {
  current = uid;
  const {account,client} = practice();
  account.user.id = uid;
  account.profile = {name:uid,onboardedAt:1};
  account.access = {status:"approved",isAdmin:uid==="two",isAgent:uid==="agent"};
  client.list = async (_,resource) => resource==="user_preferences"?[{locale:uid==="one"?"he":"en"}]:[];
  client.connectionStatus = async ()=>null;
  client.updateProfile = async ()=>{throw {code:"unavailable"}};
  root.render(<LocaleProvider><ThemeProvider><Workspace session={{account,client,status:"approved"}}
      path={path} mock={false} exit={()=>{}} invalidate={()=>{}} /></ThemeProvider></LocaleProvider>);
};
window.draw();
`;

async function bundle(flag: string, self = "0") {
  const env = { NODE_ENV: "production", NEXT_PUBLIC_TEMPO_SELF_HOST: self,
    ...Object.fromEntries(switches.map(name => ["NEXT_PUBLIC_TEMPO_PART_" + name, flag])) };
  const result = Bun.spawnSync([process.execPath, "build", scratch + "/entry.tsx", "--target", "browser",
    "--tsconfig-override", web + "/tsconfig.json", "--loader", ".css:text",
    "--define", "process.env=" + JSON.stringify(env)], { cwd: web });
  if (!result.success) throw Error(result.stderr.toString());
  return result.stdout.toString();
}

let browser: Browser;
let enabled: string;
beforeAll(async () => {
  symlinkSync(web + "/node_modules", scratch + "/node_modules");
  await Bun.write(scratch + "/entry.tsx", fixture);
  enabled = await bundle("1");
  browser = await chromium.launch();
}, 60000);
afterAll(async () => { await browser?.close(); });

async function mount(js: string, width = 390, installed = false, restored = "") {
  const page = await browser.newPage({ viewport: { width, height: 850 }, offline: true });
  page.setDefaultTimeout(4000);
  page.on("pageerror", error => console.error(error.message.slice(0, 160)));
  await page.evaluate(desktop => {
    // A blank, offline document has no secure-context UUID API.
    let number = 0;
    if (!crypto.randomUUID) Object.assign(crypto, {
      randomUUID: () => "00000000-0000-4000-8000-" + String(++number).padStart(12, "0"),
    });
    if (desktop) Object.assign(window, { tempoShell: { platform: "desktop", version: "1" } });
  }, installed);
  const sources = ["../../../../packages/ui/src/theme/tempo-flow-tokens.css", "paper.css", "flow.css"];
  if (js === enabled) sources.push("../parts/modes/modes.css", "../parts/looks/looks.css");
  const css = "body {margin:0} * {box-sizing:border-box}" +
    (await Promise.all(sources.map(path => Bun.file(resolve(flow, path)).text()))).join("\n");
  await page.addStyleTag({ content: css.replace(/^@import.*$/gm, "") });
  await page.evaluate(saved => {
    const storage = () => {
      const data = new Map<string,string>();
      return { getItem:(key:string)=>data.get(key) ?? null,
        setItem:(key:string, value:string)=>data.set(key,value), removeItem:(key:string)=>data.delete(key) };
    };
    Object.defineProperties(window, { localStorage:{value:storage()}, sessionStorage:{value:storage()} });
    if (saved) sessionStorage.setItem("tempo:flow:tab:v1", saved);
  }, restored);
  await page.addScriptTag({ content: js });
  await page.getByLabel("Search settings").waitFor();
  return page;
}
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

test("nonliteral switches keep the original index and make no optional reads", async () => {
  const page = await mount(await bundle("true", "1"), 390, true);
  try {
    expect(await page.locator("[data-preferences], [data-looks], .mode-bar").count()).toBe(0);
    expect(await page.locator(".tf").getAttribute("dir")).toBe("ltr");
    expect(await page.evaluate("calls.some(url => /owner|looks|ways|play/.test(url))")).toBe(false);
    await page.evaluate('draw("one","/settings/ai-keys")');
    await page.getByRole("button", { name: /Chat.*Tempo/ }).first().click();
    expect(await page.getByRole("combobox").first().getAttribute("data-value")).toBe("tempo");
  } finally { await page.close(); }
}, 30000);

test("hosted settings, owner decision, RTL keyboard and account change before the next read", async () => {
  const page = await mount(enabled);
  try {
    await page.getByRole("link", { name: "Owner", exact: true }).waitFor();
    expect(await button(page,"Local").count()).toBe(0);
    await page.locator('.tf[data-looks][data-zen-theme=dark][dir=rtl] #flow-content .mode-switch').waitFor();
    for (const name of names) {
      const entry = button(page, name);
      expect(await entry.count()).toBe(1);
      expect(await entry.getAttribute("aria-describedby")).toBeTruthy();
      const box = await entry.boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(44);
      expect(box!.width).toBeGreaterThanOrEqual(44);
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(390);
    }
    const looks = button(page, "Looks");
    await button(page, "Plans").focus();
    await page.keyboard.press("Tab");
    expect(await looks.evaluate(el => el === document.activeElement)).toBe(true);
    await page.keyboard.press("Enter");
    await page.getByText("Reading and sound", {exact:true}).waitFor();
    expect(await looks.evaluate(el => getComputedStyle(el).outlineStyle)).toBe("solid");
    await page.setViewportSize({width:1280,height:900});
    await page.evaluate('draw("two")');
    await page.waitForFunction("typeof window.resume === 'function'");
    expect(await page.locator("[data-looks], [data-zen-theme=dark]").count()).toBe(0);
    expect(await page.locator("[data-entry-frame]").evaluate(el=>getComputedStyle(el).colorScheme)).toBe("light dark");
    await page.evaluate("resume()");
    await page.locator('.tf[data-looks][data-zen-theme=light][data-contrast=false]').waitFor();
    await button(page,"Looks").waitFor();
    await page.waitForFunction('calls.filter(p=>p==="/api/owner").length===2');
    expect(await page.getByRole("link",{name:"Owner",exact:true}).count()).toBe(0);
    expect((await button(page,"Controls").boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await button(page,"Medicine times").waitFor();
    await page.evaluate('draw("agent")');
    // The person's medicine is not for an agent account. Skills stays, so the settings are really on the screen.
    await button(page,"Medicine times").waitFor({ state: "detached" });
    await button(page,"Skills").waitFor();
    expect(await button(page,"Medicine times").count()).toBe(0);
    expect(await button(page,"Accounts").count()).toBe(0);
    expect(await page.locator("[data-looks]").count()).toBe(0);
  } finally { await page.close(); }
}, 30000);

test("only an installed shell or a self-hosted build offers Local", async () => {
  for (const [js, installed] of [[enabled,true],[await bundle("1","1"),false]] as const) {
    const page = await mount(js,1280,installed);
    try { await button(page,"Local").waitFor(); } finally { await page.close(); }
  }
}, 30000);

test("own provider comes first, nonsecret edits survive Back and Ways leads to agent access", async () => {
  const page = await mount(enabled);
  try {
    const openJob = async () => {
      await page.evaluate('draw("one","/settings/ai-keys")');
      await page.getByRole("button", { name: /Chat.*Tempo/ }).first().click();
    };
    await openJob();
    const copy = await page.locator(".who").innerText();
    expect(copy.indexOf("You pay")).toBeGreaterThanOrEqual(0);
    expect(copy.indexOf("Tempo covers")).toBeGreaterThan(copy.indexOf("You pay"));
    expect(await page.getByRole("combobox").first().getAttribute("data-value")).toBe("anthropic");
    await page.locator('input[name="label"]').fill("Writing");
    await page.evaluate('draw("one","/settings/integrations")');
    await button(page,"Ways").waitFor();
    expect(await page.getByRole("link",{name:"Connect an agent"}).getAttribute("href")).toBe("/connect-agent");
    await openJob();
    expect(await page.locator('input[name="label"]').inputValue()).toBe("Writing");
  } finally { await page.close(); }
}, 30000);

test("a failed Play save keeps the choice in the tab across a fresh workspace", async () => {
  const page = await mount(enabled);
  try {
    await button(page,"Play settings").click();
    const choice = page.getByLabel("Show my journey in Play");
    await choice.check();
    await page.getByText(/Play settings didn’t save/).waitFor();
    expect(await choice.isChecked()).toBe(true);
    await page.evaluate('draw("one","/settings/ai-keys")');
    await page.locator(".who").waitFor();
    await page.evaluate('draw("one")');
    await button(page,"Play settings").click();
    await page.getByText(/Review your unsaved Play choices/).waitFor();
    expect(await choice.isChecked()).toBe(true);
    const saved = await page.evaluate(() => sessionStorage.getItem("tempo:flow:tab:v1"));
    expect(saved).toContain("settings:play");
    const fresh = await mount(enabled, 1280, false, saved!);
    try {
      expect(await fresh.evaluate(() => !!sessionStorage.getItem("tempo:flow:tab:v1"))).toBe(true);
      await button(fresh, "Play settings").click();
      await fresh.getByLabel("Show my journey in Play").waitFor();
      expect(await fresh.getByLabel("Show my journey in Play").isChecked()).toBe(true);
      await fresh.getByText(/Review your unsaved Play choices/).waitFor();
    } finally { await fresh.close(); }
  } finally { await page.close(); }
}, 30000);

test("both content paths receive the lazy writing tools and sign-out still warns about offline words", async () => {
  const source = await Bun.file(flow + "/App.tsx").text();
  expect(source).toMatch(/NEXT_PUBLIC_TEMPO_PART_STYLE === "1" \? lazy\(\(\) => import\("\.\.\/parts\/style\/Style"\)\) : null/);
  expect(source.match(/<Content screen=\{screen\}[^\n]*writingTools[^\n]*<Style/g)).toHaveLength(2);
  expect(source).toContain("including unsynced words. Cancel to save them online first.");
});
