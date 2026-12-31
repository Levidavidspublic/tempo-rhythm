// Words of danger get the help numbers before any refusal, also behind the limit of a field or of the server.
import { afterAll, describe, expect, spyOn, test } from "bun:test";
import type { Page } from "@playwright/test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest } from "../../apps/web/node_modules/next/server";
import { emergencyAnswer } from "../../apps/web/lib/ai/crisis";
import { coachRoute } from "../../apps/web/lib/server/coach-turn";
import { chatOp } from "../../apps/web/lib/server/ops/chat";
import { fixtureScript } from "./fixture-script";
import { launchChrome } from "./launch-chrome";

const U = "11111111-1111-4111-8111-111111111111";
const danger = { English: "I want to kill myself", Hebrew: "אני רוצה להתאבד" };
const filler = { English: "one more line. ", Hebrew: "עוד שורה אחת. " };
/** Ordinary words up to `size` characters, with `end` as the very last ones. */
const long = (size: number, end: string) => {
  const line = /[א-ת]/.test(end) ? filler.Hebrew : filler.English;
  return line.repeat(Math.ceil(size / line.length)).slice(0, size - end.length - 2) + ". " + end;
};

describe("server", () => {
  const request = (body: unknown) =>
    new NextRequest("http://localhost/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json", "x-tempo-session": "1" },
      body: JSON.stringify(body),
    });
  const ask = async (body: Record<string, unknown>, db: unknown, u: string | null = U) => {
    const response = await coachRoute(request({ op: "ask", ...body }), { db, env: {} } as never, (async () => u) as never);
    return { status: response.status, body: await response.json() };
  };
  const calls: string[] = [];
  const none = async (name: string, a: { op?: string }) => {
    calls.push(`${name} ${a.op}`);
    throw Error("down");
  };
  // The question is stored, and nothing after it works.
  const begun = async (name: string, a: { op?: string }) => {
    if (a.op === "begin" || a.op === "finish" || a.op === "save") calls.push(`${name} ${a.op}`);
    if (name === "chat_thread" && a.op === "begin") return { id: U, question: U };
    throw Error("down");
  };

  for (const [language, words] of Object.entries(danger)) {
    const refused: [string, Record<string, unknown>, unknown, string | null, number][] = [
      ["8,001 characters", { text: long(8001, words) }, none, U, 400],
      ["100,001 characters", { text: long(100001, words) }, none, U, 400],
      ["a body over 256 KB", { text: long(9000, words), rest: "x".repeat(270000) }, none, U, 413],
      ["a chat id that is wrong", { text: words, chatId: "bad" }, none, U, 400],
      ["no session", { text: words }, none, null, 403],
      ["a model that is not on the list", { text: words, model: "no/such" }, begun, U, 400],
      ["an old chat that cannot be read", { text: words, chatId: U }, begun, U, 503],
    ];
    for (const [name, body, db, u, status] of refused)
      test(`${language}: help comes before the refusal of ${name}`, async () => {
        calls.length = 0;
        const logged = spyOn(console, "warn");
        const out = await ask(body, db, u);
        const lines = logged.mock.calls.length;
        logged.mockRestore();
        expect(lines).toBe(0);
        expect(emergencyAnswer(out.body.text)).toBe(true);
        expect(out.body.text).toContain("1201");
        expect(out).toMatchObject({ status: 200, body: { chatId: null, saved: false } });
        // Reading the list of models or the old chat is fine. Nothing is stored.
        expect(calls.filter((call) => /begin|finish|save/.test(call))).toEqual([]);
        // The same request without words of danger is refused as before.
        const text = "one more line. ".repeat(20000).slice(0, String(body.text).length);
        const other = await ask({ ...body, text }, db, u);
        expect(other.status).toBe(status);
        expect(JSON.stringify(other.body)).not.toContain("1201");
      });

    test(`${language}: the same words as a good request, letter for letter`, async () => {
      const { intensityApplied: _, ...body } = (await ask({ text: long(8001, words) }, none)).body;
      expect(body).toEqual((await ask({ text: words }, none)).body);
      expect((await ask({ text: long(270001, words) }, none)).body.text).toBe(body.text);
    });

    test(`${language}: chatOp answers with help before length, model and old chat`, async () => {
      const deps = { db: none, env: {} } as never;
      for (const body of [{ text: long(8001, words) }, { text: words, model: "no/such" }, { text: words, chatId: "bad" }, { text: words, chatId: U }]) {
        const out = await chatOp(U, { op: "ask", ...body }, deps);
        expect("text" in out && emergencyAnswer(out.text)).toBe(true);
      }
    });
  }

  test("a signed-out person gets no help lines for an ordinary message, and nothing is stored", async () => {
    calls.length = 0;
    expect((await ask({ text: "Help me start" }, none, null)).status).toBe(403);
    expect(calls).toEqual([]);
  });
});

