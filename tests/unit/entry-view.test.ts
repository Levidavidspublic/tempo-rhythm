import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Browser, Page } from "@playwright/test";
import { resolve } from "node:path";
import { VERSION } from "../../apps/web/lib/first-words";
import { launchChrome } from "./launch-chrome";

let browser: Browser;
let script: string;
// The same view on the real session reader and adapter. Only the server and the workspace are made up.
let live: string;
// The gate of the older screens on the real session store.
let older: string;

beforeAll(async () => {
  script = build(false);
  live = build(true);
  older = buildGate();
  browser = await launchChrome({ args: ["--no-sandbox"] });
}, 60000);
afterAll(async () => { await browser?.close(); });

function buildGate() {
  const web = resolve(import.meta.dir, "../../apps/web");
  const bundle = Bun.spawnSync([process.execPath, "-e", `
    const fixtures = {
      "gate.tsx": \`
        import { createRoot } from "react-dom/client";
        import { LocaleProvider } from "@/components/providers/LocaleProvider";
        import { ApprovalGate } from "@/components/approval/ApprovalGate";
        import { InsforgeSessionProvider } from "@/lib/insforge/session";
        createRoot(document.body).render(<LocaleProvider><InsforgeSessionProvider>
          <ApprovalGate><input /></ApprovalGate>
        </InsforgeSessionProvider></LocaleProvider>);
      \`,
      // What the account table says about whoever is signed in.
      "@/lib/insforge/use-account-gate": \`
        import { useSyncExternalStore } from "react";
        const watch = fn => { addEventListener("gate", fn); return () => removeEventListener("gate", fn); };
        export const useAccountGate = session => {
          const status = useSyncExternalStore(watch, () => window.gate);
          return session.status === "signedIn" ? { status, email: "" } : undefined;
        };
      \`,
      "@/convex/_generated/api": "export const api = {};",
      "@/app/sign-in/insforge-actions": "export const signOutInsforge = () => {};",
      "@convex-dev/auth/react": "export const useAuthActions = () => ({});",
      "convex/react": "export const useQuery = () => {}; export const useMutation = () => {};",
      "next/navigation": "export const usePathname = () => '/today'; export const useRouter = () => ({});",
      "@insforge/sdk/ssr": \`
        export const createServerClient = () => ({ setAccessToken() {} });
        export const getAccessTokenCookieName = () => "unused";
      \`,
    };
    const bundle = await Bun.build({
      entrypoints: ["gate.tsx"], target: "browser",
      define: { "process.env": JSON.stringify({ NODE_ENV: "production", NEXT_PUBLIC_DATA_BACKEND: "insforge",
        NEXT_PUBLIC_INSFORGE_URL: "https://insforge.example.invalid", NEXT_PUBLIC_INSFORGE_ANON_KEY: "fixture" }) },
      plugins: [{ name: "gate", setup(build) {
        build.onResolve({ filter: /.*/ }, ({ path }) => Object.hasOwn(fixtures, path) ? { path, namespace: "fixture" } : undefined);
        build.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path }) => ({ loader: "tsx", resolveDir: process.cwd(), contents: fixtures[path] }));
        build.onLoad({ filter: /\\.css$/ }, () => ({ loader: "js", contents: "export default {}" }));
      } }],
    });
    process.stdout.write(await bundle.outputs[0].text());
  `], { cwd: web });
  if (!bundle.success) throw new Error(bundle.stderr.toString());
  return bundle.stdout.toString();
}

function build(real: boolean) {
  const web = resolve(import.meta.dir, "../../apps/web");
  const bundle = Bun.spawnSync([process.execPath, "-e", `
    const real = ${real};
    const bundle = await Bun.build({
      entrypoints: ["./components/flow/Auth.tsx"],
      target: "browser",
      define: { "process.env": JSON.stringify({ NODE_ENV: "production",
        ...(real && { NEXT_PUBLIC_INSFORGE_URL: "https://insforge.example.invalid", NEXT_PUBLIC_INSFORGE_ANON_KEY: "fixture" }) }) },
      plugins: [{
        name: "entry-view",
        setup(build) {
        build.onLoad({ filter: /flow\\/Auth\\.tsx$/ }, async ({path}) => ({
          loader: "tsx",
          contents: (await Bun.file(path).text()).replace(
            'void import("./App")',
            'void (window.pauseImport ? Promise.reject(new Error("offline")) : import("./App"))'
          ) + \`
            import {createRoot} from "react-dom/client";

            window.answers = [];
            window.root = createRoot(document.body);
            root.render(<LiveFlow path="/today" />);
          \`,
        }));
        if (real) {
          build.onLoad({ filter: /tempo-backend\\.ts$/ }, () => ({ loader: "js", contents: \`
            // The person's data. Without window.rows it arrives when window.late is called.
            export const createTempoBackend = () => ({
              restore: id => new Promise((done, fail) => {
                window.late = () => done({ status: "approved", client: {},
                  account: { user: { id, emailVerified: true }, access: { status: "approved" } } });
                if (window.rows === "fail") fail(new Error("offline"));
                else if (window.rows) late();
              }),
            });
          \` }));
          build.onResolve({ filter: /^@insforge\\/sdk\\/ssr$/ }, () => ({ path: "ssr", namespace: "fixture" }));
          build.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({ loader: "js", contents: \`
            export const createServerClient = () => ({ setAccessToken() {} });
            export const getAccessTokenCookieName = () => "unused";
          \` }));
        } else build.onLoad({ filter: /flow\\/adapter\\.ts$/ }, () => ({
          loader: "js",
          contents: \`
            export function browserAdapter() {
              return {
                restore: () => new Promise((resolve, reject) => answers.push(value => {
                  if (value.code) reject(value);
                  else if (value.status) resolve(value);
                  else resolve({status:"approved",account:{user:{id:value}}});
                })),
                verify(owner) { return window.check ? window.check(owner) : Promise.resolve(false); },
                subscribe(fn) { window.refresh = fn; },
                signOut: () => new Promise(() => {})
              }
            }
          \`,
        }));
        build.onLoad({ filter: /flow\\/App\\.tsx$/ }, () => ({
          loader: "tsx",
          contents: \`
            import { createPortal } from "react-dom";
            export function Workspace({session, exit, invalidate}) {
              return <main>{createPortal(<dialog><textarea /></dialog>, document.body)}<h1>{session.account.user.id}</h1><input />
                <button onClick={exit}>Leave</button><button onClick={invalidate}>Reload</button>
              </main>
            }
          \`,
        }));
        build.onLoad({ filter: /access\\/gone\\.ts$/ }, () => ({
          loader: "js",
          contents: \`
            export function watchGone(fn) { window.gone = fn; }
            export function keepTicket() {}
            export function isGone() { return new Promise(() => {}); }
            export function announceGone() {}
          \`,
        }));
        build.onLoad({ filter: /flow\\/DeleteAccount\\.tsx$/ }, () => ({
          loader: "tsx",
          contents: 'export function AccountDeleted() { return <p>Closed</p>; }',
        }));
        build.onLoad({ filter: /\\.css$/ }, () => ({ loader: "js", contents: "" }));
        }
      }]
    });
    process.stdout.write(await bundle.outputs[0].text());
  `], { cwd: web });
  if (!bundle.success) throw new Error(bundle.stderr.toString());
  return bundle.stdout.toString();
}

async function answer(page: Page, index: number, reply: string | { code: string } | { status: string }) {
  await page.waitForFunction(`window.answers?.length > ${index}`);
  await page.evaluate(`answers[${index}](${JSON.stringify(reply)})`);
  await paint(page);
}

async function paint(page: Page) {
  await page.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
}

async function start(width: number, pauseImport = false, clock = false) {
  const page = await browser.newPage({ viewport: { width, height: 844 } });
  page.setDefaultTimeout(3000);
  await page.route("**/*", route => route.fulfill({ contentType: "text/html", body: "<!doctype html><body></body>" }));
  await page.route("**/api/flow/coach", route => {
    const { op, owner, version } = route.request().postDataJSON();
    if (op !== "first_words" || version !== VERSION) return route.abort();
    return route.fulfill({ json: { owner, version: VERSION, allowed: owner === "Cedar" || owner === "Pine" } });
  });
  if (clock) await page.clock.install();
  await page.goto("http://127.0.0.1/");
  if (pauseImport) await page.evaluate("window.pauseImport = true");
  await page.addScriptTag({ content: script, type: "module" });
  await page.waitForFunction("window.answers?.length === 1");
  return page;
}

