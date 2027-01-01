import { afterAll, expect, test } from "bun:test";
import { join } from "node:path";
import type { Browser, Page } from "@playwright/test";
import { MEDICINE_LINES } from "../../apps/web/lib/ai/dose";
import { launchChrome } from "./launch-chrome";

const web = join(import.meta.dir, "../../apps/web");
const id = "11111111-1111-4111-8111-111111111111";
const second = "22222222-2222-4222-8222-222222222222";
const answerId = "33333333-3333-4333-8333-333333333333";
const fixture = `
  import { createRoot } from "react-dom/client";
  import { LocaleProvider } from "@/components/providers/LocaleProvider";
  import { Context } from "@/components/flow/ui";
  import { Coach } from "@/components/flow/Coach";
  import { Drafts, openDrafts } from "@/components/flow/Pages";
  import { UniversalChat } from "@/components/chat/UniversalChat";
  import { calendar } from "@/lib/insforge/flow/dates";

  const tab = new Map();
  window.tab = tab;
  Object.defineProperty(window, "sessionStorage", {value: {
    setItem: (key, value) => tab.set(key, value),
    getItem: key => tab.get(key) ?? null, removeItem: key => tab.delete(key),
  }});
  // This page has no address, so the browser closes its own store. Words are only shown when the sign-out note can be read.
  const device = new Map();
  Object.defineProperty(window, "localStorage", {value: {
    setItem: (key, value) => device.set(key, value), getItem: key => device.get(key) ?? null,
    removeItem: key => device.delete(key), key: n => [...device.keys()][n] ?? null, get length() { return device.size; },
  }});
  const root = createRoot(document.querySelector("main"));
  let version = 0;
  window.mount = (owner = "person") => {
    const cal = calendar("UTC");
    const view = { uid: owner, cal, day: cal.date(), mock:false, id:"",
      rows:{ coach_settings:[] }, client:{ list:async () => [] }, go(){} };
    root.render(<Context.Provider key={++version} value={view}>
      <Drafts.Provider value={openDrafts(owner)}>
        <LocaleProvider>{window.coach ? <Coach /> : <UniversalChat />}</LocaleProvider>
      </Drafts.Provider>
    </Context.Provider>);
  };
  window.mount();
`;

// Compile real build switches independently of Bun's shared test module cache.
const bundles = new Map<string, { js: string; css: string }>();
function bundle(flag: string) {
  const cached = bundles.get(flag);
  if (cached) return cached;
  const flags = Object.fromEntries(["ANSWERS", "MODES", "ROUTER", "ACCOUNTS"].map(name =>
    ["NEXT_PUBLIC_TEMPO_PART_" + name, flag === name ? "1" : flag]));
  const result = Bun.spawnSync([process.execPath, "-e", String.raw`
    const {flags, fixture} = await Bun.stdin.json();
    const result = await Bun.build({
      entrypoints: ["./app/(tempo)/chat/page.tsx"], target: "browser",
      define: { "process.env": JSON.stringify({NODE_ENV:"production", ...flags}) },
      plugins: [{name: "chat", setup(builder) {
        builder.onLoad({filter: /\/(JoinedTools|Answer|Sorter|modes\/display)\.tsx?$/}, async ({path}) => {
          const name = path.split("/").pop().split(".")[0];
          return { loader: path.endsWith("tsx") ? "tsx" : "ts",
            contents: (await Bun.file(path).text()) + "\nwindow.loadedParts.push(" + JSON.stringify(name) + ");" };
        });
        builder.onLoad({filter: /chat\/page\.tsx$/}, () => ({loader: "tsx", contents:fixture}));
      }}],
    });
    if (!result.success) throw Error(result.logs.join("\n"));
    const text = async ext => (await result.outputs.find(o => o.path.endsWith(ext))?.text()) ?? "";
    await Bun.write(Bun.stdout, JSON.stringify({js:await text(".js"),css:await text(".css")}));
  `], {cwd: web, stdin: Buffer.from(JSON.stringify({flags, fixture}))});
  if (!result.success) throw Error(result.stderr.toString());
  const built = JSON.parse(result.stdout.toString());
  bundles.set(flag, built);
  return built;
}

