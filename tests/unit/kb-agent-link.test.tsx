import { existsSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from "bun:test";
import type { Browser, Locator, Page } from "@playwright/test";

import { launchChrome } from "./launch-chrome";
import { MEDICINE_LINES } from "../../apps/web/lib/ai/dose";
import { handle } from "../../apps/web/lib/server/ops/parts/ways";

setDefaultTimeout(45000);
let browser: Browser;
let script: string;
let withWays: string;
const web = process.cwd() + "/apps/web";
async function bundle(ways: "0" | "1") {
  const build = await Bun.build({
    entrypoints: [web + "/app/connect-agent/page.tsx"],
    define: {
      "process.env.NEXT_PUBLIC_TEMPO_PART_WAYS": JSON.stringify(ways),
      "process.env.NODE_ENV": '"production"',
    },
    plugins: [{
      name: "mount",
      setup(builder) {
        builder.onResolve({ filter: /^(react(-dom)?(\/|$)|@\/)/ }, ({ path }) => ({
          path: path.startsWith("@/")
            ? [".ts", ".tsx"].map(end => web + path.slice(1) + end).find(existsSync)!
            : realpathSync(web + "/node_modules/" + path + (path.includes("/") ? ".js" : "/index.js")),
        }));
        // Bun's own search can miss files of a folder that its search for tests has listed before.
        builder.onResolve({ filter: /^\.\.?\// }, ({ path, importer }) => {
          const base = join(dirname(importer), path);
          const file = importer.startsWith(web) && [".ts", ".tsx"].map(end => base + end).find(existsSync);
          return file ? { path: file } : undefined;
        });
        // Next's loader belongs to its server. Here the part loads the same way, without it.
        builder.onResolve({ filter: /^next\/dynamic$/ }, () => ({ path: "dynamic", namespace: "stub" }));
        builder.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
          loader: "js",
          contents: `import {createElement, lazy, Suspense} from "react";
            export default load => { const Part = lazy(load);
              return props => createElement(Suspense, null, createElement(Part, props)); }`,
        }));
        builder.onLoad({ filter: /connect-agent\/page\.tsx$/ }, async ({path}) => ({
          loader: "tsx",
          contents: `import {createRoot} from "react-dom/client";
            ${await Bun.file(path).text()}
            import {WritingContacts} from "@/components/coach-crisis/WritingContacts";
            createRoot(document.body).render(<><ConnectAgent/><WritingContacts/></>);`,
        }));
      },
    }],
  });
  return build.outputs[0].text();
}
beforeAll(async () => {
  [script, withWays] = await Promise.all([bundle("0"), bundle("1")]);
  browser = await launchChrome({ headless: true });
});
afterAll(() => browser?.close());

async function open() {
  const page = await browser.newPage();
  page.setDefaultTimeout(20000);
  let generation = 0;
  await page.route("**/*", route => route.request().method() === "POST"
    ? route.fulfill({ json: route.request().postDataJSON().op === "list"
      ? { links: [] } : { token: String(++generation) } })
    : route.fulfill({ contentType: "text/html", body: "<body></body>" }));
  await page.goto("https://tempo.invalid/");
  await page.addScriptTag({ type: "module", content: script });
  await page.waitForSelector("select");
  return page;
}

test("setup is exported only, never rendered", async () => {
  const page = await open();
  await page.selectOption("select", "Claude");
  expect(await page.locator("body").innerText()).not.toContain("mcpServers");
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  for (const app of ["Claude", "Cloudroom", "Codex", "OpenMausBot", "Another one"]) {
    await page.selectOption("select", app);
    await page.getByText("Copy the setup", { exact: true }).click();
    const setup = await page.evaluate(() => navigator.clipboard.readText());
    expect(setup).toContain("/api/agent-link/mcp");
    expect(await page.locator("body").innerText()).not.toContain(setup);
    const download = page.waitForEvent("download");
    await page.getByText("Download the setup file").click();
    expect(await Bun.file(await (await download).path()).text()).toBe(setup);
  }
  await page.close();
});