async function open(width: number) {
  const page = await start(width);
  await answer(page, 0, "Cedar");
  await page.locator("input").fill("Read tomorrow");
  return page;
}

async function foreground(page: Page) {
  await page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); });
  await paint(page);
}

for (const width of [390, 1280]) {
  test(`returning to Today covers it until the answer and keeps the insertion point at ${width}`, async () => {
    const page = await open(width);
    const draft = page.locator("input");
    const state = () => draft.evaluateAll(nodes => {
      const field = nodes[0] as HTMLInputElement;
      return [field?.checkVisibility(), field === document.activeElement, field?.value];
    });
    const initial = await state();
    expect(initial).toEqual([true, true, "Read tomorrow"]);
    await foreground(page);
    const during = await state();
    await answer(page, 1, { code: "unavailable" });
    const after = await state();
    const covered = [undefined, false, undefined];
    expect({ during, after }).toEqual({ during: covered, after: covered });
    await answer(page, 2, "Cedar");
    expect(await state()).toEqual(initial);
    await page.close();
  }, 10000);
}

test("a second interruption offers manual retry", async () => {
  const page = await open(390);
  await foreground(page);
  await answer(page, 1, { code: "unavailable" });
  await answer(page, 2, { code: "unavailable" });
  await page.getByRole("button", { name: "Retry" }).waitFor();
  expect(await page.getByRole("status").allInnerTexts()).toEqual(["Checking your sign-in…", "Connecting again..."]);
  expect(await page.locator("input").count()).toBe(0);
  await answer(page, 3, "Cedar");
  expect(await page.locator("input").inputValue()).toBe("Read tomorrow");
  expect(await page.getByRole("button", { name: "Retry" }).count()).toBe(0);
  await page.close();
});

test("a new selection supersedes pending work", async () => {
  const page = await open(1280);
  await foreground(page);
  await page.evaluate("refresh()");
  await answer(page, 2, "Pine");
  await answer(page, 1, "Cedar");
  expect(await page.locator("h1").innerText()).toBe("Pine");
  expect(await page.locator("input").inputValue()).toBe("");
  await page.close();
});

test("completed transitions leave the current form immediately", async () => {
  for (const reply of [{ status: "signedOut" }, { status: "restricted" }, { code: "approval" }, { code: "session" }]) {
    const page = await open(390);
    await foreground(page);
    await answer(page, 1, reply);
    expect(await page.locator("input").count()).toBe(0);
    expect(await page.getByRole("textbox").count()).toBe(0);
    expect(await page.evaluate("answers.length")).toBe(2);
    await foreground(page);
    await answer(page, 2, "Cedar");
    expect(await page.locator("input").inputValue()).toBe("Read tomorrow");
    await page.close();
  }
}, 15000);

test("closing the view cancels scheduled work", async () => {
  const page = await open(390);
  await foreground(page);
  await answer(page, 1, { code: "unavailable" });
  await page.evaluate("gone('Cedar')");
  await page.getByText("Closed").waitFor();
  await page.waitForTimeout(650);
  expect(await page.evaluate("answers.length")).toBe(2);
  await page.close();
});

test("the first frame names the destination without offering controls", async () => {
  const page = await start(390);
  const frame = page.locator("[data-entry-frame]");
  await page.addStyleTag({ path: resolve(import.meta.dir, "../../apps/web/components/auth/entry-frame.css") });
  expect(await frame.locator("nav").count()).toBe(0);
  expect(await frame.getByRole("status").isVisible()).toBe(true);
  expect(await frame.locator('[data-slot="skeleton"]:visible').count()).toBe(3);
  expect(await frame.locator("h1").textContent()).toBe("Today");
  expect(await frame.locator("a, button, input, [tabindex]").count()).toBe(0);
  expect(await frame.innerText()).not.toContain("Cedar");
  await page.close();
});

test("one browser return starts one refresh", async () => {
  const page = await open(1280);
  await page.evaluate(`
    document.dispatchEvent(new Event('visibilitychange'));
    refresh(new Event('focus'));
    refresh(new Event('pageshow'));
  `);
  await paint(page);
  expect(await page.evaluate("answers.length")).toBe(2);
  await page.close();
});

test("Retry remains available until the workspace module can load", async () => {
  const page = await start(390, true);
  await answer(page, 0, "Cedar");
  const button = page.getByRole("button", { name: "Retry" });
  await button.waitFor();
  await foreground(page);
  await answer(page, 1, "Cedar");
  expect(await button.isVisible()).toBe(true);
  await page.evaluate("window.pauseImport = false");
  await button.click();
  await answer(page, 2, "Cedar");
  await page.locator("input").waitFor();
  await page.close();
}, 10000);

test("switching to a new account shows the notice before its workspace", async () => {
  const page = await open(390);
  await foreground(page);
  await answer(page, 1, "Maple");
  await page.getByRole("heading", { name: "Before you use AI" }).waitFor();
  expect(await page.locator("input").count()).toBe(0);
  await page.getByRole("button", { name: "Continue without AI" }).click();
  await page.getByRole("heading", { name: "Maple" }).waitFor();
  expect(await page.locator("input").inputValue()).toBe("");
  await page.close();
});

test("an idle visible page locks within a minute of revocation", async () => {
  const page = await start(390, false, true);
  await answer(page, 0, "Cedar");
  await page.locator("input").fill("Library");
  await page.clock.runFor(45000);
  await page.getByRole("link", { name: "Sign in in a new tab" }).waitFor();
  expect(await page.locator("input").count()).toBe(0);
  await foreground(page);
  await answer(page, 1, "Cedar");
  expect(await page.locator("input").inputValue()).toBe("Library");
  await page.close();
}, 10000);

for (const width of [390, 1280]) {
  test(`a stalled check shields the draft within a minute without ending the session at ${width}`, async () => {
    const page = await start(width, false, true);
    await answer(page, 0, "Cedar");
    await page.locator("input").fill("Read tomorrow");
    await foreground(page);
    // Returning to the tab must not extend the last successful verification.
    await page.clock.runFor(20000);
    await foreground(page);
    await page.clock.runFor(40001);
    await paint(page);
    expect(await page.locator("input").count()).toBe(0);
    expect(await page.getByText("Your session ended", { exact: false }).count()).toBe(0);
    await answer(page, 2, "Cedar");
    expect(await page.locator("input").inputValue()).toBe("Read tomorrow");
    await page.close();
  }, 15000);
}

// Run the two session timers independently of React's next paint.
async function timedPage() {
  const page = await start(390);
  await page.evaluate(`
    const schedule = window.setTimeout;
    const cancel = window.clearTimeout;
    const pending = new Map();
    let nextId = -1; // Keep these separate from browser timer IDs.
    window.setTimeout = (fn, delay, ...args) => {
      if (delay !== 30000 && delay !== 55000) return schedule(fn, delay, ...args);
      const id = nextId--;
      pending.set(id, { fn, delay });
      return id;
    };
    window.clearTimeout = id => {
      if (!pending.delete(id)) cancel(id);
    };
    window.due = (delay, timers = [...pending]) => {
      for (const [id, timer] of timers) {
        if (!pending.has(id) || timer.delay !== delay) continue;
        clearTimeout(id);
        timer.fn();
      }
    };
    window.deadline = () => { const timers = [...pending]; return () => due(55000, timers); };
    window.scheduled = () => [...pending.values()].map(timer => timer.delay).sort();
    window.check = owner => new Promise(resolve => {
      window.reply = id => resolve(id === owner);
    });
  `);
  await answer(page, 0, "Cedar");
  await page.locator("input").fill("Read tomorrow");
  expect(await page.evaluate("scheduled()")).toEqual([30000, 55000]);
  await page.evaluate("due(30000)");
  return page;
}

test("a successful check keeps the draft visible through the next paint", async () => {
  const page = await timedPage();
  // Let restore resume, then run the previous deadline before React runs effects.
  await page.evaluate("const expire = deadline(); reply('Cedar'); Promise.resolve().then(expire)");
  await paint(page);
  expect(await page.locator("input").isVisible()).toBe(true);
  expect(await page.locator("input").inputValue()).toBe("Read tomorrow");
  expect(await page.evaluate("scheduled()")).toEqual([30000, 55000]);
  await page.close();
});

