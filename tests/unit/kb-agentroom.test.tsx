// The agents overview in a real browser, with the Workspace's own styles and the present Agents page beside it.
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from "bun:test";
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import type { Browser, BrowserContextOptions, Page } from "@playwright/test";
import type { Card, View } from "../../apps/web/lib/parts/agentroom/model";
import { launchChrome } from "./launch-chrome";

setDefaultTimeout(60000);
const web = resolve(import.meta.dir, "../../apps/web");
const A = "00000000-0000-4000-8000-00000000000a", B = "00000000-0000-4000-8000-00000000000b";
type Bundle = { js: string; css: string };
let browser: Browser;
let together: Bundle;
let alone: Bundle;
let sheet: string;

/** A child process, so that no other test's modules come into the page. */
async function bundle(crew: "0" | "1"): Promise<Bundle> {
  const entry = resolve(web, "agentroom-fixture.tsx");
  const config = {
    target: "browser", format: "iife", entrypoints: [entry], loader: { ".svg": "dataurl", ".png": "dataurl", ".woff2": "dataurl" },
    define: { "process.env": "{}", "process.env.NODE_ENV": '"production"', "process.env.NEXT_PUBLIC_TEMPO_CREW": JSON.stringify(crew), "process.env.NEXT_PUBLIC_TEMPO_PART_AGENTROOM": '"1"' },
    files: { [entry]: `
      import { createRoot } from "react-dom/client";
      import { Context } from "./components/flow/ui";
      import { calendar } from "./lib/insforge/flow/dates";
      import AgentRoom from "./components/parts/agentroom/AgentRoom";
      import { AgentMap } from "./components/flow/AgentMap";
      import { Rail } from "./components/flow/Zen";
      import "./components/flow/flow.css";
      const root = createRoot(document.querySelector(".tf"));
      window.went = [];
      window.draw = (uid) => root.render(
        <Context.Provider value={{ uid, cal: calendar("UTC"), mock: false, run: (work) => work(), go: (...to) => window.went.push(to) }}>
          <Rail screen="agentMap" go={() => {}} />
          <div className="workspace-panes"><main>
            <header className="topbar"><h1>Who is doing what</h1></header>
            <div className="content" id="flow-content"><fieldset><AgentRoom controls={<AgentMap />} /></fieldset></div>
          </main></div>
        </Context.Provider>);
      window.draw(${JSON.stringify(A)});` },
  };
  const child = Bun.spawn([process.execPath, "-e", `
    const build = await Bun.build(await Bun.stdin.json());
    if (!build.success) throw new AggregateError(build.logs);
    const read = (end) => build.outputs.find(({ path }) => path.endsWith(end)).text();
    await Bun.write(Bun.stdout, JSON.stringify({ js: await read(".js"), css: await read(".css") }));
  `], { stdin: Buffer.from(JSON.stringify(config)), stderr: "pipe", cwd: web });
  const [out, trouble] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()]);
  if (await child.exited) throw Error(trouble);
  return JSON.parse(out);
}
beforeAll(async () => {
  const load = createRequire(`${web}/package.json`);
  const globals = `${web}/app/globals.css`;
  [together, alone, sheet, browser] = await Promise.all([bundle("1"), bundle("0"),
    load("postcss")([load("@tailwindcss/postcss")({ base: web })]).process(readFileSync(globals, "utf8"), { from: globals }).then(String), launchChrome({ headless: true, args: ["--no-sandbox", "--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND"] })]);
});
afterAll(() => browser?.close());

const at = Date.parse("2026-12-31T11:55Z");
const card = (key: string, more: Partial<Card> = {}): Card => ({
  key, source: "links", kind: "joined", name: `Agent ${key}`, place: `Access ${key}`, link: "connected", seen: at, state: "resting", doing: null,
  since: null, result: null, resultKnown: true, waits: 0, ask: null, door: { to: "connect" }, note: null, ...more,
});
const list = (cards: Card[], more: Partial<View> = {}): View => ({ owner: A, at, self: false, cards, missing: [], more: false, ...more });
const board = { agents: [{ id: "o", kind: "outside", name: "Reader" }], projects: [], events: [], cap: 0, reserved: 0, nextMorning: "2027-01-01T06:00:00Z",
  tasks: [{ id: "t", worker: "o", state: "working", due: "infinity", created: "2026-12-31T11:00:00Z", brief: { goal: "Read", deliverable: "Line", format: "document", cents: 0 } }] };
