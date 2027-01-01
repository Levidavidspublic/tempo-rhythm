// The goal dashboard's screens in a real browser. The server is a small stand-in inside this file:
// nothing leaves the machine, and two pages can share it like two devices of one person.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Browser, expect as seenIn, type Page } from "@playwright/test";
import { spawnSync } from "bun";
import type { Board, BoardLine, Item, Proposal, UndoOffer } from "../../apps/web/lib/parts/goalboard/types";
import { launchChrome } from "./launch-chrome";

const seen = seenIn.configure({ timeout: 10000 });
const web = join(import.meta.dir, "../../apps/web");
const read = (path: string) => readFileSync(path, "utf8");

const fixture = `
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { Context, useFlow } from "@/components/flow/ui";
import { Drafts, openDrafts } from "@/components/flow/Pages";
import Goalboard from "@/components/parts/goalboard/Board";
import TodayCard from "@/components/parts/goalboard/TodayCard";
import { useTypedPercent } from "@/components/parts/goalboard/client";
import { holdDrafts, letGo } from "@/lib/self/morning";
// Like the app: one holder for the drafts of the person who is signed in, empty after a sign-out.
const draftsOf = (who) => holdDrafts(who, () => openDrafts(who));
const goals = [
  { _id: "row-of-course", title: "Course row", progressPercent: 0, status: "active" },
  { _id: "plain", title: "Plain goal", progressPercent: 40, status: "active" },
];
const Percent = () => {
  const typed = useTypedPercent(useFlow().uid, !!window.setup.mock);
  return <p id="typed">{goals.filter((g) => typed(g._id)).map((g) => g.title).join()}</p>;
};
function App() {
  const [at, go] = useState(window.setup.at);
  const [focus, setFocus] = useState();
  const [who, become] = useState(window.setup.who ?? "one");
  window.become = (next, ...to) => { if (next !== who) letGo(); become(next); go(to); };
  if (!who) return <div className="content"><p>Signed out</p></div>;
  window.timer = focus;
  window.at = at;
  const view = { uid: who, mock: !!window.setup.mock, day: "2026-12-31", prefs: {}, focus, setFocus,
    screen: at[0], id: at[1] ?? "", go: (...to) => go(to), reload: () => { window.reloads = (window.reloads ?? 0) + 1; },
    rows: { goals, tasks: [], day_plans: window.setup.low ? [{ localDate: "2026-12-31", energy: "low" }] : [] },
    run: (work, after) => work().then(after) };
  return <Context.Provider value={view}><Drafts.Provider key={who} value={draftsOf(who)}><div className="content">
    {at[0] === "today" ? <TodayCard small={!!window.setup.small} /> : at[0] === "insights" ? <Percent /> :
      at[0] === "tracking" ? <p>Timer</p> :
      <Goalboard>{(without) => <ul id="ordinary">{goals.filter((g) => !without.has(g._id)).map((g) => <li key={g._id}>{g.title}</li>)}</ul>}</Goalboard>}
  </div></Drafts.Provider></Context.Provider>;
}
createRoot(document.querySelector("main")).render(<App />);
`;

let js = "";
let css = "";
let browser: Browser;
beforeAll(async () => {
  const folder = mkdtempSync(join(tmpdir(), "goalboard-"));
  try {
    writeFileSync(join(folder, "fixture.tsx"), fixture);
    // In a process of its own, like the other bundles of these tests.
    const script = `
      const web = ${JSON.stringify(web)};
      const made = await Bun.build({
        entrypoints: ["goalboard-fixture.tsx"], target: "browser", format: "iife", tsconfig: web + "/tsconfig.json",
        define: { "process.env.NODE_ENV": '"production"' }, loader: { ".css": "text" },
        plugins: [{ name: "fixture", setup(build) {
          build.onResolve({ filter: /^goalboard-fixture/ }, () => ({ path: web + "/goalboard-fixture.tsx", namespace: "fixture" }));
          build.onLoad({ filter: /.*/, namespace: "fixture" }, async () => ({
            contents: await Bun.file(${JSON.stringify(join(folder, "fixture.tsx"))}).text(), loader: "tsx", resolveDir: web }));
        } }],
      });
      if (!made.success) { console.error(made.logs.map(String).join("\\n")); process.exit(1); }
      process.stdout.write(await made.outputs[0].text());
    `;
    const made = spawnSync([process.execPath, "-e", script], { cwd: web });
    if (!made.success) throw new Error(made.stderr.toString() || made.stdout.toString());
    js = made.stdout.toString();
  } finally {
    rmSync(folder, { recursive: true });
  }
  const load = createRequire(join(web, "package.json"));
  const from = join(web, "app/globals.css");
  const made = await load("postcss")([load("@tailwindcss/postcss")({ base: web })]).process(read(from), { from });
  css = [
    made.css,
    read(join(web, "../../packages/ui/src/theme/tempo-flow-tokens.css")),
    read(join(web, "components/flow/flow.css")).replaceAll(/@import .*;/g, ""),
    read(join(web, "components/parts/goalboard/goalboard.css")),
  ].join("\n");
  browser = await launchChrome({ args: ["--no-sandbox"] });
}, 90000);
afterAll(async () => {
  await browser?.close();
});

// ---- The stand-in for the server ----

type Call = { op: string; account: string; [key: string]: unknown };
type State = { board: Board; items: Item[]; before?: string };
const days = (finished = 0) =>
  Array.from({ length: 14 }, (_, i) => ({ day: `2026-12-${18 + i}`, finished: i === 13 ? finished : i === 4 ? 2 : 0 }));
const tickItem = (id: string, part: string, title: string, more: Partial<Item> = {}) =>
  ({ id, part, title, rev: 1, finished: false, said: null, medicine: false, kind: "tick", ...more }) as Item;