for (const [label, id] of [["no session", null], ["another account", "Pine"]]) {
  test(`a check reporting ${label} closes the draft immediately`, async () => {
    const page = await timedPage();
    await page.evaluate(`reply(${JSON.stringify(id)})`);
    await paint(page);
    expect(await page.locator("input").count()).toBe(0);
    expect(await page.getByText("Your session ended", { exact: false }).isVisible()).toBe(true);
    await page.close();
  });
}

test("a late answer restores the draft only after the deadline has hidden it", async () => {
  const page = await timedPage();
  await page.evaluate("due(55000)");
  await paint(page);
  expect(await page.locator("input").count()).toBe(0);
  await page.evaluate("reply('Cedar')");
  await paint(page);
  expect(await page.locator("input").inputValue()).toBe("Read tomorrow");
  await page.close();
});

for (const elapsed of [55_000, 600_000]) {
  test(`an open check leaves the draft hidden at ${elapsed} ms`, async () => {
    const page = await start(390, false, true);
    await page.evaluate("window.check = () => new Promise(() => {})");
    await answer(page, 0, "Cedar");
    await page.locator("input").fill("Read tomorrow");
    await page.clock.runFor(30_000);
    expect(await page.locator("input").inputValue()).toBe("Read tomorrow");
    await page.clock.runFor(25_000);
    await page.clock.runFor(elapsed - 55_000);
    await paint(page);
    expect(await page.evaluate("window.answers.length")).toBe(1);
    expect(await page.locator("input").count()).toBe(0);
    expect(await page.getByText("Connecting again...").isVisible()).toBe(true);
    await page.close();
  }, 40000);
}

test("an earlier check answering last leaves the current deadline in place", async () => {
  const page = await timedPage();
  await foreground(page);
  await answer(page, 1, "Cedar");
  const expire = await page.evaluateHandle("deadline()");
  await page.evaluate("reply('Cedar')");
  await paint(page);
  await page.evaluate(fn => fn(), expire);
  await paint(page);
  expect(await page.locator("input").count()).toBe(0);
  await page.close();
});

test("unmount cancels the deadline and a pending reply leaves it cancelled", async () => {
  const page = await timedPage();
  await page.evaluate("root.unmount(); reply('Cedar')");
  await paint(page);
  expect(await page.evaluate("scheduled()")).toEqual([]);
  expect(await page.locator("input").count()).toBe(0);
  await page.close();
});

type Reply = { status: number; headers?: Record<string, string>; body?: string } | "offline" | "silence";
const person = (id: string): Reply => ({ status: 200, body: JSON.stringify({ user: { id, email: "" } }) });
const words = "Read tomorrow";
const field = (page: Page) => page.locator("input");
const focus = (page: Page) => page.evaluate(() => { window.dispatchEvent(new Event("focus")); });

/** Tabs of one browser. `say` is what the server answers from now on to "who is signed in". */
async function tabs(count: number, view = live, hasTouch = false) {
  const context = await browser.newContext({ viewport: { width: 390, height: 508 }, hasTouch });
  context.setDefaultTimeout(8000);
  let reply = person("Cedar");
  let held: Promise<void> | undefined;
  const only = new Map<Page, Reply>();
  let asked = 0;
  await context.route("**/*", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/auth/insforge/refresh") {
      asked++;
      await held;
      const answer = only.get(route.request().frame().page()) ?? reply;
      if (answer === "offline") return route.abort("internetdisconnected");
      return answer === "silence" ? undefined : route.fulfill(answer);
    }
    if (path === "/api/flow/coach") {
      const { owner } = route.request().postDataJSON();
      return route.fulfill({ json: { owner, version: VERSION, allowed: true } });
    }
    return path === "/" ? route.fulfill({ contentType: "text/html", body: "<!doctype html><body></body>" }) : route.abort();
  });
  const pages: Page[] = [];
  for (let n = 0; n < count; n++) {
    const page = await context.newPage();
    await page.clock.install();
    await load(page, view);
    await field(page).fill(words + n);
    pages.push(page);
  }
  return { context, pages, asked: () => asked, only, say(next: Reply) { reply = next; },
    /** The server answers nobody until the returned function is called. */
    hold() {
      const { promise, resolve } = Promise.withResolvers<void>();
      held = promise;
      return resolve;
    },
  };
}

async function load(page: Page, view = live) {
  await page.goto("http://127.0.0.1/");
  await page.evaluate(`
      window.rows = true;
      window.gate = "approved";
      window.deadlines = 0;
      const schedule = window.setTimeout;
      window.setTimeout = (fn, delay, ...args) => {
        if (delay === 55000) deadlines++;
        return schedule(fn, delay, ...args);
      };
      const repeat = window.setInterval;
      window.setInterval = (fn, delay, ...args) => repeat(() => {
        if (delay === 1000) window.ticked = Date.now();
        fn(...args);
      }, delay);
      // The browser's own limit for a request does not follow the clock of the test.
      AbortSignal.timeout = (delay) => {
        const limit = new AbortController();
        window.setTimeout(() => limit.abort(new DOMException("Too late", "TimeoutError")), delay);
        return limit.signal;
      };
    `);
  await page.addStyleTag({ path: resolve(import.meta.dir, "../../apps/web/components/flow/cover.css") });
  await page.addScriptTag({ content: view, type: "module" });
}

async function helpInReach(page: Page) {
  const text = (await page.locator("body").innerText()).replace(/\s+/g, " ");
  expect(text).toContain("In Israel, call 101 for an emergency or 1201 for emotional support.");
  expect(text).toContain("If you are in danger or thinking of hurting yourself, contact your local emergency number now. Reach out to someone you trust.");
  for (const number of ["101", "1201"]) {
    // The sheets show the numbers once more above themselves. The full lines stand there exactly once.
    expect(await page.locator(`[data-help-now] a[href="tel:${number}"]:visible`).count()).toBeLessThanOrEqual(1);
    const link = page.locator(`a[href="tel:${number}"]:visible:not([data-help-now] a)`);
    expect(await link.count()).toBe(1);
    // Measured in the page. A background tab draws too rarely for Playwright's own trial tap.
    const [size, onTop] = await link.evaluate((node) => {
      node.scrollIntoView({ block: "center" });
      const box = node.getBoundingClientRect();
      const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      return [Math.min(box.width, box.height), top === node] as const;
    });
    expect(size).toBeGreaterThanOrEqual(44);
    expect(onTop).toBe(true);
  }
}

async function away(page: Page, text: string) {
  await field(page).waitFor({ state: "detached" });
  expect(await page.locator("body").innerText()).not.toContain("Cedar");
  expect(await page.locator("body").innerText()).not.toContain(text);
  await helpInReach(page);
}

/**
 * The page asks again by itself, at the latest 20 seconds after the last failure. That failure can still be on its way
 * here, so the clock goes in steps and lets every answer arrive.
 */
async function asksAgain(page: Page) {
  for (let second = 0; second <= 40 && !(await field(page).count()); second += 2) {
    await page.clock.runFor(2_000);
    await page.waitForTimeout(50);
  }
  await field(page).waitFor();
}

const clear: [string, Reply][] = [
  ["401 without a person", { status: 401, body: '{"user":null}' }],
  ["403 with the word that the session ended", { status: 403, headers: { "x-tempo-session-ended": "1" }, body: "Forbidden" }],
  ["200 with another person", person("Pine")],
];
for (const [label, reply] of clear) {
  test(`${label} closes both tabs at once and keeps the words`, async () => {
    const { context, pages, say, asked } = await tabs(2);
    const [first, second] = pages as [Page, Page];
    // The data of whoever comes next does not arrive. Nobody waits for it.
    await first.evaluate("window.rows = false");
    say(reply);
    const before = asked();
    await focus(first);
    await away(first, words);
    // Nothing happens in the second tab, and it asks nothing itself.
    await away(second, words);
    expect(asked()).toBe(before + 1);
    expect(await second.getByText("Your session ended", { exact: false }).isVisible()).toBe(true);
    say(person("Cedar"));
    await first.evaluate("window.rows = true");
    for (const [n, page] of pages.entries()) {
      // Coming back to the tab checks again, as the button does.
      await focus(page);
      await field(page).waitFor();
      expect(await field(page).inputValue()).toBe(words + n);
    }
    await context.close();
  }, 40000);
}

