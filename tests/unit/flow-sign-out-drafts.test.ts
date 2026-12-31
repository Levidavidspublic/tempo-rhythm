import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Browser, BrowserContext, Page } from "@playwright/test";
import { resolve } from "node:path";
import { VERSION } from "../../apps/web/lib/first-words";
import { practice } from "../../apps/web/lib/insforge/flow/practice";
import { discardWork } from "../../apps/web/lib/self/discard";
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

const note = (id: string) => `tempo:flow:sign-out:${id}`;
/** One draft of each kind that this browser keeps. */
const draftsOf = (id: string) => ({
  [`tempo:page:${id}:page:1`]: "page",
  [`tempo:page:${id}:daily:2027-01-02`]: "daily note",
  [`tempo:planner:${id}:form:task:1`]: "task",
  [`tempo:planner:${id}:form:step:1`]: "step",
  [`tempo:planner:${id}:form:goal:1`]: "goal",
  [`tempo:removed-event:${id}:2027-01-02:1`]: "event",
});

test("a confirmed sign-out clears every kind of draft of this person and nothing else", () => {
  const others = {
    ...draftsOf("moss2"), ...draftsOf("mos"), ...draftsOf("a:moss"),
    "tempo:page:moss": "no id with a colon", "tempo-theme": "dark", "tempo-calendar-view:moss": "Week",
  };
  const local = { ...draftsOf("moss"), ...others, [note("moss")]: "1" };
  discardWork("moss", { localStorage: storage(local), sessionStorage: storage({}) });
  expect(local).toEqual({ ...others, [note("moss")]: "1" });
});

test("without a confirmed sign-out the drafts stay", () => {
  const local = { ...draftsOf("reed"), [note("reed2")]: "1" };
  discardWork("reed", { localStorage: storage(local), sessionStorage: storage({}) });
  expect(local).toEqual({ ...draftsOf("reed"), [note("reed2")]: "1" });
});

test("a draft that will not go, or a blocked tab storage, does not keep the others", () => {
  const local = { ...draftsOf("sage"), [note("sage")]: "1" };
  const stuck = "tempo:page:sage:page:1";
  discardWork("sage", {
    localStorage: { ...storage(local), get length() { return Object.keys(local).length; },
      removeItem(key) { if (key === stuck) throw Error("stuck"); Reflect.deleteProperty(local, key); } },
    get sessionStorage(): Storage { throw Error("unavailable"); },
  });
  expect(Object.keys(local)).toEqual([stuck, note("sage")]);
});

test("the page looks again when it closes, and leaves the drafts of a new sign-in", () => {
  const local: Record<string, string> = draftsOf("rush");
  const tab: Record<string, string> = {};
  let close = () => {};
  discardWork("rush", {
    localStorage: storage(local), sessionStorage: storage(tab),
    addEventListener: (_, look) => { close = look; },
  });
  close();
  expect(local).toEqual(draftsOf("rush"));
  local[note("rush")] = "1";
  tab["tempo:flow:tab:v1"] = JSON.stringify({ owner: "rush" });
  close();
  expect({ local, tab }).toEqual({ local: { [note("rush")]: "1" }, tab: {} });
  // Somebody else works in this tab now.
  tab["tempo:flow:tab:v1"] = JSON.stringify({ owner: "lily" });
  tab["tempo:tasks:draft"] = "Lily's task";
  close();
  expect(Object.keys(tab)).toEqual(["tempo:flow:tab:v1", "tempo:tasks:draft"]);
  delete local[note("rush")];
  Object.assign(local, draftsOf("rush"));
  close();
  expect(local).toEqual(draftsOf("rush"));
});