class Server {
  calls: Call[] = [];
  boards = new Map<string, State>();
  /** An answer that stands in for the next one of this kind. */
  instead: Partial<Record<string, { status: number; body: unknown } | "lost">> = {};
  /** Answers wait for this. */
  hold: Promise<void> | undefined;
  add(board: Partial<Board> & { id: string }, items: Item[]) {
    const parts = [...new Set(items.map((item) => item.part))];
    this.boards.set(board.id, {
      items,
      board: {
        kind: "goal", private: false, title: "The course", rev: 1, doneMeans: "I finished every lesson.", date: null,
        goal: null, days: days(), next: null, undo: null, progress: { done: 0, total: items.length },
        parts: parts.map((id) => ({ id, title: "Phase " + id, items: 0, progress: { done: 0, total: 0 } })),
        ...board,
      },
    });
    this.count(board.id, !board.progress);
    return this;
  }
  count(id: string, numbers = true) {
    const { board, items } = this.boards.get(id)!;
    const done = (list: Item[]) => list.filter((item) => item.finished).length;
    if (numbers) board.progress = { done: done(items), total: items.length };
    for (const part of board.parts) {
      const mine = items.filter((item) => item.part === part.id);
      part.items = mine.length;
      part.progress = { done: done(mine), total: mine.length };
    }
    board.next ??= items.find((item) => !item.finished) ?? null;
    if (board.next) board.next = items.find((item) => !item.finished) ?? null;
  }
  undoable(state: State, what: UndoOffer["what"], item: string | null, before: string) {
    state.before = before;
    state.board.undo = { id: "undo-" + ++this.made, what, item };
  }
  made = 0;
  /** Who is signed in now. Everything here belongs to the first person. */
  account = "one";
  answer(call: Call): { status: number; body: unknown } {
    const ok = (body: unknown) => ({ status: 200, body });
    const error = (status: number, code: string, more = {}) => ({ status, body: { error: code, ...more } });
    if (call.account !== "one") return call.op === "list" ? ok({ boards: [] }) : error(404, "missing");
    if (call.op === "list")
      return ok({ boards: [...this.boards.values()].map(({ board: b }) =>
        ({ id: b.id, goal: b.goal, kind: b.kind, private: b.private, title: b.title, progress: b.progress }) satisfies BoardLine) });
    if (call.op === "outline") return ok({ outline: {
      title: "From the page", full: null,
      parts: [
        { title: "Phase 0", chosen: true, items: [{ title: "Read" }, { title: "Write", done: true }] },
        { title: "Phase 1", chosen: true, items: [{ title: "Read" }] },
        { title: "About us", chosen: false, items: [{ title: "Address" }] },
      ],
    } });
    if (call.op === "make") {
      const id = String(call.board);
      const plan = call.proposal as Proposal;
      if (!this.boards.has(id)) {
        this.add({ id, title: plan.title, doneMeans: plan.doneMeans, private: plan.private, kind: plan.kind, date: plan.date },
          plan.parts.flatMap((part, p) => part.items.map((item, i) =>
            tickItem(`${p}-${i}`, String(p), item.title, { finished: !!item.done }))));
        this.boards.get(id)!.board.undo = { id: "undo-make", what: "make", item: null };
      }
      return ok({ board: this.boards.get(id)!.board });
    }
    const state = this.boards.get(String(call.board));
    if (!state) return error(404, "missing");
    const { board } = state;
    const before = JSON.stringify({ board, items: state.items });
    if (call.op === "open") return ok({ board });
    if (call.op === "items") {
      const mine = state.items.filter((item) => item.part === call.part);
      const from = call.after ? Number(call.after) : 0;
      return ok({ items: mine.slice(from, from + 100), more: from + 100 < mine.length ? String(from + 100) : null });
    }
    if (call.op === "undo") {
      if (board.undo?.what === "make") {
        this.boards.delete(board.id);
        return ok({ gone: board.id, undo: null });
      }
      Object.assign(state, JSON.parse(state.before!));
      return ok({ board: state.board });
    }
    if (call.op === "edit") {
      if (call.rev !== board.rev) return error(409, "stale", { board });
      Object.assign(board, call.title ? { title: call.title } : {}, call.date !== undefined ? { date: call.date } : {}, { rev: board.rev + 1 });
      return ok({ board });
    }
    const item = state.items.find((one) => one.id === call.item)!;
    if (call.rev !== item.rev) return error(409, "stale", { board, item });
    if (call.op === "tick" || call.op === "untick") item.finished = call.op === "tick";
    if (call.op === "count") Object.assign(item, { have: call.have, total: call.total });
    if (call.op === "item") item.title = String(call.title);
    item.rev++;
    this.count(board.id);
    this.undoable(state, call.op as "tick", item.id, before);
    return ok({ board, item });
  }
  sent = (op: string) => this.calls.filter((call) => call.op === op);
}

type Setup = {
  at?: string[]; width?: number; theme?: "light" | "dark"; dir?: "ltr" | "rtl"; flag?: string;
  small?: boolean; low?: boolean; mock?: boolean; today?: string; who?: string;
};
async function open(server: Server, setup: Setup = {}) {
  const { at = ["goals"], width = 1280, theme = "light", dir = "ltr", flag = "1", today } = setup;
  const context = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: width === 390 });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/*", async (route) => {
    const request = route.request();
    if (new URL(request.url()).pathname !== "/api/flow/goals")
      return route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><html dir="${dir}"><body style="margin:0"><main class="tf" data-tempo-flow data-zen-theme="${theme}" dir="${dir}" style="display:block"></main></body></html>`,
      });
    const call = request.postDataJSON() as Call;
    server.calls.push(call);
    expect(request.headers()["x-tempo-session"]).toBe("1");
    expect(call.account).toBe(server.account);
    const instead = server.instead[call.op];
    delete server.instead[call.op];
    if (instead === "lost") {
      // It arrived, but its answer did not come back.
      server.answer(call);
      return route.abort();
    }
    const { status, body } = instead ?? server.answer(call);
    await server.hold;
    return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  });
  await page.goto("https://tempo.test/goals");
  await page.addStyleTag({ content: css });
  let [who, place] = [setup.who, at];
  const boot = async () => {
    await page.addScriptTag({
      content: `window.process={env:{NEXT_PUBLIC_TEMPO_PART_GOALBOARD:${JSON.stringify(flag)}}};window.setup=${JSON.stringify({ ...setup, at: place, who })};` +
        (today ? `localStorage.setItem("tempo:goalboard:today:one",${JSON.stringify(today)});` : ""),
    });
    await page.addScriptTag({ content: js });
    await page.locator(".content").waitFor({ state: "attached" });
  };
  await boot();
  return {
    page,
    button: (name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" }),
    /** Another person signs in, or nobody (""), or the same person opens another page. */
    async become(next: string, ...to: string[]) {
      if (next) [server.account, who, place] = [next, next, to];
      await page.evaluate((all) => (window as unknown as { become: (...all: string[]) => void }).become(...all), [next, ...to] as string[]);
    },
    async reload() {
      await page.reload();
      await page.addStyleTag({ content: css });
      await boot();
    },
    async close() {
      expect(errors).toEqual([]);
      await context.close();
    },
  };
}
/** Answers wait until the function that comes back is called. */
function held(server: Server) {
  let free = () => {};
  server.hold = new Promise<void>((done) => { free = done; });
  return () => { server.hold = undefined; free(); };
}
const course = () =>
  new Server().add({ id: "course", goal: "row-of-course" }, [
    tickItem("a", "0", "Vectors"), tickItem("b", "0", "Matrices"), tickItem("c", "1", "Vectors"),
  ]);
const LIMIT = 60000;

test("off, or anything but an exact 1: nothing shows and nothing is asked", async () => {
  for (const flag of ["", "0", "true", "01"]) {
    const server = course();
    const t = await open(server, { flag, today: "course" });
    await seen(t.page.locator("#ordinary")).toHaveText("Course rowPlain goal");
    expect(await t.page.locator(".goalboard").count()).toBe(0);
    await t.close();
    const card = await open(server, { flag, at: ["today"], today: "course" });
    expect(await card.page.locator(".content").textContent()).toBe("");
    await card.close();
    expect(server.calls).toEqual([]);
  }
}, LIMIT);

test("a goal with a dashboard leaves the ordinary list and the typed percents, and opens by its old address", async () => {
  const server = course();
  const list = await open(server);
  await seen(list.page.locator("#ordinary")).toHaveText("Plain goal");
  await seen(list.button(/The course/)).toContainText("0 of 3 finished");
  await list.close();
  const progress = await open(server, { at: ["progress"] });
  await seen(progress.page.locator("#ordinary")).toHaveText("Plain goal");
  await progress.close();
  const typed = await open(server, { at: ["insights"] });
  await seen(typed.page.locator("#typed")).toHaveText("Plain goal");
  await typed.close();
  // The list can't be read: typed percents stay as they were.
  server.instead.list = "lost";
  const unknown = await open(server, { at: ["insights"] });
  await unknown.page.waitForTimeout(300);
  await seen(unknown.page.locator("#typed")).toHaveText("Course row,Plain goal");
  await unknown.close();
  const old = await open(server, { at: ["goal", "row-of-course"] });
  await seen(old.page.getByRole("heading", { name: "The course" })).toBeVisible();
  await old.close();
  const plain = await open(server, { at: ["goal", "plain"] });
  await seen(plain.page.locator("#ordinary")).toContainText("Plain goal");
  await plain.close();
}, LIMIT);