let browser: Browser;
afterAll(async () => { await browser?.close(); });
async function screen(coach: boolean, flag = "1", vote = 0) {
  const { js, css } = bundle(flag);
  browser ??= await launchChrome({args: ["--no-sandbox"]});
  const page = await browser.newPage({viewport:{width:390,height:844}, reducedMotion:"reduce"});
  page.setDefaultTimeout(6000);
  page.on("pageerror", error => console.error(error.message));
  await page.route("**/*", route => route.abort());
  const styles = await Promise.all((coach
    ? ["components/flow/flow.css", "components/flow/areas/coach.css"]
    : ["app/tempo.css"]).map(file => Bun.file(join(web, file)).text()));
  await page.setContent(`<!doctype html><style>
    *{box-sizing:border-box} body{margin:0} main{min-width:0}
    ${styles.join("\n").replace(/^@import .*$/gm, "")}
    ${css}
    </style><div ${coach ? 'class="tf" data-tempo-flow' : ""}><main></main></div>`);
  await page.evaluate(({coach, id, second, answerId, vote}) => {
    const w = window as any;
    w.loadedParts = [];
    w.coach = coach;
    if (!crypto.randomUUID) {
      let n = 0;
      Object.defineProperty(crypto, "randomUUID", {value: () => "turn-" + ++n});
    }
    w.calls = [];
    w.vote = vote;
    w.mode = "success";
    const sources = [{ref:"S1", kind:"file", id:"trail-id", name:"Trail"}];
    const meta = {model:"menu", intensity:"fast", byok:false};
    const receipt = {account:"Personal",model:"actual",tokensIn:12,tokensOut:4,costUsd:0.00002,calls:1};
    w.fetch = async (path: string, init: RequestInit) => {
      const a = JSON.parse(String(init.body));
      w.calls.push(a);
      if (path !== "/api/chat") throw Error("Unexpected path");
      const json = Response.json.bind(Response);
      if (a.op === "threads") return json({chats:a.archived ? [] : [{id,title:"Trail chat"},{id:second,title:"Other chat"}]});
      if (a.op === "answerVote") { w.vote = a.vote; return json({ok:true}); }
      if (a.op === "answerSources") return json({ok:true,details:[{...sources[0],passage:"North gate",verified:true}]});
      if (a.op === "open") {
        const turn = {id:answerId,role:"assistant",content:"שלום [S1]",...meta};
        return json({chat:{id:a.id,turns:a.id === second ? w.other ?? [] : [
          {id:"question",role:"user",content:"Help me plan today"},
          {...turn,receipt,sources,vote:w.vote}, {...turn,sources:[]},
        ]}});
      }
      if (a.op !== "ask") return json({models:[]});
      if (w.mode === "budget") return json({code:"budget", error:"Limit reached"});
      if (w.mode === "stream") {
        init.signal!.addEventListener("abort", () => { w.stopped = true; });
        return new Response(new ReadableStream({start(controller) {
          w.finish = () => controller.close();
          controller.enqueue(new TextEncoder().encode(JSON.stringify({chatId:id,preview:"First sentence."})+"\n"));
        }}), {headers:{"content-type":"application/x-ndjson"}});
      }
      return json({chatId:id,answerId,text:"שלום [S1]",sources,
        meta:{...meta,receipt:{...receipt,costUsd:null}}});
    };
  }, {coach,id,second,answerId,vote});
  await page.addScriptTag({type:"module",content:js});
  await box(page).waitFor();
  await page.getByText("Checking what help to show…").waitFor({state:"hidden"});
  return page;
}

const box = (page: Page) => page.locator('[data-component="Composer"] textarea');
const button = (page: Page, name: string) => page.getByRole("button",{name,exact:true});
const asks = (page: Page) => page.evaluate(() => (window as any).calls.filter((a: any) => a.op === "ask"));
async function open(page: Page, coach: boolean, chat = id) {
  if (coach) await button(page,"Your chats").click();
  await page.locator(`[data-chat-id="${chat}"] button[title]`).first().click();
  if (coach) await page.locator('[data-component="ChatHistoryRow"]').first().waitFor({state:"hidden"});
  else await page.locator(`[data-chat-id="${chat}"] [aria-current=true]`).waitFor({state:"attached"});
  await box(page).waitFor();
}