test("the 30-second check closes the other tab too, even when that one is offline", async () => {
  const { context, pages, say, only } = await tabs(2);
  const [first, second] = pages as [Page, Page];
  only.set(second, "offline");
  say({ status: 401, body: '{"user":null}' });
  await first.clock.runFor(30_001);
  await away(first, words);
  await away(second, words);
  expect(await second.getByText("Your session ended", { exact: false }).isVisible()).toBe(true);
  await context.close();
}, 40000);

test("a change of person never shows the words of the one before", async () => {
  const { context, pages, say } = await tabs(2);
  const [first, second] = pages as [Page, Page];
  say(person("Pine"));
  await focus(first);
  await first.getByRole("heading", { name: "Pine" }).waitFor();
  expect(await field(first).inputValue()).toBe("");
  await away(second, words);
  await focus(second);
  await second.getByRole("heading", { name: "Pine" }).waitFor();
  expect(await field(second).inputValue()).toBe("");
  // The second tab has told that Cedar is out. That does not touch Pine in the first one.
  await first.waitForTimeout(200);
  expect(await field(first).isVisible()).toBe(true);
  await context.close();
}, 40000);

const unclear: [string, Reply][] = [
  ["401 from a gateway", { status: 401, body: "<p>Unauthorized</p>" }],
  ["403 without a clear word", { status: 403, body: "Forbidden" }],
  ["404", { status: 404, body: "Not found" }],
  ["500", { status: 500, body: "" }],
  ["503", { status: 503, body: '{"user":null}' }],
  ["a timeout", "silence"],
  ["being offline", "offline"],
  ["200 without a person", { status: 200, body: '{"user":null}' }],
  ["200 that cannot be read", { status: 200, body: "<p>Hello" }],
];
for (const [label, reply] of unclear) {
  test(`${label} leaves the words up for 55 seconds, then hides them with help in reach`, async () => {
    const { context, pages, say } = await tabs(2);
    const [page, second] = pages as [Page, Page];
    say(reply);
    const asked = page.waitForRequest("**/api/auth/insforge/refresh");
    await focus(page);
    await asked;
    await page.clock.runFor(45_000);
    await paint(page);
    expect(await field(page).inputValue()).toBe(words + 0);
    await page.clock.runFor(10_001);
    await away(page, words);
    expect(await page.getByText("Your session ended", { exact: false }).count()).toBe(0);
    // The clock runs in both tabs. No answer is not told as an ended session.
    expect(await second.getByText("Your session ended", { exact: false }).count()).toBe(0);
    say(person("Cedar"));
    // The page asks again by itself.
    await asksAgain(page);
    expect(await field(page).inputValue()).toBe(words + 0);
    await context.close();
  }, 40000);
}

test("data that comes 45 seconds after the answer does not start the 55 seconds again", async () => {
  const { context, pages, say } = await tabs(1);
  const page = pages[0]!;
  await page.evaluate("window.rows = false; window.late = undefined");
  await focus(page);
  await page.waitForFunction("window.late");
  await page.clock.runFor(45_000);
  say("offline");
  await page.evaluate("late()");
  await page.clock.runFor(7_000);
  expect(await field(page).inputValue()).toBe(words + 0);
  await page.clock.runFor(4_000);
  await away(page, words);
  await context.close();
}, 40000);

test("the same person starts the 55 seconds anew", async () => {
  const { context, pages } = await tabs(1);
  const page = pages[0]!;
  await page.clock.runFor(30_001);
  await page.waitForFunction("deadlines === 2");
  // 58 seconds after opening, and only 28 after the last answer.
  await page.clock.runFor(28_000);
  await paint(page);
  // Look now. A later check would bring the words back.
  expect(await field(page).isVisible()).toBe(true);
  expect(await field(page).inputValue()).toBe(words + 0);
  await context.close();
}, 40000);

test("a reload without a connection keeps help in reach, and the page opens when it is back", async () => {
  const { context, pages, say } = await tabs(1);
  const page = pages[0]!;
  say("offline");
  await load(page);
  await page.getByText("Connecting again...").waitFor();
  await page.locator("[data-entry-frame]").waitFor();
  await away(page, words);
  say(person("Cedar"));
  await page.clock.fastForward(20_001);
  await field(page).waitFor();
  expect(await page.locator('a[href="tel:101"]').count()).toBe(0);
  await context.close();
}, 40000);

test("a sign-out in another tab leaves help in reach", async () => {
  const { context, pages } = await tabs(2);
  const [first, second] = pages as [Page, Page];
  await second.evaluate(() => new BroadcastChannel("tempo:flow:sign-out").postMessage("Cedar"));
  await first.getByRole("heading", { name: "Check your sign-in" }).waitFor();
  await away(first, words);
  await context.close();
}, 40000);

test("a tab that woke up without its page never says that the session of the new person ended", async () => {
  const { context, pages, say } = await tabs(2);
  const [first, second] = pages as [Page, Page];
  await first.goto("http://127.0.0.1/");
  await first.evaluate(() => sessionStorage.setItem("tempo:flow:tab:v1", JSON.stringify({ owner: "Cedar" })));
  say(person("Pine"));
  await first.evaluate("window.rows = false");
  await first.addScriptTag({ content: live, type: "module" });
  // The other tab hears that Cedar is out, so the answer has arrived here.
  await away(second, words);
  await paint(first);
  expect(await first.locator("[data-entry-frame]").isVisible()).toBe(true);
  expect(await first.getByText("Your session ended", { exact: false }).count()).toBe(0);
  await context.close();
}, 40000);

const closings: [string, (page: Page, say: (next: Reply) => void) => Promise<unknown>][] = [
  ["loading", async (page, say) => {
    say("offline");
    await focus(page);
    await page.getByText("Connecting again...").waitFor();
    expect(await field(page).inputValue()).toBe(words + 0);
    await page.clock.runFor(55_001);
    await page.getByTestId("approval-loading").waitFor();
  }],
  ["signed out", async (page, say) => {
    say({ status: 401, body: '{"user":null}' });
    await focus(page);
  }],
  ["waiting", async (page) => {
    await page.evaluate('window.gate = "pending"; dispatchEvent(new Event("gate"))');
    await page.getByTestId("approval-waiting").waitFor();
  }],
];
for (const [label, shut] of closings) {
  test(`an older screen that closes into ${label} keeps help in reach`, async () => {
    const { context, pages, say } = await tabs(1, older);
    const page = pages[0]!;
    // The numbers beside the field do not count: they go with it.
    expect(await page.locator('a[href^="tel:"]:not([data-writing-contacts] *)').count()).toBe(0);
    await shut(page, say);
    await away(page, words);
    await context.close();
  }, 40000);
}

/** Somebody leaves and comes back. What a person could see is read in the very turn in which they come back. */
const returns: [string, (page: Page) => Promise<unknown>][] = [
  ["showing the tab again", (page) => page.evaluate(() => {
    let hidden = true;
    Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
    document.dispatchEvent(new Event("visibilitychange"));
    hidden = false;
    document.dispatchEvent(new Event("visibilitychange"));
    return [document.querySelectorAll("input").length, document.body.innerText];
  })],
  ["the browser's own store of pages", (page) => page.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    return [document.querySelectorAll("input").length, document.body.innerText];
  })],
  // No event at all. The clock has jumped, by less than the 30 and the 55 seconds of the other two timers.
  ["a resume of the browser", (page) => page.evaluate(() => {
    document.dispatchEvent(new Event("resume"));
    return [document.querySelectorAll("input").length, document.body.innerText];
  })],
  ["a sleep that only the clock shows", async (page) => {
    await page.clock.fastForward(20_000);
    return [await field(page).count(), await page.locator("body").innerText()];
  }],
];

async function covered(page: Page) {
  expect(await field(page).count()).toBe(0);
  const text = await page.locator("body").innerText();
  expect(text).toContain("Checking your sign-in…");
  expect(text).not.toContain("Cedar");
  expect(text).not.toContain("Your session ended");
  const tree = await page.locator("body").ariaSnapshot();
  expect(tree).not.toContain("Cedar");
  expect(tree).not.toContain("textbox");
  await helpInReach(page);
}

for (const [label, back] of returns) {
  test(`coming back by ${label} covers the page at once, until the same person is confirmed`, async () => {
    const { context, pages, hold } = await tabs(1);
    const page = pages[0]!;
    await field(page).focus();
    await page.evaluate("window.rows = false");
    const answer = hold();
    const [fields, text] = await back(page) as [number, string];
    expect(fields).toBe(0);
    expect(text).toContain("Checking your sign-in…");
    expect(text).not.toContain("Cedar");
    await covered(page);
    answer();
    // Who it is, is enough. The page does not wait for its data.
    await field(page).waitFor();
    expect(await field(page).inputValue()).toBe(words + 0);
    expect(await field(page).evaluate((node) => node === document.activeElement)).toBe(true);
    expect(await page.getByText("Checking your sign-in…").count()).toBe(0);
    await context.close();
  }, 40000);
}