// The real workspace and the real sign-out in Chrome. Only the server is played.
const origin = "http://127.0.0.1";
let script: string;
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
              window.discardWork = discardWork;
              createRoot(document.body).render(<LocaleProvider><ThemeProvider>
                <LiveFlow path={location.pathname} />
              </ThemeProvider></LocaleProvider>);
            \`,
          }));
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
                subscribe() {},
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
  browser = await launchChrome({ args: ["--no-sandbox"] });
}, 60000);
afterAll(async () => { await browser?.close(); });

/** One person with a page and a goal, in a browser that can have several tabs. */
async function person() {
  const { client, account } = practice();
  const uid = account.user.id;
  await client.updateProfile(uid, { onboardedAt: 1 });
  const id = await client.create(uid, "notes", { id: crypto.randomUUID(), title: "Saved title", body: "Saved", pageType: "plain" });
  const goal = await client.create(uid, "goals", { title: "Grow ferns", progressPercent: 0, status: "active" });
  const server = { signedIn: true, answers: true };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  context.setDefaultTimeout(10000);
  await context.route("**/*", (route) =>
    route.request().isNavigationRequest()
      ? route.fulfill({ contentType: "text/html", body: "<!doctype html><body></body>" })
      : route.abort());
  await context.route("**/api/flow/coach", (route) => {
    const { op, owner } = route.request().postDataJSON();
    return op === "first_words" ? route.fulfill({ json: { owner, version: VERSION, allowed: true } }) : route.abort();
  });
  await context.exposeFunction("invoke", (name: keyof typeof client, args: unknown[]) => 
    Reflect.apply(client[name], client, args));
  await context.exposeFunction("session", () => (server.signedIn ? client.account() : null));
  await context.exposeFunction("signOut", () => {
    if (!server.answers) throw Error("no answer");
    server.signedIn = false;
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
  return { uid, id, server, context, open, title, typed };
}
/** Which drafts of this person are in this browser. */
const kept = (page: Page, uid: string) =>
  page.evaluate((uid) => Object.keys(localStorage)
    .filter((key) => /^tempo:(page|planner):/.test(key) && key.split(":")[2] === uid)
    .map((key) => key.split(":")[1]).sort(), uid);
const words = (context: BrowserContext) =>
  Promise.all(context.pages().map((page) => page.evaluate(() =>
    (JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage })).includes("Quiet words"))));
const exit = (page: Page) => page.locator("header .exit").click();

test("Leave and discard clears the drafts of both tabs, and the next sign-in starts from the saved page", async () => {
  const { uid, id, server, context, open, title, typed } = await person();
  const { page, other } = await typed();
  const neighbour = `tempo:page:${uid}2:page:${id}`;
  await page.evaluate((key) => localStorage.setItem(key, "Not theirs"), neighbour);
  await exit(page);
  await page.waitForURL(origin + "/sign-in");
  await other.getByText("We couldn’t verify access.").waitFor();
  expect(await kept(page, uid)).toEqual([]);
  expect(await words(context)).toEqual([false, false]);
  expect(await page.evaluate((key) => localStorage.getItem(key), neighbour)).toBe("Not theirs");
  server.signedIn = true;
  await open(`/notes/${id}`, page);
  expect(await title(page).inputValue()).toBe("Saved title");
  // Let in again: new words are kept as before, also while the old tab is still open.
  await title(page).fill("New words");
  await Bun.sleep(1200);
  expect(await kept(page, uid)).toEqual(["page"]);
  await context.close();
}, 60000);

test("an editor that stays open cannot bring a draft back after the clearing", async () => {
  const { uid, id, context, open, title } = await person();
  const editor = await open(`/notes/${id}`);
  await title(editor).fill("Quiet words");
  expect(await kept(editor, uid)).toEqual(["page"]);
  // The sign-out is confirmed, but this screen has not heard of it and goes on writing.
  await editor.evaluate((uid) => {
    localStorage.setItem(`tempo:flow:sign-out:${uid}`, "1");
    Reflect.get(window, "discardWork")(uid);
  }, uid);
  expect(await kept(editor, uid)).toEqual([]);
  for (const more of ["Quiet words again", "Quiet words once more"]) {
    const wrote = await title(editor).evaluate((field: HTMLInputElement, more) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, more);
      field.dispatchEvent(new Event("input", { bubbles: true }));
      return JSON.stringify({ ...localStorage }).includes(more);
    }, more);
    expect(wrote).toBe(true);
    await editor.waitForFunction(() =>
      !(JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage })).includes("Quiet words"));
    expect(await title(editor).inputValue()).toBe(more);
  }
  await context.close();
}, 60000);

test("words typed in a second tab that hears of the sign-out late go too", async () => {
  const { uid, context, typed } = await person();
  // Its messages take a while, as in a tab that sleeps.
  const { page, other } = await typed(() => {
    window.BroadcastChannel = class extends BroadcastChannel {
      set onmessage(hear: (event: MessageEvent) => void) {
        super.onmessage = (event) => { window.setTimeout(hear, 2000, event); };
      }
    };
  });
  await exit(page);
  await page.waitForURL(origin + "/sign-in");
  await other.locator("textarea[name=description]").fill("Quiet words again");
  expect(await kept(page, uid)).toContain("planner");
  await other.getByText("We couldn’t verify access.").waitFor();
  expect(await kept(page, uid)).toEqual([]);
  expect(await words(context)).toEqual([false, false]);
  await context.close();
}, 60000);

test("a failed sign-out keeps the drafts until it works", async () => {
  const { uid, server, context, typed } = await person();
  const { page, other } = await typed();
  // No other tab helps: this one clears by itself on its way out.
  await other.close();
  server.answers = false;
  await exit(page);
  await page.getByText("Sign-out could not be confirmed.").waitFor();
  await Bun.sleep(1200);
  expect(await kept(page, uid)).toEqual(["page", "planner"]);
  server.answers = true;
  await page.getByRole("button", { name: "Retry" }).click();
  await page.waitForURL(origin + "/sign-in");
  expect(await kept(page, uid)).toEqual([]);
  await context.close();
}, 60000);

test("a session that ran out and a closed tab keep the drafts", async () => {
  const { uid, id, server, context, open, title, typed } = await person();
  const { page, other } = await typed();
  await other.close();
  server.signedIn = false;
  await page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); });
  await page.getByText("Your session ended", { exact: false }).waitFor();
  await Bun.sleep(1200);
  await page.close();
  server.signedIn = true;
  const again = await open(`/notes/${id}`);
  await title(again).waitFor();
  expect(await title(again).inputValue()).toBe("Quiet words");
  expect(await kept(again, uid)).toEqual(["page", "planner"]);
  await context.close();
}, 60000);