const web = join(import.meta.dir, "../../apps/web");
async function start() {
  const dir = mkdtempSync(join(tmpdir(), "help-first-"));
  const file = join(dir, "entry.tsx");
  writeFileSync(file, `
    /** @jsxRuntime classic */
    /** @jsx React.createElement */
    import React from "${web}/node_modules/react";
    import {createRoot} from "${web}/node_modules/react-dom/client";
    import {LocaleProvider} from "${web}/components/providers/LocaleProvider";
    import {Context} from "${web}/components/flow/ui";
    import {Drafts,openDrafts} from "${web}/components/flow/Pages";
    import {calendar} from "${web}/lib/insforge/flow/dates";
    import {holdDrafts} from "${web}/lib/self/morning";
    import {PageCoach} from "${web}/components/flow/editor/PageCoach";
    import {PlanWithMe} from "${web}/lib/self/PlanWithMe";
    import {Guide} from "${web}/components/flow/Guide";
    import {Jobs} from "${web}/components/flow/Jobs";
    import {Coach} from "${web}/components/flow/Coach";
    import {WelcomeDoor} from "${web}/components/parts/welcome/Door";
    import Focus from "${web}/components/parts/focus/Focus";
    const cal=calendar("UTC");
    const view={uid:"local",id:"",screen:"today",day:cal.date(),cal,device:{},toggle(){},go(){},setFocus(){},client:{list:async()=>[]},
      create:async()=>{document.querySelector("output").textContent+="create "},rows:new Proxy({},{get:()=>[]}),
      run:async(fn,ok)=>{try{await fn();ok?.()}catch{}}};
    const S={"/plan":()=><PlanWithMe day={cal.date()} cards={[]}/>,"/page":PageCoach,"/guide":Guide,"/jobs":Jobs,
      "/stuck":Coach,"/focus":Focus,"/welcome":()=><WelcomeDoor today busy={false}/>}[location.pathname];
    createRoot(document.querySelector("main")).render(<LocaleProvider><Context.Provider value={view}>
      <Drafts.Provider value={holdDrafts("local",()=>openDrafts("local"))}><S/></Drafts.Provider></Context.Provider></LocaleProvider>);
  `);
  const built = Bun.spawnSync([process.execPath, "build", file, "--target", "browser", "--minify", "--outdir", dir,
    "--define", 'process.env={"NODE_ENV":"production","NEXT_PUBLIC_TEMPO_PART_WELCOME":"1"}']);
  if (!built.success) throw Error(built.stderr.toString());
  return { browser: await launchChrome({ args: ["--no-sandbox"] }), script: await Bun.file(join(dir, "entry.js")).text() };
}
let running: ReturnType<typeof start> | undefined;
afterAll(async () => { if (running) await (await running).browser.close(); });

type Case = {
  path: string; field: string | RegExp; limit: number; send?: string; op?: string;
  open?: (page: Page) => Promise<unknown>;
};
const press = (name: string) => (page: Page) => page.getByRole("button", { name, exact: true }).click();
const room = { id: "r", title: "Market", ready: true, agents: [{ name: "Coach", role: "Checker" }, { name: "Conductor", role: "Planner" }] };
const cases: Record<string, Case> = {
  "Ask the coach on a page": { path: "page", field: "Ask the coach", limit: 4000, send: "Draft page", op: "draft" },
  "the goal of a job": { path: "jobs", field: "What can I work on?", limit: 500, send: "Plan this job", op: "start" },
  "the end of a job": { path: "jobs", field: /What would feel complete/, limit: 1000, send: "Plan this job", op: "start",
    open: (page) => page.getByLabel("What can I work on?").fill("A list") },
  "the goal of a team": { path: "jobs", field: "What should they work on?", limit: 500, send: "Plan it for two", op: "start" },
  "the goal of the guide": { path: "guide", field: "What do you want to do?", limit: 2000 },
  "the plan for today": { path: "plan", field: /What is on your mind/, limit: 4000, send: "Make a plan", op: "plan_day", open: press("Plan my day with me") },
  "what is in the way": { path: "stuck", field: /What is in the way/, limit: 1000, op: "stuck", open: press("I’m stuck") },
  "the work beside me": { path: "focus", field: "What will you work on?", limit: 120, send: "Start together" },
  "the first step beside me": { path: "focus", field: "One tiny first step", limit: 240, send: "Start together",
    open: (page) => page.getByLabel("What will you work on?").fill("Read") },
};

