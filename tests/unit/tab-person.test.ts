// Two people one after the other in one tab, with the real older screens on the real session store. Only the server is played.
import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Browser, Page } from "@playwright/test";
import { resolve } from "node:path";
import { fixtureScript } from "./fixture-script";
import { launchChrome } from "./launch-chrome";

let script: string;
let browser: Browser;
beforeAll(async () => {
  const web = resolve(import.meta.dir, "../../apps/web");
  const bundle = Bun.spawnSync([process.execPath, "-e", `
    const bundle = await Bun.build({
      entrypoints: ["two-people"],
      target: "browser",
      define: { global: "globalThis", "process.env": '{"NODE_ENV":"production"}' },
      loader: { ".css": "text" },
      plugins: [{
        name: "two-people",
        setup(build) {
          build.onResolve({ filter: /^convex\\/react$/ }, () => ({ path: "convex", namespace: "played" }));
          build.onLoad({ filter: /.*/, namespace: "played" }, () => ({
            loader: "js",
            contents: \`
              const convex = { query: async () => ({ isCrisis: false }) };
              const none = [];
              export const useConvex = () => convex;
              export const useConvexAuth = () => ({ isLoading: false, isAuthenticated: true });
              export const useQuery = () => none;
              const ask = (...args) => { window.asked = (window.asked ?? 0) + 1; return window.answer(...args); };
              export const useAction = () => ask;
              export const useMutation = () => ask;
              export class ConvexReactClient {}
            \`,
          }));
          build.onResolve({ filter: /^two-people$/ }, () => ({ path: process.cwd() + "/two-people.tsx", namespace: "entry" }));
          build.onLoad({ filter: /.*/, namespace: "entry" }, () => ({
            loader: "tsx",
            resolveDir: process.cwd(),
            contents: \`
              import { createRoot } from "react-dom/client";
              import { flushSync } from "react-dom";
              import { LocaleProvider } from "./components/providers/LocaleProvider";
              import { BrainDumpScreen } from "./components/brain-dump/BrainDumpScreen";
              import { TaskViewsScreen } from "./components/tasks/TaskViewsScreen";
              import { createInsforgeSessionStore } from "./lib/insforge/session";
              let again;
              const store = createInsforgeSessionStore({
                getCurrentUser: () => window.session(),
                subscribe: (fn) => { again = fn; return () => {}; },
              }, () => {});
              const root = createRoot(document.body);
              const draw = () => {
                const s = store.getSnapshot();
                flushSync(() => root.render(s.status === "signedIn" && <LocaleProvider key={s.uid}>
                  <h1>{s.uid}</h1>
                  {window.waiting ? null : location.pathname === "/tasks" ? <TaskViewsScreen view="inbox" /> : <BrainDumpScreen />}
                </LocaleProvider>));
              };
              store.subscribe(draw);
              store.start();
              window.look = () => again();
              window.draw = draw;
            \`,
          }));
        },
      }],
    });
    if (!bundle.success) throw new Error(bundle.logs.join("\\n"));
    process.stdout.write(await bundle.outputs[0].text());
  `], { cwd: web });
  if (!bundle.success) throw new Error(bundle.stderr.toString());
  script = bundle.stdout.toString();
  browser = await launchChrome({ args: ["--no-sandbox"] });
}, 60000);
afterAll(async () => { await browser?.close(); });

const origin = "http://127.0.0.1";
async function tab(path: string) {
  const server: { who: string | null; fails: boolean; answer: Promise<unknown> } =
    { who: "fern", fails: false, answer: new Promise(() => {}) };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  context.setDefaultTimeout(8000);
  await context.route("**/*", (route) => route.request().isNavigationRequest()
    ? route.fulfill({ contentType: "text/html", body: "<!doctype html><body></body>" }) : route.abort());
  await context.exposeFunction("session", () => server.fails
    ? { data: null, error: "no answer" } : { data: { user: server.who ? { id: server.who } : null }, error: null });
  await context.exposeFunction("answer", () => server.answer);
  const page = await context.newPage();
  const open = async () => {
    await page.goto(origin + path);
    await fixtureScript(page, script);
  };
  const look = () => page.evaluate(() => Reflect.get(window, "look")());
  const field = page.locator(path === "/tasks" ? "input[type=text], input:not([type])" : "textarea").first();
  const shows = (who: string) => page.getByRole("heading", { name: who, exact: true }).waitFor();
  await open();
  await shows("fern");
  return { server, context, page, open, look, field, shows };
}
const kept = (page: Page) => page.evaluate(() => JSON.stringify({ ...sessionStorage }));