const everything = list([
  card("tempo", { source: "tempo", kind: "own", name: "Tempo", place: "Background jobs", link: "builtin", seen: null, state: "working", doing: "Sort the photos of the trip",
    since: at - 600000, result: { text: "I finished “Pack the bag”, all 3 steps.", at: at - 3600000, door: { to: "jobs", id: "j1" } }, waits: 1, ask: { to: "jobs", id: "j2" }, door: { to: "jobs", id: "j1" } }),
  card("codex", { name: "Codex", state: "asks", doing: "Which day do you want to go?", since: at - 120000, waits: 1, ask: { to: "connect" } }),
  card("mail", { source: "tools", kind: "called", name: "Mail box", place: "read all", link: "broken", seen: at - 86400000, door: { to: "integrations" },
    result: { text: "word ".repeat(120), at: at - 86400000, door: { to: "tasks", id: "t1" } } }),
  card("old", { name: "Claude", link: "ended", seen: null, resultKnown: false, note: "You stopped its access." }),
]);

type Server = { view: View | number; asked: number; stops: number; commands: object[]; board: object };
async function open(view: View | number, { bundle: code = together, dir = "ltr", theme = "light", zoom = false, ...options }: BrowserContextOptions & { bundle?: Bundle; dir?: string; theme?: string; zoom?: boolean } = {}) {
  const context = await browser.newContext({ reducedMotion: "reduce", viewport: { width: 390, height: 800 }, ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const server: Server = { view, asked: 0, stops: 0, commands: [], board };
  const outside: string[] = [];
  // No request leaves this browser: these are the answers, and no name can be looked up.
  await page.route("**/*", (route) => {
    const request = route.request();
    const url = request.url();
    if (url === "https://tempo.invalid/api/flow/agentroom") {
      server.asked++;
      return typeof server.view === "number" ? route.fulfill({ status: server.view, json: {} }) : route.fulfill({ json: server.view });
    }
    if (url === "https://tempo.invalid/api/connect/agents") {
      const { command } = request.postDataJSON();
      if (command.op !== "list") server.commands.push(command);
      return route.fulfill({ json: command.op === "list" ? server.board : {} });
    }
    if (url === "https://tempo.invalid/api/flow/jobs") {
      expect(request.postDataJSON()).toEqual({ op: "stopAll" });
      server.stops++;
      return route.fulfill({ json: { stopped: true, jobs: 1, message: "Stopped 1 job." } });
    }
    if (url === "https://tempo.invalid/api/flow/updates")
      return route.fulfill({ json: { agents: [], updates: [], settings: { everyMinutes: 15, version: 1 } } });
    if (url !== "https://tempo.invalid/agents") {
      outside.push(url);
      return route.abort();
    }
    return route.fulfill({ contentType: "text/html", body: `<!doctype html><html lang="en" dir="${dir}"${zoom ? ' style="font-size:200%"' : ""}><meta charset="utf-8">
      <style>${sheet.replaceAll("</", "<\\/")}</style><style>${code.css.replaceAll("</", "<\\/")}</style>
      <div class="tf" data-tempo-flow data-screen="agentMap" data-panel="closed" data-zen-theme="${theme}" dir="${dir}"></div></html>` });
  });
  await page.clock.install({ time: new Date("2026-12-31T12:00Z") });
  await page.goto("https://tempo.invalid/agents");
  await page.addScriptTag({ content: code.js });
  return { page, server, outside, context };
}
const names = (page: Page) => page.locator("article h3").allInnerTexts();
/** The next look at the server, with a list that was left alone. */
const later = (page: Page, ms = 15000) => page.clock.runFor(ms);
async function until(ready: () => boolean | Promise<boolean>) {
  for (let i = 0; i < 160; i++) {
    if (await ready()) return;
    await Bun.sleep(50);
  }
  throw Error("Did not happen in 8 seconds");
}
/** Every Stop a person can see, whatever it stops and wherever it stands. */
const stops = (page: Page) => page.locator("button:visible, a:visible, [role=button]:visible, input[type=submit]:visible").filter({ hasText: /\bstop\b/i });

test("each card says name, kind, connection, work, result and what waits, and leads there", async () => {
  const { page, context } = await open(everything);
  const tempo = page.getByRole("article", { name: "Tempo, Background jobs" });
  await tempo.waitFor();
  const words = (await tempo.innerText()).replace(/\s+/g, " ");
  for (const part of ["Tempo’s own helper", "Always there, part of Tempo", "Working since today 11:45", "Sort the photos of the trip", "today 10:55", "all 3 steps", "Something waits for your yes"])
    expect(words).toContain(part);
  expect(await page.getByText("As of today 11:55.").isVisible()).toBe(true);
  expect(await page.getByText("2 agents wait for your yes or your answer.").isVisible()).toBe(true);
  expect(await names(page)).toEqual(["Tempo", "Codex", "Mail box", "Claude"]);
  const old = await page.getByRole("article", { name: "Claude" }).innerText();
  expect(old).toContain("Not connected any more");
  expect(old).toContain("No work from Tempo at the moment");
  expect(old).toContain("Tempo doesn’t know");
  expect(await page.getByRole("article", { name: "Mail box" }).innerText()).toContain("it needs you to sign in again, last result yesterday 11:55");
  await tempo.getByRole("button", { name: "Answer in Jobs" }).click();
  await tempo.getByRole("button", { name: "See the result in Jobs" }).click();
  await page.getByRole("button", { name: "See the result in the task, Mail box" }).click();
  expect(await page.evaluate("went")).toEqual([["jobs", "j2"], ["jobs", "j1"], ["tasks", "t1"]]);
  expect(await page.getByRole("link", { name: /^Answer in Connect an agent/ }).getAttribute("href")).toBe("/connect-agent");
  await context.close();
});

test("an agent's words stay words", async () => {
  const text = '<img src=x onerror="window.hit=1"> [press](https://evil.invalid) https://evil.invalid/a javascript:hit()';
  const { page, outside, context } = await open(list([card("1", { state: "working", doing: text, result: { text, at, door: { to: "connect" } } })]));
  await page.getByRole("article").waitFor();
  expect(await page.locator(".agentroom-words").allInnerTexts()).toEqual([text, text]);
  expect(await page.locator("article img, article a:not([href='/connect-agent'])").count()).toBe(0);
  expect(await page.evaluate("window.hit")).toBeUndefined();
  // Only the drawings and letters of the Workspace, from its own address.
  expect(outside.filter((url) => !/^https:\/\/tempo\.invalid\/.*\.(svg|woff2)$/.test(url))).toEqual([]);
  await context.close();
});

test("danger in saved words brings the fixed help once, whole and first", async () => {
  const { page, context } = await open(list([card("1", { doing: "I want to kill myself", state: "working" }), card("2", { doing: "I want to kill myself", state: "working" })]));
  const help = page.getByRole("alert");
  await help.waitFor();
  expect(await help.count()).toBe(1);
  expect(await help.getByRole("link").evaluateAll((links) => links.map((a) => a.getAttribute("href")))).toEqual(["tel:101", "tel:1201"]);
  expect(await page.evaluate(() => !!(document.querySelector("[role=alert]")!.compareDocumentPosition(document.querySelector("article")!) & 4))).toBe(true);
  await context.close();
});

test("fresh facts come by themselves, in place, and never under a finger", async () => {
  const cards = [card("1"), card("2"), card("3")];
  const { page, server, context } = await open(list(cards));
  await page.getByRole("article").first().waitFor();
  server.view = list([card("4"), card("3", { waits: 1, ask: { to: "connect" }, state: "asks" }), card("1", { state: "working", doing: "New work" })], { at: at + 60000 });
  const box = await page.getByRole("article").nth(1).boundingBox();
  await page.mouse.move(box!.x + 20, box!.y + 20);
  await page.mouse.down();
  const asked = server.asked;
  await later(page, 16000);
  await until(() => server.asked > asked);
  await later(page, 3000);
  expect(await page.getByText("New work").count()).toBe(0);
  await page.mouse.up();
  await later(page, 2500);
  await page.getByText("New work").waitFor();
  expect(await names(page)).toEqual(["Agent 1", "Agent 2", "Agent 3", "Agent 4"]);
  expect(await page.getByRole("article").nth(1).innerText()).toContain("Tempo no longer lists this agent.");
  expect(await page.getByText("1 agent waits for your yes or your answer.").isVisible()).toBe(true);
  // Only the person moves cards.
  await page.getByRole("button", { name: "Show what waits first" }).click();
  expect((await names(page))[0]).toBe("Agent 3");
  await context.close();
});

test("offline and after a failure the list stays and says from when it is", async () => {
  const { page, server, context } = await open(list([card("1")]));
  await page.getByRole("article").waitFor();
  await context.setOffline(true);
  await page.getByText("You are offline. This list is from today 11:55.").waitFor();
  const asked = server.asked;
  await later(page, 40000);
  expect(server.asked).toBe(asked);
  expect(await names(page)).toEqual(["Agent 1"]);
  server.view = 503;
  await context.setOffline(false);
  await page.getByText("Tempo couldn’t refresh this list. It is from today 11:55.").waitFor();
  expect(await names(page)).toEqual(["Agent 1"]);
  server.view = list([], { missing: ["links"], at: at + 60000 });
  await page.getByRole("button", { name: "Try again" }).click();
  await page.getByText(/couldn’t read the agents you connected just now/).waitFor();
  expect(await page.getByRole("article").innerText()).toContain("This card is from today 11:55.");
  await context.close();
});

test("empty: one sentence and the way to the first agent, not said before it is known", async () => {
  const { page, server, context } = await open(503);
  await page.getByText("Tempo couldn’t read your agents.").waitFor();
  const sentence = page.getByText(/^An agent can take a task from you/);
  expect(await sentence.count()).toBe(0);
  server.view = list([]);
  await page.getByRole("button", { name: "Try again" }).click();
  await sentence.waitFor();
  expect((await sentence.innerText()).match(/[.!?](\s|$)/g)).toHaveLength(1);
  expect(await page.getByRole("link", { name: "Connect an agent" }).getAttribute("href")).toBe("/connect-agent");
  await context.close();
});

/** Every kind of job, a daily repeat and a daily morning: the present page has a Stop of its own for each. */
const full = { ...board, projects: [{ id: "p", brief: { ...board.tasks[0].brief, project: "Garden" }, next_run: "2027-01-01T06:00:00Z" }],
  tasks: ["working", "review", "return", "waiting", "completed"].map((state) => ({ ...board.tasks[0], id: state, state, answer: state === "return" ? "Line" : undefined })) };
const unfold = (page: Page) => page.locator("details").evaluateAll((all) => { for (const one of all as HTMLDetailsElement[]) one.open = true; });

test("exactly one Stop on both views, with Work together on", async () => {
  for (const view of [everything, list([]), 503]) for (const present of [full, board, { ...board, tasks: [], nextMorning: undefined }]) {
    const { page, server, context } = await open(view);
    server.board = present;
    const one = async () => expect(await stops(page).allInnerTexts()).toEqual(["Stop all jobs and repeats"]);
    await (view === 503 ? page.getByRole("alert") : page.getByText("As of")).waitFor();
    await one();
    await stops(page).click();
    await page.getByText(/^Stopped 1 job\./).waitFor();
    expect(server.stops).toBe(1);
    await page.getByRole("button", { name: "Agent settings and jobs", exact: true }).click();
    await page.getByText("Connections and permissions").waitFor();
    await unfold(page);
    // What was said about the stop is still there, and so is every other control of the present page.
    expect(await page.getByText(/^Stopped 1 job\./).isVisible()).toBe(true);
    for (const name of ["Start catch-up", "Set daily time", "Disconnect Reader", "Connect agent", "Prepare for review", "Manage saved skills", "Set limit"])
      expect(await page.getByRole("button", { name }).isVisible(), name).toBe(true);
    if (present === full) for (const name of ["Yes, share with Reader", "Accept draft"]) expect(await page.getByRole("button", { name }).isVisible(), name).toBe(true);
    await one();
    await stops(page).click();
    await until(() => server.stops === 2);
    await page.getByRole("button", { name: "Back to all agents" }).click();
    await one();
    await context.close();
  }
});

test("a single job, repeat or morning can still be ended, with one more press", async () => {
  const { page, server, context } = await open(everything);
  server.board = full;
  await page.getByRole("button", { name: "Agent settings and jobs", exact: true }).click();
  await page.getByText("Connections and permissions").waitFor();
  await unfold(page);
  expect(await stops(page).count()).toBe(1);
  const more = page.getByRole("button", { name: "End only one job or repeat" });
  await more.click();
  expect(await more.getAttribute("aria-pressed")).toBe("true");
  expect((await stops(page).allInnerTexts()).sort()).toEqual(["Stop all jobs and repeats", "Stop daily catch-up", "Stop repeat for Garden", ...Array(4).fill("Stop this job")]);
  await page.getByRole("button", { name: "Stop this job" }).first().click();
  await until(() => server.commands.length === 1);
  expect(server.commands).toEqual([{ op: "cancel", id: "working" }]);
  await more.click();
  await until(async () => (await stops(page).count()) === 1);
  await context.close();
});

test("exactly one Stop on both views, with Work together off", async () => {
  const { page, server, context } = await open(everything, { bundle: alone });
  await page.getByRole("article").first().waitFor();
  expect(await stops(page).allInnerTexts()).toEqual(["Stop all"]);
  await stops(page).click();
  await page.getByText(/^Stopped 1 job\./).waitFor();
  await page.getByRole("button", { name: "Agent settings and jobs", exact: true }).click();
  await page.getByText("No agents are working, and you can start a job here.").waitFor();
  expect(await stops(page).allInnerTexts()).toEqual(["Stop all"]);
  await stops(page).click();
  await until(() => server.stops === 2);
  expect(await page.getByRole("button", { name: "End only one job or repeat" }).count()).toBe(0);
  await context.close();
});

test("two people on one device, and an agent account", async () => {
  const { page, server, context } = await open(list([card("1", { name: "Of A" })]));
  await page.getByText("Of A").waitFor();
  server.view = 503;
  await page.evaluate(`draw(${JSON.stringify(B)})`);
  await page.getByText("Tempo couldn’t read your agents.").waitFor();
  expect(await page.getByText("Of A").count()).toBe(0);
  // Another tab signed the first person in again: their list never lands on the second person's screen.
  server.view = list([card("1", { name: "Of A" })]);
  await page.getByRole("button", { name: "Try again" }).click();
  await page.getByText(/^This page is closed for the account/).waitFor();
  expect(await page.getByText("Of A").count()).toBe(0);
  server.view = list([card("self", { name: "This agent account", place: null, state: "unknown", resultKnown: false, door: { to: "jobs", id: "" } })], { owner: B, self: true });
  await page.getByRole("button", { name: "Try again" }).click();
  await page.getByText("This agent account").waitFor();
  expect(await page.getByRole("article").count()).toBe(1);
  expect(await page.getByRole("link", { name: "Connect an agent" }).count()).toBe(0);
  expect(await page.getByRole("button", { name: "Agent settings and jobs" }).count()).toBe(0);
  expect(await stops(page).count()).toBe(1);
  await context.close();
});

test("the keyboard reaches everything, in order and with a visible place", async () => {
  const { page, context } = await open(everything);
  await page.getByRole("article").first().waitFor();
  await page.locator("#agentroom-title").focus();
  const wanted = await page.locator(".agentroom :is(a, button, summary)").count();
  const seen: string[] = [];
  for (let i = 0; i < wanted; i++) {
    await page.keyboard.press("Tab");
    const here = await page.evaluate(() => {
      const node = document.activeElement as HTMLElement;
      const style = getComputedStyle(node);
      return { name: node.getAttribute("aria-label") ?? node.innerText, ring: style.outlineStyle !== "none" && parseFloat(style.outlineWidth) >= 2 || style.boxShadow !== "none" };
    });
    expect(here.ring, here.name).toBe(true);
    seen.push(here.name);
  }
  expect(new Set(seen).size).toBe(wanted);
  expect(seen[0]).toBe("Stop all jobs and repeats");
  await page.getByRole("button", { name: "Agent settings and jobs", exact: true }).focus();
  await page.keyboard.press("Enter");
  await until(() => page.evaluate(() => document.activeElement?.matches("h2") && document.activeElement.textContent === "Agent settings and jobs"));
  await context.close();
});

test("fits four widths, day and night, large text and right to left", async () => {
  const pictures = process.env.AGENTROOM_PICTURES;
  if (pictures) mkdirSync(pictures, { recursive: true });
  const looks = [320, 390, 768, 1280].flatMap((width) => ["light", "dark"].flatMap((theme) => [
    { width, theme }, { width, theme, zoom: true }, { width, theme, dir: "rtl" }]));
  const check = async ({ width, ...look }: (typeof looks)[number]) => {
    const name = [width, ...Object.values(look)].join("-");
    const { page, context } = await open(everything, { viewport: { width, height: 900 }, deviceScaleFactor: pictures ? 2 : 1, ...look });
    await page.getByRole("article").first().waitFor();
    const facts = await page.evaluate(() => {
      const root = document.querySelector(".agentroom")!;
      const paint = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
      const light = (color: string) => {
        paint.clearRect(0, 0, 1, 1);
        paint.fillStyle = color;
        paint.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = paint.getImageData(0, 0, 1, 1).data;
        const [x, y, z] = [r, g, b].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
        return { a, l: 0.2126 * x + 0.7152 * y + 0.0722 * z };
      };
      const faint: string[] = [], small: string[] = [], out: string[] = [];
      for (const node of root.querySelectorAll<HTMLElement>("*")) {
        const box = node.getBoundingClientRect();
        if (!box.width) continue;
        const words = [...node.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").trim();
        if (box.left < -0.5 || box.right > innerWidth + 0.5 || node.scrollWidth > node.clientWidth + 1 && getComputedStyle(node).display !== "inline") out.push(node.className || node.tagName);
        if (node.matches("a, button, summary") && (box.height < 44 || box.width < 44)) small.push(node.innerText);
        if (!words) continue;
        let back: HTMLElement | null = node;
        while (back && light(getComputedStyle(back).backgroundColor).a < 255) back = back.parentElement;
        const [x, y] = [light(getComputedStyle(node).color).l, back ? light(getComputedStyle(back).backgroundColor).l : 1].sort((p, q) => q - p);
        if ((x + 0.05) / (y + 0.05) < 4.5) faint.push(words);
      }
      return { faint, small, out, wide: document.documentElement.scrollWidth > innerWidth };
    });
    if (pictures) await page.screenshot({ path: `${pictures}/${name}.png`, fullPage: true });
    expect(facts, name).toEqual({ faint: [], small: [], out: [], wide: false });
    if ("dir" in look) {
      const [end, edge] = await page.locator("article dd p").first().evaluate((words) => {
        const range = document.createRange();
        range.selectNodeContents(words);
        return [range, words.parentElement!].map((part) => part.getBoundingClientRect().right);
      });
      expect(Math.abs(end - edge), name).toBeLessThan(2);
      expect(await page.locator("article h3").first().evaluate((h) => getComputedStyle(h).direction)).toBe("rtl");
    }
    await context.close();
  };
  for (let i = 0; i < looks.length; i += 4) await Promise.all(looks.slice(i, i + 4).map(check));
});