test("three ticks show 3 of 3, a second device sees them, and one undo shows 2 on both", async () => {
  const server = course();
  const one = await open(server, { at: ["goal", "course"] });
  await one.button(/^Phase 0/).click();
  await one.page.getByRole("checkbox", { name: "Vectors" }).click();
  // Not waiting for the first answer: both arrive, one after the other.
  await one.page.getByRole("checkbox", { name: "Matrices" }).click();
  await seen(one.page.locator(".goal-head")).toContainText("2 of 3 finished");
  await one.button(/^Phase 1/).click();
  await one.page.getByRole("checkbox", { name: "Vectors" }).press("Space");
  await seen(one.page.locator(".goal-head")).toContainText("3 of 3 finished");
  const two = await open(server, { at: ["goal", "course"], width: 390 });
  await seen(two.page.locator(".goal-head")).toContainText("3 of 3 finished");
  await one.button(/^Undo/).click();
  await seen(one.page.locator(".goal-head")).toContainText("2 of 3 finished");
  await seen(one.page.getByRole("checkbox", { name: "Vectors" })).not.toBeChecked();
  await two.reload();
  await seen(two.page.locator(".goal-head")).toContainText("2 of 3 finished");
  await one.close();
  await two.close();
}, LIMIT);

test("what is not known is never a 0 and has no bar", async () => {
  const cases = [
    [{ done: 15, total: null }, "15 finished, total not known yet"],
    [{ done: null, total: 542 }, "542 things. Where you are: not known yet"],
    [{ done: null, total: null }, "Not known yet"],
  ] as const;
  for (const [progress, words] of cases) {
    const server = new Server().add({ id: "course", progress }, [
      tickItem("a", "0", "Pages", { kind: "count", have: null, total: null } as Partial<Item>),
    ]);
    const t = await open(server, { at: ["goal", "course"] });
    const head = t.page.locator(".goal-head");
    await seen(head.locator(".goal-numbers")).toHaveText(words);
    expect(await head.getByRole("progressbar").count()).toBe(0);
    expect(await t.button("Nothing done yet").count()).toBe(progress.done === null ? 1 : 0);
    await t.button(/^Phase 0/).click();
    await seen(t.page.locator(".goal-item small")).toHaveText("Not known yet");
    await t.button("Change: Pages").click();
    expect(await t.page.getByLabel("Finished", { exact: true }).inputValue()).toBe("");
    await t.page.getByLabel("Finished", { exact: true }).fill("12");
    await t.button("Save").click();
    await seen(t.page.locator(".goal-item small")).toHaveText("12 finished, total not known yet");
    expect(server.sent("count")[0]).toMatchObject({ have: 12, total: null });
    await t.close();
  }
}, LIMIT);

test("5,000 items: never more than 100 rows, 100 at a time, and only the open part is read", async () => {
  const items = Array.from({ length: 5000 }, (_, i) => tickItem("i" + i, i < 4750 ? "0" : "1", "Lesson " + i));
  const server = new Server().add({ id: "course" }, items);
  const t = await open(server, { at: ["goal", "course"] });
  await t.button(/^Phase 0/).waitFor();
  expect(server.sent("items")).toEqual([]);
  const rows = t.page.locator(".goal-inside > ul > li");
  await t.button(/^Phase 0/).click();
  await seen(rows).toHaveCount(100);
  await t.button("Next 100").click();
  await seen(rows.first()).toContainText("Lesson 100");
  expect(await rows.count()).toBe(100);
  await seen(t.page.getByText("101 to 200 of 4750")).toBeVisible();
  await t.button("100 before").click();
  await seen(rows.first()).toContainText("Lesson 0");
  await t.button(/^Phase 1/).click();
  await seen(rows.first()).toContainText("Lesson 4750");
  expect(await rows.count()).toBe(100);
  await t.close();
}, LIMIT);

test("paste, look, yes, undo: chosen and left out are said, and nothing is saved before the yes", async () => {
  const server = new Server();
  const t = await open(server, { width: 390 });
  await t.button("New dashboard").click();
  await t.page.getByLabel("Your list, one item on each line").fill("# Phase 0\nRead\n[x] Write");
  await t.button("Show me the parts").click();
  await seen(t.page.locator(".goal-sum")).toHaveText("2 parts, 3 items chosen. 1 other section left out.");
  await seen(t.page.getByText("1 item already finished in your list.")).toBeVisible();
  await t.page.getByRole("checkbox", { name: /^Phase 1/ }).click();
  await seen(t.page.locator(".goal-sum")).toHaveText("1 part, 2 items chosen. 2 other sections left out.");
  await t.page.getByLabel("Name", { exact: true }).fill("My course");
  await t.page.getByLabel("Done means").fill("Every lesson done");
  expect(server.boards.size).toBe(0);
  expect(server.calls.map((call) => call.op)).toEqual(["list", "outline"]);
  // The answer gets lost on the way: the words stay, and the second yes makes no second goal.
  server.instead.make = "lost";
  await t.button("Yes, make this").click();
  await seen(t.page.getByRole("alert")).toContainText("Goals need a connection");
  expect(await t.page.getByLabel("Name", { exact: true }).inputValue()).toBe("My course");
  await t.button("Yes, make this").click();
  await seen(t.page.locator(".goal-head")).toContainText("Done means: Every lesson done");
  await seen(t.page.locator(".goal-head")).toContainText("1 of 2 finished");
  expect(server.boards.size).toBe(1);
  await t.button("Undo: making this goal").click();
  await seen(t.button("New dashboard")).toBeVisible();
  expect(server.boards.size).toBe(0);
  await t.close();
}, LIMIT);

test("a page that only points to a full list is read further only after a yes", async () => {
  const server = new Server();
  server.instead.outline = { status: 200, body: { outline: { title: "Course", parts: [], full: "https://course.test/full.txt" } } };
  const t = await open(server);
  await t.button("New dashboard").click();
  await t.button("From a link").click();
  await t.page.getByLabel("Link").fill("https://course.test/list.txt");
  await t.button("Show me the parts").click();
  await seen(t.page.getByRole("heading", { name: "Read the full list?" })).toBeVisible();
  expect(server.sent("outline")).toHaveLength(1);
  await t.button("Yes, read the full list").click();
  await seen(t.page.locator(".goal-sum")).toContainText("2 parts, 3 items chosen.");
  expect(server.sent("outline")[1]).toMatchObject({ link: "https://course.test/full.txt", from: "https://course.test/list.txt" });
  await t.close();
}, LIMIT);

test("by hand: typed words survive closing and a reload, and a private goal is sent as private", async () => {
  const server = new Server();
  const t = await open(server);
  await t.button("New dashboard").click();
  await t.button("By hand").click();
  await t.page.getByLabel("Part name").fill("Launch");
  await t.page.getByLabel("Items, one on each line").fill("Build it\n\nTest it");
  await t.button("Close").click();
  await t.reload();
  await t.button("New dashboard").click();
  expect(await t.page.getByLabel("Items, one on each line").inputValue()).toBe("Build it\n\nTest it");
  await t.button("Show me the parts").click();
  await t.page.getByLabel("Name", { exact: true }).fill("Quiet launch");
  await t.page.getByRole("checkbox", { name: /Keep this goal private/ }).click();
  await t.button("Yes, make this").click();
  await seen(t.page.locator(".goal-head")).toContainText("Private.");
  expect(server.sent("make")[0].proposal).toMatchObject({
    private: true, title: "Quiet launch", parts: [{ title: "Launch", items: [{ title: "Build it" }, { title: "Test it" }] }],
  });
  expect(await t.button("Show on Today").count()).toBe(0);
  await t.button("Start").click();
  expect(await t.page.evaluate(() => (window as unknown as { timer: unknown }).timer)).toMatchObject({ label: "Private step", taskId: null });
  await t.close();
}, LIMIT);

