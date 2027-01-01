import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Browser, BrowserContext, Page, Request } from "@playwright/test";
import { resolve } from "node:path";
import { VERSION } from "../../apps/web/lib/first-words";
import { practice } from "../../apps/web/lib/insforge/flow/practice";
import { TASK_DRAFT_TTL_MS } from "../../apps/web/lib/task-draft-session";
import { LINES } from "../../apps/web/lib/ai/dose-lines";
import { discardAll, discardWork } from "../../apps/web/lib/self/discard";
import { fixtureScript } from "./fixture-script";
import { launchChrome } from "./launch-chrome";

function storage(items: Record<string, string>) {
  return {
    get length() { return Object.keys(items).length; },
    key: (i: number) => Object.keys(items)[i] ?? null,
    getItem: (key: string) => items[key] ?? null,
    removeItem: (key: string) => { delete items[key]; },
  };
}

test("chosen sign-out clears this person's chat names and tab drafts, keeping preferences", () => {
  const local = {
    "tempo:coach:live:fern:name:1": "Plants",
    "tempo:coach:live:fern:name:2": "Flowers",
    "tempo:coach:live:fern2:name:1": "Music",
    "tempo-theme": "dark",
  };
  const tab = {
    "tempo:flow:tab:v1": JSON.stringify({ owner: "fern", data: "Notes" }),
    "tempo:tasks:draft": "Water plants",
    "tempo:brain-dump:session": "Bluebells",
  };
  discardWork("fern", { localStorage: storage(local), sessionStorage: storage(tab) });
  expect(tab).toEqual({});
  expect(local).toEqual({ "tempo:coach:live:fern2:name:1": "Music", "tempo-theme": "dark" });
});

test("a later person's tab stays intact even if browser storage is unavailable", () => {
  const tab = { "tempo:flow:tab:v1": JSON.stringify({ owner: "lily", data: "Notes" }) };
  discardWork("fern", {
    get localStorage(): Storage { throw Error("unavailable"); },
    sessionStorage: storage(tab),
  });
  expect(tab["tempo:flow:tab:v1"]).toContain("Notes");
});

test("sign-out removes offline, appearance and account data only for the departing person", () => {
  for (const active of ["fern", "fern2"]) {
    const local = {
      "tempo:offline:active": active,
      "tempo:offline:v1:fern": "private",
      "tempo:offline:v1:fern2": "other",
      "tempo:looks:v1:fern": "private",
      "tempo:looks:v1:fern2": "other",
      "tempo:looks:opening": "dark",
    };
    const tab = {
      "tempo:tasks:accounts:draft:fern": "private",
      "tempo:flow:tab:v1": JSON.stringify({ owner: "fern2" }),
    };
    discardWork("fern", { localStorage: storage(local), sessionStorage: storage(tab) });
    expect(local).toEqual({
      ...(active === "fern2" ? { "tempo:offline:active": active } : {}),
      "tempo:offline:v1:fern2": "other",
      "tempo:looks:v1:fern2": "other",
    });
    expect(tab).toEqual({ "tempo:flow:tab:v1": JSON.stringify({ owner: "fern2" }) });
  }
});

/** One draft of each kind that this browser keeps. */
const draftsOf = (id: string) => ({
  [`tempo:page:${id}:page:1`]: "page",
  [`tempo:page:${id}:daily:2027-01-02`]: "daily note",
  [`tempo:page:${id}:weekly:2026-12-28`]: "weekly page",
  [`tempo:planner:${id}:form:task:1`]: "task",
  [`tempo:planner:${id}:form:step:1`]: "step",
  [`tempo:planner:${id}:form:goal:1`]: "goal",
  [`tempo:removed-event:${id}:2027-01-02:1`]: "event",
});

test("a confirmed sign-out clears every kind of draft of this person and nothing else", () => {
  const others = {
    ...draftsOf("moss2"), ...draftsOf("mos"), ...draftsOf("a:moss"), ...draftsOf("lily"),
    "tempo:page:moss": "no id with a colon", "tempo-theme": "dark", "tempo-calendar-view:moss": "Week",
  };
  // No note of the sign-out: a full storage may have refused it.
  const local = { ...draftsOf("moss"), ...others };
  discardAll("moss", { localStorage: storage(local), sessionStorage: storage({}) });
  expect(local).toEqual(others);
});

test("a draft that will not go, or a blocked tab storage, does not keep the others", () => {
  const local = draftsOf("sage");
  const stuck = "tempo:page:sage:page:1";
  discardAll("sage", {
    localStorage: { ...storage(local), get length() { return Object.keys(local).length; },
      removeItem(key) { if (key === stuck) throw Error("stuck"); Reflect.deleteProperty(local, key); } },
    get sessionStorage(): Storage { throw Error("unavailable"); },
  });
  expect(Object.keys(local)).toEqual([stuck]);
});

