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
            // The person's data. Without window.rows it never arrives.
            export const createTempoBackend = () => ({
              restore: id => window.rows ? Promise.resolve({ status: "approved", client: {},
                account: { user: { id, emailVerified: true }, access: { status: "approved" } } }) : new Promise(() => {}),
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
            export function Workspace({session, exit, invalidate}) {
              return <main><h1>{session.account.user.id}</h1><input />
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

async function start(width: number, pauseImport = false) {
  const page = await browser.newPage({ viewport: { width, height: 844 } });
  page.setDefaultTimeout(3000);
  await page.route("**/*", route => route.fulfill({ contentType: "text/html", body: "<!doctype html><body></body>" }));
  await page.route("**/api/flow/coach", route => {
    const { op, owner, version } = route.request().postDataJSON();
    if (op !== "first_words" || version !== VERSION) return route.abort();
    return route.fulfill({ json: { owner, version: VERSION, allowed: owner === "Cedar" || owner === "Pine" } });
  });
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
  test(`returning to Today keeps the insertion point at ${width}`, async () => {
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
    expect({ during, after }).toEqual({ during: initial, after: initial });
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
  expect(await page.getByRole("status").innerText()).toBe("Connecting again...");
  expect(await page.locator("input").inputValue()).toBe("Read tomorrow");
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
  const page = await start(390);
  await page.clock.install();
  await answer(page, 0, "Cedar");
  await page.locator("input").fill("Library");
  await page.clock.fastForward(45000);
  await page.getByRole("link", { name: "Sign in in a new tab" }).waitFor();
  expect(await page.locator("input").count()).toBe(0);
  await foreground(page);
  await answer(page, 1, "Cedar");
  expect(await page.locator("input").inputValue()).toBe("Library");
  await page.close();
}, 10000);

for (const width of [390, 1280]) {
  test(`a stalled check shields the draft within a minute without ending the session at ${width}`, async () => {
    const page = await start(width);
    await page.clock.install();
    await answer(page, 0, "Cedar");
    await page.locator("input").fill("Read tomorrow");
    await foreground(page);
    // Returning to the tab must not extend the last successful verification.
    await page.clock.fastForward(20000);
    await foreground(page);
    await page.clock.fastForward(40001);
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
    const page = await start(390);
    await page.clock.install();
    await page.evaluate("window.check = () => new Promise(() => {})");
    await answer(page, 0, "Cedar");
    await page.locator("input").fill("Read tomorrow");
    await page.clock.fastForward(30_000);
    await page.clock.fastForward(elapsed - 30_000);
    await paint(page);
    expect(await page.locator("input").count()).toBe(0);
    expect(await page.getByText("Connecting again...").isVisible()).toBe(true);
    await page.close();
  });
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
async function tabs(count: number, view = live) {
  const context = await browser.newContext({ viewport: { width: 390, height: 508 } });
  context.setDefaultTimeout(8000);
  let reply = person("Cedar");
  const only = new Map<Page, Reply>();
  let asked = 0;
  await context.route("**/*", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/auth/insforge/refresh") {
      asked++;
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
  return { context, pages, asked: () => asked, only, say(next: Reply) { reply = next; } };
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
    `);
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
  await first.clock.fastForward(30_001);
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
    await page.clock.fastForward(45_000);
    await paint(page);
    expect(await field(page).inputValue()).toBe(words + 0);
    await page.clock.fastForward(10_001);
    await away(page, words);
    expect(await page.getByText("Your session ended", { exact: false }).count()).toBe(0);
    // The clock runs in both tabs. No answer is not told as an ended session.
    expect(await second.getByText("Your session ended", { exact: false }).count()).toBe(0);
    if (reply !== "silence") {
      say(person("Cedar"));
      // The page asks again by itself.
      await page.clock.fastForward(20_001);
      await field(page).waitFor();
      expect(await field(page).inputValue()).toBe(words + 0);
    }
    await context.close();
  }, 40000);
}

test("the same person starts the 55 seconds anew", async () => {
  const { context, pages } = await tabs(1);
  const page = pages[0]!;
  await page.clock.fastForward(30_001);
  await page.waitForFunction("deadlines === 2");
  // 58 seconds after opening, and only 28 after the last answer.
  await page.clock.fastForward(28_000);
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
    await page.clock.fastForward(55_001);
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
    expect(await page.locator('a[href^="tel:"]').count()).toBe(0);
    await shut(page, say);
    await away(page, words);
    await context.close();
  }, 40000);
}