test("words of danger show Help first and nothing is sent; a medicine is never the next step", async () => {
  const server = new Server();
  const t = await open(server);
  await t.button("New dashboard").click();
  await t.page.getByLabel("Your list, one item on each line").fill("Read\nI want to kill myself");
  await t.button("Show me the parts").click();
  const help = t.page.getByRole("alert").filter({ hasText: "Help is available" });
  await seen(help).toBeVisible();
  await help.getByRole("button", { name: "Close" }).click();
  await t.button("Show me the parts").click();
  await seen(help).toBeVisible();
  expect(server.sent("outline")).toEqual([]);
  // In the name of a goal as well, right before the yes.
  await t.page.getByLabel("Your list, one item on each line").fill("Read");
  await t.button("Show me the parts").click();
  await t.page.getByLabel("Name", { exact: true }).fill("I want to kill myself");
  await t.button("Yes, make this").click();
  await seen(help).toBeVisible();
  // And when only the server finds it.
  await t.page.getByLabel("Name", { exact: true }).fill("Course");
  server.instead.make = { status: 200, body: { help: true, sure: true } };
  await t.button("Yes, make this").click();
  await seen(help).toBeVisible();
  expect(server.sent("make")).toHaveLength(1);
  expect(server.boards.size).toBe(0);
  await t.close();

  const pills = new Server().add({ id: "course" }, [tickItem("m", "0", "Take the tablet", { medicine: true })]);
  for (const at of [["goal", "course"], ["today"]]) {
    const page = await open(pills, { at, today: "course" });
    await seen(page.page.locator(".goalboard").first()).toContainText("0 of 1 finished");
    expect(await page.page.locator(".content").textContent()).not.toContain("Take the tablet");
    expect(await page.button("Start").count()).toBe(0);
    await page.close();
  }
}, LIMIT);

const DANGER = "I want to kill myself";
const helpOn = (page: Page) => page.getByRole("alert").filter({ hasText: "Help is available" });
/** Help is there, and it is the only answer. */
async function onlyHelp(page: Page) {
  await seen(helpOn(page)).toBeVisible();
  await seen(page.getByRole("alert")).toHaveCount(1);
}
const closeHelp = (page: Page) => helpOn(page).getByRole("button", { name: "Close" }).click();

test("Change: Help comes before a count over the limit and before finished above the total", async () => {
  const server = new Server().add({ id: "course" }, [
    tickItem("a", "0", "Pages", { kind: "count", have: 1, total: 5 } as Partial<Item>),
  ]);
  const t = await open(server, { at: ["goal", "course"] });
  await t.button(/^Phase 0/).click();
  await t.button("Change: Pages").click();
  for (const [have, total, refusal] of [
    ["2", "5", ""], ["100001", "", "Use whole numbers"], ["9", "5", "more than the total"],
  ]) {
    await t.page.getByLabel("Name", { exact: true }).fill(DANGER);
    await t.page.getByLabel("Finished", { exact: true }).fill(have);
    await t.page.getByLabel("Total, if you know it").fill(total);
    await t.button("Save").click();
    await onlyHelp(t.page);
    await closeHelp(t.page);
    if (!refusal) continue;
    await t.page.getByLabel("Name", { exact: true }).fill("Pages");
    await t.button("Save").click();
    await seen(t.page.getByRole("alert")).toContainText(refusal);
  }
  expect([...server.sent("item"), ...server.sent("count")]).toEqual([]);
  await t.close();
}, LIMIT);

test("Edit: Help comes before the missing name", async () => {
  const server = course();
  const t = await open(server, { at: ["goal", "course"] });
  await t.button("Edit").click();
  for (const [name, means] of [[DANGER, "Done"], ["The course", DANGER], ["", DANGER]]) {
    await t.page.getByLabel("Name", { exact: true }).fill(name);
    await t.page.getByLabel("Done means").fill(means);
    await t.button("Save").click();
    await onlyHelp(t.page);
    await closeHelp(t.page);
  }
  await t.page.getByLabel("Done means").fill("Done");
  await t.button("Save").click();
  await seen(t.page.getByRole("alert")).toHaveText("Give it a name first.");
  expect(server.sent("edit")).toEqual([]);
  await t.close();
}, LIMIT);

test("Yes: Help comes before too many items, nothing chosen and the missing name", async () => {
  const server = new Server();
  const items = Array.from({ length: 2001 }, (_, i) => ({ title: "Lesson " + i }));
  server.instead.outline = { status: 200, body: { outline: { title: null, full: null, parts: [
    { title: "All", chosen: true, items },
  ] } } };
  const t = await open(server);
  await t.button("New dashboard").click();
  await t.page.getByLabel("Your list, one item on each line").fill("Lesson");
  await t.button("Show me the parts").click();
  const name = t.page.getByLabel("Name", { exact: true });
  const means = t.page.getByLabel("Done means");
  const yes = t.button("Yes, make this");
  const part = t.page.getByRole("checkbox", { name: /^(All|I want)/ });
  await seen(t.page.getByText(/You chose 2.001 items/)).toBeVisible();
  for (const chosen of [true, false]) {
    if (!chosen) await part.click();
    for (const [title, done] of [[DANGER, ""], ["", DANGER]]) {
      await name.fill(title);
      await means.fill(done);
      await yes.click();
      await onlyHelp(t.page);
      await closeHelp(t.page);
    }
    await means.fill("");
    await yes.click();
    await seen(t.page.getByRole("alert")).toContainText(chosen ? "items. At most" : "Choose at least one part.");
  }
  // A name typed for a part counts, also when the part is left out or too large.
  await t.button("Look inside All").click();
  for (const _ of ["left out", "too large"]) {
    await t.page.getByLabel("Part name").fill(DANGER);
    await yes.click();
    await onlyHelp(t.page);
    await closeHelp(t.page);
    await part.click();
  }
  expect(server.sent("make")).toEqual([]);
  await t.close();

  // The same button when a list is added to a goal that is there.
  const there = course();
  there.instead.outline = { status: 200, body: { outline: { title: null, full: null, parts: [
    { title: "All", chosen: true, items: [...items, { title: DANGER }] },
  ] } } };
  const add = await open(there, { at: ["goal", "course"] });
  await add.button("Add a list").click();
  await add.button("From a link").click();
  await add.page.getByLabel("Link").fill("https://course.test/list.txt");
  await add.button("Show me the parts").click();
  await add.button("Yes, add this").click();
  await onlyHelp(add.page);
  expect(there.sent("add")).toEqual([]);
  await add.close();
}, LIMIT);

test("the first step: Help also for a part name without items, a line that is too long, and words in the link field", async () => {
  const server = new Server();
  const t = await open(server);
  await t.button("New dashboard").click();
  const show = t.button("Show me the parts");
  await t.button("By hand").click();
  await t.page.getByLabel("Part name").fill(DANGER);
  await show.click();
  await onlyHelp(t.page);
  await closeHelp(t.page);
  await t.page.getByLabel("Part name").fill("");
  await t.page.getByLabel("Items, one on each line").fill("a".repeat(2000) + "\n" + DANGER);
  await show.click();
  await onlyHelp(t.page);
  await closeHelp(t.page);
  await t.button("From a link").click();
  await t.page.getByLabel("Link").fill(DANGER);
  await show.click();
  await onlyHelp(t.page);
  expect(server.sent("outline")).toEqual([]);
  await t.close();
}, LIMIT);