/** The timers stand still right after a tick, and then the clock jumps. */
async function jump(page: Page, by: number, tick: boolean) {
  await page.clock.pauseAt(Date.now() + 2_000);
  for (let n = 0; n < 12 && await page.evaluate("Date.now() - ticked") as number > 100; n++) await page.clock.runFor(100);
  expect(await field(page).count()).toBe(1);
  if (tick) await page.clock.fastForward(by);
  else await page.clock.setSystemTime(await page.evaluate("Date.now()") as number + by);
}
/** Two real paints, while the clock of the test stands still. */
const drawn = (page: Page) => page.screenshot();

for (const seconds of [2, 4, 8, 20]) {
  test(`${seconds} missed seconds ${seconds < 3 ? "are no sleep" : "are a sleep"}`, async () => {
    const { context, pages, hold, asked } = await tabs(1);
    const page = pages[0]!;
    const before = asked();
    const answer = hold();
    await jump(page, seconds * 1000, true);
    await drawn(page);
    const tree = await page.locator("body").ariaSnapshot();
    if (seconds < 3) {
      expect(tree).toContain(words);
      expect(asked()).toBe(before);
    } else {
      await covered(page);
      expect(tree).not.toContain(words);
      expect(asked()).toBe(before + 1);
      answer();
      await field(page).waitFor();
    }
    expect(await field(page).inputValue()).toBe(words + 0);
    await context.close();
  }, 40000);
}

/** The first thing somebody does after a sleep, before any tick has noticed it. */
const firsts: [string, (page: Page) => Promise<unknown>][] = [
  ["key", (page) => page.keyboard.press("x")],
  ["mouse click", (page) => page.evaluate("leaveAt").then((at) => page.mouse.click(...(at as [number, number])))],
  ["text without a key", (page) => page.keyboard.insertText("x")],
  ...["paste", "drop"].map((type): [string, (page: Page) => Promise<unknown>] => [type, (page) =>
    page.evaluate((name) => {
      const node = document.querySelector("input")!;
      const taken = node.dispatchEvent(new Event(name, { bubbles: true, cancelable: true }));
      if (taken || node.dataset.got) node.value += "x";
    }, type)]),
];
for (const [label, act] of firsts) {
  test(`the first ${label} after a short sleep is not taken`, async () => {
    const { context, pages, hold } = await tabs(1);
    const page = pages[0]!;
    await field(page).focus();
    await field(page).evaluate((node: HTMLInputElement) => {
      for (const type of ["keydown", "beforeinput", "paste", "drop"])
        node.addEventListener(type, () => { node.dataset.got = type; });
    });
    const answer = hold();
    await page.getByRole("button", { name: "Leave" }).evaluate((node) => {
      const box = node.getBoundingClientRect();
      Object.assign(window, { leaveAt: [box.x + box.width / 2, box.y + box.height / 2] });
    });
    await jump(page, 4_000, false);
    await act(page);
    await covered(page);
    answer();
    await field(page).waitFor();
    expect(await field(page).inputValue()).toBe(words + 0);
    expect(await field(page).getAttribute("data-got")).toBeNull();
    // The next one works as always.
    await page.keyboard.press("y");
    expect(await field(page).inputValue()).toBe(words + 0 + "y");
    await context.close();
  }, 40000);
}

const seenBack = returns[0]![1];
// The sheet shows each number twice: once more above itself, and in the full lines.
const inLines = ":not([data-help-now] a)";
for (const [href, at, where] of [
  ["/", "", ""], ["tel:101", inLines, ""], ["tel:1201", inLines, ""],
  ["tel:101", ":is([data-help-now] a)", " above the sheet"], ["tel:1201", ":is([data-help-now] a)", " above the sheet"],
] as const) {
  test(`the touch that puts the cover up does not reach ${href}${where} on it, and the next one does`, async () => {
    const { context, pages, hold } = await tabs(1, live, true);
    const page = pages[0]!;
    let answer = hold();
    await seenBack(page);
    const link = page.locator(`a[href="${href}"]${at}`);
    const box = (await link.boundingBox())!;
    const spot = [box.x + box.width / 2, box.y + box.height / 2] as const;
    answer();
    await field(page).waitFor();
    await page.evaluate(() => {
      const heard: string[] = [];
      Object.assign(window, { heard });
      document.addEventListener("click", (event) => {
        const to = (event.target as Element).closest("a")?.getAttribute("href");
        if (!to) return;
        event.preventDefault();
        heard.push(to);
      });
      const under = document.createElement("button");
      under.style.cssText = "position:fixed;inset:0;z-index:9";
      for (const type of ["pointerdown", "pointerup", "touchstart", "touchend", "mousedown", "mouseup", "click"])
        under.addEventListener(type, () => heard.push("page " + type));
      document.querySelector("main")!.append(under);
    });
    answer = hold();
    await jump(page, 4_000, false);
    await page.touchscreen.tap(...spot);
    await page.waitForTimeout(400);
    expect(await page.evaluate("heard")).toEqual([]);
    expect(await field(page).count()).toBe(0);
    expect(await link.evaluate((node, [x, y]) => node.contains(document.elementFromPoint(x, y)), spot)).toBe(true);
    await page.touchscreen.tap(...spot);
    await page.waitForFunction("heard.length");
    // The device sleeps again while the cover is up. Its links work at the first touch.
    await page.clock.setSystemTime(await page.evaluate("Date.now()") as number + 4_000);
    await page.touchscreen.tap(...spot);
    await page.waitForFunction("heard.length > 1");
    expect(await page.evaluate("heard")).toEqual([href, href]);
    answer();
    await context.close();
  }, 40000);
}

for (const next of ["a key a second later", "the next touch"])
test(`a touch without a click takes nothing from ${next}`, async () => {
  const { context, pages, hold } = await tabs(1);
  const page = pages[0]!;
  const answer = hold();
  await page.mouse.move(200, 300);
  await jump(page, 4_000, false);
  // This button makes no click.
  await page.mouse.down({ button: "right" });
  await page.evaluate(() => document.addEventListener("click", (event) => {
    event.preventDefault();
    Object.assign(window, { called: true });
  }));
  const number = page.locator(`a[href="tel:101"]${inLines}`);
  if (next === "the next touch") {
    await page.mouse.up({ button: "right" });
    await number.click();
  } else {
    await page.clock.runFor(1_001);
    await number.press("Enter");
  }
  expect(await page.evaluate("window.called")).toBe(true);
  answer();
  await context.close();
}, 40000);

/** A number on the cover, a finger on the glass and what the page hears of it. The cover is not up yet. */
async function asleep(target: string, height = 844) {
  const { context, pages, hold } = await tabs(1, live, true);
  const page = pages[0]!;
  // High enough that Retry does not move the numbers.
  await page.setViewportSize({ width: 390, height });
  let answer = hold();
  await seenBack(page);
  const number = page.locator(`a[href="${target}"]${inLines}`);
  const middle = async (of: typeof number) => {
    const box = (await of.boundingBox())!;
    return [box.x + box.width / 2, box.y + box.height / 2] as const;
  };
  const spot = await middle(number);
  answer();
  await field(page).waitFor();
  await page.evaluate(() => {
    const heard: string[] = [];
    Object.assign(window, { heard });
    document.addEventListener("click", (event) => {
      const to = (event.target as Element).closest("a, button");
      if (!to) return;
      if (to.tagName === "A") event.preventDefault();
      heard.push(to.getAttribute("href") ?? to.textContent!);
    });
  });
  answer = hold();
  const touch = await context.newCDPSession(page);
  const send = (type: "touchStart" | "touchEnd" | "touchCancel", ...at: (readonly [number, number])[]) =>
    touch.send("Input.dispatchTouchEvent", { type, touchPoints: at.map(([x, y], id) => ({ x, y, id })) });
  return {
    context, page, number, middle, spot, answer: () => answer(), send, target,
    down: () => send("touchStart", spot),
    /** Also long enough for a click that comes late. */
    up: async () => { await send("touchEnd"); await page.waitForTimeout(300); },
    wait: (ms: number) => page.clock.runFor(ms),
    sleep: async (ms: number) => page.clock.setSystemTime(await page.evaluate("Date.now()") as number + ms),
    heard: () => page.evaluate("heard") as Promise<string[]>,
    async retry() {
      await page.clock.runFor(1_650);
      const button = page.getByRole("button", { name: "Retry" });
      await button.waitFor();
      expect(await number.evaluate((node, [x, y]) => node.contains(document.elementFromPoint(x, y)), spot)).toBe(true);
      return button;
    },
  };
}
type Asleep = Awaited<ReturnType<typeof asleep>>;