const plan = { summary: "Quiet words", priorities: [{ title: "Quiet words", reason: "", urgency: "later" }] };

for (const path of ["/brain-dump", "/tasks"]) {
  test(`${path}: two people, typing`, async () => {
    const { server, context, page, look, field, shows } = await tab(path);
    await field.fill("Quiet words");
    await page.waitForFunction(() => JSON.stringify({ ...sessionStorage }).includes("Quiet words"));
    // The last letters are not kept yet when the person changes.
    server.who = "lily";
    // As in the app: first only the gate, which waits for the approval. No screen writes over anything there.
    await page.evaluate(() => { Object.assign(window, { waiting: true }); });
    await field.fill("Quiet words and more");
    await look();
    await shows("lily");
    await Bun.sleep(600);
    expect(await kept(page)).not.toContain("Quiet words");
    await page.evaluate(() => {
      Object.assign(window, { waiting: false });
      Reflect.get(window, "draw")();
    });
    expect(await field.inputValue()).toBe("");
    await Bun.sleep(600);
    expect(await kept(page)).not.toContain("Quiet words");
    await field.fill("Their words");
    await page.waitForFunction(() => JSON.stringify({ ...sessionStorage }).includes("Their words"));
    await context.close();
  }, 30000);

  test(`${path}: one person, a failed look, an ended session and a reload`, async () => {
    const { server, context, page, open, look, field, shows } = await tab(path);
    await field.fill("Quiet words");
    server.fails = true;
    await look();
    await Bun.sleep(600);
    expect(await kept(page)).toContain("Quiet words");
    server.fails = false;
    server.who = null;
    await look();
    await page.getByRole("heading", { name: "fern" }).waitFor({ state: "detached" });
    expect(await kept(page)).toContain("Quiet words");
    server.who = "fern";
    await open();
    await shows("fern");
    expect(await field.inputValue()).toBe("Quiet words");
    // Somebody else after a reload: gone before the screen reads them.
    server.who = "lily";
    await open();
    await shows("lily");
    expect(await field.inputValue()).toBe("");
    expect(await kept(page)).not.toContain("Quiet words");
    await context.close();
  }, 30000);
}

test("/brain-dump: two people, a late plan", async () => {
  const { server, context, page, look, field, shows } = await tab("/brain-dump");
  const sorted = Promise.withResolvers<unknown>();
  server.answer = sorted.promise;
  await field.fill("Quiet words");
  await page.getByRole("button", { name: "Sort it" }).click();
  await page.getByText("Sorting", { exact: false }).first().waitFor();
  await page.waitForFunction(() => Reflect.get(window, "asked") === 1);
  server.who = "lily";
  await look();
  await shows("lily");
  await field.fill("Their words");
  await page.waitForFunction(() => JSON.stringify({ ...sessionStorage }).includes("Their words"));
  sorted.resolve(plan);
  await Bun.sleep(600);
  expect(await kept(page)).toContain("Their words");
  expect(await kept(page)).not.toContain("Quiet words");
  await context.close();
}, 30000);