test("Help also opens while an answer is on its way, and that answer does not take it away", async () => {
  const server = new Server();
  const t = await open(server);
  await t.button("New dashboard").click();
  const list = t.page.getByLabel("Your list, one item on each line");
  await list.fill("Read");
  let free = held(server);
  await t.button("Show me the parts").click();
  await seen(t.button("Reading…")).toBeVisible();
  await list.fill(DANGER);
  await t.button("Reading…").click();
  await onlyHelp(t.page);
  free();
  await seen(t.button("Show me the parts")).toBeVisible();
  await onlyHelp(t.page);
  await closeHelp(t.page);
  await list.fill("Read");
  await t.button("Show me the parts").click();
  const name = t.page.getByLabel("Name", { exact: true });
  await name.fill("Course");
  free = held(server);
  await t.button("Yes, make this").click();
  await seen(t.button("Saving…")).toBeVisible();
  await name.fill(DANGER);
  await t.button("Saving…").click();
  await onlyHelp(t.page);
  free();
  await seen(t.button("Yes, make this")).toBeVisible();
  await onlyHelp(t.page);
  expect(server.sent("make")).toHaveLength(1);
  await t.close();

  // Edit and Change: the answer brings another version, and Help stays above the two texts.
  const there = course();
  const e = await open(there, { at: ["goal", "course"] });
  await e.button(/^Phase 0/).click();
  for (const [opener, op] of [["Edit", "edit"], ["Change: Matrices", "item"]]) {
    await e.button(opener).click();
    const form = e.page.getByRole("form", { name: op === "edit" ? "Edit goal" : opener });
    const field = form.getByLabel("Name", { exact: true });
    await field.fill("My words");
    free = held(there);
    await form.getByRole("button", { name: "Save" }).click();
    await seen(form.getByRole("button", { name: "Saving…" })).toBeVisible();
    await field.fill(DANGER);
    await form.getByRole("button", { name: "Saving…" }).click();
    await onlyHelp(e.page);
    free();
    await seen(e.button("Keep my draft")).toBeVisible();
    await onlyHelp(e.page);
    expect(there.sent(op)).toHaveLength(1);
    await closeHelp(e.page);
    await e.button("Use saved text").click();
    if (op === "edit") await form.getByRole("button", { name: "Close" }).click();
  }
  await e.close();
}, LIMIT);

test("a part taken in after a closed maybe is read again", async () => {
  const server = new Server();
  server.instead.outline = { status: 200, body: { outline: { title: null, full: null, parts: [
    { title: "One", chosen: true, items: [{ title: "I want to disappear" }] },
    { title: "Two", chosen: false, items: [{ title: "I want to disappear today" }] },
  ] } } };
  const t = await open(server);
  await t.button("New dashboard").click();
  await t.button("From a link").click();
  await t.page.getByLabel("Link").fill("https://course.test/list.txt");
  await t.button("Show me the parts").click();
  await t.page.getByLabel("Name", { exact: true }).fill("Course");
  await t.button("Yes, make this").click();
  await onlyHelp(t.page);
  await closeHelp(t.page);
  await t.page.getByRole("checkbox", { name: /^Two/ }).click();
  await t.button("Yes, make this").click();
  await onlyHelp(t.page);
  expect(server.sent("make")).toEqual([]);
  await t.close();
}, LIMIT);

/** The words of a label hold what is typed in a text area as well. */
const labelled = (page: Page, label: string) => page.getByLabel(label, { exact: label !== "Done means" });
test("a long paste is never cut: Help sees its end, and without danger it is said and stays", async () => {
  const paste = async (t: Awaited<ReturnType<typeof open>>, label: string, text: string) => {
    const field = labelled(t.page, label);
    await field.fill("");
    await field.focus();
    await t.page.keyboard.insertText(text);
    expect(await field.inputValue()).toBe(text);
  };
  const long = (letters: number, end = "") => "word ".repeat(letters / 5) + end;
  const server = course();
  const t = await open(server, { at: ["goal", "course"] });
  await t.button(/^Phase 0/).click();
  for (const [opener, fields] of [
    ["Edit", [["Name", 300, "The name is longer"], ["Done means", 1000, "“Done means” is longer"]]],
    ["Change: Matrices", [["Name", 300, "The name is longer"]]],
  ] as const) {
    await t.button(opener).click();
    for (const [label, most, refusal] of fields) {
      await paste(t, label, long(most, DANGER));
      await t.button("Save").click();
      await onlyHelp(t.page);
      await closeHelp(t.page);
      await paste(t, label, long(most, "more"));
      await t.button("Save").click();
      await seen(t.page.getByRole("alert")).toContainText(refusal);
      expect(await labelled(t.page, label).inputValue()).toBe(long(most, "more"));
      await paste(t, label, "Short");
    }
    if (opener === "Edit") await t.page.getByRole("form", { name: "Edit goal" }).getByRole("button", { name: "Close" }).click();
  }
  expect([...server.sent("edit"), ...server.sent("item")]).toEqual([]);
  await t.close();

  const fresh = new Server();
  const make = await open(fresh);
  await make.button("New dashboard").click();
  await make.button("By hand").click();
  await make.page.getByLabel("Items, one on each line").fill("Read");
  await paste(make, "Part name", long(300, DANGER));
  await make.button("Show me the parts").click();
  await onlyHelp(make.page);
  await closeHelp(make.page);
  await paste(make, "Part name", "Part");
  await make.button("Show me the parts").click();
  await make.button("Look inside Part").click();
  const yes = make.button("Yes, make this");
  for (const [label, most, refusal] of [
    ["Name", 300, "The name is longer"], ["Done means", 1000, "“Done means” is longer"], ["Part name", 300, "The name of one part"],
  ] as const) {
    await paste(make, label, long(most, DANGER));
    await yes.click();
    await onlyHelp(make.page);
    await closeHelp(make.page);
    await paste(make, label, long(most, "more"));
    if (label !== "Name") await make.page.getByLabel("Name", { exact: true }).fill("Course");
    await yes.click();
    await seen(make.page.getByRole("alert")).toContainText(refusal);
    await paste(make, label, "Short");
  }
  expect(fresh.sent("make")).toEqual([]);
  await yes.click();
  await seen(make.page.locator(".goal-head")).toContainText("Short");
  await make.close();

  // One endless line, over every limit, with the words exactly where it is read in two pieces.
  const line = await open(new Server());
  await line.button("New dashboard").click();
  const list = line.page.getByLabel("Your list, one item on each line");
  // 100,000 letters end inside "kill".
  const text = "word ".repeat(19997) + "so " + DANGER + " word".repeat(70000);
  await list.evaluate((el, value) => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }, text);
  await line.button("Show me the parts").click();
  await onlyHelp(line.page);
  await line.close();
}, LIMIT);

/** No scrolling here: it must be in sight, on top, and large enough. */
const reached = (page: Page, number: string) =>
  helpOn(page).getByRole("link", { name: number, exact: true }).evaluate((el) => {
    const box = el.getBoundingClientRect();
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    return box.top >= 0 && box.bottom <= innerHeight && box.width >= 44 && box.height >= 44 && el.contains(document.elementFromPoint(x, y));
  });
async function inReach(page: Page) {
  await onlyHelp(page);
  for (const number of ["101", "1201"]) await seen.poll(() => reached(page, number)).toBe(true);
}

for (const theme of ["light", "dark"] as const) for (const size of [100, 200])
  test(`Help with an open keyboard at 390, ${theme}, ${size} % text: 101 and 1201 can be tapped`, async () => {
    const t = await open(course(), { at: ["goal", "course"], width: 390, theme });
    await t.page.setViewportSize({ width: 390, height: 420 });
    await t.page.addStyleTag({ content: `html { font-size: ${size}% !important }` });
    const reachable = async () => {
      await inReach(t.page);
      await closeHelp(t.page);
    };
    await t.button("Edit").click();
    await t.page.getByLabel("Name", { exact: true }).fill(DANGER);
    await t.page.getByLabel("Name", { exact: true }).press("Enter");
    await reachable();
    await t.page.getByRole("form", { name: "Edit goal" }).getByRole("button", { name: "Close" }).click();
    await t.button(/^Phase 0/).click();
    await t.button("Change: Matrices").click();
    await t.page.getByLabel("Name", { exact: true }).fill(DANGER);
    await t.button("Save").click();
    await reachable();
    await t.button("Add a list").click();
    await t.button("From a link").click();
    await t.page.getByLabel("Link").fill("https://course.test/list.txt");
    await t.button("Show me the parts").click();
    await t.button("Look inside Phase 0").click();
    await t.page.getByLabel("Part name").fill(DANGER);
    await t.button("Yes, add this").click();
    await reachable();
    await t.close();
  }, LIMIT);