/** A touch that begins and is never heard of again. */
const unended = (page: Page) => page.evaluate(() => {
  document.querySelector("main")!.dispatchEvent(
    new PointerEvent("pointerdown", { bubbles: true, cancelable: true, pointerId: 77, pointerType: "touch", isPrimary: true }));
});

/** What happens from the waking touch on, and every click that may be heard of it. */
const held: [string, (on: Asleep) => Promise<unknown>, ((target: string) => string[])?][] = [
  ["a held finger", async ({ down, wait, up }) => { await down(); await wait(1_250); await up(); }],
  ["a mouse next to the held finger", async ({ page, down, wait, up, spot, heard, target }) => {
    await down();
    await wait(1_250);
    await page.mouse.click(240, 830);
    expect(await heard()).toEqual([]);
    // Its own press began on the cover.
    await page.mouse.click(...spot);
    expect(await heard()).toEqual([target]);
    await up();
  }, (target) => [target]],
  ["Enter on Retry under a held finger", async ({ down, retry, up, page }) => {
    await down();
    await (await retry()).press("Enter");
    await page.waitForTimeout(160);
    await up();
  }, () => ["Retry"]],
  ["Space on Retry under a held finger", async ({ down, retry, up }) => {
    await down();
    await (await retry()).press("Space");
    await up();
  }, () => ["Retry"]],
  ["a mouse on Retry next to the held finger", async ({ page, down, retry, middle, up, heard }) => {
    await down();
    await page.mouse.click(...await middle(await retry()));
    expect(await heard()).toEqual(["Retry"]);
    await up();
  }, () => ["Retry"]],
  ["Enter 150 ms after a right click", async ({ page, number, wait, spot }) => {
    await page.mouse.click(...spot, { button: "right" });
    await wait(150);
    await number.press("Enter");
  }, (target) => [target]],
  ["Enter on the number under a held finger", async ({ number, down, wait, up, heard, target }) => {
    await down();
    await number.press("Enter");
    expect(await heard()).toEqual([target]);
    await wait(1_250);
    await up();
  }, (target) => [target]],
  ["a click with detail 0 under a held finger", async ({ number, down, wait, up, heard, target }) => {
    await down();
    await number.evaluate((node: HTMLElement) => node.click());
    expect(await heard()).toEqual([target]);
    await wait(1_250);
    await up();
  }, (target) => [target]],
  ["a long sleep and another one under the held finger", async ({ down, wait, sleep, up }) => {
    await sleep(8 * 3_600_000);
    await down();
    await wait(1_250);
    await sleep(3_600_000);
    await up();
  }],
  ["a touch that the browser takes back, and Enter right after it", async ({ page, number, down, send, heard, spot, target }) => {
    await down();
    await send("touchCancel");
    await page.waitForTimeout(300);
    expect(await heard()).toEqual([]);
    await number.press("Enter");
    expect(await heard()).toEqual([target]);
    // The touch is over for another kind of pointer too.
    await page.mouse.click(...spot);
  }, (target) => [target, target]],
  ["a touch of which nobody hears the end", ({ page }) => unended(page)],
];
for (const target of ["tel:101", "tel:1201"])
for (const [label, act, expected = () => []] of held) {
  test(`${label} leaves ${target} alone, and the first new press works`, async () => {
    const on = await asleep(target);
    // The finger comes down on something in the page, which is gone when the finger goes up.
    await on.page.evaluate(() => {
      const under = document.createElement("div");
      under.style.cssText = "position:fixed;inset:0;z-index:9";
      document.querySelector("main")!.append(under);
    });
    await jump(on.page, 4_000, false);
    await act(on);
    expect(await on.heard()).toEqual(expected(target));
    expect(await field(on.page).count()).toBe(0);
    await on.page.touchscreen.tap(...await on.middle(on.number));
    await on.page.waitForTimeout(300);
    expect(await on.heard()).toEqual([...expected(target), target]);
    on.answer();
    await on.context.close();
  }, 40000);
}

for (const [label, wakes] of [
  ["a touch without an end", unended],
  ["a right click", (page: Page) => page.mouse.click(200, 300, { button: "right" })],
] as const) {
  test(`after ${label} the first new press of a mouse works on 101, 1201 and Retry`, async () => {
    const on = await asleep("tel:101");
    await jump(on.page, 4_000, false);
    await wakes(on.page);
    await covered(on.page);
    const button = await on.retry();
    await on.page.mouse.click(...on.spot);
    await on.page.mouse.click(...await on.middle(on.page.locator(`a[href="tel:1201"]${inLines}`)));
    await on.page.mouse.click(...await on.middle(button));
    expect(await on.heard()).toEqual(["tel:101", "tel:1201", "Retry"]);
    on.answer();
    await on.context.close();
  }, 40000);
}

test("the first new press also counts in a browser whose clicks name no pointer", async () => {
  const on = await asleep("tel:101");
  await on.page.evaluate(() => {
    const { get } = Object.getOwnPropertyDescriptor(PointerEvent.prototype, "pointerId")!;
    Object.defineProperty(PointerEvent.prototype, "pointerId", {
      get() { return this.type === "click" ? undefined : get!.call(this); },
    });
  });
  await on.down();
  await jump(on.page, 4_000, true);
  await drawn(on.page);
  await covered(on.page);
  await on.up();
  expect(await on.heard()).toEqual([]);
  await on.page.touchscreen.tap(...await on.middle(on.number));
  await on.page.waitForFunction("heard.length");
  expect(await on.heard()).toEqual(["tel:101"]);
  on.answer();
  await on.context.close();
}, 40000);

for (const target of ["/", "tel:101", "tel:1201"]) {
  test(`a touch on a blank part of the page, held for 1,250 ms, does not reach ${target} that comes under it`, async () => {
    const on = await asleep(target, 508);
    await on.page.evaluate(() => {
      const blank = document.createElement("div");
      blank.id = "blank";
      blank.style.cssText = "position:fixed;inset:0;z-index:9";
      document.querySelector("main")!.append(blank);
    });
    expect(await on.page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id, on.spot)).toBe("blank");
    await jump(on.page, 4_000, false);
    await on.down();
    await on.page.clock.resume();
    await on.page.waitForTimeout(1_250);
    expect(await on.number.evaluate((node, [x, y]) => node.contains(document.elementFromPoint(x, y)), on.spot)).toBe(true);
    await on.up();
    expect(await on.heard()).toEqual([]);
    await on.page.touchscreen.tap(...on.spot);
    await on.page.waitForFunction("heard.length");
    expect(await on.heard()).toEqual([target]);
    on.answer();
    await on.context.close();
  }, 40000);
}

test("without a cover a click, a drag, a double click, a label and a long press are as on a page without Tempo", async () => {
  const on = await asleep("tel:101");
  const plain = await on.context.newPage();
  await plain.goto("http://127.0.0.1/");
  const does = async (page: Page) => {
    await page.evaluate(() => {
      const box = document.createElement("div");
      box.id = "box";
      box.style.cssText = "position:fixed;inset:0;z-index:9";
      box.innerHTML = ["one", "two"].map((id, n) =>
        `<button id="${id}" style="position:absolute;left:20px;top:${n * 200 + 20}px;width:150px;height:100px">x</button>`).join("") +
        '<label id="label" style="position:absolute;left:20px;top:420px">Read<input id="tick" type="checkbox"></label>';
      document.body.append(box);
      const told: unknown[] = [];
      Object.assign(window, { told });
      for (const type of ["click", "dblclick", "contextmenu"])
        document.addEventListener(type, (event) =>
          told.push([type, (event.target as Element).id, (event as MouseEvent).detail, event.defaultPrevented]));
    });
    await page.mouse.click(60, 60);
    await page.mouse.move(60, 60);
    await page.mouse.down();
    await page.mouse.move(60, 260, { steps: 4 });
    await page.mouse.up();
    await page.mouse.dblclick(60, 260);
    await page.mouse.click(30, 430);
    const touch = await on.context.newCDPSession(page);
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 60, y: 60 }] });
    await page.waitForTimeout(1_250);
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(300);
    return { told: await page.evaluate("told"), ticked: await page.locator("#tick").isChecked() };
  };
  const expected = await does(plain);
  expect(expected.told).toContainEqual(["click", "one", 1, false]);
  expect(expected.told).toContainEqual(["click", "box", 1, false]);
  expect(expected.told).toContainEqual(["dblclick", "two", 2, false]);
  expect(expected.ticked).toBe(true);
  await on.page.bringToFront();
  expect(await does(on.page)).toEqual(expected);
  on.answer();
  await on.context.close();
}, 40000);