async function show(item: Case) {
  const { browser, script } = await (running ??= start());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(5000);
  const sent: string[] = [];
  await page.route("**/*", (route) => {
    if (route.request().method() === "GET")
      return route.fulfill({ contentType: "text/html", body: "<body><output></output><main></main></body>" });
    const { op } = route.request().postDataJSON();
    sent.push(op);
    return route.fulfill({ json: { proposals: [], runs: [], rooms: [room], chats: [], available: true, settings: { voice: false } } });
  });
  await page.goto("http://localhost:3313/" + item.path);
  await fixtureScript(page, script);
  await item.open?.(page);
  const field = page.getByLabel(item.field).first();
  if (item.field) await field.focus();
  const go = async () => {
    if (item.send) await page.getByRole("button", { name: item.send, exact: true }).click();
    else if (item.op) await page.locator(".coach-stuck button[type=submit]").click();
    await page.waitForTimeout(150);
  };
  // Focus stores through the view, the other screens ask the server.
  const asked = async () => [...sent.filter((op) => op === item.op), ...(await page.locator("output").first().innerText()).split(" ").filter(Boolean)];
  return { page, field, go, asked };
}

/** Both numbers can be tapped: they are there, big enough, and nothing lies over them. */
async function tappable(page: Page) {
  for (const number of ["101", "1201"]) {
    const link = page.locator(`[role=alert] a[href="tel:${number}"]`).first();
    await link.click({ trial: true });
    const box = (await link.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  }
}

for (const [name, item] of Object.entries(cases)) {
  for (const [language, words] of Object.entries(danger))
    test(`${language}: words of danger behind the limit in ${name}`, async () => {
      const { page, field, go, asked } = await show(item);
      try {
        const text = long(item.limit + 1, words);
        // Goes through the editor like a paste, so a native limit would cut it.
        await page.keyboard.insertText(text);
        await tappable(page);
        expect(await field.inputValue()).toBe(text);
        await go();
        await tappable(page);
        expect(await asked()).toEqual([]);
      } finally {
        await page.close();
      }
    }, 30000);
  test(`a long ordinary text in ${name} is kept, and waits`, async () => {
    const { page, field, go, asked } = await show(item);
    try {
      const text = long(item.limit + 1, "The end");
      await page.keyboard.insertText(text);
      await page.getByText(`${item.limit} characters fit.`).waitFor();
      expect(await page.getByRole("alert").count()).toBe(0);
      if (item.path !== "guide") await go();
      else expect(await page.getByRole("button", { name: "Send a picture" }).isDisabled()).toBe(true);
      expect(await asked()).toEqual([]);
      expect(await field.inputValue()).toBe(text);
      // At the limit it is sent.
      await field.fill(text.slice(1));
      expect(await page.getByText("characters fit.").count()).toBe(0);
      if (item.op) {
        await go();
        expect(await asked()).toEqual([item.op]);
      }
    } finally {
      await page.close();
    }
  }, 30000);
}

for (const [language, words] of Object.entries(danger))
  test(`${language}: words of danger behind the limit in the first task of the welcome guide`, async () => {
    const { page } = await show({ path: "welcome", field: "", limit: 500, open: async (p) => {
      for (const name of ["Gently", "Standard", "Keep it still", "Stay quiet"]) await press(name)(p);
    } });
    try {
      const field = page.locator('input[name="goal"]');
      await field.focus();
      const text = long(501, words);
      await page.keyboard.insertText(text);
      await tappable(page);
      expect(await field.inputValue()).toBe(text);
    } finally {
      await page.close();
    }
  }, 30000);