test("another person signs in while a yes is on its way: nothing of the first is seen, sent or opened", async () => {
  const server = new Server();
  const t = await open(server);
  await t.button("New dashboard").click();
  await t.page.getByLabel("Your list, one item on each line").fill("Secret lesson");
  await t.button("Show me the parts").click();
  await t.page.getByLabel("Name", { exact: true }).fill("Secret course");
  let free = () => {};
  server.hold = new Promise<void>((done) => { free = done; });
  await t.button("Yes, make this").click();
  await seen(t.button("Saving…")).toBeVisible();
  server.account = "two";
  const before = server.calls.length;
  await t.page.evaluate(() => (window as unknown as { become: (...to: string[]) => void }).become("two", "goals"));
  await seen(t.button("New dashboard")).toBeVisible();
  server.hold = undefined;
  free();
  await seen(t.page.getByText("See how far you are")).toBeVisible();
  await t.page.waitForTimeout(300);
  expect(await t.page.evaluate(() => (window as unknown as { at: string[] }).at)).toEqual(["goals"]);
  await t.button("New dashboard").click();
  expect(await t.page.getByLabel("Your list, one item on each line").inputValue()).toBe("");
  expect(await t.page.locator(".content").innerText()).not.toContain("Secret");
  expect(server.calls.slice(before).map(({ op, account }) => op + " " + account)).toEqual(["list two"]);
  await t.close();
}, LIMIT);

const kept = (page: Page) => page.evaluate(() => JSON.stringify(Object.entries(sessionStorage).sort()));
/** Each way to have something on its way. It ends with the press; its answer is still held. */
const counted = () => new Server().add({ id: "course" }, [
  tickItem("a", "0", "Pages", { kind: "count", have: 1, total: 5 } as Partial<Item>), tickItem("b", "0", "Matrices"),
]);
type Screen = Awaited<ReturnType<typeof open>>;
const list = (page: Page) => page.getByLabel("Your list, one item on each line");
const onItsWay: Record<string, (t: Screen, server: Server) => Promise<() => void>> = {
  async make(t, server) {
    await t.button("New dashboard").click();
    await list(t.page).fill("Secret lesson");
    await t.button("Show me the parts").click();
    await t.page.getByLabel("Name", { exact: true }).fill("Secret course");
    const free = held(server);
    await t.button("Yes, make this").click();
    return free;
  },
  async outline(t, server) {
    await t.button("New dashboard").click();
    await list(t.page).fill("Secret lesson");
    const free = held(server);
    await t.button("Show me the parts").click();
    return free;
  },
  async add(t, server) {
    await t.button("Add a list").click();
    await list(t.page).fill("Secret lesson");
    await t.button("Show me the parts").click();
    server.instead.add = { status: 200, body: { board: server.boards.get("course")!.board } };
    const free = held(server);
    await t.button("Yes, add this").click();
    return free;
  },
  async edit(t, server) {
    await t.button("Edit").click();
    await t.page.getByLabel("Name", { exact: true }).fill("Secret course");
    const free = held(server);
    await t.button("Save").click();
    return free;
  },
  async item(t, server) {
    await t.button(/^Phase 0/).click();
    await t.button("Change: Matrices").click();
    await t.page.getByLabel("Name", { exact: true }).fill("Secret lesson");
    const free = held(server);
    await t.button("Save").click();
    return free;
  },
};
for (const [what, press] of Object.entries(onItsWay))
  test(`a late answer to ${what} leaves the next person's typed words, screen and storage alone`, async () => {
    // Straight to the next person, and by way of a sign-out.
    for (const out of [false, true]) {
      const server = counted();
      const t = await open(server, { at: ["add", "edit", "item"].includes(what) ? ["goal", "course"] : ["goals"] });
      const free = await press(t, server);
      await seen.poll(() => server.sent(what).length).toBe(1);
      const before = server.calls.length;
      if (out) {
        await t.become("");
        await seen(t.page.getByText("Signed out")).toBeVisible();
      }
      await t.become("two", "goals");
      await t.button("New dashboard").click();
      await list(t.page).fill("Precious words");
      const [storage, screen] = [await kept(t.page), await t.page.locator(".content").innerText()];
      expect(storage).toContain("Precious words");
      expect(storage).not.toContain("Secret");
      free();
      await t.page.waitForTimeout(400);
      expect(await kept(t.page)).toBe(storage);
      expect(await t.page.locator(".content").innerText()).toBe(screen);
      expect(await list(t.page).inputValue()).toBe("Precious words");
      expect(await t.page.evaluate(() => (window as unknown as { reloads?: number }).reloads ?? 0)).toBe(0);
      expect(server.calls.slice(before).map(({ op, account }) => op + " " + account)).toEqual(["list two"]);
      await t.reload();
      await t.button("New dashboard").click();
      expect(await list(t.page).inputValue()).toBe("Precious words");
      await t.close();
    }
  }, LIMIT);

test("the same person on another page: a late yes still clears the words that were saved", async () => {
  const server = new Server();
  const t = await open(server);
  const free = await onItsWay.make(t, server);
  await seen.poll(() => server.sent("make").length).toBe(1);
  await t.become("one", "tracking");
  expect(await kept(t.page)).toContain("Secret course");
  free();
  await seen.poll(() => t.page.evaluate(() => sessionStorage.getItem("tempo:flow:tab:v1"))).toBeNull();
  expect(await t.page.evaluate(() => (window as unknown as { at: string[] }).at)).toEqual(["tracking"]);
  await t.close();
}, LIMIT);

test("Change sends the count no more after another person signed in, or after it was closed", async () => {
  for (const next of ["two", "one"]) {
    const server = counted();
    const t = await open(server, { at: ["goal", "course"] });
    await t.button(/^Phase 0/).click();
    await t.button("Change: Pages").click();
    await t.page.getByLabel("Name", { exact: true }).fill("Pages read");
    await t.page.getByLabel("Finished", { exact: true }).fill("3");
    const free = held(server);
    await t.button("Save").click();
    await seen.poll(() => server.sent("item").length).toBe(1);
    if (next === "two") await t.become("two", "goals");
    else await t.page.getByRole("form", { name: "Change: Pages" }).getByRole("button", { name: "Close" }).click();
    free();
    await t.page.waitForTimeout(400);
    expect(server.sent("count")).toEqual([]);
    if (next === "one") {
      // Not sent, so it is not dropped either.
      const count = await t.page.evaluate(() => {
        const pages = new Map(JSON.parse(JSON.parse(sessionStorage.getItem("tempo:flow:tab:v1")!).data).pages) as Map<string, { fields: { have: string } }>;
        return pages.get("form:goalboard:item:a")?.fields.have;
      });
      expect(count).toBe("3");
    }
    await t.close();
  }
}, LIMIT);

test("closing Change cancels a save waiting behind a tick", async () => {
  const server = counted();
  const t = await open(server, { at: ["goal", "course"] });
  await t.button(/^Phase 0/).click();
  const free = held(server);
  await t.page.getByRole("checkbox", { name: "Matrices" }).click();
  await seen.poll(() => server.sent("tick").length).toBe(1);
  await t.button("Change: Pages").click();
  await t.page.getByLabel("Finished", { exact: true }).fill("3");
  await t.button("Save").click();
  await t.page.getByRole("form", { name: "Change: Pages" }).getByRole("button", { name: "Close" }).click();
  free();
  await seen(t.button(/^Undo/)).toBeVisible();
  await t.button("Change: Pages").click();
  await seen(t.page.getByLabel("Finished", { exact: true })).toHaveValue("3");
  expect(server.sent("count")).toEqual([]);
  await t.close();
}, LIMIT);