test("a finger from before the sleep does nothing on the cover that the clock puts up", async () => {
  const on = await asleep("tel:101");
  await on.down();
  await jump(on.page, 4_000, true);
  await drawn(on.page);
  await covered(on.page);
  await on.up();
  expect(await on.heard()).toEqual([]);
  await on.page.touchscreen.tap(...await on.middle(on.number));
  await on.page.waitForFunction("heard.length");
  expect(await on.heard()).toEqual(["tel:101"]);
  on.answer();
  await on.context.close();
}, 40000);

for (const [label, press] of [
  ["the waking finger", (on: Asleep, at: readonly [number, number]) => on.send("touchStart", at)],
  ["a finger that came down on the cover", async (on: Asleep, at: readonly [number, number]) => {
    await on.page.keyboard.press("x");
    await on.send("touchStart", at);
  }],
] as const)
for (const other of ["", ", also after a click of the mouse elsewhere"]) {
  test(`${label} does not choose Leave when the page comes back under it${other}`, async () => {
    const on = await asleep("tel:101");
    const leave = on.page.getByRole("button", { name: "Leave" });
    const at = await on.middle(leave);
    await jump(on.page, 4_000, false);
    await press(on, at);
    await covered(on.page);
    on.answer();
    await leave.waitFor();
    await on.wait(1_250);
    expect(await leave.evaluate((node, [x, y]) => node.contains(document.elementFromPoint(x, y)), at)).toBe(true);
    if (other) await on.page.mouse.click(240, 830);
    await on.up();
    expect(await on.heard()).toEqual([]);
    expect(await field(on.page).inputValue()).toBe(words + 0);
    // The next one counts.
    await on.page.touchscreen.tap(...at);
    await on.page.waitForFunction("heard.length");
    expect(await on.heard()).toEqual(["Leave"]);
    await on.context.close();
  }, 40000);
}

for (const [label, before, wakes] of [
  ["letting go of Space", (page: Page) => page.keyboard.down("Space"), (page: Page) => page.keyboard.up("Space")],
  ["a click with detail 0", async () => {}, (page: Page) =>
    page.getByRole("button", { name: "Leave" }).evaluate((node: HTMLElement) => node.click())],
] as const) {
  test(`${label} on Leave after a sleep only puts the cover up`, async () => {
    const on = await asleep("tel:101");
    await on.page.getByRole("button", { name: "Leave" }).focus();
    await before(on.page);
    await jump(on.page, 4_000, false);
    await wakes(on.page);
    await covered(on.page);
    expect(await on.heard()).toEqual([]);
    on.answer();
    await field(on.page).waitFor();
    expect(await field(on.page).inputValue()).toBe(words + 0);
    await on.context.close();
  }, 40000);
}

/** The browser refuses to say when this person left, for so many looks or until it is told to answer. `seen` counts the old words. */
const blind = (page: Page, looks: number) => page.evaluate((looks) => {
  Object.assign(window, { looks, seen: 0 });
  const read = Storage.prototype.getItem;
  Storage.prototype.getItem = function (key) {
    const left = Reflect.get(window, "looks") as number;
    if (key === "tempo:flow:sign-out:Cedar" && left > 0) {
      Object.assign(window, { looks: left - 1 });
      throw new Error("Not now");
    }
    return read.call(this, key);
  };
  new MutationObserver(() => {
    if (document.querySelector("input")?.value) Object.assign(window, { seen: Reflect.get(window, "seen") + 1 });
  }).observe(document, { subtree: true, childList: true });
}, looks);

for (const left of [true, false])
// Until the data is there, the closed screen stays anyway.
for (const [ended, late] of [[false, true], [false, false], [true, false]] as const) {
  const before = ended ? "the closed screen" : "the cover";
  test(`a mark that cannot be read keeps ${before} over the words, ${late ? "with the data still on its way" : "also when the data is there"}, until it ${left ? "says that the person left" : "says that nobody left"}`, async () => {
    const { context, pages, hold, say } = await tabs(1);
    const page = pages[0]!;
    if (ended) {
      say({ status: 401, body: '{"user":null}' });
      await focus(page);
      await away(page, words);
      say(person("Cedar"));
    }
    const answer = hold();
    if (ended) await focus(page);
    else await seenBack(page);
    if (left) await page.evaluate(() => localStorage.setItem("tempo:flow:sign-out:Cedar", "1"));
    await page.evaluate((rows) => { Object.assign(window, { rows, late: undefined }); }, !late);
    await blind(page, Infinity);
    answer();
    await page.waitForFunction("window.late");
    await page.clock.runFor(5_000);
    await paint(page);
    await away(page, words);
    expect(await page.evaluate("seen")).toBe(0);
    if (!late) {
      await covered(page);
      await page.getByRole("button", { name: "Retry" }).waitFor();
    }
    await page.evaluate("looks = 0");
    await page.clock.runFor(2_100);
    if (left) {
      // Nothing of before comes back. Whoever is signed in now gets a new page.
      if (late) await helpInReach(page);
      else {
        await field(page).waitFor();
        expect(await field(page).inputValue()).toBe("");
      }
      expect(await page.evaluate("seen")).toBe(0);
    } else {
      await field(page).waitFor();
      expect(await field(page).inputValue()).toBe(words + 0);
    }
    await context.close();
  }, 40000);
}

for (const [looks, until] of [[2, "two looks"], [Infinity, "every look"]] as const)
for (const rows of ["slow", "fail"]) {
  test(`with rows that ${rows === "slow" ? "are slow" : "fail"} and ${until} at the mark failing, the words of somebody who left stay covered`, async () => {
    const { context, pages, hold } = await tabs(1);
    const page = pages[0]!;
    const answer = hold();
    await seenBack(page);
    await page.evaluate((rows) => {
      Object.assign(window, { rows: rows === "fail" && rows, late: undefined });
      localStorage.setItem("tempo:flow:sign-out:Cedar", "1");
    }, rows);
    await blind(page, looks);
    answer();
    await page.waitForFunction("window.late");
    for (const ms of [200, 2_200]) {
      await page.clock.runFor(ms);
      await paint(page);
      await away(page, words);
      expect(await page.evaluate("seen")).toBe(0);
    }
    await context.close();
  }, 40000);
}

test("an answer older than 55 seconds does not open the page when the mark can be read again", async () => {
  const { context, pages, hold, say } = await tabs(1);
  const page = pages[0]!;
  const answer = hold();
  await seenBack(page);
  await blind(page, Infinity);
  answer();
  await page.getByRole("button", { name: "Retry" }).waitFor();
  say("offline");
  await page.clock.runFor(56_000);
  await page.evaluate("looks = 0");
  await page.clock.runFor(3_000);
  await covered(page);
  say(person("Cedar"));
  await asksAgain(page);
  expect(await field(page).inputValue()).toBe(words + 0);
  await context.close();
}, 40000);

for (const [way, back] of returns)
for (const [label, reply] of clear) {
  test(`coming back by ${way} to ${label} goes from the cover to the closed screen`, async () => {
    const { context, pages, say, hold } = await tabs(1);
    const page = pages[0]!;
    await page.evaluate("window.rows = false");
    say(reply);
    const answer = hold();
    await back(page);
    await covered(page);
    answer();
    await page.getByText("Your session ended", { exact: false }).waitFor();
    await away(page, words);
    if (label.startsWith("200")) {
      await page.evaluate("window.rows = true");
      await seenBack(page);
      await page.getByRole("heading", { name: "Pine" }).waitFor();
      expect(await field(page).inputValue()).toBe("");
      await context.close();
      return;
    }
    say(person("Cedar"));
    await page.evaluate("window.rows = true");
    await seenBack(page);
    await field(page).waitFor();
    expect(await field(page).inputValue()).toBe(words + 0);
    await context.close();
  }, 40000);
}