for (const path of ["/brain-dump", "/tasks"]) {
  test(`${path}: two people, a late answer`, async () => {
    const { server, context, page, look, field, shows } = await tab(path);
    await field.fill("Quiet words");
    if (path === "/brain-dump") {
      server.answer = Promise.resolve(plan);
      await page.getByRole("button", { name: "Sort it" }).click();
      await page.getByRole("button", { name: "Accept", exact: true }).click();
    }
    const added = Promise.withResolvers<unknown>();
    server.answer = added.promise;
    const before = await page.evaluate(() => Reflect.get(window, "asked") ?? 0);
    await page.getByRole("button", { name: path === "/tasks" ? "Add task" : /^Add accepted/ }).first().click();
    await page.waitForFunction((before) => Reflect.get(window, "asked") > before, before);
    server.who = "lily";
    await look();
    await shows("lily");
    await field.fill("Their words");
    await page.waitForFunction(() => JSON.stringify({ ...sessionStorage }).includes("Their words"));
    added.resolve(path === "/tasks" ? "task" : { created: 1, taskIds: ["task"] });
    await Bun.sleep(600);
    expect(await kept(page)).toContain("Their words");
    expect(await kept(page)).not.toContain("Quiet words");
    await context.close();
  }, 30000);
}

/** One read or more of a key fails from the next load on, until it is let. */
const faulty = (page: Page, key: string, times: number) => page.addInitScript(([key, times]) => {
  const read = Storage.prototype.getItem;
  Object.assign(window, { left: times });
  Storage.prototype.getItem = function (name) {
    const left = Reflect.get(window, "left");
    if (left > 0 && name.startsWith(key)) {
      Object.assign(window, { left: left - 1, failed: true });
      throw new DOMException("Not now");
    }
    return read.call(this, name);
  };
}, [key, times] as const);
const signOut = (page: Page) => page.evaluate(() => localStorage.setItem("tempo:flow:sign-out:fern", String(Math.random())));

for (const path of ["/brain-dump", "/tasks"]) {
  const typed = async () => {
    const at = await tab(path);
    await at.field.fill("Quiet words");
    await at.page.waitForFunction(() => JSON.stringify({ ...sessionStorage }).includes("Quiet words"));
    await at.page.goto(origin + "/about");
    return at;
  };
  test(`${path}: one person, a sign-out elsewhere`, async () => {
    const { context, page, open, field, shows } = await typed();
    await signOut(page);
    await open();
    await shows("fern");
    expect(await field.inputValue()).toBe("");
    expect(await kept(page)).not.toContain("Quiet words");
    // Words of the new session stay.
    await field.fill("New words");
    await page.waitForFunction(() => JSON.stringify({ ...sessionStorage }).includes("New words"));
    await open();
    await shows("fern");
    expect(await field.inputValue()).toBe("New words");
    await context.close();
  }, 30000);

  test(`${path}: one person, a sign-out elsewhere while the screen is open`, async () => {
    const { context, page, look, field, shows, open } = await tab(path);
    await field.fill("Quiet words");
    await signOut(page);
    await look();
    await page.waitForFunction(() => !(document.querySelector("textarea, input[type=text], input:not([type])") as HTMLInputElement | null)?.value);
    await shows("fern");
    await open();
    await shows("fern");
    expect(await field.inputValue()).toBe("");
    expect(await kept(page)).not.toContain("Quiet words");
    await context.close();
  }, 30000);

  for (const key of ["tempo:tab-person", "tempo:flow:sign-out:"])
    for (const times of [1, 1e9])
      for (const left of [false, true])
        test(`${path}: reading ${key} fails ${times === 1 ? "once" : "for a while"}, ${left ? "after" : "without"} a sign-out`, async () => {
          const { context, page, open, field, shows, look } = await typed();
          if (left) await signOut(page);
          await faulty(page, key, times);
          await open();
          await shows("fern");
          expect(await page.evaluate(() => Reflect.get(window, "failed"))).toBe(true);
          const wanted = left ? "" : "Quiet words";
          if (times > 1) {
            expect(await field.inputValue()).toBe("");
            expect(await kept(page)).toContain("Quiet words");
            await page.evaluate(() => { Object.assign(window, { left: 0 }); });
            await look();
          }
          await page.waitForFunction((wanted) => (document.querySelector("textarea, input[type=text], input:not([type])") as HTMLInputElement | null)?.value === wanted, wanted);
          expect((await kept(page)).includes("Quiet words")).toBe(!left);
          await context.close();
        }, 30000);
}
