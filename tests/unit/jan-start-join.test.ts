import { afterAll, beforeAll, expect, test } from "bun:test";
import { chromium, type Browser, type Page } from "@playwright/test";
import { mkdtempSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { type Book, empty } from "../../apps/web/lib/parts/play/book";
import type { Sheet } from "../../apps/web/lib/parts/start/model";

const web = resolve(import.meta.dir, "../../apps/web");
const scratch = mkdtempSync(resolve(tmpdir(), "start-join-"));
const enabled: Book = { ...empty, settings: { ...empty.settings, on: true, today: true }, since: 1 };

// The real workspace in an offline document. Every read is an invented answer.
const fixture = `
import {createRoot} from "react-dom/client";
import {ThemeProvider} from "${web}/components/providers/ThemeProvider";
import {LocaleProvider} from "${web}/components/providers/LocaleProvider";
import {Workspace} from "${web}/components/flow/App";
import {practice} from "${web}/lib/insforge/flow/practice";
import {initial} from "${web}/lib/quiet";
const given = JSON.parse(document.querySelector("#given").textContent);
let version = 1;
let book = given.book;
let sheet = given.sheet ?? null;
let revision = sheet ? 1 : 0;
window.saves = [];
window.calls = [];
window.fetch = async (path, opts) => {
  const cmd = JSON.parse(opts?.body || "{}");
  window.calls.push(path + " " + cmd.op);
  if (path === "/api/flow/play") {
    if (cmd.op === "save") { book = cmd.data; version++; window.saves.push(book); }
    return Response.json({version, data: book});
  }
  if (path === "/api/flow/start") {
    if (cmd.op === "save") { sheet = cmd.sheet; revision++; }
    return Response.json({revision, sheet, existing:{}});
  }
  if (path === "/api/flow/today" && cmd.op === "open_day")
    return Response.json({blocks:[], tasks:[], load:{minutes:0,limit:240},
      plan:{date:cmd.date, timezone:"UTC", doneKeys:[], mood:given.mood, mode:given.mode ?? "normal", undoUntil:null}});
  if (path === "/api/flow/today") return Response.json({proposals:[], blocks:[], windows:[]});
  if (path === "/api/flow/reach") return Response.json(cmd.op === "quiet_read" ? initial : {settings:{}});
  return Response.json({error:"unavailable"}, {status:503});
};
const {account, client} = practice();
account.user.id = "one";
account.profile = {name:"One", onboardedAt:1};
account.access = {status:"approved", isAdmin:false, isAgent:!!given.agent};
const now = Date.now();
const rows = {
  user_preferences: [{timeZone:"UTC"}],
  coach_settings: given.panic ? [{_id:"c", panicUntil:now + 600000}] : [],
  tasks: [{_id:"done", title:"Water the basil", status:"done", priority:"medium",
    createdAt:now - 1000, updatedAt:now - 1000, completedAt:now - 1000}],
};
client.list = async (_, resource) => rows[resource] ?? [];
client.connectionStatus = async () => null;
createRoot(document.querySelector("main")).render(<LocaleProvider><ThemeProvider>
  <Workspace session={{account, client, status:"approved"}} path={location.pathname} mock={false}
    exit={() => {}} invalidate={() => {}} /></ThemeProvider></LocaleProvider>);
`;

function bundle(flag: string) {
  const env = Object.fromEntries(["START", "PLAY", "WELCOME"].map(name => ["NEXT_PUBLIC_TEMPO_PART_" + name, flag]));
  const result = Bun.spawnSync([process.execPath, "build", scratch + "/entry.tsx", "--target", "browser",
    "--tsconfig-override", web + "/tsconfig.json", "--loader", ".css:text",
    "--define", "process.env=" + JSON.stringify({ NODE_ENV: "production", ...env })], { cwd: web });
  if (!result.success) throw Error(result.stderr.toString());
  return result.stdout.toString();
}

let browser: Browser;
let on: string;
let off: string;
beforeAll(async () => {
  symlinkSync(web + "/node_modules", scratch + "/node_modules");
  await Bun.write(scratch + "/entry.tsx", fixture);
  on = bundle("1");
  off = bundle("true");
  browser = await chromium.launch();
}, 60000);
afterAll(async () => { await browser?.close(); });

type Given = { mood?: number; mode?: string; panic?: boolean; agent?: boolean; book?: Book; help?: boolean; sheet?: Sheet };
async function open(path: string, given: Given = {}, js = on) {
  const page = await browser.newPage({ viewport: { width: 390, height: 850 } });
  page.setDefaultTimeout(8000);
  // Midday, outside the quiet hours of a new account.
  await page.clock.setFixedTime(new Date("2027-01-05T12:00:00Z"));
  await page.route("**/*", route => route.request().resourceType() === "document"
    ? route.fulfill({ contentType: "text/html", body: "<!doctype html><main></main>" }) : route.abort());
  await page.goto("http://localhost" + path);
  await start(page, given, js);
  return page;
}
// Also after a reload, which keeps the storage of the tab and of the device.
async function start(page: Page, given: Given = {}, js = on) {
  await page.evaluate(value => {
    // The hosted build has this object. Optional destinations look for it.
    Object.assign(window, { process: { env: {} } });
    const el = document.createElement("script");
    el.type = "application/json";
    el.id = "given";
    el.textContent = value;
    document.body.append(el);
    if (JSON.parse(value).help)
      document.body.insertAdjacentHTML("beforeend", '<p id="help"><a href="tel:101">101</a></p>');
  }, JSON.stringify({ mood: 4, book: enabled, ...given }));
  await page.addScriptTag({ content: js });
}
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const saves = (page: Page) => page.evaluate("saves") as Promise<Book[]>;
const called = (page: Page, call: string) => page.waitForFunction(text => (window as unknown as { calls: string[] }).calls.includes(text), call);
// Everything that could still arrive has answered at once here, so a short pause shows what stays away.
const settle = () => Bun.sleep(700);

test("Today starts with the questions, and the tour opens only when it is asked for", async () => {
  const [plain, tour] = await Promise.all([open("/today"), open("/today?tour=1")]);
  try {
    await button(plain, "Getting to know Tempo").waitFor();
    expect(await plain.locator("[data-welcome]").count()).toBe(0);
    await tour.locator("[data-welcome]").first().waitFor({ state: "attached" });
  } finally { await Promise.all([plain.close(), tour.close()]); }
}, 30000);

test("Today stamps finished work once, never during a help pause, a low mood or a small day", async () => {
  const [good, ...away] = await Promise.all([{}, { panic: true }, { mood: 1 }, { mood: 2 }, { mode: "small" }]
    .map(given => open("/today", given)));
  try {
    await good.waitForFunction("saves.length === 1");
    expect((await saves(good))[0].stamps.map(s => s.id)).toEqual(["done:done"]);
    await Promise.all(away.map(page => called(page, "/api/flow/today open_day")));
    await settle();
    for (const page of away) expect(await saves(page)).toEqual([]);
    expect(await button(away[0], "Getting to know Tempo").count()).toBe(0);
    expect(await good.evaluate("saves.length")).toBe(1);
  } finally { await Promise.all([good, ...away].map(page => page.close())); }
}, 30000);

test("the album follows the same day rule and a rest day earns nothing", async () => {
  const [good, low, small] = await Promise.all([
    open("/play"), open("/play", { mood: 2 }), open("/play", { mode: "small" })]);
  try {
    await good.waitForFunction("saves.length > 0");
    expect((await saves(good)).at(-1)?.stamps.map(s => s.id)).toEqual(["done:done"]);
    await button(good, "Rest today").click();
    await good.getByText("Today is for rest.").waitFor();
    const last = (await saves(good)).at(-1);
    expect(last?.rest).toBe("2027-01-05");
    expect(last?.stamps.map(s => s.id)).toEqual(["done:done"]);
    for (const page of [low, small]) {
      await called(page, "/api/flow/today open_day");
      await button(page, "Back to Today").waitFor();
      await settle();
      expect(await saves(page)).toEqual([]);
      expect(await page.locator(".play-page button").count()).toBe(1);
    }
  } finally { await Promise.all([good, low, small].map(page => page.close())); }
}, 30000);

test("settings offer the questions and the album choices once, never to the agent or behind a closed switch", async () => {
  const [person, agent, closed] = await Promise.all([
    open("/settings"), open("/settings", { agent: true }), open("/settings", {}, off)]);
  const names = ["Resume Start", "Play settings"];
  try {
    for (const name of names) await button(person, name).waitFor();
    await settle();
    for (const name of names) expect(await button(person, name).count()).toBe(1);
    expect(await button(person, "Getting to know Tempo").count()).toBe(0);
    for (const page of [agent, closed]) {
      await page.getByLabel("Search settings").waitFor();
      for (const name of names) expect(await button(page, name).count()).toBe(0);
    }
    expect(await closed.evaluate("calls.some(call => /start|play/.test(call))")).toBe(false);
  } finally { await Promise.all([person, agent, closed].map(page => page.close())); }
}, 30000);

test("the invitation hides while the help lines are open and is back afterwards, also after a reload", async () => {
  const page = await open("/today");
  const invitation = page.getByText("Getting to know Tempo", { exact: true });
  const lines = page.locator('a[href="tel:101"]:visible');
  // One click into a writing field brings the lines. Leaving it takes them away again.
  async function write() {
    await page.getByLabel("Quick add").first().click();
    await lines.first().waitFor();
    await invitation.waitFor({ state: "hidden" });
  }
  async function leave() {
    await page.evaluate("document.activeElement.blur()");
    await lines.first().waitFor({ state: "hidden" });
    await invitation.waitFor();
  }
  async function again() {
    await page.reload();
    await start(page);
    await called(page, "/api/flow/start read");
  }
  try {
    await invitation.waitFor();
    for (let i = 0; i < 2; i++) {
      await write();
      await leave();
    }
    // It was only hidden. Without a connection it would otherwise not come back.
    expect(await page.evaluate("calls.filter(call => call === '/api/flow/start read').length")).toBe(1);
    await write();
    await again();
    await invitation.waitFor();
    // Without an answer it is over the next day. Settings still has it.
    await page.clock.setFixedTime(new Date("2027-01-06T12:00:00Z"));
    await again();
    await settle();
    expect(await invitation.count()).toBe(0);
    // An answer ends it at once and for good, also on the same day.
    await page.clock.setFixedTime(new Date("2027-01-05T12:00:00Z"));
    await again();
    await invitation.waitFor();
    await button(page, "Not now").click();
    await invitation.waitFor({ state: "hidden" });
    await write();
    await page.evaluate("document.activeElement.blur()");
    await again();
    await settle();
    expect(await invitation.count()).toBe(0);
  } finally { await page.close(); }
}, 40000);

test("no question and no stamp while help is open, and both afterwards", async () => {
  const page = await open("/today", { help: true });
  const invitation = page.getByText("Getting to know Tempo", { exact: true });
  try {
    await called(page, "/api/flow/today open_day");
    await settle();
    expect(await saves(page)).toEqual([]);
    expect(await invitation.count()).toBe(0);
    await page.evaluate("document.querySelector('#help').remove()");
    await invitation.waitFor();
    await page.waitForFunction("saves.length === 1");
  } finally { await page.close(); }
}, 30000);

const five = (task: string, more = {}): Sheet => ({ length: "5 minutes", answers: {
  look: "Normal", tone: "Gentle", task, mode: "Simple", motion: null, name: null, quiet: null, first: "No", ...more } });
test("the questions never offer to make a medicine small", async () => {
  const [english, hebrew, earlier, plain] = await Promise.all([
    open("/settings", { sheet: five("Take my Ritalin") }), open("/settings", { sheet: five("לקחת ריטלין") }),
    // Saved by an older page: the answer and an open draft for a medicine.
    open("/settings", { sheet: { ...five("Take my Ritalin", { top: "3", small: "Yes" }), draft: { key: "small", text: "Yes" } } }),
    open("/settings", { sheet: five("Water the basil") })]);
  const small = (page: Page) => page.getByRole("dialog").getByText(/make it small|Get what you need|Put one thing/);
  try {
    for (const page of [english, hebrew, plain]) {
      await button(page, "Resume Start").click();
      await page.getByRole("heading", { name: "How many things do you want to see for one day?" }).waitFor();
      await button(page, "3").click();
      await button(page, "Next").click();
    }
    await button(earlier, "Resume Start").click();
    await small(plain).first().waitFor();
    for (const page of [english, hebrew, earlier]) {
      await page.getByRole("heading", { name: "Your day" }).waitFor();
      expect(await small(page).count()).toBe(0);
      await button(page, "See what was set").click();
      await button(page, "Change Today").waitFor();
      expect(await button(page, "Change First step").count()).toBe(0);
    }
  } finally { await Promise.all([english, hebrew, earlier, plain].map(page => page.close())); }
}, 40000);

test("Stop here closes with a text that is too long, and the words are still there", async () => {
  const page = await open("/settings", { sheet: { length: "1 minute", answers: { look: "Normal", tone: "Gentle" } } });
  const words = "water the basil ".repeat(20);
  try {
    await button(page, "Resume Start").click();
    await page.getByPlaceholder("Your words").fill(words);
    await page.getByText("Keep up to 240 characters.").waitFor();
    await button(page, "Stop here").click();
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    await button(page, "Resume Start").click();
    await page.getByPlaceholder("Your words").waitFor();
    expect(await page.getByPlaceholder("Your words").inputValue()).toBe(words);
  } finally { await page.close(); }
}, 30000);