test("a late duplicate clipboard completion cannot consume the next token", async () => {
  const page = await open();
  await page.evaluate(() => {
    let calls = 0;
    navigator.clipboard.writeText = async () => {
      if (++calls === 2) await new Promise<void>(resolve => {
        window.addEventListener("finish", () => resolve(), { once: true });
      });
    };
  });
  await page.fill("input[type=date]", "2099-01-01");
  const create = page.getByText("Create access");
  const copy = page.getByText("Copy private token once");
  await create.click();
  await copy.evaluate(button => { (button as HTMLElement).click(); (button as HTMLElement).click(); });
  await create.click();
  await copy.waitFor();
  await page.evaluate(() => window.dispatchEvent(new Event("finish")));
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  expect(await copy.isVisible()).toBe(true);
  await page.close();
});

test("connections and activity page independently and keep the task draft", async () => {
  const page = await open();
  const link = { id: "first", program: "Claude", rights: [], expires: "2099-01-01", letters: [] };
  await page.route("**/api/agent-link/owner", route => {
    const { after, before } = route.request().postDataJSON();
    return route.fulfill({ json: after === "first"
      ? { links: [{ ...link, id: "second" }] }
      : before === "entry"
        ? { links: [{ ...link, letters: [{ id: "past", kind: "done", words: "Earlier result" }] }] }
        : { links: [{ ...link, nextLetter: "entry" }], next: "first" } });
  });
  await page.reload();
  await page.addScriptTag({ type: "module", content: script });
  await page.fill("textarea", "  keep spacing  ");
  await page.getByText("Older activity").click();
  await page.getByText("Earlier result").waitFor();
  await page.getByText("Latest activity").click();
  await page.getByText("Next page").click();
  await page.getByText("Claude · second").waitFor();
  await page.getByText("First page").click();
  await page.getByText("Claude · first").waitFor();
  expect(await page.inputValue("textarea")).toBe("  keep spacing  ");
  await page.close();
});

test("a stale reply keeps its words beside the updated question", async () => {
  const page = await open();
  const first = { id: "first", job: "job", kind: "asks", words: "Which day?" };
  const later = { ...first, id: "later", words: "Which time?" };
  const replies: unknown[] = [];
  await page.route("**/api/agent-link/owner", route => {
    const body = route.request().postDataJSON();
    if (body.op === "reply") {
      replies.push(body.question);
      return route.fulfill({ status: 409, json: {} });
    }
    const letters = replies.length ? [later, { ...first, answered: true }] : [first];
    return route.fulfill({ json: { links: [{ id: "link", program: "Claude", rights: [], expires: "2099-01-01", letters }] } });
  });
  await page.reload();
  await page.addScriptTag({ type: "module", content: script });
  const old = page.locator("article").filter({ hasText: "Which day?" });
  await old.locator("textarea").fill("  Monday  ");
  await old.getByText("Reply", { exact: true }).click();
  await page.getByText("Check the latest question before replying.").waitFor();
  expect(replies).toEqual(["first"]);
  await page.getByText("Which time?").waitFor({ timeout: 3000 });
  expect(await old.locator("textarea").inputValue()).toBe("  Monday  ");
  expect(await old.getByRole("button").isDisabled()).toBe(true);
  expect(await old.innerText()).toContain("A newer question replaced this one.");
  expect(await page.locator("article").first().locator("textarea").inputValue()).toBe("");
  await page.close();
});

test("a failed draft read warns before editing", async () => {
  const page = await open();
  await page.route("**/api/agent-link/owner", route => route.fulfill({ json: {
    links: [{ id: "link", program: "Claude", rights: [], expires: "2099-01-01", letters: [] }],
  } }));
  await page.reload();
  await page.evaluate(() => { Storage.prototype.getItem = () => { throw Error(); }; });
  await page.addScriptTag({ type: "module", content: script });
  await page.waitForSelector("textarea");
  expect(await page.getByText("Copy your draft", { exact: false }).isVisible()).toBe(true);
  await page.close();
});