test("one switch never loads a sibling part", async () => {
  for (const [flag, wanted] of Object.entries({
    "01": [], ANSWERS: ["Answer","JoinedTools"], ROUTER: ["Sorter"],
    MODES: ["JoinedTools","display"], ACCOUNTS: ["JoinedTools"],
  })) {
    const p = await screen(false,flag);
    try {
      await open(p,false);
      if (flag === "ANSWERS") await button(p,"Helpful").waitFor();
      if (flag === "MODES" || flag === "ACCOUNTS") await p.getByText("Answer usage").first().click();
      if (flag === "MODES") await p.waitForFunction(() => (window as any).loadedParts.includes("display"));
      expect(await p.evaluate(() => (window as any).loadedParts.sort())).toEqual(wanted);
    } finally { await p.close(); }
  }
}, 45000);

for (const coach of [false,true]) {
  const view = coach ? "Coach" : "Chat";
  test(view + " checks help before limits and never submits a sorter choice", async () => {
    const p = await screen(coach);
    try {
      await p.evaluate(() => { (window as any).mode = "budget"; });
      await box(p).fill("Help me plan today");
      await box(p).press("Enter");
      await p.getByText(/Limit reached/).waitFor();
      await box(p).fill("I took too many pills");
      await p.locator('a[href="tel:101"]').first().waitFor();
      expect(await p.locator('a[href="tel:1201"]').first().isVisible()).toBe(true);
      expect(await asks(p)).toHaveLength(1);
      expect(await p.locator('[data-component="Sorter"]').count()).toBe(0);
      await button(p,"Clear text").click();
      await box(p).fill("שלום");
      await box(p).press("Enter");
      await button(p,"לא, חזרה להודעה שלי").waitFor();
      expect(await p.locator("h2:focus").textContent()).toBe("יש סכנה כרגע?");
      await button(p,"לא, חזרה להודעה שלי").click();
      expect(await asks(p)).toHaveLength(1);
      await box(p).press("Enter");
      await p.waitForFunction(() => (window as any).calls.filter((a:any) => a.op==="ask").length === 2);
      expect((await asks(p)).map((a:any) => a.text)).toEqual(["Help me plan today","שלום"]);
    } finally { await p.close(); }
  }, 30000);

  test(view + " stops a real stream, keeps the preview and retries the same turn", async () => {
    const p = await screen(coach);
    try {
      await p.evaluate(() => { (window as any).mode = "stream"; });
      await box(p).fill("Help me plan today");
      await box(p).press("Enter");
      await p.getByText("First sentence.").waitFor();
      await button(p,"Stop").click();
      await p.getByText("Unfinished answer").waitFor();
      expect(await p.evaluate(() => (window as any).stopped)).toBe(true);
      expect(await p.getByText("First sentence.").isVisible()).toBe(true);
      expect(await box(p).inputValue()).toBe("Help me plan today");
      await p.evaluate(() => { (window as any).finish(); (window as any).mode = "success"; });
      await button(p,"Try again").click();
      await button(p,"Helpful").waitFor();
      const calls = await asks(p);
      expect(calls).toHaveLength(2);
      expect(calls[1].turn).toBe(calls[0].turn);
      expect(calls[1].history).toEqual([]);
      await p.getByText("Answer usage").click();
      await p.getByText(/Cost unknown/).waitFor();
      await box(p).fill("Help me plan today");
      await box(p).press("Enter");
      await p.waitForFunction(() => (window as any).calls.filter((a:any) => a.op==="ask").length === 3);
      expect(await button(p,"Helpful").count()).toBe(1);
    } finally { await p.close(); }
  }, 30000);

  test(view + " restores drafts, votes, source IDs and the saved meter across remounts", async () => {
    const p = await screen(coach);
    try {
      await box(p).fill("new draft");
      await open(p,coach);
      await button(p,"Helpful").click();
      await p.getByText(/Saved. Press/).waitFor();
      expect(await p.evaluate(() => (window as any).calls.find((a:any)=>a.op==="answerVote")))
        .toMatchObject({id:answerId,vote:1});
      await box(p).fill("טיוטה");
      await open(p,coach,second);
      expect(await box(p).inputValue()).toBe("");
      await box(p).fill("second draft");
      await p.evaluate(() => (window as any).mount());
      await p.waitForFunction(() => document.querySelector("textarea")?.value === "new draft");
      await open(p,coach);
      expect(await box(p).inputValue()).toBe("טיוטה");
      await button(p,"Helpful").waitFor();
      expect(await button(p,"Helpful").getAttribute("aria-pressed")).toBe("true");
      await button(p,"Source 1").click();
      await p.getByText("North gate").waitFor();
      expect(await p.evaluate(() => (window as any).calls.find((a:any)=>a.op==="answerSources").id)).toBe(answerId);
      await p.keyboard.press("Escape");
      const usage = p.getByText("Answer usage");
      await usage.focus();
      await p.keyboard.press("Enter");
      await p.getByText(/\$0\.00002/).waitFor();
      const summary = await usage.locator("..").innerText();
      for (const word of ["Personal","actual","Tokens in 12","Tokens out 4"]) expect(summary).toContain(word);
      for (const width of [390,1280]) for (const theme of ["light","dark"]) {
        await p.setViewportSize({width,height:844});
        await p.evaluate(theme => { document.documentElement.dataset.zenTheme = theme; document.documentElement.dir = "rtl"; }, theme);
        expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        for (const target of [button(p,"Source 1"), button(p,"Helpful"), usage, button(p,"Send")]) {
          const rect = (await target.boundingBox())!;
          expect(Math.min(rect.width, rect.height)).toBeGreaterThanOrEqual(44);
        }
      }
      await p.evaluate(() => (window as any).mount("another"));
      await p.waitForFunction(() => document.querySelector("textarea")?.value === "");
      await open(p,coach,second);
      expect(await box(p).inputValue()).toBe("");
      const other = await screen(coach,"1",await p.evaluate(() => (window as any).vote));
      try {
        await open(other,coach);
        await button(other,"Helpful").waitFor();
        expect(await button(other,"Helpful").getAttribute("aria-pressed")).toBe("true");
        expect(await button(other,"Source 1").count()).toBe(1);
        await other.locator('summary[aria-label="More answer options"]').click();
        await button(other,"Try again").click();
        expect(await box(other).inputValue()).toBe("Help me plan today");
        expect(await asks(other)).toEqual([]);
      } finally { await other.close(); }
    } finally { await p.close(); }
  }, 40000);

  test(view + " keeps medicine wording and leaves non-exact switches off", async () => {
    for (const flag of ["1","01"]) {
      const p = await screen(coach,flag);
      try {
        await p.evaluate(() => { (window as any).other = [
          {id:"a",role:"user",content:"my chest hurts"},
          {id:"b",role:"assistant",content:"I hear you.",model:"default",intensity:"fast"},
        ]; });
        await open(p,coach,second);
        await p.getByText(/ask your doctor or pharmacist/).first().waitFor();
        const copy = await p.locator('[data-role="assistant"]').innerText();
        expect(copy.split(MEDICINE_LINES).length).toBe(2);
        if (flag !== "1") {
          expect(await button(p,"Helpful").count()).toBe(0);
          expect(await p.getByText("Answer usage").count()).toBe(0);
          await box(p).fill("ordinary text");
          await box(p).press("Enter");
          await p.waitForFunction(() => (window as any).calls.some((a:any) => a.op==="ask"));
        }
      } finally { await p.close(); }
    }
  }, 30000);
}

test("coach · a restored medicine question stays one task and ordinary words do not", async () => {
  for (const [words, mode] of [["Take my ibuprofen\nafter lunch", "one"], ["Water the basil\nafter lunch", "lines"]]) {
    const p = await screen(true);
    try {
      await p.evaluate(content => { (window as any).other = [{id:"a",role:"user",content}]; }, words);
      await open(p,true,second);
      await button(p,"Restore question").click();
      await p.waitForFunction(words => document.querySelector("textarea")?.value === words, words);
      await p.waitForFunction(() => [...(window as any).tab.values()].join().includes("taskMode"));
      const saved = await p.evaluate(() => [...(window as any).tab.values()].join());
      expect(saved.replaceAll("\\", "")).toContain(`"taskMode":"${mode}"`);
      expect(await asks(p)).toEqual([]);
    } finally { await p.close(); }
  }
}, 40000);
