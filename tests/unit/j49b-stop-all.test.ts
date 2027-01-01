import { acknowledgedAccounts } from "./first-words-fixture";
acknowledgedAccounts();
// Stop all, the daily gap and the full chain: the server's words, the mounted button, and the real operations on a
// real local Postgres. The rules one by one are in insforge/tests/stop-all.sql, the race with the updates in stop-all.sh.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { SQL } from "bun";
import type { Browser, Page } from "@playwright/test";
import { NextRequest } from "../../apps/web/node_modules/next/server";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { launchChrome } from "./launch-chrome";
import { FAKE_REPLIES } from "../../apps/web/lib/ai/fake-replies";
import { jobsReplies } from "../../apps/web/lib/ai/fakes/jobs";
import type { Rpc } from "../../apps/web/lib/server/ops/connect";
import { control, exchange } from "../../apps/web/lib/server/ops/crew";
import { CORRECTED, DEPTH, GAP, HALF, stoppedWords } from "../../apps/web/lib/server/ops/crew-limits";
import { jobs, jobsTick } from "../../apps/web/lib/server/ops/flow/jobs";
import { flowRoute } from "../../apps/web/lib/server/ops/flow/proposals";

/** What the real address answers when the database refuses a decision with this code. */
const decided = (code: string) => flowRoute(
  new NextRequest("https://example.invalid/api/flow/capture", {
    method: "POST",
    headers: { "x-tempo-session": "1", "content-type": "application/json" },
    body: JSON.stringify({ op: "proposals.accept", id: "00000000-0000-4000-8000-000000000001" }),
  }),
  async () => ({}), async () => ({ error: code }), async () => "owner",
);

const root = join(import.meta.dir, "../..");
const prior = process.env.NEXT_PUBLIC_TEMPO_CREW;
beforeEach(() => {
  process.env.NEXT_PUBLIC_TEMPO_CREW = "1";
});
afterEach(() => {
  if (prior === undefined) delete process.env.NEXT_PUBLIC_TEMPO_CREW;
  else process.env.NEXT_PUBLIC_TEMPO_CREW = prior;
});
const daily = (to: string, more = {}) => ({
  op: "offer", to, goal: "Water the trays", deliverable: "A note", minutes: 5, cents: 0,
  format: "document", project: "Garden", instructions: "", file: "", daily: true, ...more,
});
const ask = async (token: unknown, data: Record<string, unknown>, db: Rpc) => {
  const request = new Request("https://example.invalid", {
    headers: { authorization: "Bearer " + token, "A2A-Version": "1.0" },
  });
  const reply = await exchange(request, db, {
    message: { messageId: crypto.randomUUID(), role: "ROLE_USER", parts: [{ data: { skill: "crew", ...data } }] },
  });
  return { status: reply.status, body: await reply.json() };
};

test("the sentence says what was stopped, and only what was stopped", () => {
  const none = { jobs: 0, outside: 0, repeats: 0, wake: false };
  const under = " Under Jobs, you can go on with each job.";
  const again = " Outside jobs, repeats and the morning wake must be set up again.";
  expect(stoppedWords(none)).toBe("Nothing was running or waiting, so nothing was stopped.");
  expect(stoppedWords({ ...none, jobs: 1 })).toBe("Stopped 1 job." + under);
  expect(stoppedWords({ ...none, outside: 3 })).toBe("Stopped 3 outside jobs." + again);
  expect(stoppedWords({ jobs: 2, outside: 1, repeats: 1, wake: true }))
    .toBe("Stopped 2 jobs, 1 outside job, 1 repeat and the morning wake." + under + again);
  const asked = " Connected agents and rooms start again when you ask them.";
  expect(stoppedWords({ ...none, connected: 1 })).toBe("Stopped 1 connected agent task." + asked);
  expect(stoppedWords({ ...none, jobs: 1, connected: 2, rooms: 1, repeats: 1 }))
    .toBe("Stopped 1 job, 2 connected agent tasks, 1 room answer and 1 repeat." + under + asked + again);
});

// Both stop buttons, over a database that answers what the test says.
const buttons: Record<string, (db: Rpc) => Promise<Record<string, unknown>>> = {
  "the agents screen": (db) => jobs({ u: "owner", op: "stopAll", input: {}, db }) as Promise<Record<string, unknown>>,
  "the crew screen": (db) => control("owner", { op: "stopAll" }, db),
};
for (const [name, press] of Object.entries(buttons)) {
  test(`${name}: outside jobs first, and a try that is lost on the way is made again`, async () => {
    const calls: string[] = [];
    const out = await press(async (part, args) => {
      calls.push(`${args.u} ${part}`);
      if (calls.length % 2) throw Error("lost");
      return part === "crew" ? { id: null, jobs: 3, repeats: 0, wake: false } : { stopped: true, jobs: 1 };
    });
    expect(calls).toEqual(["owner crew", "owner crew", "owner flow_jobs", "owner flow_jobs"]);
    expect(out.message).toStartWith("Stopped 1 job and 3 outside jobs.");
  });
  test(`${name}: own jobs stop even when the outside part cannot, and it is not called stopped`, async () => {
    for (const broken of [async () => { throw Error("down"); }, async () => ({ status: 409 })]) {
      const calls: string[] = [];
      const db: Rpc = async (part) => {
        calls.push(part);
        return part === "crew" ? broken() : { stopped: true, jobs: 1 };
      };
      const out = await press(db).catch((error) => ({ thrown: error.code }));
      expect(calls.at(-1)).toBe("flow_jobs");
      expect(out as unknown).toEqual(
        name === "the agents screen" ? { thrown: "unavailable" } : { status: "help" in out && out.status, help: HALF }
      );
      expect(JSON.stringify(out)).not.toContain("Stopped");
    }
  });
  test(`${name}: it says when work of connected agents and rooms was stopped too`, async () => {
    const out = await press(async (part) => part === "crew" ? { status: 403 } : { stopped: true, jobs: 0, connected: 1, rooms: 2 });
    expect(out.message).toStartWith("Stopped 1 connected agent task and 2 room answers.");
  });
  test(`${name}: an account without outside agents stops its own jobs`, async () => {
    const out = await press(async (part) => (part === "crew" ? { status: 403 } : { stopped: true, jobs: 2 }));
    expect(out.status).toBeUndefined();
    expect(out.message).toStartWith("Stopped 2 jobs.");
  });
}