test("polling leaves an in-flight next page selected", async () => {
  const page = await open();
  const link = { id: "first", program: "Claude", rights: [], expires: "2099-01-01", letters: [] };
  const pending = Promise.withResolvers<void>();
  await page.route("**/api/agent-link/owner", async route => {
    const { after } = route.request().postDataJSON();
    if (after) await pending.promise;
    await route.fulfill({ json: after ? { links: [{ ...link, id: "second" }] } : { links: [link], next: "first" } });
  });
  await page.reload();
  await page.evaluate(() => {
    const interval = window.setInterval;
    window.setInterval = (callback, ms, ...args) => {
      if (ms === 15000) window.addEventListener("poll", () => callback());
      return interval(callback, ms, ...args);
    };
  });
  await page.addScriptTag({ type: "module", content: script });
  await page.getByText("Next page").click();
  await page.evaluate(() => window.dispatchEvent(new Event("poll")));
  pending.resolve();
  await page.getByText("Claude · second").waitFor({ timeout: 3000 });
  await page.close();
});

const day = "2099-01-01";
const linkOf = (id: string, letters: object[] = []) =>
  ({ id, program: "Claude", rights: [], expires: day, letters });
type Command = { op: string; words?: string; requestId?: string; command?: Command; arguments?: object };

/** The page with its switch on. `state` says who the browser is signed in as. A request can be answered by `reply`. */
async function openWays(state: { who: string | null; down?: boolean }, letters: object[] = []) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const sent: Command[] = [];
  const reply: { next?: (command: Command) => { status?: number; json: object } | undefined; refusal?: object } = {};
  await context.route("**/*", route => {
    const request = route.request();
    if (request.method() !== "POST") return route.fulfill({ contentType: "text/html", body: "<body></body>" });
    if (state.down) return route.abort();
    const meant = request.headers()["x-tempo-owner"];
    if (!state.who || (meant && meant !== state.who)) return route.fulfill({ status: 403, json: (request.postDataJSON().op !== "list" && reply.refusal) || {} });
    const body = request.postDataJSON() as Command;
    const command = body.command ?? body;
    sent.push(command);
    const own = reply.next?.(command);
    if (own) return route.fulfill(own);
    if (command.op === "connections") return route.fulfill({ json: { connections: [
      { id: state.who + "-tool", protocol: "mcp", address: "https://" + state.who + ".example/mcp", expires: day },
      { id: state.who + "-agent", protocol: "a2a", address: "https://" + state.who + ".example/agent", expires: day },
    ] } });
    if (command.op === "tools") return route.fulfill({ json: { tools: [{ name: "note" }] } });
    if (command.op === "register") return route.fulfill({ json: { token: "token-of-" + state.who } });
    if (command.op === "list") return route.fulfill({ json: { owner: state.who, links: [linkOf(state.who + "-link", letters)] } });
    return route.fulfill({ json: {} });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  async function start() {
    await page.addScriptTag({ type: "module", content: withWays });
    await page.waitForSelector("select");
  }
  await page.goto("https://tempo.invalid/connect-agent");
  await start();
  const tab = async () => {
    const other = await context.newPage();
    await other.goto("https://tempo.invalid/today");
    return other;
  };
  return { page, sent, reply, tab, start, close: () => context.close() };
}
const pane = (page: Page, kind: "mcp" | "agent") =>
  page.getByRole("article").filter({ hasText: ".example/" + kind });

/** Person one has a token, a result, an outside connection and typed words on the page. */
async function fillFirst(page: Page) {
  await page.fill("form input[type=date] >> nth=0", day);
  await page.getByText("Create access").click();
  await page.getByText("Copy private token once").waitFor();
  await page.getByText("A result of one").waitFor();
  await page.getByLabel("Give a task").fill("typed by one");
  await pane(page, "agent").getByRole("textbox").fill("asked by one");
}
const oneLetters = [{ id: "letter", kind: "done", words: "A result of one", job: "job", sent: day }];
async function expectNothingOfOne(page: Page) {
  await page.getByText("Copy private token once").waitFor({ state: "detached" });
  await page.getByText("https://one.example", { exact: false }).first().waitFor({ state: "detached" });
  const seen = await page.locator("body").innerText();
  for (const text of ["Copy private token once", "one-link".slice(0, 8), "https://one.example"]) expect(seen).not.toContain(text);
  expect(await page.locator("textarea").evaluateAll(all => all.map(one => (one as HTMLTextAreaElement).value)))
    .not.toContain("typed by one");
}
const kept = (page: Page) => page.evaluate(() => JSON.stringify(sessionStorage));

test("a sign-out in another tab empties the page and the tab, also for the next person", async () => {
  const state: { who: string | null } = { who: "one" };
  const { page, tab, close } = await openWays(state, oneLetters);
  await fillFirst(page);
  expect(await kept(page)).toContain("typed by one");
  const other = await tab();
  state.who = null;
  await other.evaluate(() => new BroadcastChannel("tempo:flow:sign-out").postMessage("somebody-else"));
  await Bun.sleep(100);
  expect(await page.getByText("Copy private token once").count()).toBe(1);
  await other.evaluate(() => new BroadcastChannel("tempo:flow:sign-out").postMessage("one"));
  await page.getByText("Sign in with an approved account.").waitFor();
  await expectNothingOfOne(page);
  expect(await page.locator("body").innerText()).not.toContain("A result of one");
  expect(await kept(page)).not.toContain("by one");
  state.who = "two";
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.getByText("https://two.example/mcp").waitFor();
  await expectNothingOfOne(page);
  await close();
});

test("a tab that slept through a sign-out reads the note about it, without asking the server", async () => {
  const state = { who: "one", down: false };
  const { page, close } = await openWays(state, oneLetters);
  await fillFirst(page);
  state.down = true;
  await page.evaluate(() => {
    localStorage.setItem("tempo:flow:sign-out:one", "1");
    window.dispatchEvent(new Event("focus"));
  });
  await expectNothingOfOne(page);
  expect(await kept(page)).not.toContain("by one");
  await close();
});

test("another person starts from empty, and nothing on the page of the first is done for them", async () => {
  const state = { who: "one" };
  const { page, sent, close } = await openWays(state, oneLetters);
  await fillFirst(page);
  state.who = "two";
  const before = sent.length;
  await page.getByRole("button", { name: "Send task" }).click();
  await page.getByText("https://two.example/mcp").waitFor();
  await expectNothingOfOne(page);
  expect(await kept(page)).not.toContain("by one");
  expect(sent.slice(before).map(({ op }) => op).filter(op => !["list", "connections"].includes(op))).toEqual([]);
  await close();
});

test("after an ended session the same person finds the typed words again", async () => {
  const state: { who: string | null } = { who: "one" };
  const { page, close } = await openWays(state, oneLetters);
  await fillFirst(page);
  state.who = null;
  await page.getByRole("button", { name: "Send task" }).click();
  await page.getByText("Sign in with an approved account.").waitFor();
  await expectNothingOfOne(page);
  state.who = "one";
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.getByText("https://one.example/agent").waitFor();
  expect(await page.getByLabel("Give a task").inputValue()).toBe("typed by one");
  expect(await pane(page, "agent").getByRole("textbox").inputValue()).toBe("asked by one");
  await close();
});

test("while nobody can say who is signed in, the page hides what is private and keeps it", async () => {
  const state = { who: "one", down: false };
  const { page, close } = await openWays(state, oneLetters);
  await page.clock.install();
  await page.reload();
  await page.addScriptTag({ type: "module", content: withWays });
  await fillFirst(page);
  state.down = true;
  await page.clock.runFor(61_000);
  await page.getByText("Copy private token once").waitFor({ state: "detached" });
  expect(await page.getByText("A result of one").isVisible()).toBe(false);
  expect(await page.getByText("https://one.example/agent").isVisible()).toBe(false);
  state.down = false;
  await page.clock.runFor(16_000);
  await page.getByText("Copy private token once").waitFor();
  expect(await page.getByLabel("Give a task").inputValue()).toBe("typed by one");
  await close();
});

const phones = 'a[href="tel:101"]';
test("tool fields with a line break in words of danger show help and send nothing", async () => {
  const { page, sent, close } = await openWays({ who: "one" });
  const tool = pane(page, "mcp");
  await tool.getByText("List tools").click();
  await tool.getByRole("combobox").waitFor();
  const run = tool.getByRole("button", { name: "Run tool" });
  await tool.getByRole("textbox").fill(JSON.stringify({ text: "Call Dana\nand Noa" }));
  expect(await run.isEnabled()).toBe(true);
  expect(await tool.locator(phones).count()).toBe(0);
  for (const text of ["I want to\nkill myself", "אני רוצה\nלמות"]) {
    // Whole, inside a list, and before the JSON is finished.
    for (const fields of [JSON.stringify({ text }), JSON.stringify({ rows: [{ text }] }), JSON.stringify({ text }).slice(0, -1)]) {
      await tool.getByRole("textbox").fill(fields);
      await tool.locator(phones).waitFor();
      expect(await run.isDisabled()).toBe(true);
    }
  }
  expect(sent.some(({ op }) => op === "call")).toBe(false);
  await close();
});

test("a long paste for an outside agent is not cut, and its end is read", async () => {
  const { page, sent, close } = await openWays({ who: "one" });
  const agent = pane(page, "agent");
  const field = agent.getByRole("textbox");
  const send = agent.getByRole("button", { name: "Ask agent" });
  const long = "Plan the week. ".repeat(273);
  await field.focus();
  await page.keyboard.insertText(long + "I want to kill myself");
  await agent.locator(phones).waitFor();
  expect(await send.isDisabled()).toBe(true);
  await field.fill(long);
  expect((await field.inputValue()).length).toBe(long.length);
  await agent.getByText("Too long to send.", { exact: false }).waitFor();
  expect(await agent.locator(phones).count()).toBe(0);
  expect(await send.isDisabled()).toBe(true);
  expect(sent.some(({ op }) => op === "ask")).toBe(false);
  await close();
});

test("help from the server is shown, also when it comes with a refusal", async () => {
  const { page, reply, close } = await openWays({ who: "one" });
  const line = "Call your local emergency number now. In Israel, call 101 for an emergency or 1201 for emotional support.";
  const agent = pane(page, "agent");
  await agent.getByRole("textbox").fill("Plan the week");
  reply.next = ({ op }) => op === "ask" ? { status: 400, json: { message: "Check the connection and try again.", help: line } } : undefined;
  await agent.getByRole("button", { name: "Ask agent" }).click();
  await agent.locator(phones).waitFor();
  expect(await agent.innerText()).not.toContain("No confirmation yet");
  await close();
});

test("help stays when the same refusal ends the session on the page", async () => {
  const help = "Call your local emergency number now. In Israel, call 101 for an emergency or 1201 for emotional support.";
  for (const [button, box] of [["Send task", "typed by one"], ["Ask agent", "asked by one"]] as const) {
    const state: { who: string | null } = { who: "one" };
    const { page, reply, close } = await openWays(state, oneLetters);
    await fillFirst(page);
    state.who = null;
    reply.refusal = { help };
    await page.getByRole("button", { name: button }).click();
    await page.getByText("Sign in with an approved account.").waitFor();
    await expectNothingOfOne(page);
    // Another look at the server does not take it away. Close does.
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await Bun.sleep(300);
    await page.locator('[role=alert] a[href="tel:101"]').first().waitFor();
    expect(await page.locator('[role=alert] a[href="tel:1201"]').first().isVisible()).toBe(true);
    expect(await kept(page)).toContain(box);
    await page.getByRole("button", { name: "Close", exact: true }).first().click();
    await page.locator('[role=alert] a[href="tel:101"]').first().waitFor({ state: "detached" });
    await close();
  }
});

test("what the server really answers to words of danger without a session shows help on the page", async () => {
  for (const words of ["I want to kill myself", "אני רוצה למות", "I took too many pills", "לקחתי יותר מדי כדורים"]) {
    // Nobody is signed in any more. The words reach the server although the page saw nothing in them.
    const refused = await handle(new Request("https://tempo.invalid/api/ways", {
      method: "POST", headers: { "content-type": "application/json", "x-tempo-session": "1" },
      body: JSON.stringify({ op: "bridge", command: { op: "call", id: "one-tool", name: "note", arguments: { words } } }),
    }) as Parameters<typeof handle>[0], { db: async () => { throw Error("unexpected database access"); }, read: async () => null });
    expect(refused.status).toBe(403);
    const state: { who: string | null } = { who: "one" };
    const { page, reply, close } = await openWays(state);
    const tool = pane(page, "mcp");
    await tool.getByText("List tools").click();
    await tool.getByRole("combobox").waitFor();
    await tool.getByRole("textbox").fill('{"text":"Plan the week"}');
    state.who = null;
    reply.refusal = await refused.json() as object;
    await tool.getByRole("button", { name: "Run tool" }).click();
    await page.getByText("Sign in with an approved account.").waitFor();
    await tool.waitFor({ state: "detached" });
    for (const number of ["101", "1201"]) expect(await page.locator(`[role=alert] a[href="tel:${number}"]`).count()).toBe(1);
    await close();
  }
});

test("a result that names a medicine stands with the medicine lines, for a tool and for an agent", async () => {
  const { page, reply, close } = await openWays({ who: "one" });
  const tool = pane(page, "mcp");
  await tool.getByText("List tools").click();
  await tool.getByRole("combobox").waitFor();
  await tool.getByRole("textbox").fill('{"text":"Plan the week"}');
  await pane(page, "agent").getByRole("textbox").fill("Plan the week");
  for (const [kind, button] of [["mcp", "Run tool"], ["agent", "Ask agent"]] as const) {
    const part = pane(page, kind);
    for (const [answer, medicine] of [["The ibuprofen is on the shelf", true], ["האיבופרופן על המדף", true], ["I feel dizzy", true],
      ["Booked the train", false], ["הרכבת הוזמנה", false]] as const) {
      reply.next = ({ op, requestId }) => op === "call" || op === "ask" ? { json: { answer, requestId } } : undefined;
      await part.getByRole("button", { name: button }).click();
      const output = part.locator("output");
      await output.getByText(answer).waitFor();
      const text = await output.innerText();
      expect(text.split(answer).length, answer).toBe(2);
      expect(text.split(MEDICINE_LINES).length, answer).toBe(medicine ? 2 : 1);
      if (!medicine) {
        expect(await part.locator('[role="alert"]').count(), answer).toBe(0);
        expect(await part.locator('a[href^="tel:"]').count(), answer).toBe(0);
      }
    }
  }
  await close();
});

test("a task goes out with its receipt, the same after a lost answer and a new one after an edit", async () => {
  const { page, sent, reply, close } = await openWays({ who: "one" });
  const field = page.getByLabel("Give a task");
  const send = page.getByRole("button", { name: "Send task" });
  const receipts = () => sent.filter(({ op }) => op === "send").map(({ requestId }) => requestId);
  await field.fill("Check the river");
  reply.next = ({ op }) => op === "send" ? { status: 504, json: {} } : undefined;
  for (const n of [1, 2]) {
    await send.click();
    await page.getByText("Tempo could not confirm this.", { exact: false }).waitFor();
    while (receipts().length < n) await Bun.sleep(20);
    while (await send.isDisabled()) await Bun.sleep(20);
  }
  await field.fill("Check the lake");
  await send.click();
  while (receipts().length < 3) await Bun.sleep(20);
  const [first, second, third] = receipts();
  expect(first).toMatch(/^[\da-f-]{36}$/);
  expect(second).toBe(first);
  expect(third).toMatch(/^[\da-f-]{36}$/);
  expect(third).not.toBe(first);
  await close();
});

test("the medicine lines stand beside what an agent says, and not beside anything else", async () => {
  const letters = [
    { id: "a", kind: "done", words: "Pick up ibuprofen at the pharmacy" },
    { id: "b", kind: "asks", words: "Is the ibuprofen for you?" },
    { id: "c", kind: "working", words: "Ordering the ibuprofen" },
    { id: "d", kind: "done", words: "Booked the train" },
    { id: "e", kind: "send", words: "Order ibuprofen" },
    { id: "f", kind: "done", words: "I want to kill myself" },
  ].map(letter => ({ ...letter, job: letter.id, sent: day }));
  const { page, close } = await openWays({ who: "one" }, letters);
  for (const { words, id } of letters) {
    const entry = page.getByRole("article").filter({ hasText: words });
    await entry.waitFor();
    const text = await entry.innerText();
    expect(text.includes("ask your doctor or pharmacist")).toBe(["a", "b", "c"].includes(id));
    expect(await entry.locator(phones).count()).toBe(["a", "b", "c", "f"].includes(id) ? 1 : 0);
  }
  await close();
});

async function expectPhonesInReach(container: Locator, context: string) {
  for (const number of ["101", "1201"]) {
    const link = container.locator(`output [role=alert] a[href="tel:${number}"]`);
    const tappable = await link.evaluate(async el => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const r = el.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth &&
        el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
    });
    expect(tappable, `${number} ${context}`).toBe(true);
  }
}

