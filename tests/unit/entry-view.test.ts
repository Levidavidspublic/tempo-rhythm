import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Browser, Page } from "@playwright/test";
import { resolve } from "node:path";
import { VERSION } from "../../apps/web/lib/first-words";
import { launchChrome } from "./launch-chrome";

let browser: Browser;
let script: string;

beforeAll(async () => {
  const web = resolve(import.meta.dir, "../../apps/web");
  const bundle = Bun.spawnSync([process.execPath, "-e", `
    const bundle = await Bun.build({
      entrypoints: ["./components/flow/Auth.tsx"],
      target: "browser",
      define: { "process.env": '{"NODE_ENV":"production"}' },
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
        build.onLoad({ filter: /flow\\/adapter\\.ts$/ }, () => ({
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
  script = bundle.stdout.toString();
  browser = await launchChrome({ args: ["--no-sandbox"] });
}, 30000);
afterAll(async () => { await browser?.close(); });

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