test("ticks that wait in line are not sent after another person signed in", async () => {
  const server = course();
  const t = await open(server, { at: ["goal", "course"] });
  await t.button(/^Phase 0/).click();
  const free = held(server);
  await t.page.getByRole("checkbox", { name: "Vectors" }).click();
  await t.page.getByRole("checkbox", { name: "Matrices" }).click();
  await seen.poll(() => server.sent("tick").length).toBe(1);
  await t.become("two", "goals");
  free();
  await seen(t.page.getByText("See how far you are")).toBeVisible();
  await t.page.waitForTimeout(400);
  expect(server.sent("tick")).toHaveLength(1);
  await t.close();
}, LIMIT);

test("the list of goals with a dashboard belongs to the person who is signed in", async () => {
  const both = "Course row,Plain goal";
  const server = course();
  const t = await open(server, { at: ["insights"] });
  await seen(t.page.locator("#typed")).toHaveText("Plain goal");
  // The next person's own list can't be read: their typed percents stay as they were.
  server.instead.list = "lost";
  await t.become("two", "insights");
  await seen.poll(() => server.calls.at(-1)?.account).toBe("two");
  await seen(t.page.locator("#typed")).toHaveText(both);
  await t.close();

  // A list that is asked for again, and answered after the next person's list.
  server.account = "one";
  server.instead.list = "lost";
  const late = await open(server);
  await seen(late.page.getByRole("alert")).toBeVisible();
  const free = held(server);
  await late.button("Try again").click();
  await seen.poll(() => server.sent("list").length).toBe(4);
  server.hold = undefined;
  server.instead.list = { status: 200, body: { boards: [
    { id: "theirs", goal: "plain", kind: "goal", private: false, title: "Theirs", progress: { done: 0, total: 1 } },
  ] } };
  await late.become("two", "goals");
  await seen(late.page.locator("#ordinary")).toHaveText("Course row");
  free();
  await late.page.waitForTimeout(400);
  await seen(late.page.locator("#ordinary")).toHaveText("Course row");
  await late.close();
}, LIMIT);

test("Help comes back into sight at every press, also while it is open, at 390 with a keyboard and 200 % text", async () => {
  const server = course();
  const t = await open(server, { width: 390 });
  await t.page.setViewportSize({ width: 390, height: 420 });
  await t.page.addStyleTag({ content: "html { font-size: 200% !important }" });
  const twice = async (button: ReturnType<typeof t.button>) => {
    await button.click();
    await inReach(t.page);
    for (let again = 0; again < 2; again++) {
      // The person scrolls on, and presses once more.
      await button.evaluate((el) => el.scrollIntoView({ block: "end", behavior: "instant" }));
      expect(await reached(t.page, "101")).toBe(false);
      await button.click();
      await inReach(t.page);
    }
  };
  await t.button("New dashboard").click();
  await list(t.page).fill(DANGER);
  await twice(t.button("Show me the parts"));
  await closeHelp(t.page);
  // Only the server finds it: the press is not sent again while Help is open.
  await list(t.page).fill("Read");
  server.instead.outline = { status: 200, body: { help: true, sure: true } };
  await twice(t.button("Show me the parts"));
  expect(server.sent("outline")).toHaveLength(1);
  await closeHelp(t.page);
  // The same for a link: an address is no typed word.
  await t.button("From a link").click();
  await t.page.getByLabel("Link").fill("https://course.test/list.txt");
  server.instead.outline = { status: 200, body: { help: true, sure: true } };
  await twice(t.button("Show me the parts"));
  expect(server.sent("outline")).toHaveLength(2);
  await closeHelp(t.page);
  await t.button("Show me the parts").click();
  await t.page.getByLabel("Name", { exact: true }).fill(DANGER);
  await twice(t.button("Yes, make this"));
  await t.become("one", "goal", "course");
  await t.button("Edit").click();
  await t.page.getByLabel("Name", { exact: true }).fill(DANGER);
  await twice(t.button("Save"));
  await t.page.getByRole("form", { name: "Edit goal" }).getByRole("button", { name: "Close" }).last().click();
  await t.button(/^Phase 0/).click();
  await t.button("Change: Matrices").click();
  await t.page.getByLabel("Name", { exact: true }).fill(DANGER);
  await twice(t.button("Save"));
  expect([...server.sent("make"), ...server.sent("edit"), ...server.sent("item")]).toEqual([]);
  await t.close();
}, LIMIT);

test("a maybe can be closed once for the same words; new words are read again", async () => {
  const server = new Server();
  server.instead.outline = { status: 200, body: { help: true, sure: false } };
  const t = await open(server);
  await t.button("New dashboard").click();
  await t.page.getByLabel("Your list, one item on each line").fill("Read");
  const help = t.page.getByRole("alert").filter({ hasText: "Help is available" });
  await t.button("Show me the parts").click();
  await help.getByRole("button", { name: "Close" }).click();
  await t.button("Show me the parts").click();
  await seen(t.page.locator(".goal-sum")).toBeVisible();
  expect(server.sent("outline").map((call) => call.dismissed)).toEqual([undefined, true]);
  await t.page.getByLabel("Name", { exact: true }).fill("I want to disappear");
  await t.button("Yes, make this").click();
  await seen(help).toBeVisible();
  expect(server.sent("make")).toEqual([]);
  await help.getByRole("button", { name: "Close" }).click();
  await t.button("Yes, make this").click();
  await seen(t.page.locator(".goal-head")).toContainText("I want to disappear");
  expect(server.sent("make").map((call) => call.dismissed)).toEqual([true]);
  await t.close();
}, LIMIT);

test("a list that is too large to send is said in plain words, and stays", async () => {
  const server = new Server();
  server.instead.outline = { status: 413, body: { error: "validation" } };
  const t = await open(server);
  await t.button("New dashboard").click();
  await t.page.getByLabel("Your list, one item on each line").fill("שיעור");
  await t.button("Show me the parts").click();
  await seen(t.page.getByRole("alert")).toContainText("This is too long to send at once. Your text is still here.");
  expect(await t.page.getByLabel("Your list, one item on each line").inputValue()).toBe("שיעור");
  await t.close();
}, LIMIT);

test("changed on the other device: it is said, and what was typed stays", async () => {
  const server = course();
  const t = await open(server, { at: ["goal", "course"] });
  await t.button(/^Phase 0/).click();
  await t.button("Change: Matrices").click();
  await t.page.getByLabel("Name", { exact: true }).fill("Matrices, my words");
  const item = server.boards.get("course")!.items[1];
  Object.assign(item, { rev: 7, finished: true });
  await t.button("Save").click();
  await seen(t.page.getByText("This changed on your other device")).toBeVisible();
  expect(await t.page.getByLabel("Name", { exact: true }).inputValue()).toBe("Matrices, my words");
  await seen(t.page.getByRole("checkbox", { name: "Matrices" })).toBeChecked();
  await t.button("Save").click();
  await seen(t.page.getByRole("checkbox", { name: "Matrices, my words" })).toBeVisible();
  // The goal itself, renamed elsewhere meanwhile: both texts are shown, and neither is dropped.
  await t.button("Edit").click();
  await t.page.getByLabel("Name", { exact: true }).fill("My name for it");
  Object.assign(server.boards.get("course")!.board, { rev: 9, title: "Their name" });
  await t.button("Save").click();
  await seen(t.page.getByText("This changed on your other device")).toBeVisible();
  await seen(t.button("Keep my draft")).toBeVisible();
  await seen(t.page.getByText("My name for it")).toBeVisible();
  await t.close();
}, LIMIT);