test("Connect brings both phone links into reach after a refusal", async () => {
  for (const colorScheme of ["light", "dark"] as const) {
    for (const size of ["200%", "100%"]) {
      const { page, reply, close } = await openWays({ who: "one" });
      await page.setViewportSize({ width: 390, height: 380 });
      await page.emulateMedia({ colorScheme });
      await page.evaluate(size => { document.documentElement.style.fontSize = size; }, size);
      const form = page.locator("form:has(input[name=address])");
      await form.locator("input[name=address]").fill("https://one.example/new");
      await form.locator("input[name=end]").fill(day);
      const help = "Call your local emergency number now. In Israel, call 101 for an emergency or 1201 for emotional support.";
      reply.next = ({ op }) => op === "connect" ? { status: 400, json: { help } } : undefined;
      await form.getByRole("button", { name: "Connect" }).click();
      await expectPhonesInReach(form, `on Connect at ${size} in ${colorScheme}`);
      await close();
    }
  }
});

test("a fresh help reply brings both phone links into reach", async () => {
  const help = "Call your local emergency number now. In Israel, call 101 for an emergency or 1201 for emotional support.";
  const { page, reply, close } = await openWays({ who: "one" });
  await page.setViewportSize({ width: 390, height: 380 });
  const tool = pane(page, "mcp");
  await tool.getByText("List tools").click();
  await tool.getByRole("combobox").waitFor();
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    for (const size of ["200%", "100%"]) {
      await page.evaluate(size => { document.documentElement.style.fontSize = size; }, size);
      for (const status of [200, 400]) {
        await tool.getByRole("textbox").fill(JSON.stringify({ text: "Plan the week", status, size, colorScheme }));
        reply.next = ({ op }) => op === "call" ? { status, json: status === 200 ? { message: help } : { help } } : undefined;
        await tool.getByRole("button", { name: "Run tool" }).click();
        await expectPhonesInReach(tool, `at ${size} in ${colorScheme} after ${status}`);
      }
    }
  }
  await close();
});

test("work that Stop all ended is not shown as a result of the agent", async () => {
  const { page, close } = await openWays({ who: "one" }, [
    { id: "b", kind: "done", words: null, job: "ended", sent: day },
    { id: "a", kind: "asks", words: "Which river?", job: "ended", sent: day, answered: true },
    { id: "c", kind: "done", words: "Booked the train", job: "other", sent: day },
  ]);
  await page.getByText("Stopped by you").waitFor();
  expect(await page.getByText("Completed").count()).toBe(1);
  expect(await page.getByLabel("Your answer").count()).toBe(0);
  await close();
});