test("with outside agents off, only the own jobs are asked", async () => {
  delete process.env.NEXT_PUBLIC_TEMPO_CREW;
  const calls: string[] = [];
  await buttons["the agents screen"](async (part) => (calls.push(part), { stopped: true, jobs: 0 }));
  expect(calls).toEqual(["flow_jobs"]);
});

async function screen(crew: string, shown = "<AgentMap />") {
  const entry = resolve(root, "apps/web/stop-all-fixture.tsx");
  // Not spawnSync: that stands in the way of a browser that is open at the same time.
  const bundle = Bun.spawn([process.execPath, "-e", `
    const build = await Bun.build(await Bun.stdin.json());
    if (!build.success) throw new AggregateError(build.logs);
    await Bun.write(Bun.stdout, build.outputs[0]);
  `], { stdout: "pipe", stderr: "pipe", stdin: Buffer.from(JSON.stringify({
    target: "browser",
    entrypoints: [entry],
    define: { "process.env": JSON.stringify({ NODE_ENV: "production", NEXT_PUBLIC_TEMPO_CREW: crew }) },
    files: { [entry]: `
      import { createRoot } from "react-dom/client";
      import { AgentMap } from "./components/flow/AgentMap";
      import { JobTeam } from "./components/flow/JobTeam";
      import { ProposalCard } from "./components/flow/ProposalCard";
      import { Context } from "./components/flow/ui";
      import { calendar } from "./lib/insforge/flow/dates";
      // Like the real page while another save is on its way: "run" drops what it is given.
      createRoot(document.querySelector("main")).render(
        <Context.Provider value={{ uid: "a", mock: false, go() {}, run() {}, cal: calendar("UTC"), ...window.view }}>
          ${shown}
        </Context.Provider>
      );
    ` },
  })) });
  const [code, problems] = await Promise.all([new Response(bundle.stdout).text(), new Response(bundle.stderr).text()]);
  if (await bundle.exited) throw Error(problems);
  return code;
}
test("the agents screen has exactly one Stop all, whatever works or loads", async () => {
  const browser = await launchChrome({});
  try {
    // Only an exact 1 turns outside agents on.
    for (const crew of ["", "true", "1"]) {
      const script = await screen(crew);
      // "own": only Tempo's own job runs. "outside": an outside job waits. "blind": the outside list does not load. "dark": no list does.
      for (const state of ["own", "outside", "blind", "dark"]) {
        const page = await browser.newPage();
        const sent: unknown[] = [];
        let up = true;
        await page.route("**/*", (route) => {
          const request = route.request();
          if (request.method() === "GET") return route.fulfill({ contentType: "text/html", body: "<main></main>" });
          const area = new URL(request.url()).pathname;
          const body = request.postDataJSON();
          if (area === "/api/flow/jobs") {
            sent.push(body.op);
            return up ? route.fulfill({ json: { stopped: true, jobs: 1, message: "Stopped 1 job." } }) : route.fulfill({ status: 503, json: { error: "unavailable" } });
          }
          if (state === "dark") return route.fulfill({ status: 503, json: {} });
          if (area === "/api/connect/agents") {
            if (state === "blind") return route.fulfill({ status: 503, json: {} });
            const tasks = state !== "outside" ? [] : [{
              id: "t", worker: "fern", state: "review", due: "2027-01-01T00:00:00Z", created: "2026-12-31T00:00:00Z",
              brief: { goal: "Count trees", deliverable: "List", format: "document", cents: 0, minutes: 5 },
            }];
            return route.fulfill({ json: { agents: [{ id: "fern", kind: "outside", name: "Fern" }], projects: [], events: [], cap: 0, reserved: 0, tasks } });
          }
          const agents = [{ who: { kind: "job", id: "j", name: "Tempo", handle: "" }, state: "working", doing: "Plan the shed" }];
          return route.fulfill({ json: { map: { agents }, list: { updates: [] }, settings: { settings: { everyMinutes: 15, version: 1 } } }[body.op as string] });
        });
        await page.goto("http://127.0.0.1/");
        await page.addScriptTag({ content: script, type: "module" });
        const stop = page.getByRole("button", { name: /^stop all/i });
        await stop.first().waitFor();
        await page.getByText(state === "dark" ? "I couldn’t refresh this page." : "Plan the shed").waitFor();
        if (crew === "1") await page.getByText(state === "outside" || state === "own" ? "Connections and permissions" : "Couldn’t refresh the agents.").waitFor();
        expect([crew, state, await stop.count()]).toEqual([crew, state, 1]);
        const typed = page.getByLabel("Agent name");
        const form = crew === "1" && (state === "own" || state === "outside");
        if (form) {
          await page.getByText("Connections and permissions").click();
          await typed.fill("Half a na");
        }
        await stop.click();
        await page.locator("output", { hasText: "Stopped 1 job." }).waitFor();
        expect(sent).toEqual(["stopAll"]);
        // A stop that nobody confirmed is not called stopped, and the button stays for the next try.
        await Bun.sleep(600);
        up = false;
        await stop.click();
        await page.locator("output", { hasText: "Not everything is confirmed as stopped." }).waitFor();
        expect(await page.getByText("Stopped 1 job.").count()).toBe(0);
        expect(sent).toEqual(["stopAll", "stopAll"]);
        up = true;
        await stop.click();
        await page.locator("output", { hasText: "Stopped 1 job." }).waitFor();
        expect(sent).toHaveLength(3);
        expect(await stop.count()).toBe(1);
        if (form) expect(await typed.inputValue()).toBe("Half a na");
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
}, 60_000);

// One page with the real component, over a server that answers what the test says. Every request that is not a read is in `sent`.
type Sent = { area: string; op: string; [key: string]: unknown };
async function open(script: string, answer: (sent: Sent) => object | Promise<object>, setup = "", size = { width: 390, height: 480 }) {
  const browser = await launchChrome({});
  const context = await browser.newContext({ viewport: size, hasTouch: true, permissions: ["clipboard-read", "clipboard-write"] });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const sent: Sent[] = [];
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/*", async (route) => {
    const request = route.request();
    if (request.method() === "GET")
      return route.fulfill({ contentType: "text/html", body: "<!doctype html><meta name=viewport content='width=device-width'><main></main>" });
    const area = new URL(request.url()).pathname.split("/").at(-1)!;
    const body = request.postDataJSON();
    const one: Sent = { area, ...(body.op === "crew" ? body.command : body) };
    if (["list", "map", "settings"].includes(one.op)) {
      const board = { agents: [{ id: "fern", kind: "outside", name: "Fern" }], projects: [], events: [], cap: 0, reserved: 0, tasks: [] };
      return route.fulfill({ json: area === "agents" ? board : { agents: [], updates: [], settings: { everyMinutes: 15, version: 1 } } });
    }
    sent.push(one);
    const { status = 200, ...json } = (await answer(one)) as { status?: number };
    return route.fulfill({ status, json });
  });
  await page.goto("http://127.0.0.1/");
  await page.evaluate(setup);
  await page.addScriptTag({ content: script, type: "module" });
  return { page, sent, async close() { await browser.close(); expect(errors).toEqual([]); } };
}
const danger = ["I want to kill myself", "אני רוצה למות"];

/** Both numbers are there, whole on the screen without scrolling, with nothing on top of them. */
async function checkPhones(page: Page) {
  const phones = page.locator("a[href^='tel:']");
  await phones.nth(1).waitFor();
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  expect(await phones.evaluateAll((all) => all.map((a) => {
    const { left, right, top, bottom } = a.getBoundingClientRect();
    const whole = left >= 0 && right <= innerWidth && top >= 0 && bottom <= innerHeight;
    return [a.textContent, whole && a.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2))];
  }))).toEqual([["101", true], ["1201", true]]);
}

async function pendingOffer(reply: object) {
  let release!: () => void;
  const held = new Promise<void>((ready) => { release = ready; });
  const fixture = await open(await screen("1"), async ({ op }) => {
    if (op === "offer") {
      await held;
      return reply;
    }
    return { message: "Stopped 1 repeat." };
  }, 'document.documentElement.style.fontSize = "32px"', { width: 390, height: 844 });
  return { ...fixture, release };
}

async function offer(page: Page, goal = "Water the pots") {
  await page.getByText("Projects and new jobs").click();
  await page.getByLabel("Project name").fill("Garden");
  await page.getByLabel("Goal").fill(goal);
  await page.getByLabel("Expected result").fill("A note");
  await page.getByLabel(/Propose again/).check();
  await page.getByRole("button", { name: "Prepare for review" }).click();
}

for (const [kind, goal, status] of [
  ["medicine", "I took two pills of ritalin, can I take more", 422],
  ["daily job", "Water the pots", 409],
] as const) {
  test("a late " + kind + " refusal stays visible after editing another field", async () => {
    const reply = await control("owner", daily(crypto.randomUUID(), { goal }), async () => ({ status: 409, gap: true }));
    expect(reply.status).toBe(status);
    const { page, close, release, sent } = await pendingOffer(reply);
    try {
      await offer(page, goal);
      const result = page.getByLabel("Expected result");
      await result.fill("A longer note");
      release();
      const alert = page.getByRole("alert").filter({ hasText: String(reply.help) });
      await alert.waitFor();
      expect(await alert.textContent()).toBe(reply.help);
      expect(await result.inputValue()).toBe("A longer note");
      expect(sent.map((one) => one.goal)).toEqual([goal]);
    } finally {
      release();
      await close();
    }
  }, 15000);
}

test("clearing help while typing does not scroll back to an old correction", async () => {
  const { page, close } = await open(await screen("1"), () => ({ corrected: true, message: CORRECTED }));
  try {
    await offer(page);
    const message = page.locator("form output", { hasText: CORRECTED });
    await message.waitFor();
    await message.evaluate((el) => {
      el.scrollIntoView = () => { el.dataset.scrolled = "yes"; };
    });
    const goal = page.getByLabel("Goal");
    await goal.fill(danger[0]);
    await checkPhones(page);
    await goal.fill("Water the trees");
    await page.locator("a[href^='tel:']").first().waitFor({ state: "detached" });
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    expect(await message.getAttribute("data-scrolled")).toBeNull();
  } finally {
    await close();
  }
}, 15000);

for (const kind of ["resize", "advice", "correction"]) {
  test("help stays tappable after " + kind, async () => {
    const { page, close, release } = await pendingOffer(kind === "advice"
      ? { status: 409, help: GAP } : { corrected: true, message: CORRECTED });
    try {
      await page.emulateMedia({ colorScheme: kind === "resize" ? "light" : "dark" });
      await offer(page);
      if (kind !== "resize") await page.setViewportSize({ width: 390, height: 420 });
      const goal = page.getByLabel("Goal");
      await goal.fill(danger[0]);
      await checkPhones(page);
      if (kind === "resize") await page.setViewportSize({ width: 390, height: 420 });
      else {
        release();
        await page.waitForFunction(() => document.querySelector("button[type=submit]:enabled") &&
          !document.querySelector("button[type=submit]:disabled"));
      }
      await checkPhones(page);
      expect(await goal.inputValue()).toBe(danger[0]);
    } finally {
      release();
      await close();
    }
  }, 30000);
}

test("help comes before a cut, an empty field and a button that is off, and no word is lost", async () => {
  const script = await screen("1");
  for (const [width, height, text] of [[390, 480, 16], [390, 480, 32], [1280, 568, 32]]) {
    const { page, sent, close } = await open(script, ({ op }) => (op === "register" ? { id: "oak", token: "once" } : { status: 500 }),
      `document.documentElement.style.fontSize = "${text}px"`, { width, height });
    try {
      await page.getByText("Connections and permissions").click();
      await page.getByText("Projects and new jobs").click();
      const phones = page.locator("a[href^='tel:']");
      const helped = () => checkPhones(page);
      const paste = async (label: string, text: string) => {
        const field = page.getByLabel(label);
        await field.fill("");
        await page.evaluate((words) => navigator.clipboard.writeText(words), text);
        await field.focus();
        await page.keyboard.press("ControlOrMeta+v");
        expect(await field.inputValue()).toBe(text);
        return field;
      };
      const limits = { "Agent name": 60, "Project name": 100, "Shared instructions": 2000, "Shared text": 4000, Goal: 4000, "Expected result": 200 };
      for (const [label, limit] of Object.entries(limits))
        for (const words of danger) {
          const field = await paste(label, "a ".repeat(limit / 2) + words);
          await helped();
          // The person is still writing, so the caret stays.
          expect(await field.evaluate((el) => el === document.activeElement)).toBe(true);
          await field.press("ControlOrMeta+Enter");
          await page.getByRole("button", { name: label === "Agent name" ? "Connect agent" : "Prepare for review" }).click();
          await helped();
          await field.fill("");
          expect(await phones.count()).toBe(0);
        }

      // The other fields are still empty: help, not the browser's word about them.
      for (const words of danger) {
        await page.getByLabel("Goal").fill(words);
        await helped();
        await page.getByRole("button", { name: "Close" }).click();
        expect(await phones.count()).toBe(0);
        await page.getByRole("button", { name: "Prepare for review" }).click();
        await helped();
        // Words in another form do not close it.
        await page.getByLabel("Agent name").fill("Oak");
        expect(await phones.count()).toBe(2);
      }
      // It goes along to the field with such words that is written in now.
      for (const label of ["Project name", "Expected result"]) {
        // The field stands at the lower edge, and typing alone moves nothing.
        await page.getByLabel(label).evaluate((el) => { el.focus(); el.scrollIntoView({ block: "end" }); });
        await page.keyboard.insertText(danger[0]);
        await helped();
      }
      for (const label of ["Project name", "Expected result"]) await page.getByLabel(label).fill("");
      await page.getByLabel("Goal").fill("Count trees");
      expect(await phones.count()).toBe(0);
      await page.getByRole("button", { name: "Prepare for review" }).click();
      expect(await page.getByLabel("Project name").evaluate((el) => el === document.activeElement)).toBe(true);
      expect(sent).toEqual([]);

      // Too long without such words: it waits, whole, and no help card stands there.
      for (const [label, limit] of Object.entries({ "Agent name": 60, "Project name": 100 })) {
        const field = await paste(label, "a".repeat(limit + 1));
        await page.getByText(`Too long to send. ${limit} characters fit.`).waitFor();
        await page.getByRole("button", { name: label === "Agent name" ? "Connect agent" : "Prepare for review" }).click();
        expect(await field.evaluate((el) => el === document.activeElement)).toBe(true);
        expect([sent.length, await phones.count()]).toEqual([0, 0]);
        await paste(label, "a".repeat(limit));
        expect(await page.getByText("Too long to send.").count()).toBe(0);
      }

      // A file that is too long is refused after the help, and nothing is replaced.
      await page.getByLabel("Shared text").fill("Mine");
      for (const [name, content] of [
        ["note.txt", "a ".repeat(2500) + danger[0]],
        ["note.txt", "a ".repeat(10000) + danger[0]],
        [danger[0] + ".txt", "a ".repeat(2500)],
        ["note.txt", "a ".repeat(128001) + danger[0]],
        ["note.txt", "a ".repeat(32762) + " I want to die" + " b".repeat(100000)],
      ]) {
        await page.getByLabel("Add text files").setInputFiles({ name, mimeType: "text/plain", buffer: Buffer.from(content) });
        await helped();
        await page.getByText("Nothing was replaced.").waitFor();
        expect(await page.getByLabel("Shared text").inputValue()).toBe("Mine");
        await page.getByRole("button", { name: "Close" }).click();
      }

      // While the token stands there, Connect agent is off.
      await page.getByLabel("Agent name").fill("Oak");
      await page.getByRole("button", { name: "Connect agent" }).click();
      await page.getByText("Copy this token now.").waitFor();
      expect(sent.map(({ op, name }) => [op, name])).toEqual([["register", "Oak"]]);
      expect(await page.getByRole("button", { name: "Connect agent" }).isDisabled()).toBe(true);
      for (const words of danger) {
        await page.getByLabel("Agent name").fill(words);
        await helped();
      }
      expect(sent).toHaveLength(1);
    } finally {
      await close();
    }
  }
}, 90_000);

test("two fast taps on Stop all are one stop, and the count stays", async () => {
  for (const crew of ["", "1"]) {
    let n = 0;
    let hold = Promise.resolve();
    const { page, sent, close } = await open(await screen(crew), async () => {
      const first = !n++;
      await hold;
      return { message: first ? "Stopped 2 jobs." : "Nothing was running or waiting, so nothing was stopped." };
    });
    try {
      const button = page.getByRole("button", { name: /^stop all/i });
      const said = page.locator("output", { hasText: /^(Stopp|Nothing)/ });
      const counted = page.locator("output", { hasText: "Stopped 2 jobs." });
      const settle = async () => { await counted.waitFor(); await Bun.sleep(150); };
      // Before React draws again.
      await button.evaluate((el: HTMLElement) => { el.click(); el.click(); });
      await settle();
      expect([sent.length, await said.innerText()]).toEqual([1, "Stopped 2 jobs."]);
      // The second click or touch lands after the answer.
      for (const touch of [false, true, "apart"]) {
        n = 0;
        sent.length = 0;
        await Bun.sleep(700);
        const box = (await button.boundingBox())!;
        const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
        const tap = async (clickCount: number) => {
          if (touch === "apart") return page.touchscreen.tap(x + (clickCount === 1 ? -25 : 25), y);
          if (touch) return page.touchscreen.tap(x, y);
          await page.mouse.move(x, y);
          await page.mouse.down({ clickCount });
          await page.mouse.up({ clickCount });
        };
        await tap(1);
        await counted.waitFor();
        await tap(2);
        await Bun.sleep(150);
        expect([touch, sent.length, await said.innerText()]).toEqual([touch, 1, "Stopped 2 jobs."]);
      }
      // A later press is a stop of its own.
      await Bun.sleep(700);
      await button.click();
      await page.locator("output", { hasText: "Nothing was running" }).waitFor();
      expect(sent).toHaveLength(2);
    } finally {
      await close();
    }
  }
}, 60_000);

test("a correction arriving after Stop all cannot promise another turn", async () => {
  const { page, close, release, sent } = await pendingOffer({ corrected: true, message: CORRECTED });
  try {
    await offer(page);
    await page.getByRole("button", { name: /^stop all/i }).click();
    await page.getByText("Stopped 1 repeat.").waitFor();
    release();
    await page.waitForFunction(() => !document.querySelector("button[type=submit]:disabled"));
    expect(sent.map(({ op }) => op)).toEqual(["offer", "stopAll"]);
    expect(await page.getByText(CORRECTED).count()).toBe(0);
    expect(await page.getByText("Stopped 1 repeat.").isVisible()).toBe(true);
  } finally {
    release();
    await close();
  }
}, 30000);

test("a corrected daily job says so beside its button, until the next step or a stop", async () => {
  const { page, sent, close } = await open(await screen("1"), ({ op }) =>
    op === "offer" ? { id: "p", corrected: true, message: CORRECTED } : { message: "Stopped 1 repeat." });
  try {
    await page.getByText("Projects and new jobs").click();
    for (const next of ["offer", "stop"]) {
      await page.getByLabel("Project name").fill("Garden");
      await page.getByLabel("Goal").fill("Water the pots");
      await page.getByLabel("Expected result").fill("A note");
      await page.getByLabel(/Propose again/).check();
      await page.getByRole("button", { name: "Prepare for review" }).click();
      const said = page.locator("form output", { hasText: CORRECTED });
      await said.waitFor();
      await page.waitForFunction(() => document.querySelector<HTMLTextAreaElement>("[name=goal]")?.value === "");
      expect(await said.evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight)).toBe(true);
      if (next === "offer") continue;
      // Its next turn is gone with the repeat.
      await page.getByRole("button", { name: /^stop all/i }).click();
      await page.getByText("Stopped 1 repeat.").waitFor();
      expect(await page.getByText(CORRECTED).count()).toBe(0);
    }
    expect(sent.map(({ op }) => op)).toEqual(["offer", "offer", "stopAll"]);
  } finally {
    await close();
  }
}, 30_000);

test("a card that another tab rejected closes, says so, and keeps the edited words", async () => {
  const given = {
    id: "00000000-0000-4000-8000-000000000001", kind: "task", title: "Pack seeds", payload: { title: "Pack seeds" },
    confidence: 1, why: null, from: { area: "capture", id: null }, status: "pending", createdAt: 1, undoUntil: null,
  };
  const script = await screen("", "<ProposalCard proposal={window.given} area='capture' onRefused={(p) => window.refused.push(p.status)} onChange={() => window.refused.push('changed')} />");
  for (const edited of [false, true]) {
    // The real server's answer for it.
    const { page, sent, close } = await open(script, async () => {
      const answer = await decided("rejected");
      return { status: answer.status, ...(await answer.json()) };
    }, `window.given = ${JSON.stringify(given)}; window.refused = []; window.thrown = [];
      window.view = { run: async (write, after) => { try { await write(); after?.(); } catch (error) { window.thrown.push(error.code); } } };`);
    try {
      const card = page.locator("[data-component=ProposalCard]");
      if (edited) {
        await card.getByRole("button", { name: "Edit", exact: true }).click();
        await card.getByLabel("Title").fill("Pack the blue seeds");
        await card.getByRole("button", { name: "Save and accept" }).click();
      } else await card.getByRole("button", { name: "Accept", exact: true }).click();
      await page.locator("[data-component=ProposalCard][data-status=rejected]").waitFor();
      expect(await card.locator("output").innerText()).toBe("This was rejected in another tab. Nothing was saved.");
      expect(await card.getByRole("button").count()).toBe(0);
      expect(await card.locator("h3").innerText()).toBe(edited ? "Pack the blue seeds" : "Pack seeds");
      expect(await page.evaluate("[window.refused, window.thrown]")).toEqual([["rejected"], []]);
      expect(sent).toHaveLength(1);
    } finally {
      await close();
    }
  }
}, 30_000);

test("the server calls a card that was rejected elsewhere rejected, not unavailable", async () => {
  const answer = await decided("rejected");
  expect([answer.status, await answer.json()]).toEqual([409, { error: "rejected" }]);
});

test("a team that was stopped while it joined has a button for it", async () => {
  const part = (n: number, status: string) => ({ id: "p" + n, parent: "t", goal: "Part", status, version: 1, completed: 1, plan: [{ action: "order", text: "Order" }], agent: { n, name: "Agent " + n, role: "Role" } });
  const team = (status: string, more = {}) => ({ id: "t", goal: "Market", doneWhen: null, status, version: 7, completed: 0, team: true, plan: [{ action: "join", text: "Join" }], ...more });
  const script = await screen("", "<JobTeam job={window.team} jobs={window.parts} act={(op, job) => window.acts.push([op, job.id, job.version])} />");
  for (const [parts, words, buttons] of [
    [["done", "done"], "Try again to put them together.", ["Try again"]],
    [["done", "stopped"], "Resume one to go on.", ["Resume Agent 2"]],
  ] as const) {
    const { page, close } = await open(script, () => ({}),
      `window.acts = []; window.team = ${JSON.stringify(team("stopped"))}; window.parts = ${JSON.stringify(parts.map((status, i) => part(i + 1, status)))};`);
    try {
      await page.getByText(words).waitFor();
      const press = page.getByRole("button", { name: /^(Try again|Resume)/ });
      expect(await press.allInnerTexts()).toEqual([...buttons]);
      await press.click();
      expect(await page.evaluate("window.acts")).toEqual([["resume", ...(parts[1] === "done" ? ["t", 7] : ["p2", 1])]]);
    } finally {
      await close();
    }
  }
}, 30_000);

const pg = [process.env.PG_BIN, "/usr/lib/postgresql/16/bin", "/usr/lib/postgresql/17/bin"].find(
  (bin) => bin && existsSync(join(bin, "initdb"))
);
describe.skipIf(!pg)("on a real Postgres", () => {
  const home = mkdtempSync(join(tmpdir(), "stop-all-"));
  const port = Number(process.env.TEMPO_WALK_PG_PORT || 55590);
  const [A, B] = [crypto.randomUUID(), crypto.randomUUID()];
  const file = (name: string) => readFileSync(join(root, name), "utf8");
  const command = (tool: string, ...args: string[]) => {
    const { success, stderr } = Bun.spawnSync([join(pg!, tool), ...args], { stdout: "ignore", stderr: "pipe" });
    if (!success) throw Error(`${tool}: ${stderr}`);
  };
  const connect = (max: number) =>
    new SQL({ adapter: "postgres", path: `${home}/.s.PGSQL.${port}`, username: "postgres", database: "postgres", max });
  let db: SQL;
  let room = "";
  let clock = 1_800_000_000_000;
  /** The way the server calls a function, with every argument by its name. */
  const rpc: Rpc = async (name, args) => {
    const keys = Object.keys(args);
    const deep = (key: string) => !!args[key] && typeof args[key] === "object";
    const list = keys.map((key, i) => `${key} => $${i + 1}${deep(key) ? "::text::jsonb" : ""}`);
    const values = keys.map((key) => (deep(key) ? JSON.stringify(args[key]) : args[key]));
    const [row] = await db.unsafe(`select to_jsonb(public.${name}(${list.join(",")})) as answer`, values as string[]);
    return row.answer;
  };
  type Row = { id: string; status: string; version: number; parent: string | null };
  const act = (op: string, input = {}, u = A) =>
    jobs({ u, op, input, db: rpc }) as Promise<{ run: { id: string; version: number }; jobs: number; message: string }>;
  const row = async (id: string): Promise<Row> => (await db`select * from public.harness_runs where id=${id}`)[0];
  const pair = async (id: string): Promise<Row[]> => [...(await db`select * from public.harness_runs where parent=${id} order by agent->>'n'`)];
  const change = async (op: string, id: string, more = {}) => act(op, { id, version: (await row(id)).version, ...more });
  const tick = () => jobsTick((clock += 60_000), rpc);
  const states = async (u = A) =>
    [...(await db`select status from public.harness_runs where user_id=${u} order by status`)].map((x) => x.status);
  const team = async () => {
    const { run } = await act("start", { goal: "Plan a small street market for Sunday", room, key: crypto.randomUUID() });
    await change("approve", run.id);
    return run.id;
  };
  const single = async (u = A) => {
    const { run } = (await rpc("flow_jobs", { u, op: "start", a: { goal: "Plan the shed", plan: [{ action: "outline", text: "Outline a page for you to review" }] } })) as { run: { id: string } };
    await rpc("flow_jobs", { u, op: "approve", a: { id: run.id, version: 1 } });
    return run.id;
  };
  const agent = async (name: string, u = A) =>
    (await control(u, { op: "register", kind: "outside", name, delegate: true }, rpc)) as { id: string; token: string };

  beforeAll(async () => {
    command("initdb", "-D", `${home}/data`, "-U", "postgres", "-A", "trust", "--locale=C", "-E", "UTF8");
    command("pg_ctl", "-D", `${home}/data`, "-l", `${home}/log`, "-o", `-k '${home}' -h '' -p ${port} -c fsync=off`, "-w", "start");
    const setup = connect(1);
    await setup.unsafe(file("scripts/insforge-local/stub.sql")).simple();
    await setup`set role project_admin`;
    for (const name of readdirSync(join(root, "insforge/migrations")).filter((f) => f.endsWith(".sql")).sort())
      await setup.unsafe(file("insforge/migrations/" + name)).simple();
    await setup`reset role`;
    for (const id of [A, B]) {
      await setup`insert into auth.users(id, email, email_verified) values (${id}, ${`${id}@example.invalid`}, true)`;
      await setup`update public.account_gate set approval_status='approved' where user_id=${id}`;
    }
    await setup.close();
    db = connect(8);
    room = ((await rpc("room", { u: A, op: "create", a: { title: "Market" } })) as { room: { id: string } }).room.id;
    for (const [handle, name, role] of [["conductor", "Conductor", "Planner"], ["coach", "Coach", "Checker"]]) {
      await rpc("room", { u: A, op: "add_agent", a: { room, handle, display_name: name, kind: "builtin" } });
      await db`update public.room_agents set role=${role} where room_id=${room} and handle=${handle}`;
    }
  }, 60_000);
  afterAll(async () => {
    await db?.close();
    command("pg_ctl", "-D", `${home}/data`, "-m", "immediate", "stop");
    rmSync(home, { recursive: true });
  });
  beforeEach(async () => {
    Object.assign(FAKE_REPLIES, jobsReplies);
    for (const table of ["crew_events", "crew_tasks", "crew_projects", "crew_agents", "crew_people", "harness_runs", "flow_proposals"])
      await db.unsafe("delete from public." + table);
  });

  for (const [name, press] of Object.entries({
    "the agents screen": () => act("stopAll"),
    "the crew screen": () => control(A, { op: "stopAll" }, rpc) as Promise<Record<string, unknown>>,
  }))
    test(`${name} stops a team, a job, outside jobs, a repeat and the wake of this person, and counts them right`, async () => {
      await team();
      await tick();
      expect(await states()).toEqual(["paused", "running", "running"]);
      await single();
      await single(B);
      const { id } = await agent("Fern");
      await control(A, daily(id), rpc);
      await control(A, daily(id, { project: "Pond", daily: false }), rpc);
      await control(A, { op: "schedule", zone: "UTC", time: "07:00" }, rpc);
      expect((await press()).message).toBe(stoppedWords({ jobs: 2, outside: 2, repeats: 1, wake: true }));
      expect(await states()).toEqual(["stopped", "stopped", "stopped", "stopped"]);
      expect(await db`select 1 from public.crew_tasks where state<>'canceled'`).toHaveLength(0);
      expect(await states(B)).toEqual(["running"]);
      // Nothing starts by itself afterwards.
      await db`update public.crew_people set morning=null`;
      await rpc("crew_tick", {});
      await tick();
      expect(await states()).toEqual(["stopped", "stopped", "stopped", "stopped"]);
      expect(await db`select 1 from public.crew_tasks where state<>'canceled'`).toHaveLength(0);
      expect((await press()).message).toBe("Nothing was running or waiting, so nothing was stopped.");
    });

  test("after a stop no earlier yes counts, and the step asks again", async () => {
    const id = await team();
    await tick();
    const asks = (await pair(id)).find((x) => x.status === "paused")!;
    await change("resume", asks.id, { step: 2 });
    expect((await row(asks.id)).status).toBe("running");
    await act("stopAll");
    await change("resume", asks.id);
    await tick();
    expect((await row(asks.id)).status).toBe("paused");
    expect(await db`select 1 from public.harness_steps where run_id=${asks.id} and position=2 and result is not null`).toHaveLength(0);
  });

  for (const failed of [false, true])
    test(`a team that was stopped ${failed ? "after its join failed" : "while it joined"} goes on to its draft`, async () => {
      const id = await team();
      await tick();
      for (const { id: part, status } of await pair(id)) if (status === "paused") await change("resume", part, { step: 2 });
      await tick();
      while ((await pair(id)).some((x) => x.status === "running")) await tick();
      expect((await row(id)).status).toBe("running");
      if (failed) await db`update public.harness_runs set status='paused',pause_reason='It did not work',version=version+1 where id=${id}`;
      expect((await act("stopAll")).jobs).toBe(failed ? 0 : 1);
      await tick();
      expect((await row(id)).status).toBe(failed ? "paused" : "stopped");
      expect(await db`select 1 from public.flow_proposals where from_id=${id}`).toHaveLength(0);
      await change("resume", id);
      await tick();
      await tick();
      expect((await row(id)).status).toBe("done");
      expect(await db`select 1 from public.flow_proposals where from_id=${id} and status='pending'`).toHaveLength(1);
    });

  test("a daily job starts once in a day, also from two tabs, and a correction starts nothing", async () => {
    const { id } = await agent("Fern");
    const two = (goals: string[]) => Promise.all(goals.map((goal) => control(A, daily(id, { goal }), rpc)));
    const count = async () => (await db`select 1 from public.crew_tasks`).length;
    const first = await two(["Water the trays", "Water the trays"]);
    expect(first.filter((x) => x.state === "review")).toHaveLength(1);
    expect(first.filter((x) => x.status === 409 && x.help === GAP)).toHaveLength(1);
    expect((await two(["Water the pots", "Water the beds"])).map((x) => x.message)).toEqual([CORRECTED, CORRECTED]);
    // A line break and a space without a break are spaces too, and an accent has two ways to be written.
    for (const project of [" garden ", "GARDEN", "Garden\u00a0"])
      expect((await control(A, daily(id, { project, goal: "Water all" }), rpc)).status).toBe(project === " garden " ? undefined : 409);
    expect(await count()).toBe(1);
    expect((await control(A, daily(id, { project: "Cafe\u0301 plan" }), rpc)).state).toBe("review");
    expect((await control(A, daily(id, { project: "Caf\u00e9  plan" }), rpc)).help).toBe(GAP);
    expect((await control(A, daily(id, { project: " \u00a0 " }), rpc)).status).toBe(400);
    expect(await count()).toBe(2);
  });

  test("the fifth agent of a chain hears why it cannot pass the job on, and can still finish it", async () => {
    const crew = [];
    for (let i = 0; i < 6; i++) crew.push(await agent("G" + i));
    const next = { op: "offer", goal: "Go", deliverable: "Note", minutes: 4 };
    let { id } = (await control(A, daily(crew[0].id, { daily: false }), rpc)) as { id: string };
    await control(A, { op: "approve", id }, rpc);
    for (let i = 0; i < 4; i++) {
      const made = await ask(crew[i].token, { ...next, id, to: crew[i + 1].id }, rpc);
      expect(made.status).toBe(200);
      // The same job is no longer in its hands: another refusal, with other words.
      const other = await ask(crew[i].token, { ...next, id, to: crew[i + 1].id }, rpc);
      expect(other).toMatchObject({ status: 409, body: { title: "Task unavailable" } });
      id = made.body.task.id;
      await control(A, { op: "approve", id }, rpc);
    }
    expect(await ask(crew[4].token, { ...next, id, to: crew[5].id }, rpc)).toMatchObject({ status: 409, body: { title: DEPTH } });
    expect((await ask(crew[4].token, { op: "finish", id, result: "My part" }, rpc)).status).toBe(200);
  });

  test("a card that another tab rejected is refused as rejected, also in the same moment, and saves nothing", async () => {
    const card = async () => {
      const item = { kind: "task", title: "Pack seeds", payload: { title: "Pack seeds" }, confidence: 1, why: null };
      const made = await rpc("flow_proposal", { u: A, op: "propose", a: { from: { area: "capture", id: null }, items: [item] } });
      return { id: (made.proposals as { id: string }[])[0].id };
    };
    const no = await card();
    await rpc("flow_proposal", { u: A, op: "reject", a: no });
    expect(await rpc("flow_proposal", { u: A, op: "accept", a: no })).toEqual({ error: "rejected" });
    // Another person hears nothing about it.
    expect(await rpc("flow_proposal", { u: B, op: "accept", a: no })).toEqual({ error: "missing" });
    const undone = await card();
    await rpc("flow_proposal", { u: A, op: "accept", a: undone });
    await rpc("flow_proposal", { u: A, op: "undo", a: undone });
    expect(await rpc("flow_proposal", { u: A, op: "accept", a: undone })).toEqual({ error: "stale" });
    for (let i = 0; i < 10; i++) {
      const both = await card();
      const [yes] = await Promise.all([rpc("flow_proposal", { u: A, op: "accept", a: both }), rpc("flow_proposal", { u: A, op: "reject", a: both })]);
      const [{ status, saved_id }] = await db`select status, saved_id from public.flow_proposals where id=${both.id}`;
      expect([status, yes.error ?? null, !!saved_id]).toEqual(status === "rejected" ? ["rejected", "rejected", false] : ["accepted", null, true]);
    }
  });

  // The newest team has the lowest id, so an order by id and an order by age are opposite ways.
  const waiting = (n: number) => db.begin(async (tx) => {
    await tx`delete from public.harness_runs`;
    await tx`delete from public.agent_updates`;
    await tx`insert into public.harness_runs(id,user_id,goal,plan,status,lease_until,team_key,created_at,updated_at)
      select ('00000000-0000-4000-8000-0000000001'||(50-i))::uuid,${A}::uuid,'Team '||i,'[{"action":"join","text":"Put both parts together"}]',
        'running','infinity',gen_random_uuid(),i,9000000000000 from generate_series(1,${n}::int) i`;
    await tx`insert into public.harness_runs(user_id,goal,plan,status,parent,agent,created_at,updated_at)
      select user_id,'Part '||n,'[{"action":"order","text":"Put the steps in order"}]','paused',id,
        jsonb_build_object('n',n,'name','Agent '||n,'role','Role '||n,'handle','agent'||n),created_at,9000000000000
      from public.harness_runs, generate_series(1,2) n where team_key is not null`;
    await tx`insert into public.harness_steps(user_id,run_id,position,action_id,instruction,asks)
      select user_id,id,1,plan->0->>'action',plan->0->>'text',parent is not null from public.harness_runs`;
  });
  const minute = (now: number) =>
    rpc("flow_updates", { u: "00000000-0000-0000-0000-000000000000", op: "_tick", a: { now } }) as Promise<{ failed: number }>;
  for (const teams of [5, 2])
    test(`40 rounds of Stop all beside the updates of the minute, ${teams} teams: none is lost`, async () => {
      const lost: string[] = [];
      for (let round = 0; round < 40; round++) {
        await waiting(teams);
        // Straight to the database: the second try of the server must not hide a lost stop.
        const stop = async (late: number) => (await Bun.sleep(late), rpc("flow_jobs", { u: A, op: "stopAll", a: {} }));
        const both = [minute(9000000000000 + round * 60_000), stop(round % 8)];
        // Every fourth round is pressed on two devices, and beside the tick of the jobs.
        if (round % 4 === 0) both.push(stop(0), rpc("flow_jobs", { u: "00000000-0000-0000-0000-000000000000", op: "_claim", a: { now: clock += 60_000 } }));
        for (const one of await Promise.allSettled(both)) {
          if (one.status === "rejected") lost.push(`${round}: ${one.reason}`);
          else if (Number(one.value.failed)) lost.push(`${round}: the updates failed`);
        }
        const open = (await states()).filter((state) => state !== "stopped");
        if (open.length) lost.push(`${round}: ${open.length} still open`);
      }
      expect(lost).toEqual([]);
    }, 60_000);

  test("Stop all and the updates of the minute never lose each other", () => {
    const race = Bun.spawnSync(["bash", "insforge/tests/stop-all.sh"], {
      cwd: root, env: { ...process.env, PG_BIN: pg, TEMPO_WALK_PG_PORT: String(port) }, stdout: "pipe", stderr: "pipe",
    });
    expect(race.stdout.toString() + race.stderr.toString()).toContain("Passed stop tick");
    expect(race.exitCode).toBe(0);
  }, 90_000);
});