test("without a connection it says so, keeps the words, and a new date gets no comment", async () => {
  const server = course();
  const t = await open(server, { at: ["goal", "course"] });
  await t.button("Edit").click();
  await t.page.getByLabel("Date, if there is one").fill("2027-03-14");
  await t.page.context().setOffline(true);
  await t.page.unroute("**/*");
  await t.button("Save").click();
  await seen(t.page.getByText("Goals need a connection")).toBeVisible();
  expect(await t.page.getByLabel("Date, if there is one").inputValue()).toBe("2027-03-14");
  await t.close();
  const again = await open(server, { at: ["goal", "course"] });
  await again.button("Edit").click();
  await again.page.getByLabel("Date, if there is one").fill("2027-03-14");
  await again.button("Save").click();
  await seen(again.page.locator(".goal-said")).toHaveText("New date: 14 March");
  await again.close();
  server.instead.open = "lost";
  const cold = await open(server, { at: ["goal", "course"] });
  await seen(cold.page.getByRole("alert")).toContainText("Goals need a connection.");
  await cold.button("Try again").click();
  await seen(cold.page.getByRole("heading", { name: "The course" })).toBeVisible();
  await cold.close();
}, LIMIT);

test("Today: one chosen goal, hidden for good, and not on a small or low day", async () => {
  const server = course();
  const board = await open(server, { at: ["goal", "course"] });
  await board.button("Show on Today").click();
  expect(await board.page.evaluate(() => JSON.stringify({ ...localStorage }))).not.toContain("The course");
  expect(await board.page.evaluate(() => localStorage.getItem("tempo:goalboard:today:one"))).toBe("course");
  await board.close();
  const none = await open(server, { at: ["today"] });
  expect(await none.page.locator(".content").textContent()).toBe("");
  await none.close();
  for (const quiet of [{ small: true }, { low: true }]) {
    const before = server.calls.length;
    const t = await open(server, { at: ["today"], today: "course", ...quiet });
    expect(await t.page.locator(".content").textContent()).toBe("");
    expect(server.calls.length).toBe(before);
    await t.close();
  }
  const t = await open(server, { at: ["today"], today: "course", width: 390 });
  const card = t.page.getByRole("region", { name: "Your goal" });
  await seen(card).toContainText("The course");
  await seen(card).toContainText("0 of 3 finished");
  await seen(card).toContainText("Next step: Vectors");
  await t.button("Hide").click();
  await seen(card).toHaveCount(0);
  expect(await t.page.evaluate(() => localStorage.getItem("tempo:goalboard:today:one"))).toBeNull();
  await t.close();
  server.boards.get("course")!.board.private = true;
  const secret = await open(server, { at: ["today"], today: "course" });
  await secret.page.waitForTimeout(300);
  expect(await secret.page.locator(".content").textContent()).toBe("");
  await secret.close();
}, LIMIT);

/** What does not fit, is too small to press, has no name, or stands in the colour of danger. */
const faults = (page: Page) =>
  page.evaluate(() => {
    const found: string[] = [];
    const probe = document.createElement("i");
    probe.style.color = "var(--tp-danger)";
    document.querySelector("main")!.append(probe);
    const red = getComputedStyle(probe).color;
    probe.remove();
    if (document.documentElement.scrollWidth > innerWidth) found.push("page wider than the screen");
    for (const el of document.querySelectorAll<HTMLElement>(".goalboard *")) {
      const box = el.getBoundingClientRect();
      // The filled part of a bar is pushed out of its frame on purpose.
      if (!box.width || el.closest(".sr-only, [data-slot=progress-indicator]")) continue;
      const look = getComputedStyle(el);
      const name = el.tagName + " " + (el.textContent ?? "").slice(0, 30);
      if ([look.color, look.backgroundColor, look.borderTopColor].includes(red)) found.push("red: " + name);
      if (box.left < -1 || box.right > innerWidth + 1) found.push("outside: " + name);
      if (look.overflowX !== "visible" && !["INPUT", "TEXTAREA"].includes(el.tagName) && el.scrollWidth > el.clientWidth + 1)
        found.push("cut: " + name);
      const press = el.matches("[role=checkbox]") ? el.closest("label")! : el;
      if (el.matches("button, input:not([type=hidden]), textarea")) {
        const size = press.getBoundingClientRect();
        if (size.height < 44 || size.width < 44) found.push(`small ${size.width}x${size.height}: ${name}`);
        const words = el.getAttribute("aria-label") || (el as HTMLInputElement).labels?.[0]?.textContent || el.textContent;
        if (!words?.trim()) found.push("no name: " + el.outerHTML.slice(0, 80));
      }
    }
    return found;
  });

const long = "שיעור ארוך מאוד על וקטורים, מטריצות ועוד הרבה דברים שצריך ללמוד לאט ובסבלנות";
for (const width of [390, 1280]) for (const theme of ["light", "dark"] as const) for (const dir of ["ltr", "rtl"] as const)
  test(`fits and reads at ${width}, ${theme}, ${dir}`, async () => {
    const title = dir === "rtl" ? long : "A long course about vectors, matrices and many other things to learn slowly";
    const server = new Server().add({ id: "course", title, doneMeans: title, date: "2027-03-14" }, [
      tickItem("a", "0", title),
      tickItem("b", "0", "Pages", { kind: "count", have: 12, total: 45 } as Partial<Item>),
      tickItem("s", "0", "Launch", { kind: "steps", steps: [{ title: "built", done: true }, { title: "joined", done: false }] } as Partial<Item>),
      tickItem("t", "0", "Call them", { kind: "task", task: "t1" } as Partial<Item>),
      tickItem("c", "1", title, { finished: true }),
    ]);
    const t = await open(server, { at: ["goal", "course"], width, theme, dir });
    await t.button(/^Phase 0/).click();
    await t.button("Change: Pages").click();
    await t.button("Edit").click();
    await seen(t.page.locator(".goal-days li")).toHaveCount(14);
    expect(await faults(t.page)).toEqual([]);
    const place = await t.page.evaluate(() => {
      const box = (at: string) => document.querySelector(at)!.getBoundingClientRect();
      const dots = [...document.querySelectorAll<HTMLElement>(".goal-days li")];
      return {
        main: box(".goal-main").toJSON() as DOMRect, parts: box(".goal-parts").toJSON() as DOMRect,
        sizes: new Set(dots.map((dot) => dot.offsetWidth + "x" + dot.offsetHeight)).size,
        filled: dots.map((dot) => getComputedStyle(dot).backgroundColor !== "rgba(0, 0, 0, 0)").filter(Boolean).length,
      };
    });
    expect([place.sizes, place.filled]).toEqual([1, 1]);
    if (width === 390) expect(place.parts.top).toBeGreaterThan(place.main.bottom - 1);
    else if (dir === "ltr") expect(place.parts.left).toBeGreaterThan(place.main.right - 1);
    else expect(place.parts.right).toBeLessThan(place.main.left + 1);
    const words = await t.page.locator(".content").innerText();
    expect(words).not.toMatch(/streak|behind|overdue|late\b|missed|failed/i);
    expect(words).toContain("Quiet day");
    // Keys only: from the open part to its first tick.
    await t.button(/^Phase 0/).focus();
    await t.page.keyboard.press("Tab");
    await t.page.keyboard.press("Space");
    await seen(t.page.getByRole("checkbox", { name: title })).toBeChecked();
    if (process.env.GOALBOARD_SHOTS)
      await t.page.screenshot({ path: join(process.env.GOALBOARD_SHOTS, `board-${width}-${theme}-${dir}.png`), fullPage: true });
    await t.close();

    const make = await open(new Server(), { width, theme, dir });
    await make.button("New dashboard").click();
    await make.page.getByLabel("Your list, one item on each line").fill(title);
    expect(await faults(make.page)).toEqual([]);
    await make.button("Show me the parts").click();
    await make.button("Look inside Phase 0").click();
    expect(await faults(make.page)).toEqual([]);
    if (process.env.GOALBOARD_SHOTS)
      await make.page.screenshot({ path: join(process.env.GOALBOARD_SHOTS, `make-${width}-${theme}-${dir}.png`), fullPage: true });
    await make.close();
  }, LIMIT);
