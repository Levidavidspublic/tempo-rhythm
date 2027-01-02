// The real habits screens in a real browser, against a server whose answers this test can hold back.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Browser, chromium, expect as check } from "@playwright/test";

const web = join(import.meta.dir, "../../apps/web");
const day = "2028-03-01";
let browser: Browser;
let script: string;

beforeAll(async () => {
  const file = join(mkdtempSync(join(tmpdir(), "habits-order-")), "entry.tsx");
  writeFileSync(file, `
    /** @jsxRuntime classic */
    /** @jsx React.createElement */
    import React from "${web}/node_modules/react";
    import {createRoot} from "${web}/node_modules/react-dom/client";
    import {Context} from "${web}/components/flow/ui";
    import {Habits} from "${web}/components/habits/Habits";
    const root=createRoot(document.querySelector("fieldset"));
    const run=async(write,after)=>{await write();after?.()};
    // A new key takes the old screen away, as another address does in the app.
    let n=0;
    window.open_=(screen,uid,id="")=>root.render(<Context.Provider key={++n} value={{screen,uid,id,run,day:"${day}",
      mock:false,prefs:{},rows:{habits:[{}]},go:()=>{},setFocus:()=>{}}}><Habits/></Context.Provider>);
  `);
  const bundle = Bun.spawnSync([process.execPath, "build", file, "--target", "browser", "--minify",
    "--outdir", join(file, "../out"), "--define", 'process.env={"NODE_ENV":"production"}']);
  if (!bundle.success) throw Error(bundle.stderr.toString());
  script = await Bun.file(join(file, "../out/entry.js")).text();
  browser = await chromium.launch({ executablePath: Bun.which("chromium") ?? undefined, args: ["--no-sandbox"] });
}, 60000);
afterAll(() => browser?.close());

async function start() {
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  const items = ["Bread", "Tea", "Soup"].map(name => ({ id: name, version: 1, name, cadence: "daily", amount: 4,
    unit: "glasses", part: null, days: null, after: null, history: {} as Record<string, { count: number; done: boolean }> }));
  const state = { mood: 4, keep: null as string | null, seen: null as string | null };
  const gates = new Map<string, { asked: PromiseWithResolvers<void>; answer: PromiseWithResolvers<void> }>();
  let lists = 0;
  await page.route("https://habits.invalid/**", async route => {
    if (!route.request().url().endsWith("/api/flow/habits"))
      return route.fulfill({ contentType: "text/html", body: "<fieldset></fieldset>" });
    const { op, id, name } = route.request().postDataJSON();
    if (op === "list") {
      await route.fulfill({ json: { day, items, removed: [], blocks: [], ...state } });
      lists++;
      return;
    }
    const gate = gates.get(name ?? id);
    gate?.asked.resolve();
    await gate?.answer.promise;
    if (op === "create") items.push({ ...items[0], id, name, history: {} });
    else if (op === "add") {
      const habit = items.find(h => h.id === id);
      if (habit) habit.history = { [day]: { count: (habit.history[day]?.count ?? 0) + 1, done: false } };
    }
    await route.fulfill({ json: { id, seen: crypto.randomUUID() } });
  });
  await page.goto("https://habits.invalid/");
  await page.addScriptTag({ content: script });
  const open = (screen: string, uid = "a", id = "") =>
    page.evaluate(to => (window as unknown as { open_: (...a: string[]) => void }).open_(...to), [screen, uid, id]);
  const button = (label: string) => page.getByRole("button", { name: label, exact: true });
  return {
    page, state, open, button,
    /** Holds the answer to this habit's next write back until the returned function is called. */
    hold(name: string) {
      const gate = { asked: Promise.withResolvers<void>(), answer: Promise.withResolvers<void>() };
      gates.set(name, gate);
      return {
        asked: gate.asked.promise,
        async release() {
          const before = lists;
          gates.delete(name);
          gate.answer.resolve();
          // The write is followed by a list, which is where a habit is remembered.
          await check.poll(() => lists).toBeGreaterThan(before);
          await page.waitForTimeout(100);
        },
      };
    },
    async tap(name: string) {
      await button(name + " + 1").click();
      await check(page.locator(".habit-row").filter({ hasText: name })).toContainText("1 of 4 glasses");
    },
    /** What a small day shows this person. */
    async small(uid = "a") {
      state.mood = 1;
      await open("habits", uid);
      await check(page.locator(".habit-row")).toHaveCount(1);
      return page.locator(".habit-name button").textContent();
    },
  };
}

test("a late answer from a screen that is gone never replaces a later tap on another screen", async () => {
  const { page, open, button, hold, tap, small } = await start();
  await open("habits");
  const tea = hold("Tea");
  await button("Tea + 1").click();
  await tea.asked;
  await open("today");
  await tap("Soup");
  await tea.release();
  expect(await small()).toBe("Soup");
  await page.close();
}, 20000);

test("another account in the same tab starts clean and keeps its own touch", async () => {
  const { page, state, open, button, hold, tap, small } = await start();
  await open("habits");
  const tea = hold("Tea");
  await button("Tea + 1").click();
  await tea.asked;
  expect(await small("b")).toBe("Bread");
  state.mood = 4;
  await open("habits", "b");
  await tap("Soup");
  await tea.release();
  expect(await small("b")).toBe("Soup");
  await page.close();
}, 20000);

test("a choice for the day wins over a tap or a new habit from before it was seen here, not over a later one", async () => {
  const { page, state, open, button, hold, small } = await start();
  await open("habits");
  const tea = hold("Tea");
  await button("Tea + 1").click();
  await tea.asked;
  // Another tab keeps only Soup.
  Object.assign(state, { keep: "Soup", seen: "choice-1" });
  await tea.release();
  expect(await small()).toBe("Soup");
  // This tab has shown the choice. What is opened now is a later touch.
  await open("habit", "a", "Tea");
  await button("Remove").waitFor();
  expect(await small()).toBe("Tea");

  const rice = hold("Rice");
  await button("+ New").click();
  await page.locator("input[name=name]").fill("Rice");
  await button("Add habit").click();
  await rice.asked;
  Object.assign(state, { keep: "Bread", seen: "choice-2" });
  await rice.release();
  expect(await small()).toBe("Bread");
  await page.close();
}, 20000);

test("Show all in another tab is no choice, so it does not undo a tap", async () => {
  const { page, state, open, button, hold, small } = await start();
  await open("habits");
  const tea = hold("Tea");
  await button("Tea + 1").click();
  await tea.asked;
  Object.assign(state, { keep: null, seen: "show-1" });
  await tea.release();
  expect(await small()).toBe("Tea");
  await page.close();
}, 20000);