// The real workspace and the real sign-out in Chrome. Only the server is played.
const origin = "http://127.0.0.1";
let script: string;
/** What a tab shows when it is opened without a connection, taken from the worker itself. */
let reader: string;
let browser: Browser;
beforeAll(async () => {
  const web = resolve(import.meta.dir, "../../apps/web");
  // A process of its own: a second bundle in one Bun process can fail.
  const bundle = Bun.spawnSync([process.execPath, "-e", `
    const bundle = await Bun.build({
      entrypoints: ["./components/flow/Auth.tsx"],
      target: "browser",
      minify: true,
      define: { global: "globalThis", "process.env": '{"NODE_ENV":"production"}' },
      loader: { ".css": "text" },
      plugins: [{
        name: "sign-out",
        setup(build) {
          build.onLoad({ filter: /flow\\/Auth\\.tsx$/ }, async ({ path }) => ({
            loader: "tsx",
            contents: await Bun.file(path).text() + \`
              import { createRoot } from "react-dom/client";
              import { LocaleProvider } from "../providers/LocaleProvider";
              import { ThemeProvider } from "../providers/ThemeProvider";
              createRoot(document.body).render(<LocaleProvider><ThemeProvider>
                <LiveFlow path={location.pathname} />
              </ThemeProvider></LocaleProvider>);
            \`,
          }));
          build.onResolve({ filter: /^next\\/navigation$/ }, () => ({ path: "navigation", namespace: "played" }));
          build.onLoad({ filter: /.*/, namespace: "played" }, () => ({ loader: "js", contents: \`
            export const useRouter = () => ({ push: (path) => { window.pushed = path; } });
            export const usePathname = () => location.pathname;
            export const useSearchParams = () => new URLSearchParams(location.search);
          \` }));
          build.onLoad({ filter: /flow\\/adapter\\.ts$/ }, () => ({
            loader: "js",
            contents: \`
              const client = new Proxy({}, { get: (_, key) => (...args) => invoke(key, args) });
              export const browserAdapter = () => ({
                restore: async () => {
                  const account = await session();
                  return account ? { status: "approved", client, account } : { status: "signed-out" };
                },
                verify: async () => !!(await session()),
                subscribe(ask) {
                  addEventListener("tempo:insforge-session-changed", ask);
                  return () => removeEventListener("tempo:insforge-session-changed", ask);
                },
                signOut: () => signOut(),
              });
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
  const worker = await Bun.file(web + "/public/sw.js").text();
  reader = await new Function("self", worker + "; return offlineReader()")({ addEventListener() {} }).text();
  browser = await launchChrome({ args: ["--no-sandbox", "--disable-dev-shm-usage"] });
}, 60000);
afterAll(async () => { await browser?.close(); });

/** One person with a page and a goal, in a browser that can have several tabs. */
async function person() {
  const { client, account } = practice();
  const uid = account.user.id;
  await client.updateProfile(uid, { onboardedAt: 1 });
  const id = await client.create(uid, "notes", { id: crypto.randomUUID(), title: "Saved title", body: "Saved", pageType: "plain" });
  const goal = await client.create(uid, "goals", { title: "Grow ferns", progressPercent: 0, status: "active" });
  const server = { signedIn: true, answers: true, offline: false, reply: Promise.resolve(), answer: Promise.resolve(), client, fails: false };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  context.setDefaultTimeout(10000);
  await context.route("**/*", (route) =>
    route.request().isNavigationRequest()
      ? route.fulfill({ contentType: "text/html", body: server.offline ? reader : "<!doctype html><body></body>" })
      : route.abort());
  await context.route("**/api/flow/coach", (route) => {
    const { op, owner } = route.request().postDataJSON();
    return op === "first_words" ? route.fulfill({ json: { owner, version: VERSION, allowed: true } }) : route.abort();
  });
  await context.exposeFunction("invoke", (name: keyof typeof client, args: unknown[]) =>
    Reflect.apply(server.client[name], server.client, args));
  await context.exposeFunction("session", async () => {
    await server.answer;
    if (server.fails) throw Error("no answer");
    return server.signedIn ? server.client.account() : null;
  });
  await context.exposeFunction("signOut", () => {
    if (!server.answers) throw Error("no answer");
    server.signedIn = false;
    return server.reply;
  });
  const open = async (path: string, page?: Page, before?: () => void) => {
    page ??= await context.newPage();
    if (before) await page.addInitScript(before);
    await page.goto(origin + path);
    await fixtureScript(page, script);
    return page;
  };
  const title = (page: Page) => page.getByLabel("Title", { exact: true });
  /** An unsaved title in one tab and an unsaved goal in the other. */
  const typed = async (before?: () => void) => {
    const page = await open(`/notes/${id}`);
    page.on("dialog", (dialog) => dialog.accept());
    await title(page).fill("Quiet words");
    const other = await open(`/goals/${goal}`, undefined, before);
    await other.locator("textarea[name=description]").fill("Quiet words");
    expect(await kept(other, uid)).toEqual(["page", "planner"]);
    return { page, other };
  };
  return { uid, id, goal, client, server, context, open, title, typed };
}
/** Which drafts of this person are in this browser. */
const kept = (page: Page, uid: string) =>
  page.evaluate((uid) => Object.keys(localStorage)
    .filter((key) => /^tempo:(page|planner):/.test(key) && key.split(":")[2] === uid)
    .map((key) => key.split(":")[1]).sort(), uid);
const expectSoon = async (yes: () => boolean) => {
  for (let tries = 0; !yes() && tries < 100; tries++) await Bun.sleep(100);
  expect(yes()).toBe(true);
};
const words = (context: BrowserContext) =>
  Promise.all(context.pages().map((page) => page.evaluate(() =>
    (JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage })).includes("Quiet words"))));
const exit = (page: Page) => page.locator("header .exit").click();

/** A tab that hears of a sign-out late, or never: neither the message nor the storage event reaches the app. */
const asleep = () => {
  window.BroadcastChannel = class extends BroadcastChannel {
    set onmessage(hear: (event: MessageEvent) => void) {
      super.onmessage = (event) => { Object.assign(window, { wake: () => hear(event) }); };
    }
  };
  window.addEventListener("storage", (event) => event.stopImmediatePropagation(), true);
};
const wake = (page: Page) => page.evaluate(() => Reflect.get(window, "wake")());
const description = (page: Page) => page.locator("textarea[name=description]");
const stored = (page: Page) => page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
const leave = async (page: Page) => {
  await exit(page);
  await page.waitForURL(origin + "/sign-in");
};

test("Leave and discard clears the drafts of both tabs, and the next sign-in starts from the saved page", async () => {
  const { uid, id, server, context, open, title, typed } = await person();
  const { page, other } = await typed();
  const neighbour = `tempo:page:${uid}2:page:${id}`;
  await page.evaluate((key) => localStorage.setItem(key, "Not theirs"), neighbour);
  await leave(page);
  await other.getByText("We couldn’t verify access.").waitFor();
  expect(await kept(page, uid)).toEqual([]);
  expect(await words(context)).toEqual([false, false]);
  expect(await page.evaluate((key) => localStorage.getItem(key), neighbour)).toBe("Not theirs");
  server.signedIn = true;
  await open(`/notes/${id}`, page);
  expect(await title(page).inputValue()).toBe("Saved title");
  // Words of the new sign-in are kept as before.
  await title(page).fill("New words");
  await open(`/notes/${id}`, page);
  expect(await title(page).inputValue()).toBe("New words");
  await context.close();
}, 60000);

test("a full storage does not stop the clearing", async () => {
  const { uid, context, typed } = await person();
  const { page, other } = await typed();
  await other.close();
  // Filled to the last letter, so that not even the short note of the sign-out fits.
  expect(await page.evaluate(() => {
    for (let size = 4_000_000; size >= 1; size = Math.floor(size / 2))
      for (let n = 0; ; n++) try { localStorage.setItem(`fill:${size}:${n}`, "x".repeat(size)); } catch { break; }
    // And it stays full after the drafts are gone.
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (this === localStorage && key.startsWith("tempo:flow:sign-out:")) set.call(this, key, "x".repeat(6_000_000));
      set.call(this, key, value);
    };
    try { localStorage.setItem("one more key", "1"); return "room"; } catch (error) { return (error as Error).name; }
  })).toBe("QuotaExceededError");
  await leave(page);
  expect(await page.evaluate((uid) => localStorage.getItem("tempo:flow:sign-out:" + uid), uid)).toBeNull();
  expect(await kept(page, uid)).toEqual([]);
  expect(await words(context)).toEqual([false]);
  await context.close();
}, 60000);

test("a tab that slept through the sign-out writes nothing back", async () => {
  const { uid, id, goal, server, context, open, title, typed } = await person();
  const { page, other } = await typed(asleep);
  const editor = await open(`/notes/${id}`, undefined, asleep);
  await title(editor).waitFor();
  await leave(page);
  // Still on the screen there, and typed in once more.
  await description(other).fill("Quiet words again");
  await title(editor).fill("Quiet words again");
  expect(await kept(page, uid)).toEqual([]);
  await other.close();
  await editor.close();
  server.signedIn = true;
  await open(`/goals/${goal}`, page);
  await description(page).waitFor();
  expect(await description(page).inputValue()).toBe("");
  expect(await words(context)).toEqual([false]);
  await context.close();
}, 60000);

test("the same person signs in again at once while an old tab is still open", async () => {
  const { id, goal, server, context, open, title, typed } = await person();
  const { page, other } = await typed(asleep);
  await leave(page);
  server.signedIn = true;
  // New words, in the page and in the very goal the old tab still shows.
  await open(`/goals/${goal}`, page);
  await description(page).fill("New words for the goal");
  await description(other).fill("Quiet words again");
  expect(await stored(page)).toContain("New words for the goal");
  expect(await stored(page)).not.toContain("Quiet words");
  // The old tab hears of it only now. It closes the old screen, and the new words stay.
  await wake(other);
  await other.getByText("We couldn’t verify access.").waitFor();
  expect(await words(context)).toEqual([false, false]);
  expect(await stored(page)).toContain("New words for the goal");
  await other.getByRole("button", { name: "Retry" }).click();
  await description(other).waitFor();
  expect(await description(other).inputValue()).toBe("New words for the goal");
  // From here on it is a tab like every other, also when the old message comes once more.
  await wake(other);
  await description(other).fill("Newer words for the goal");
  await open(`/goals/${goal}`, other);
  expect(await description(other).inputValue()).toBe("Newer words for the goal");
  await open(`/notes/${id}`, page);
  expect(await title(page).inputValue()).toBe("Saved title");
  await context.close();
}, 60000);

test("a sleeping tab that wakes by itself closes the old screen without a message", async () => {
  const { server, context, typed } = await person();
  const { page, other } = await typed(asleep);
  await leave(page);
  server.signedIn = true;
  await other.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); });
  // Let in again at once, with the saved words and without the old ones.
  await other.waitForFunction(() => document.querySelector<HTMLTextAreaElement>("textarea[name=description]")?.value === "");
  expect(await words(context)).toEqual([false, false]);
  await context.close();
}, 60000);

test("a sleeping tab that nobody touches closes the old screen at its next check", async () => {
  const { server, context, typed } = await person();
  const { page, other } = await typed(asleep);
  await other.clock.install();
  // Its checks start anew on this clock.
  await other.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); });
  await description(other).fill("Quiet words again");
  await leave(page);
  server.signedIn = true;
  await other.clock.fastForward(31_000);
  await other.waitForFunction(() => document.querySelector<HTMLTextAreaElement>("textarea[name=description]")?.value === "");
  expect(await words(context)).toEqual([false, false]);
  await context.close();
}, 60000);

test("a tab that was elsewhere does not bring its words back", async () => {
  const { goal, server, context, open, typed } = await person();
  const { page, other } = await typed();
  await other.goto(origin + "/about");
  await leave(page);
  server.signedIn = true;
  await open("/goals", page);
  await open(`/goals/${goal}`, other);
  await description(other).waitFor();
  expect(await description(other).inputValue()).toBe("");
  expect(await words(context)).toEqual([false, false]);
  await context.close();
}, 60000);

test("the page without a connection shows only words from after the last sign-out", async () => {
  const { goal, server, context, open, typed } = await person();
  const { page, other } = await typed();
  const draft = other.locator("#draft");
  server.offline = true;
  await other.reload();
  expect(await draft.inputValue()).toBe("Grow ferns\n\nQuiet words");
  server.offline = false;
  await leave(page);
  // At once, and gone from the tab.
  await other.waitForFunction(() => !(document.querySelector("#draft") as HTMLTextAreaElement).value);
  expect(await words(context)).toEqual([false, false]);
  server.signedIn = true;
  await open(`/goals/${goal}`, other);
  await description(other).fill("New words");
  server.offline = true;
  await other.reload();
  expect(await draft.inputValue()).toBe("Grow ferns\n\nNew words");
  await context.close();
}, 60000);

test("the page without a connection clears old words also when it opens after the sign-out", async () => {
  const { server, context, typed } = await person();
  const { page, other } = await typed();
  const back = other.url();
  await other.goto(origin + "/about");
  await leave(page);
  server.offline = true;
  await other.goto(back);
  expect(await other.locator("#draft").inputValue()).toBe("");
  expect(await words(context)).toEqual([false, false]);
  await context.close();
}, 60000);

test("the page without a connection shows a copy for two hours, as the app does", async () => {
  const { server, context, typed } = await person();
  const { other } = await typed();
  const draft = other.locator("#draft");
  const tab = () => other.evaluate(() => sessionStorage.getItem("tempo:flow:tab:v1"));
  const aged = async (age: string) => {
    await other.evaluate((age) => {
      const tab = JSON.parse(sessionStorage.getItem("tempo:flow:tab:v1")!);
      tab.savedAt = age === "none" ? undefined : age === "words" ? String(Date.now() - 60_000) : age === "broken" ? Date.now() - 60_000.5 : Date.now() - Number(age);
      sessionStorage.setItem("tempo:flow:tab:v1", JSON.stringify(tab));
    }, age);
    const before = await tab();
    await other.reload();
    expect(await tab()).toBe(before);
    return [await draft.inputValue(), await other.locator("#status").textContent()];
  };
  server.offline = true;
  const shown = ["Grow ferns\n\nQuiet words", "Your words are safe on this device. You can read and copy them here."];
  const hidden = ["", "Reconnect to open Tempo."];
  expect(await aged("60000")).toEqual(shown);
  expect(await aged(String(TASK_DRAFT_TTL_MS + 60_000))).toEqual(hidden);
  for (const time of ["-60000", "none", "words", "broken"]) expect(await aged(time)).toEqual(hidden);
  // The same limit as in the app, on both sides of it.
  expect(await aged(String(TASK_DRAFT_TTL_MS))).toEqual(hidden);
  expect(await aged(String(TASK_DRAFT_TTL_MS - 20_000))).toEqual(shown);
  // It also ends while the page stays open.
  expect(await aged(String(TASK_DRAFT_TTL_MS - 3_000))).toEqual(shown);
  await other.waitForFunction(() => !(document.querySelector("#draft") as HTMLTextAreaElement).value, undefined, { timeout: 6000 });
  expect(await tab()).toContain("Quiet words");
  await context.close();
}, 60000);

test("a form of one person saves nothing once somebody else is signed in, and keeps the words", async () => {
  const { uid, goal, client, server, context, open } = await person();
  const neighbour = practice();
  const second = neighbour.account.user.id;
  await neighbour.client.updateProfile(second, { onboardedAt: 1 });
  const asked: { person?: string; op: string; now: string; name?: string }[] = [];
  await context.route("**/api/flow/habits", async (route) => {
    const body = route.request().postDataJSON();
    const now = server.client === client ? uid : second;
    const person = route.request().headers()["x-tempo-person"];
    asked.push({ person, op: body.op, now, name: body.name });
    return person && person !== now
      ? route.fulfill({ status: 403, json: { error: "session" } })
      : route.fulfill({ json: { day: "2027-01-02", items: [], removed: [], keep: null, seen: null, mood: null, blocks: [] } });
  });
  const page = await open(`/goals/${goal}`);
  await description(page).fill("Quiet words");
  await open("/habits", page);
  const field = page.getByLabel("Habit", { exact: true });
  await page.getByRole("button", { name: "New habit", exact: true }).first().click();
  await field.fill("Quiet words too");
  // Another tab signs somebody else in. This one has not heard of it, and the answer takes a while.
  let answer = () => {};
  server.client = neighbour.client;
  server.answer = new Promise((done) => { answer = done; });
  await page.locator(".habit-form button[type=submit]").click();
  await expectSoon(() => asked.some(({ op }) => op === "create"));
  expect(asked.find(({ op }) => op === "create")).toEqual({ person: uid, op: "create", now: second, name: "Quiet words too" });
  // Refused, and the words are still in the form.
  expect(await field.inputValue()).toBe("Quiet words too");
  answer();
  // No key, no focus and no half minute: the refusal alone asks who is here.
  await page.waitForFunction(() => !document.querySelector<HTMLInputElement>(".habit-form input[name=name]")?.value);
  await expectSoon(() => asked.some(({ person }) => person === second));
  expect(await page.locator("body").innerText()).not.toContain("Quiet words");
  expect(asked.filter(({ op }) => op === "create")).toHaveLength(1);
  expect(asked.filter(({ person, now, op }) => person === second && (now !== second || op === "create"))).toEqual([]);
  expect(await kept(page, uid)).toEqual(["planner"]);
  // Back again, the first person finds them.
  server.client = client;
  await open(`/goals/${goal}`, page);
  expect(await description(page).inputValue()).toBe("Quiet words");
  await context.close();
}, 60000);

test("a message of one person is refused once somebody else is signed in, and the page asks at once who it is", async () => {
  const { uid, client, server, context, open } = await person();
  const neighbour = practice();
  await neighbour.client.updateProfile(neighbour.account.user.id, { onboardedAt: 1 });
  const asked: { person?: string; now: string; text: string }[] = [];
  await context.route("**/api/{chat,sources/upload}", async (route) => {
    const now = server.client === client ? uid : neighbour.account.user.id;
    const person = route.request().headers()["x-tempo-person"];
    asked.push({ person, now, text: route.request().postData() ?? "" });
    return person === now ? route.fulfill({ json: { models: [], chats: [] } }) : route.fulfill({ status: 403, json: { code: "session", error: "Sign in again to send your message." } });
  });
  const page = await open("/coach");
  const box = page.locator("[data-component=Composer] textarea").first();
  await box.waitFor();
  await expectSoon(() => asked.length > 2);
  let answer = () => {};
  server.answer = new Promise((done) => { answer = done; });
  server.client = neighbour.client;
  await page.locator("input[type=file]").first().setInputFiles({ name: "note.txt", mimeType: "text/plain", buffer: Buffer.from("Quiet file") });
  await expectSoon(() => asked.some(({ text }) => text.includes("Quiet file")));
  await box.fill("Quiet words");
  await box.press("Enter");
  await expectSoon(() => asked.some(({ text }) => text.includes("Quiet words")));
  await page.getByText("Your message is still here.").first().waitFor();
  expect(await box.inputValue()).toBe("Quiet words");
  answer();
  await expectSoon(() => asked.some(({ person }) => person === neighbour.account.user.id));
  await page.waitForFunction(() => !(document.querySelector("[data-component=Composer] textarea") as HTMLTextAreaElement | null)?.value);
  expect(asked.filter(({ text }) => /Quiet/.test(text)).map(({ person }) => person)).toEqual([uid, uid]);
  expect(await page.locator("body").innerText()).not.toContain("Quiet words");
  await context.close();
}, 60000);

for (const [colorScheme, size] of [["light", 100], ["dark", 200]] as const)
  test(`the help line of a refusal stays in reach when somebody else is let in, ${colorScheme} at ${size} %`, async () => {
    const { client, server, context, open } = await person();
    const neighbour = practice();
    await neighbour.client.updateProfile(neighbour.account.user.id, { onboardedAt: 1 });
    await context.route("**/api/flow/habits", (route) => server.client !== client && route.request().postDataJSON().op === "create"
      ? route.fulfill({ status: 403, json: { error: "session", help: LINES.emergency[0] } })
      : route.fulfill({ json: { day: "2027-01-02", items: [], removed: [], keep: null, seen: null, mood: null, blocks: [] } }));
    const page = await open("/habits");
    await page.emulateMedia({ colorScheme });
    await page.getByRole("button", { name: "New habit", exact: true }).first().click();
    await page.getByLabel("Habit", { exact: true }).fill("Quiet words");
    server.client = neighbour.client;
    await page.locator(".habit-form button[type=submit]").click();
    const line = page.locator("[data-component=RefusedHelp]");
    await line.waitFor();
    await page.getByRole("button", { name: "New habit", exact: true }).first().waitFor();
    // With the keyboard open.
    await page.setViewportSize({ width: 390, height: 420 });
    await page.evaluate((size) => { document.documentElement.style.fontSize = size + "%"; scrollTo(0, 0); }, size);
    for (const number of ["101", "1201"]) {
      const link = line.getByRole("link", { name: number, exact: true });
      expect(await link.getAttribute("href")).toBe("tel:" + number);
      await link.click({ trial: true, timeout: 2000 });
    }
    expect(await page.locator("body").innerText()).not.toContain("Quiet words");
    await line.getByRole("button", { name: "Close", exact: true }).click();
    await line.waitFor({ state: "detached" });
    await context.close();
  }, 60000);

const card = (n: number, status = "pending") => ({
  id: `10000000-0000-4000-8000-0000000000b${n}`, kind: "task", title: `Pack ${n}`, payload: { title: `Pack ${n}` }, confidence: 1, why: null,
  from: { area: "capture", id: null }, status, createdAt: 4e12 + n, undoUntil: null,
});
test("a second refused tap asks anew who is here, also right after the first question was answered", async () => {
  const { client, server, context, open } = await person();
  const neighbour = practice();
  const second = neighbour.account.user.id;
  await neighbour.client.updateProfile(second, { onboardedAt: 1 });
  let refuse = false;
  const people: (string | undefined)[] = [];
  await context.route("**/api/{chat,sources/upload}", (route) => {
    people.push(route.request().headers()["x-tempo-person"]);
    return refuse || (server.client !== client && people.at(-1) !== second)
      ? route.fulfill({ status: 403, json: {} }) : route.fulfill({ json: { models: [], chats: [] } });
  });
  const page = await open("/coach");
  await page.evaluate(() => addEventListener("tempo:insforge-session-changed", () => Object.assign(window, { asked: (Reflect.get(window, "asked") ?? 0) + 1 })));
  const asked = () => page.evaluate(() => Reflect.get(window, "asked") ?? 0);
  const box = page.locator("[data-component=Composer] textarea").first();
  await box.waitFor();
  await expectSoon(() => people.length > 2);
  refuse = true;
  await page.locator("input[type=file]").first().setInputFiles({ name: "note.txt", mimeType: "text/plain", buffer: Buffer.from("Quiet file") });
  await page.waitForFunction(() => Reflect.get(window, "asked") === 1);
  // Still the first person. What the page loads again is refused as well, and that alone asks nothing.
  await page.waitForTimeout(1000);
  expect(await asked()).toBe(1);
  refuse = false;
  server.client = neighbour.client;
  await box.fill("Quiet words");
  await box.press("Enter");
  await page.waitForFunction(() => Reflect.get(window, "asked") === 2, undefined, { timeout: 3000 });
  await page.waitForFunction(() => !(document.querySelector("[data-component=Composer] textarea") as HTMLTextAreaElement | null)?.value);
  await expectSoon(() => people.at(-1) === second);
  await context.close();
}, 60000);

/** Each has a first request that is held. Somebody else is let in, and only then the answer comes. */
const jobId = "10000000-0000-4000-8000-0000000000aa";
const habit = { id: jobId, version: 1, name: "Water", cadence: "daily", amount: 8, unit: "glasses", part: null, days: null, after: null, history: {} };
const reachSettings = { timezone: null, morningAt: "08:00", eveningAt: "20:00", quietFrom: "22:00", quietTo: "07:00", maxPerDay: 3, pausedUntil: null, browserOn: false, pushKey: null, coachOff: false };
const delayed: { name: string; path: string; op: string; answer: object; status?: number; act: (page: Page) => Promise<void>; other?: Record<string, object>; next: string }[] = [
  { name: "the agents of a new room", path: "/rooms", op: "create", answer: { room: { id: jobId } }, next: "add_agent", other: { list: { rooms: [] } }, async act(page) {
    await page.getByRole("button", { name: "New room", exact: true }).first().click();
    await page.getByLabel("Room name").fill("Quiet room");
    await page.getByLabel(/@conductor/).check();
    await page.getByRole("button", { name: "Create room", exact: true }).click();
  } },
  { name: "a second tap on a habit", path: "/habits", op: "add", answer: { seen: "a" }, next: "add", other: { list: { day: "2027-01-02", items: [habit], removed: [], keep: null, seen: null, mood: null, blocks: [] } }, async act(page) {
    const add = page.locator(".habit-row button").filter({ hasText: /\+|Add|glass/i }).first();
    await add.click();
    await add.click();
  } },
  { name: "a tap on a habit after midnight", path: "/habits", op: "add", answer: { newDay: "2027-01-03" }, next: "add", other: { list: { day: "2027-01-02", items: [habit], removed: [], keep: null, seen: null, mood: null, blocks: [] } }, async act(page) {
    await page.locator(".habit-row button").filter({ hasText: /\+|Add|glass/i }).first().click();
  } },
  { name: "the stop of a job", path: "/jobs", op: "get", answer: { run: { id: jobId, status: "running", version: 2 } }, next: "stop", other: {
    list: { runs: [{ id: jobId, goal: "Quiet job", doneWhen: null, status: "running", version: 1, plan: ["Look"], completed: 0 }] }, "proposals.list": { proposals: [] },
  }, async act(page) {
    await page.getByRole("button", { name: "Stop", exact: true }).first().click();
  } },
  { name: "the next of several cards", path: "/brain-dump", op: "proposals.accept", answer: { proposal: card(1, "accepted") }, next: "proposals.accept", other: {
    waiting: { proposals: [], already: [] }, undoable: { proposals: [] }, split: { proposals: [card(1), card(2)], already: [], later: [] },
  }, async act(page) {
    await page.getByLabel("What’s on your mind?").first().fill("Pack tape\nPack glue");
    await page.getByRole("button", { name: "Sort it for me", exact: true }).click();
    await page.getByRole("button", { name: /^Accept (all|2)/ }).first().click();
  } },
  { name: "the time zone after the hours of the coach", path: "/notifications", op: "settings", answer: { settings: reachSettings }, next: "seen", other: { inbox: { items: [] } }, async act(page) {
    await page.locator(".reach-times input[name=app]").click();
    await page.locator(".reach-times button[type=submit]").click();
  } },
];
for (const { name, path, op, answer, act, other = {}, next } of delayed)
  test(`what is left of an action stops when somebody else is let in: ${name}`, async () => {
    const { uid, server, context, open } = await person();
    const neighbour = practice();
    await neighbour.client.updateProfile(neighbour.account.user.id, { onboardedAt: 1 });
    const asked: { op: string; person?: string; change?: object }[] = [];
    let release = () => {};
    const held = new Promise<void>((done) => { release = done; });
    let armed = false;
    await context.route(/\/api\/(rooms|flow\/(capture|habits|jobs|reach|rooms))$/, async (route) => {
      const body = route.request().postDataJSON();
      const person = route.request().headers()["x-tempo-person"];
      asked.push({ op: body.op, person, change: body.change });
      if (path === "/jobs" && body.op === "stop") return route.fulfill({ status: 409, json: { error: "stale" } });
      if (armed && person === uid && body.op === op) {
        armed = false;
        await held;
        return route.fulfill({ json: answer });
      }
      return route.fulfill({ json: other[body.op] ?? (body.op === "settings" ? { settings: reachSettings, here: false } : body.op === op ? answer : {}) });
    });
    const page = await open(path);
    await page.locator(".tf").waitFor();
    await page.waitForTimeout(300);
    armed = true;
    asked.length = 0;
    await act(page);
    await expectSoon(() => !armed);
    const before = asked.filter((one) => one.op === next).length;
    server.client = neighbour.client;
    await page.evaluate(() => dispatchEvent(new Event("tempo:insforge-session-changed")));
    await expectSoon(() => asked.some(({ person }) => person === neighbour.account.user.id));
    release();
    await page.waitForTimeout(500);
    expect(asked.filter((one) => one.op === next).length).toBe(before);
    expect(await page.evaluate(() => Reflect.get(window, "pushed"))).toBeUndefined();
    await context.close();
  }, 60000);

test("every screen names the person whose workspace is open", async () => {
  const { uid, context, open } = await person();
  const sent: Record<string, (string | undefined)[]> = {};
  const note = (request: Request) => {
    const { pathname } = new URL(request.url());
    (sent[pathname] ??= []).push(request.headers()["x-tempo-person"]);
  };
  context.on("request", (request) => { if (new URL(request.url()).pathname.startsWith("/api/")) note(request); });
  await context.route("**/api/chat", (route) => route.fulfill({ json: { models: [], chats: [] } }));
  const page = await open("/coach");
  await expectSoon(() => !!sent["/api/chat"]?.length && !!sent["/api/rooms"]?.length);
  const box = page.locator("[data-component=Composer] textarea").first();
  await box.fill("Quiet words");
  const before = sent["/api/chat"].length;
  await box.press("Enter");
  if (sent["/api/chat"].length === before) await page.getByRole("button", { name: "Send", exact: true }).first().click();
  await expectSoon(() => sent["/api/chat"].length > before);
  await open("/guide", page);
  await expectSoon(() => !!sent["/api/flow/guide"]?.length);
  await open("/habits", page);
  await expectSoon(() => !!sent["/api/flow/habits"]?.length);
  expect(sent["/api/flow/coach"].length).toBeGreaterThan(0);
  expect(Object.fromEntries(Object.entries(sent).filter(([, people]) => people.some((person) => person !== uid)))).toEqual({});
  await context.close();
}, 60000);

test("the weekly page is cleared for the person who leaves and stays for another", async () => {
  const { uid, server, context, open } = await person();
  const page = await open("/week");
  page.on("dialog", (dialog) => dialog.accept());
  const body = page.getByLabel("Edit the whole page");
  await page.getByText("Markdown source", { exact: true }).click();
  await body.fill("Quiet words");
  const key = await page.evaluate((uid) => Object.keys(localStorage).find((key) => key.startsWith(`tempo:page:${uid}:weekly:`))!, uid);
  expect(key).toBeDefined();
  const neighbour = key.replace(uid, crypto.randomUUID());
  await page.evaluate(([key, neighbour]) => localStorage.setItem(neighbour, localStorage.getItem(key)!), [key, neighbour]);
  await leave(page);
  expect(await page.evaluate((key) => localStorage.getItem(key), key)).toBeNull();
  expect(await page.evaluate((key) => localStorage.getItem(key), neighbour)).toContain("Quiet words");
  server.signedIn = true;
  await open("/week", page);
  await page.getByText("Markdown source", { exact: true }).click();
  expect(await body.inputValue()).not.toContain("Quiet words");
  await context.close();
}, 60000);

test("a failed sign-out keeps the drafts until it works, also those only this tab has", async () => {
  const { uid, id, server, context, open, title, typed } = await person();
  const { page, other } = await typed();
  // No other tab helps.
  await other.close();
  await page.evaluate(() => sessionStorage.setItem("tempo:tasks:draft", "Quiet task"));
  server.answers = false;
  await exit(page);
  await page.getByText("Sign-out could not be confirmed.").waitFor();
  expect(await kept(page, uid)).toEqual(["page", "planner"]);
  expect(await page.evaluate(() => sessionStorage.getItem("tempo:flow:tab:v1"))).toContain("Quiet words");
  expect(await page.evaluate(() => sessionStorage.getItem("tempo:tasks:draft"))).toBe("Quiet task");
  await open(`/notes/${id}`, page);
  expect(await title(page).inputValue()).toBe("Quiet words");
  await exit(page);
  await page.getByText("Sign-out could not be confirmed.").waitFor();
  server.answers = true;
  await page.getByRole("button", { name: "Retry" }).click();
  await page.waitForURL(origin + "/sign-in");
  expect(await kept(page, uid)).toEqual([]);
  expect(await stored(page)).not.toContain("Quiet");
  await context.close();
}, 60000);

test("a session that ran out and a closed tab keep the drafts, also after an earlier sign-out", async () => {
  const { uid, id, server, context, open, title, typed } = await person();
  const first = await open("/goals");
  await leave(first);
  await first.close();
  server.signedIn = true;
  const { page, other } = await typed();
  await other.close();
  server.signedIn = false;
  await page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); });
  await page.getByText("Your session ended", { exact: false }).waitFor();
  await page.close();
  server.signedIn = true;
  const again = await open(`/notes/${id}`);
  await title(again).waitFor();
  expect(await title(again).inputValue()).toBe("Quiet words");
  expect(await kept(again, uid)).toEqual(["page", "planner"]);
  await context.close();
}, 60000);

/** Not one letter fits any more, and nothing of a person is in it. */
const fill = (page: Page) => page.evaluate(() => {
  for (let size = 4_000_000; size >= 1; size = Math.floor(size / 2))
    for (let n = 0; ; n++) try { localStorage.setItem(`fill:${size}:${n}`, "x".repeat(size)); } catch { break; }
});
const newGoal = (page: Page) => page.getByLabel("Goal", { exact: true });
const mark = (page: Page, uid: string) => page.evaluate((uid) => localStorage.getItem("tempo:flow:sign-out:" + uid), uid);

test("the late answer of an older sign-out leaves the words of the next sign-in alone", async () => {
  const { uid, goal, server, context, open, typed } = await person();
  const { page, other } = await typed(asleep);
  other.on("dialog", (dialog) => dialog.accept());
  const answer = Promise.withResolvers<void>();
  server.reply = answer.promise;
  await exit(other);
  await description(other).waitFor({ state: "detached" });
  server.reply = Promise.resolve();
  await leave(page);
  server.signedIn = true;
  await open(`/goals/${goal}`, page);
  await description(page).fill("New words");
  const before = await mark(page, uid);
  answer.resolve();
  await other.waitForURL(origin + "/sign-in");
  expect(await mark(page, uid)).toBe(before);
  expect(await kept(page, uid)).toEqual(["planner"]);
  expect(await page.evaluate(() => sessionStorage.getItem("tempo:flow:tab:v1"))).toContain("New words");
  expect(await words(context)).toEqual([false, false]);
  await open(`/goals/${goal}`, page);
  expect(await description(page).inputValue()).toBe("New words");
  await context.close();
}, 60000);

test("two sign-outs at the same reading of the clock are two", async () => {
  const { uid, server, context, open } = await person();
  await context.addInitScript(() => { Date.now = () => 1_800_000_000_000; });
  const page = await open("/goals");
  await leave(page);
  const first = await mark(page, uid);
  server.signedIn = true;
  const other = await open("/goals");
  await newGoal(other).fill("Quiet words");
  await other.goto(origin + "/about");
  await open("/goals", page);
  await leave(page);
  const second = await mark(page, uid);
  expect(second).not.toBe(first);
  expect(second?.length).toBe(first!.length);
  server.signedIn = true;
  await open("/goals", other);
  expect(await newGoal(other).inputValue()).toBe("");
  expect(await words(context)).toEqual([false, false]);
  await context.close();
}, 60000);

/** The first page of a tab cannot read the note until it is let. */
const blind = () => {
  if (sessionStorage.getItem("was blind")) return;
  sessionStorage.setItem("was blind", "1");
  const read = Storage.prototype.getItem;
  Object.assign(window, { blind: true });
  Storage.prototype.getItem = function (key) {
    if (Reflect.get(window, "blind") && key.startsWith("tempo:flow:sign-out:")) throw new Error("Blocked");
    return read.call(this, key);
  };
};
const see = (page: Page, sees: boolean) => page.evaluate((blind) => { Object.assign(window, { blind }); }, !sees);
const look = (page: Page) => page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); });
/** The mark on what this tab keeps. */
const stamp = (page: Page) => page.evaluate(() => JSON.parse(sessionStorage.getItem("tempo:flow:tab:v1") ?? "{}").session);

test("a note that cannot be read at sign-in costs no words, and a sign-out still clears them", async () => {
  const { uid, goal, server, context, open } = await person();
  const page = await open("/goals");
  await leave(page);
  server.signedIn = true;
  // One draft that only the tab has, and one on the device.
  const tab = await open("/goals", undefined, blind);
  await newGoal(tab).fill("Quiet words");
  const device = await open(`/goals/${goal}`, undefined, blind);
  await description(device).fill("Quiet words");
  await open("/goals", tab);
  expect(await newGoal(tab).inputValue()).toBe("Quiet words");
  await open(`/goals/${goal}`, device);
  expect(await description(device).inputValue()).toBe("Quiet words");
  expect(await kept(page, uid)).toEqual(["planner"]);
  // The look works again while the page is open. Then it is a sign-in like every other, also for a tab that is elsewhere.
  const third = await open("/goals", undefined, blind);
  await newGoal(third).fill("Quiet");
  await third.evaluate(() => { Object.assign(window, { blind: false }); });
  await newGoal(third).fill("Quiet words");
  await third.goto(origin + "/about");
  await open("/goals", page);
  await leave(page);
  await tab.getByText("We couldn’t verify access.").waitFor();
  await device.getByText("We couldn’t verify access.").waitFor();
  server.signedIn = true;
  await open("/goals", third);
  expect(await newGoal(third).inputValue()).toBe("");
  expect(await words(context)).toEqual([false, false, false, false]);
  await context.close();
}, 60000);

test("a late message that no note belongs to takes the old words and leaves the new ones", async () => {
  const { uid, server, context, open } = await person();
  const page = await open("/goals");
  await fill(page);
  const other = await open("/goals", undefined, asleep);
  await newGoal(other).fill("Quiet words");
  await leave(page);
  expect(await mark(page, uid)).toBeNull();
  // Nobody is signed in again: the tab closes and its words go.
  await wake(other);
  await other.getByText("We couldn’t verify access.").waitFor();
  expect(await words(context)).toEqual([false, false]);
  server.signedIn = true;
  await open("/goals", page);
  await open("/goals", other);
  await newGoal(other).waitFor();
  await leave(page);
  server.signedIn = true;
  // This time the person is back before the message comes.
  await other.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); });
  await newGoal(other).fill("New words");
  await wake(other);
  await newGoal(other).waitFor();
  expect(await newGoal(other).inputValue()).toBe("New words");
  await open("/goals", other);
  expect(await newGoal(other).inputValue()).toBe("New words");
  await context.close();
}, 60000);

test("a tab of an earlier version, which sends no mark, still closes the others at once", async () => {
  const { context, open } = await person();
  const page = await open("/goals");
  const other = await open("/goals");
  await newGoal(page).fill("Quiet words");
  await other.evaluate((id) => new BroadcastChannel("tempo:flow:sign-out").postMessage(id),
    await page.evaluate(() => JSON.parse(sessionStorage.getItem("tempo:flow:tab:v1")!).owner));
  await page.getByText("We couldn’t verify access.").waitFor();
  expect(await words(context)).toEqual([false, false]);
  await context.close();
}, 60000);

for (const way of ["a reload", "the next check"]) {
  test(`words written while the note could not be read get their mark at ${way}, without another letter`, async () => {
    const { uid, server, context, open } = await person();
    const page = await open("/goals");
    await leave(page);
    server.signedIn = true;
    const tab = await open("/goals", undefined, blind);
    await newGoal(tab).fill("Quiet words");
    expect(await stamp(tab)).toBe("?");
    if (way === "a reload") {
      await open("/goals", tab);
      expect(await newGoal(tab).inputValue()).toBe("Quiet words");
    } else {
      await see(tab, true);
      await look(tab);
    }
    const present = await mark(page, uid);
    await tab.waitForFunction((present) => JSON.parse(sessionStorage.getItem("tempo:flow:tab:v1")!).session === present, present);
    await tab.goto(origin + "/about");
    await open("/goals", page);
    await leave(page);
    server.signedIn = true;
    await open("/goals", tab);
    expect(await newGoal(tab).inputValue()).toBe("");
    expect(await words(context)).toEqual([false, false]);
    await context.close();
  }, 60000);
}

test("the page without a connection gives such words their mark too", async () => {
  const { uid, goal, server, context, open } = await person();
  const page = await open("/goals");
  await leave(page);
  server.signedIn = true;
  const tab = await open(`/goals/${goal}`, undefined, blind);
  await description(tab).fill("Quiet words");
  server.offline = true;
  await tab.reload();
  expect(await tab.locator("#draft").inputValue()).toBe("Grow ferns\n\nQuiet words");
  expect(await stamp(tab)).toBe(await mark(page, uid));
  server.offline = false;
  await open("/goals", page);
  await leave(page);
  await tab.waitForFunction(() => !(document.querySelector("#draft") as HTMLTextAreaElement).value);
  expect(await words(context)).toEqual([false, false]);
  await context.close();
}, 60000);

for (const earlier of [false, true]) {
  test(`a tab keeps its mark when the note cannot be read for a moment${earlier ? ", also after an earlier sign-out" : ""}`, async () => {
    const { server, context, open } = await person();
    const page = await open("/goals");
    if (earlier) {
      await leave(page);
      server.signedIn = true;
    }
    const tab = await open("/goals");
    await newGoal(tab).fill("Quiet words");
    await tab.goto(origin + "/about");
    await open("/goals", page);
    await leave(page);
    server.signedIn = true;
    // It comes back just when the note cannot be read, so it cannot know yet.
    await open("/goals", tab, blind);
    await newGoal(tab).waitFor();
    await see(tab, true);
    await look(tab);
    await tab.waitForFunction(() => document.querySelector<HTMLInputElement>("input[name=title]")?.value === "");
    expect(await words(context)).toEqual([false, false]);
    await context.close();
  }, 60000);
}

for (const again of [true, false]) {
  test(`a late answer that cannot read the note ${again ? "looks again" : "clears only its own tab"}`, async () => {
    const { uid, goal, server, context, open, typed } = await person();
    const { page, other } = await typed(asleep);
    other.on("dialog", (dialog) => dialog.accept());
    const answer = Promise.withResolvers<void>();
    server.reply = answer.promise;
    await exit(other);
    await description(other).waitFor({ state: "detached" });
    server.reply = Promise.resolve();
    await leave(page);
    server.signedIn = true;
    await open(`/goals/${goal}`, page);
    await description(page).fill("New words");
    const before = await mark(page, uid);
    await other.evaluate((again) => {
      const read = Storage.prototype.getItem;
      let failed = false;
      Storage.prototype.getItem = function (key) {
        if (key.startsWith("tempo:flow:sign-out:") && !(again && failed)) {
          failed = true;
          throw new Error("Blocked");
        }
        return read.call(this, key);
      };
    }, again);
    answer.resolve();
    await other.waitForURL(origin + "/sign-in");
    expect(await mark(page, uid)).toBe(before);
    expect(await kept(page, uid)).toEqual(["planner"]);
    // The other tab may have asked the server. The person is signed in there, so it stays.
    await description(page).waitFor();
    expect(await description(page).inputValue()).toBe("New words");
    expect(await words(context)).toEqual([false, false]);
    await open(`/goals/${goal}`, page);
    expect(await description(page).inputValue()).toBe("New words");
    await context.close();
  }, 60000);
}

test("a check does not renew the time of drafts whose mark is known", async () => {
  const { context, open } = await person();
  const page = await open("/goals");
  await newGoal(page).fill("Quiet words");
  await open("/goals", page);
  await newGoal(page).waitFor();
  const time = () => page.evaluate(() => JSON.parse(sessionStorage.getItem("tempo:flow:tab:v1")!).savedAt);
  const before = await time();
  await look(page);
  await Bun.sleep(1000);
  expect(await time()).toBe(before);
  await context.close();
}, 60000);

test("a sign-out whose first look at the note fails still clears everything", async () => {
  const { uid, server, context, title, typed } = await person();
  const { page, other } = await typed();
  await other.close();
  const answer = Promise.withResolvers<void>();
  server.reply = answer.promise;
  await exit(page);
  await title(page).waitFor({ state: "detached" });
  await page.evaluate(() => {
    const read = Storage.prototype.getItem;
    let failed = false;
    Storage.prototype.getItem = function (key) {
      if (key.startsWith("tempo:flow:sign-out:") && !failed) {
        failed = true;
        throw new Error("Blocked");
      }
      return read.call(this, key);
    };
  });
  answer.resolve();
  await page.waitForURL(origin + "/sign-in");
  expect(await kept(page, uid)).toEqual([]);
  expect(await mark(page, uid)).toMatch(/^\d{33}$/);
  await context.close();
}, 60000);

/** Somebody else, for the same tab. */
async function neighbour() {
  const { client, account } = practice();
  await client.updateProfile(account.user.id, { onboardedAt: 1 });
  await client.create(account.user.id, "goals", { title: "Mend nets", progressPercent: 0, status: "active" });
  return { client, uid: account.user.id };
}
const older = ["tempo:tasks:draft", "tempo:brain-dump:session", "tempo:brain-dump:saved-pages:v1"];
/** What the older screens keep in this tab. It names nobody. */
const keep = (page: Page, text: string) =>
  page.evaluate(([keys, text]) => { for (const key of keys) sessionStorage.setItem(key, text); }, [older, text] as const);
const unnamed = (page: Page) =>
  page.evaluate((keys) => keys.map((key) => sessionStorage.getItem(key)), older);
/** Notes what the tab keeps at the moment the new person's screen is first there. */
const watch = (page: Page) => page.evaluate((keys) => {
  new MutationObserver((_, self) => {
    if (!document.body.innerText.includes("Mend nets")) return;
    self.disconnect();
    Object.assign(window, { atFirst: keys.map((key) => sessionStorage.getItem(key)) });
  }).observe(document.documentElement, { childList: true, subtree: true });
}, older);
const atFirst = async (page: Page) => {
  await page.waitForFunction(() => Reflect.has(window, "atFirst"));
  return page.evaluate(() => Reflect.get(window, "atFirst"));
};
const nothing = older.map(() => null);

test("two people and a held back message", async () => {
  const { uid, server, context, open } = await person();
  const page = await open("/goals");
  await fill(page);
  const other = await open("/goals", undefined, asleep);
  await newGoal(other).waitFor();
  await keep(other, "Quiet words");
  await leave(page);
  expect(await mark(page, uid)).toBeNull();
  const second = await neighbour();
  server.client = second.client;
  server.signedIn = true;
  await watch(other);
  await wake(other);
  expect(await atFirst(other)).toEqual(nothing);
  // The same message once more, now that the new person has written something.
  await keep(other, "Their words");
  await newGoal(other).fill("Their goal");
  await wake(other);
  await look(other);
  await Bun.sleep(800);
  expect(await unnamed(other)).toEqual(older.map(() => "Their words"));
  expect(await newGoal(other).inputValue()).toBe("Their goal");
  await context.close();
}, 60000);

for (const way of ["while the page is open", "after a reload"]) {
  test(`two people and an ended session, ${way}`, async () => {
    const { uid, goal, client, server, context, open } = await person();
    const page = await open(`/goals/${goal}`);
    await description(page).fill("First words");
    await keep(page, "Quiet words");
    server.signedIn = false;
    await look(page);
    await page.getByText("Your session ended", { exact: false }).waitFor();
    // An ended session alone clears nothing.
    expect(await unnamed(page)).toEqual(older.map(() => "Quiet words"));
    server.client = (await neighbour()).client;
    server.signedIn = true;
    if (way === "after a reload") {
      await page.goto(origin + "/goals");
      await watch(page);
      await fixtureScript(page, script);
      expect(await atFirst(page)).toEqual(nothing);
    } else {
      await look(page);
      await page.waitForFunction((key) => sessionStorage.getItem(key) === null, older[0]);
      expect(await unnamed(page)).toEqual(nothing);
    }
    expect(await kept(page, uid)).toEqual(["planner"]);
    server.client = client;
    await open(`/goals/${goal}`, page);
    expect(await description(page).inputValue()).toBe("First words");
    await context.close();
  }, 60000);
}

test("one person, a failed look, an ended session and a reload", async () => {
  const { server, context, open } = await person();
  const page = await open("/goals");
  await newGoal(page).waitFor();
  await keep(page, "Quiet words");
  const all = older.map(() => "Quiet words");
  server.fails = true;
  await look(page);
  await page.getByText("Connecting again...").waitFor();
  expect(await unnamed(page)).toEqual(all);
  server.fails = false;
  server.signedIn = false;
  await open("/goals", page);
  await page.getByText("Your session ended", { exact: false }).waitFor();
  expect(await unnamed(page)).toEqual(all);
  server.signedIn = true;
  await look(page);
  await newGoal(page).waitFor();
  expect(await unnamed(page)).toEqual(all);
  await open("/goals", page);
  await newGoal(page).waitFor();
  expect(await unnamed(page)).toEqual(all);
  await context.close();
}, 60000);

/**
 * From the next load of this tab: reading or writing keys that begin like this fails, once or until it is let.
 * Only the storage itself is played, no part of the app.
 */
const faulty = (page: Page, how: "getItem" | "setItem", key: string, times: number) =>
  page.addInitScript(([how, key, times]) => {
    const mark = `fault:${how}:${key}`;
    const real = Storage.prototype[how] as (...args: string[]) => string | null;
    const read = Storage.prototype.getItem;
    const write = Storage.prototype.setItem;
    if (read.call(sessionStorage, mark)) return;
    write.call(sessionStorage, mark, "1");
    Object.assign(window, { left: times });
    Object.defineProperty(Storage.prototype, how, { configurable: true, value(this: Storage, ...args: string[]) {
      const left = Reflect.get(window, "left") as number;
      if (left > 0 && args[0].startsWith(key)) {
        Object.assign(window, { left: left - 1, failed: true });
        throw new DOMException("Not now");
      }
      return real.apply(this, args);
    } });
  }, [how, key, times] as const);
const allow = (page: Page) => page.evaluate(() => { Object.assign(window, { left: 0 }); });
const failed = (page: Page) => page.evaluate(() => Reflect.get(window, "failed") === true);

for (const [name, times] of [["once", 1], ["for a while", 1e9]] as const) {
  for (const key of ["tempo:flow:tab:v1", "tempo:flow:sign-out:"]) {
    for (const left of [true, false]) {
      test(`reading ${key} fails ${name}, ${left ? "after" : "without"} a sign-out`, async () => {
        const { server, context, open } = await person();
        const page = await open("/goals");
        await newGoal(page).waitFor();
        const tab = await open("/goals");
        await newGoal(tab).fill("Quiet words");
        await tab.goto(origin + "/about");
        if (left) {
          await leave(page);
          server.signedIn = true;
          await open("/goals", page);
        }
        await faulty(tab, "getItem", key, times);
        await open("/goals", tab);
        await newGoal(tab).waitFor();
        expect(await failed(tab)).toBe(true);
        if (times > 1) {
          // Not shown, and not gone either.
          expect(await newGoal(tab).inputValue()).toBe("");
          await allow(tab);
        }
        const wanted = left ? "" : "Quiet words";
        await tab.waitForFunction(([wanted, left]) =>
          document.querySelector<HTMLInputElement>("input[name=title]")?.value === wanted &&
          (!left || !JSON.stringify({ ...sessionStorage }).includes("Quiet words")), [wanted, left] as const);
        // It is a sign-in like every other now: new words are kept.
        await Bun.sleep(1500);
        expect(await newGoal(tab).inputValue()).toBe(wanted);
        if (left) {
          await newGoal(tab).fill("New words");
          expect(await stored(tab)).toContain("New words");
          await newGoal(tab).fill("");
        }
        await open("/goals", tab);
        await newGoal(tab).waitFor();
        expect(await newGoal(tab).inputValue()).toBe(wanted);
        await context.close();
      }, 60000);
    }
  }
}

test("the first write of the sign-out fails", async () => {
  const { uid, server, context, open } = await person();
  const page = await context.newPage();
  await faulty(page, "setItem", "tempo:flow:sign-out:", 3);
  await open("/goals", page);
  await newGoal(page).waitFor();
  const tab = await open("/goals");
  await newGoal(tab).fill("Quiet words");
  await tab.goto(origin + "/about");
  await leave(page);
  expect(await mark(page, uid)).toMatch(/^\d{33}$/);
  server.signedIn = true;
  await open("/goals", tab);
  await newGoal(tab).waitFor();
  expect(await newGoal(tab).inputValue()).toBe("");
  expect(await words(context)).toEqual([false, false]);
  await context.close();
}, 60000);

test("a later sign-out wins over a write that is tried again", async () => {
  const { uid, context, open } = await person();
  const page = await context.newPage();
  await faulty(page, "setItem", "tempo:flow:sign-out:", 1e9);
  await open("/goals", page);
  await newGoal(page).waitFor();
  const tab = await context.newPage();
  await tab.goto(origin + "/about");
  await exit(page);
  await page.waitForFunction(() => Reflect.get(window, "failed"));
  await tab.evaluate((uid) => localStorage.setItem("tempo:flow:sign-out:" + uid, "later"), uid);
  await allow(page).catch(() => {});
  await page.waitForURL(origin + "/sign-in");
  expect(await mark(page, uid)).toBe("later");
  await context.close();
}, 60000);

for (const [name, times] of [["once", 1], ["for a while", 1e9]] as const)
  test(`the page without a connection cannot read the sign-out ${name}`, async () => {
    const { server, context, typed } = await person();
    const { page, other } = await typed();
    const draft = other.locator("#draft");
    server.offline = true;
    await other.reload();
    expect(await draft.inputValue()).toBe("Grow ferns\n\nQuiet words");
    await other.evaluate((times) => {
      const read = Storage.prototype.getItem;
      Object.assign(window, { left: times });
      Storage.prototype.getItem = function (key) {
        const left = Reflect.get(window, "left");
        if (left > 0 && key.startsWith("tempo:flow:sign-out:")) {
          Object.assign(window, { left: left - 1 });
          throw new DOMException("Not now");
        }
        return read.call(this, key);
      };
    }, times);
    server.offline = false;
    await leave(page);
    await other.waitForFunction(() => !(document.querySelector("#draft") as HTMLTextAreaElement).value, undefined, { timeout: 900 });
    await allow(other);
    await other.waitForFunction(() => !JSON.stringify({ ...sessionStorage }).includes("Quiet words"));
    expect(await draft.inputValue()).toBe("");
    await context.close();
  }, 60000);

/** The next reads of the note fail in this open tab. */
const blindFor = (page: Page, times: number) => page.evaluate((times) => {
  const read = Storage.prototype.getItem;
  Object.assign(window, { left: times });
  Storage.prototype.getItem = function (key) {
    const left = Reflect.get(window, "left");
    if (left > 0 && key.startsWith("tempo:flow:sign-out:")) {
      Object.assign(window, { left: left - 1 });
      throw new DOMException("Not now");
    }
    return read.call(this, key);
  };
}, times);

test("an open page that could not read the note does not take on the next one", async () => {
  const { server, context, open } = await person();
  const page = await open("/goals");
  await newGoal(page).waitFor();
  const tab = await open("/goals", undefined, asleep);
  await newGoal(tab).fill("Quiet words");
  await leave(page);
  server.signedIn = true;
  // The two looks before the server is asked fail, each with its second try. The next one does not.
  await blindFor(tab, 4);
  await look(tab);
  await tab.waitForFunction(() => document.querySelector<HTMLInputElement>("input[name=title]")?.value === "");
  expect(await words(context)).toEqual([false, false]);
  await context.close();
}, 60000);

test("the word that a session ended does not stop the question about a sign-out", async () => {
  const { uid, server, context, open } = await person();
  const page = await open("/goals");
  await newGoal(page).waitFor();
  const tab = await open("/goals");
  await newGoal(tab).fill("Quiet words");
  await blindFor(page, 1e9);
  await exit(page);
  await page.waitForFunction(() => document.body.innerText.length > 0);
  const answer = Promise.withResolvers<void>();
  server.answer = answer.promise;
  await page.waitForURL(origin + "/sign-in");
  await tab.getByText("Your session ended", { exact: false }).waitFor();
  await page.evaluate((uid) => new BroadcastChannel("tempo:session-ended").postMessage(uid), uid);
  await Bun.sleep(300);
  answer.resolve();
  await Bun.sleep(300);
  server.signedIn = true;
  await look(tab);
  await open("/goals", tab);
  await newGoal(tab).waitFor();
  expect(await newGoal(tab).inputValue()).toBe("");
  expect(await words(context)).toEqual([false, false]);
  await context.close();
}, 60000);

// Two hundred random orders. What was typed before a sign-out never comes back, what was typed after it is never lost.
const lanes = 4, orders = 50;
const seed = Number(process.env.ORDER_SEED ?? 20270101);
/** One storage access that fails: [how, which key]. */
type Fault = readonly ["getItem" | "setItem", string];
const TAB = "tempo:flow:tab:v1", LEFT = "tempo:flow:sign-out:", WHO = "tempo:tab-person", DEVICE = "tempo:planner:";
test(`${lanes * orders} random orders with one failed read or write each`, async () => {
  // About a thousand loads. A server of its own lets the browser keep the script, which a played request does not.
  /** Every failure that really happened, told by the page once it was caught. It outlives every load. */
  const threw: { order: string; fault: string }[] = [];
  const site = Bun.serve({
    port: 0, hostname: "127.0.0.1",
    async fetch(request) {
      const { pathname } = new URL(request.url);
      if (pathname === "/threw") {
        threw.push(await request.json());
        return new Response();
      }
      if (pathname === "/app.js") return new Response(script, { headers: { "content-type": "text/javascript", "cache-control": "max-age=3600, immutable" } });
      if (pathname === "/api/flow/coach") {
        const { op, owner } = await request.json();
        if (op === "first_words") return Response.json({ owner, version: VERSION, allowed: true });
      }
      if (pathname.startsWith("/api/") || request.headers.get("sec-fetch-dest") !== "document") return new Response(null, { status: 404 });
      const app = pathname.startsWith("/goals") ? '<script type="module" src="/app.js"></script>' : "";
      return new Response("<!doctype html><body></body>" + app, { headers: { "content-type": "text/html" } });
    },
  });
  const base = `http://127.0.0.1:${site.port}`;
  const gone = async (page: Page) => {
    // A tab in the background gets few frames, and a real click waits for two of them each time.
    await page.locator("header .exit").dispatchEvent("click");
    await page.waitForURL(base + "/sign-in");
  };
  await Promise.all(Array.from({ length: lanes }, async (_, lane) => {
    let state = seed + lane * 7919;
    const random = (n: number) => {
      state = (Math.imul(state ^ (state >>> 15), 2246822519) + 0x9e3779b9) | 0;
      return ((state ^ (state >>> 13)) >>> 0) % n;
    };
    const { server, context, goal } = await person();
    await context.unrouteAll();
    const open = async (path: string, page?: Page) => {
      page ??= await context.newPage();
      await page.goto(base + path);
      return page;
    };
    context.setDefaultTimeout(20000);
    // One failure, for the page that is open now ("fault") or for the next one in this tab (its name outlives the load).
    await context.addInitScript(() => {
      const next = window.name.startsWith("fault:") ? JSON.parse(window.name.slice(6)) : undefined;
      window.name = "";
      Object.assign(window, { fault: next });
      for (const how of ["getItem", "setItem"] as const) {
        const real = Storage.prototype[how] as (...args: string[]) => string | null;
        type Armed = { order: string; fault: [string, string] } | undefined;
        /** The storage as the app meets it: it fails where a failure is planned. */
        const access = function (this: Storage, armed: Armed, ...args: string[]) {
          if (!armed || armed.fault[0] !== how || !args[0].startsWith(armed.fault[1])) return real.apply(this, args);
          Object.assign(window, { fault: undefined });
          throw new DOMException("Not now", "PlannedFailure");
        };
        Object.defineProperty(Storage.prototype, how, { configurable: true, value(this: Storage, ...args: string[]) {
          const armed = Reflect.get(window, "fault") as Armed;
          try {
            return access.call(this, armed, ...args);
          } catch (error) {
            // Counted is only what was really thrown, by this method and for this key.
            if (armed && (error as Error).name === "PlannedFailure" && how === armed.fault[0] && args[0].startsWith(armed.fault[1])) {
              // It waits for the answer, so the count is right before anything else happens.
              const tell = new XMLHttpRequest();
              tell.open("POST", "/threw", false);
              tell.send(JSON.stringify({ order: armed.order, fault: `${how} ${armed.fault[1]}` }));
            }
            throw error;
          }
        } });
      }
    });
    // Odd lanes type into a goal, which the device keeps as well. The others into words that only the tab has.
    const path = lane % 2 ? `/goals/${goal}` : "/goals";
    const field = (page: Page) => (lane % 2 ? description(page) : newGoal(page));
    let main: Page, other: Page;
    /** Every load puts the whole workspace into the tab once more, so the tabs are new ones from time to time. */
    const tabs = async () => {
      const before = context.pages();
      [main, other] = [await open(path), await open("/goals")];
      for (const page of [main, other]) page.on("dialog", (dialog) => dialog.accept());
      for (const page of before) await page.close();
      await field(main).waitFor();
      await newGoal(other).waitFor();
    };
    await tabs();
    let now = "", away = false, count = 0;
    const log: string[] = [];
    /** What the chosen moment surely reads or writes. A load of the app always asks whose tab it is and who has left. */
    const load = (page: "main" | "other"): Fault[] => [
      ["getItem", TAB], ["getItem", LEFT], ["getItem", WHO], ["setItem", WHO],
      // The copy on the device is there as long as nobody has left since.
      ...(page === "main" && lane % 2 && now ? [["getItem", DEVICE], ["getItem", DEVICE]] as const : []),
    ];
    const typing: Fault[] = [["getItem", LEFT], ["setItem", TAB], ...(lane % 2 ? [["setItem", DEVICE]] as const : [])];
    const leaving: Fault[] = [["getItem", LEFT], ["setItem", LEFT], ["setItem", LEFT], ["getItem", TAB]];
    let name = "";
    /** The moment of this order's failure, while it has not come yet. */
    let planned: { when: "load" | "act" | "enter"; fault: Fault } | undefined;
    const arm = async (when: "load" | "act" | "enter", page: Page) => {
      if (planned?.when !== when) return;
      const armed = { order: name, fault: planned.fault };
      planned = undefined;
      log.push(`(${when}: ${armed.fault.join(" ")} fails)`);
      await page.evaluate(([armed, now]) => {
        if (now) Object.assign(window, { fault: armed });
        else window.name = "fault:" + JSON.stringify(armed);
      }, [armed, when === "act"] as const);
    };
    const pick = (moments: (readonly ["load" | "act" | "enter", Fault[]])[]) => {
      // First the moment, then the access: so the rare ones come up too.
      const [when, faults] = moments[random(moments.length)];
      planned = { when, fault: faults[random(faults.length)] };
    };
    const back = async () => {
      await arm("load", main);
      await open(path, main);
      await field(main).waitFor();
      away = false;
    };
    const entered = async () => {
      server.signedIn = true;
      await arm("enter", other);
      await open("/goals", other);
      await newGoal(other).waitFor();
    };
    for (let order = 0; order < orders; order++) {
      if (order && order % 10 === 0) {
        await tabs();
        away = false;
        // What only the old tab had went with it. What the device keeps is still there.
        if (lane % 2 === 0) now = "";
      }
      log.length = 0;
      name = `${lane}:${order}`;
      const faultAt = random(4);
      for (let step = 0; step < 4; step++) {
        const action = ["type", "type", "leave", "elsewhere", "away", "reload"][random(6)];
        log.push(action);
        if (step === faultAt) {
          const first = away ? [["load", load("main")] as const] : [];
          if (action === "type") pick([...first, ["act", typing]]);
          else if (action === "leave") pick([...first, ["act", leaving], ["enter", load("other")]]);
          else if (action === "elsewhere") pick([["act", leaving], ["enter", load("other")]]);
          else if (action === "reload") pick([["load", load("main")]]);
          // Going away touches nothing. Then it is the load at the return, below.
        }
        if (action === "type") {
          if (away) await back();
          now = `word${lane}x${++count}`;
          await arm("act", main);
          await field(main).fill(now);
        } else if (action === "leave") {
          if (away) await back();
          await arm("act", main);
          await gone(main);
          now = "";
          away = true;
          await entered();
        } else if (action === "elsewhere") {
          await newGoal(other).waitFor();
          await arm("act", other);
          await gone(other);
          now = "";
          await entered();
          // An open tab has closed its screen by now. It comes back like one that was elsewhere.
          away = true;
        } else if (action === "away") {
          await main.goto(base + "/about");
          away = true;
          if (step === faultAt) log.push("(the return)");
        } else await back();
      }
      if (log.includes("(the return)")) pick([["load", load("main")]]);
      const told = `seed ${seed}, lane ${lane}, order ${order}: ${log.join(", ")}`;
      await back();
      await main.waitForFunction(([now, device]) => document.querySelector<HTMLInputElement>(
        device ? "textarea[name=description]" : "input[name=title]")?.value === now, [now, lane % 2] as const, { timeout: 4000 })
        .catch(async () => { throw Error(`${told}: wanted "${now}", got "${await field(main).inputValue()}"`); });
      // Nothing of this order reaches the next one, in either tab.
      for (const page of [main, other])
        await page.evaluate(() => { window.name = ""; Object.assign(window, { fault: undefined }); });
      const wanted = /: (\w+ \S+) fails\)/.exec(log.join())?.[1];
      const mine = threw.filter((one) => one.order === name).map((one) => one.fault);
      if (!wanted || mine.length !== 1 || mine[0] !== wanted) throw Error(`${told}: planned "${wanted}", failed [${mine.join(", ")}]`);
    }
    await context.close();
  }));
  await site.stop(true);
  // One each, and every kind of them: both ways, all four keys.
  expect(new Set(threw.map((one) => one.order)).size).toBe(lanes * orders);
  expect(threw.length).toBe(lanes * orders);
  expect(new Set(threw.map((one) => one.fault)).size).toBe(8);
  const kinds = Object.entries(Object.groupBy(threw, (one) => one.fault)).map(([fault, all]) => `${fault} ${all?.length}`);
  console.log(`seed ${seed}: ${threw.length} failures in ${lanes * orders} orders: ${kinds.sort().join(", ")}`);
}, 600000);

const thoughts = "Pack 1\nPack 2\nPack 3";

async function sortedDump(width: number) {
  const { context, client, uid, id, open, title } = await person();
  const dialogs: string[] = [];
  const cards = [1, 2, 3].map(n => card(n));
  let refuse = false;
  await context.route("**/api/flow/capture", route => {
    const body = route.request().postDataJSON();
    if (body.op === "split") return route.fulfill({ json: { proposals: cards, later: [] } });
    const found = cards.find(c => c.id === body.id);
    if (!found) return route.fulfill({ json: { proposals: [] } });
    if (refuse) return route.fulfill({ status: 503, json: { error: "unavailable" } });
    found.status = body.op === "proposals.undo" ? "undone" : "accepted";
    return route.fulfill({ json: { proposal: { ...found, undoUntil: Date.now() + 60000 } } });
  });
  await context.route("**/api/flow/pages", async route => {
    const { title, body, op } = route.request().postDataJSON();
    if (op !== "save_tasks") return route.fulfill({ json: { ordinary: true } });
    await client.update(uid, "notes", id, { title, body });
    await route.fulfill({ json: { saved: true, noteId: id } });
  });
  const page = await context.newPage();
  await page.setViewportSize({ width, height: 844 });
  page.on("dialog", dialog => {
    dialogs.push(dialog.type());
    return dialog.accept();
  });
  await open("/brain-dump", page);
  const box = page.getByLabel("What’s on your mind?").first();
  const button = (name: string) => page.getByRole("button", { name, exact: true }).first();
  await box.fill(thoughts);
  await button("Sort it for me").click();
  await button("Accept 3").waitFor();
  expect(await box.inputValue()).toBe(thoughts);
  const reload = async () => {
    await page.reload();
    await fixtureScript(page, script);
  };
  return { page, context, dialogs, box, button, reload, title: title(page),
    note: () => open("/notes/" + id, page),
    refuse: () => { refuse = true; },
    save: async () => {
      await button("Accept 3").click();
      await page.locator(".proposal-card[data-status=accepted]").nth(2).waitFor();
    },
  };
}

for (const width of [390, 1280]) {
  test(`confirmed cards leave a fresh brain dump after reload at ${width}`, async () => {
    const { context, save, box, reload, dialogs } = await sortedDump(width);
    try {
      await save();
      expect(await box.inputValue()).toBe("");
      await reload();
      expect(dialogs).toEqual([]);
      expect(await box.inputValue()).toBe("");
      await box.pressSequentially("Walk");
      expect(await box.inputValue()).toBe("Walk");
    } finally { await context.close(); }
  }, 30000);

  test(`reload warns only for unsaved page words after accepting cards at ${width}`, async () => {
    const { context, page, save, note, title, button, reload, dialogs } = await sortedDump(width);
    try {
      await save();
      await note();
      await title.fill("Finished page");
      await button("Save page").click();
      await page.locator("output.saved").waitFor();
      await reload();
      expect(await title.inputValue()).toBe("Finished page");
      expect(dialogs).toEqual([]);
      await title.fill("Still writing");
      await reload();
      expect(dialogs).toEqual(["beforeunload"]);
      expect(await title.inputValue()).toBe("Still writing");
    } finally { await context.close(); }
  }, 30000);
}

test("a failed acceptance keeps the brain dump and reload warning", async () => {
  const { context, page, refuse, box, button, reload, dialogs } = await sortedDump(390);
  try {
    refuse();
    await button("Accept 3").click();
    await page.locator("#flow-error").waitFor();
    expect(await box.inputValue()).toBe(thoughts);
    await reload();
    expect(dialogs).toEqual(["beforeunload"]);
    expect(await box.inputValue()).toBe(thoughts);
  } finally { await context.close(); }
}, 30000);

test("undo right after saving brings the original dump back", async () => {
  const { context, page, save, box, button } = await sortedDump(390);
  try {
    await save();
    expect(await box.inputValue()).toBe("");
    await button("Undo").click();
    await page.locator("[data-status=undone]").first().waitFor();
    expect(await box.inputValue()).toBe(thoughts);
  } finally { await context.close(); }
}, 30000);