for (const [label, reply] of unclear) {
  test(`coming back to ${label} keeps the cover and asks again`, async () => {
    const { context, pages, say, hold, asked } = await tabs(1);
    const page = pages[0]!;
    say(reply);
    const before = asked();
    const answer = hold();
    await seenBack(page);
    await covered(page);
    expect(await page.getByRole("button", { name: "Retry" }).count()).toBe(0);
    answer();
    await page.clock.runFor(1_501);
    await page.getByRole("button", { name: "Retry" }).waitFor();
    await covered(page);
    // The 55 seconds do not count here, and neither does any longer wait.
    await page.clock.runFor(70_000);
    await covered(page);
    // A second question really goes out, and its answer opens the page.
    expect(asked()).toBeGreaterThanOrEqual(before + 2);
    say(person("Cedar"));
    await asksAgain(page);
    expect(await field(page).inputValue()).toBe(words + 0);
    await context.close();
  }, 40000);
}

test("the focus alone covers nothing", async () => {
  const { context, pages, hold } = await tabs(1);
  const page = pages[0]!;
  const answer = hold();
  await focus(page);
  await page.clock.runFor(5_000);
  await paint(page);
  expect(await field(page).inputValue()).toBe(words + 0);
  expect(await page.getByText("Checking your sign-in…").count()).toBe(0);
  answer();
  await context.close();
}, 40000);

test("an earlier answer never opens a newer cover", async () => {
  const page = await open(390);
  // Away and back twice, all before the browser gets to anything else.
  await page.evaluate(() => {
    let hidden = false;
    Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
    for (const now of [true, false, true, false]) {
      hidden = now;
      document.dispatchEvent(new Event("visibilitychange"));
    }
  });
  await foreground(page);
  expect(await page.evaluate("answers.length")).toBe(4);
  for (const late of [1, 2]) {
    await answer(page, late, "Cedar");
    expect(await page.locator("input").count()).toBe(0);
  }
  await answer(page, 3, "Cedar");
  expect(await page.locator("input").inputValue()).toBe("Read tomorrow");
  await page.close();
});

test("a question from before the return never opens the newer cover", async () => {
  const { context, pages } = await tabs(1);
  const page = pages[0]!;
  const waiting: (() => Promise<void>)[] = [];
  await page.route("**/api/auth/insforge/refresh", (route) => {
    waiting.push(() => route.fulfill({ status: 200, body: JSON.stringify({ user: { id: "Cedar", email: "" } }) }));
  });
  await page.clock.pauseAt(Date.now() + 2_000);
  await focus(page);
  const sent = async (count: number) => {
    for (let n = 0; n < 100 && waiting.length < count; n++) await page.waitForTimeout(20);
    expect(waiting.length).toBe(count);
  };
  await sent(1);
  // The same turn in the clock of the test: its timers stand still.
  await returns[1]![1](page);
  await covered(page);
  await waiting[0]!();
  await sent(2);
  await drawn(page);
  await covered(page);
  await waiting[1]!();
  await field(page).waitFor();
  expect(await field(page).inputValue()).toBe(words + 0);
  // The same pageshow comes here twice, and is one question.
  await page.waitForTimeout(100);
  expect(waiting.length).toBe(2);
  await context.close();
}, 40000);

test("a late focus does not ask twice while the cover waits", async () => {
  const page = await open(390);
  await foreground(page);
  await page.evaluate("new Promise(done => setTimeout(() => done(refresh(new Event('focus'))), 20))");
  expect(await page.evaluate("answers.length")).toBe(2);
  await answer(page, 1, "Cedar");
  expect(await page.locator("input").inputValue()).toBe("Read tomorrow");
  await page.close();
});

test("an open dialog, the scrolling and the selection are as before, and help works meanwhile", async () => {
  const { context, pages, hold, say } = await tabs(1);
  const page = pages[0]!;
  await page.evaluate(() => {
    const list = document.createElement("div");
    list.id = "list";
    list.style.cssText = "height:100px;overflow:auto";
    list.innerHTML = '<p style="height:3000px">Long</p>';
    const rest = document.createElement("p");
    rest.style.height = "4000px";
    document.querySelector("main")!.append(list, rest);
    list.scrollTop = 700;
    window.scrollTo(0, 900);
    const dialog = document.querySelector("dialog")!;
    dialog.addEventListener("close", () => { dialog.dataset.told = "closed"; });
    dialog.showModal();
    const text = dialog.querySelector("textarea")!;
    text.value = "Cedar wrote this";
    text.setSelectionRange(2, 6);
  });
  const state = () => page.evaluate(() => {
    const text = document.querySelector("textarea")!;
    const dialog = document.querySelector("dialog")!;
    return [dialog.matches(":modal"), dialog.dataset.told, text.value, text === document.activeElement,
      text.selectionStart, text.selectionEnd, document.querySelector("#list")?.scrollTop, Math.round(scrollY)];
  });
  const before = await state();
  expect(before).toEqual([true, undefined, "Cedar wrote this", true, 2, 6, 700, 900]);
  const answer = hold();
  await seenBack(page);
  // The dialog lies outside the page, and would otherwise make the help unusable.
  await covered(page);
  for (let n = 0; n < 6; n++) {
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe("TEXTAREA");
  }
  answer();
  await field(page).waitFor({ state: "attached" });
  await paint(page);
  expect(await state()).toEqual(before);
  // A clear no leaves the help usable too, and the place waits for the same person.
  say({ status: 401, body: '{"user":null}' });
  await focus(page);
  await away(page, "Cedar wrote this");
  say(person("Cedar"));
  await page.getByRole("button", { name: "Check again" }).click();
  await field(page).waitFor({ state: "attached" });
  await paint(page);
  expect(await state()).toEqual(before);
  await context.close();
}, 40000);

test("after a chosen sign-out the answer about the same person opens a new page, not the one under the cover", async () => {
  const { context, pages, hold } = await tabs(1);
  const page = pages[0]!;
  const answer = hold();
  await seenBack(page);
  await covered(page);
  // It was chosen in another tab, and the word of it has not come here yet. The data takes its time.
  await page.evaluate(() => {
    Object.assign(window, { rows: false, seen: 0 });
    localStorage.setItem("tempo:flow:sign-out:Cedar", "1");
    new MutationObserver(() => {
      if (document.querySelector("input")) Object.assign(window, { seen: Reflect.get(window, "seen") + 1 });
    }).observe(document, { subtree: true, childList: true });
  });
  answer();
  await page.waitForFunction("window.late");
  await page.waitForTimeout(300);
  await away(page, words + 0);
  expect(await page.evaluate("seen")).toBe(0);
  await page.evaluate("window.rows = true; late()");
  await field(page).waitFor();
  expect(await field(page).inputValue()).toBe("");
  await context.close();
}, 40000);

test("help works while the server is asked about a sign-out, also with a dialog open", async () => {
  const { context, pages, hold } = await tabs(2);
  const [page, other] = pages as [Page, Page];
  await page.evaluate(() => {
    const dialog = document.querySelector("dialog")!;
    dialog.showModal();
    dialog.querySelector("textarea")!.value = "Cedar wrote this";
  });
  const answer = hold();
  // The browser kept no note of it, so only the server knows.
  await other.evaluate(() => new BroadcastChannel("tempo:flow:sign-out").postMessage({ id: "Cedar", mark: "1" }));
  await away(page, "Cedar wrote this");
  for (const number of ["101", "1201"])
    await page.locator(`a[href="tel:${number}"]${inLines}`).click({ trial: true });
  answer();
  await field(page).waitFor({ state: "attached" });
  expect(await page.evaluate(() => [document.querySelector("dialog")!.matches(":modal"), document.querySelector("textarea")!.value]))
    .toEqual([true, "Cedar wrote this"]);
  await context.close();
}, 40000);

test("a tab that the browser threw away has help from the start", async () => {
  const { context, pages, hold } = await tabs(1);
  const page = pages[0]!;
  hold();
  await page.addInitScript(() => {
    Object.defineProperty(document, "wasDiscarded", { value: true });
    sessionStorage.setItem("tempo:flow:tab:v1", JSON.stringify({ owner: "Cedar" }));
  });
  await page.clock.pauseAt(Date.now() + 60_000);
  await load(page);
  await page.locator("[data-entry-frame]").waitFor();
  await away(page, words);
  await context.close();
}, 40000);
