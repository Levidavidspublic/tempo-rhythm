// Late, failed and out-of-order answers on the screens, in a real browser. Every server answer is held by the test.
import { file, sleep, spawnSync } from "bun";
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from "bun:test";
import type { Browser, Page, Route } from "@playwright/test";
import { launchChrome } from "../../../tests/unit/launch-chrome";

// A machine under load must not end a test in the middle: each wait on the page has its own, shorter limit.
setDefaultTimeout(20_000);
let browser: Browser;
let script: string;

beforeAll(async () => {
  // The setter of the real workspace, so that a change there is tested here.
  const setter = (await file(`${import.meta.dir}/flow/App.tsx`).text()).match(/^  const setFocus: [\s\S]*?^  };$/m)?.[0];
  if (!setter) throw new Error("No setFocus in flow/App.tsx");
  // Keep the virtual entry out of the other browser builds in this Bun process.
  const bundle = spawnSync([process.execPath, "--no-env-file", "-e", `
    const source = await Bun.stdin.text();
    const result = await Bun.build({
      entrypoints: ["./late-answers.test.tsx"], target: "browser", format: "iife", minify: { whitespace: true, syntax: true },
      define: { "process.env": "{}", "process.env.NODE_ENV": '"production"' },
      plugins: [{
        name: "component fixture",
        setup(build) {
          build.onLoad({ filter: /late-answers[.]test[.]tsx$/ }, () => ({ loader: "tsx", contents: source }));
        },
      }],
    });
    await Bun.write(Bun.stdout, result.outputs[0]);
  `], {
    cwd: import.meta.dir,
    stdin: Buffer.from(`
      import { Activity, useState } from "react";
      import { createRoot } from "react-dom/client";
      import { Context } from "./flow/ui";
      import { Drafts, openDrafts } from "./flow/Pages";
      import { heldDrafts, holdDrafts } from "../lib/self/morning";
      import { LocaleProvider } from "./providers/LocaleProvider";
      import { HelpDoor } from "./coach-crisis/HelpDoor";
      import { HabitAction } from "./habits/HabitAction";
      import { Planner } from "./calendar/Planner";
      import { ProjectsArea } from "./projects/Projects";
      import { AiKeys } from "./settings/AiKeys";
      import StudyGames from "./parts/games/StudyGames";
      import { NeedsYouScreen } from "./rooms/NeedsYou";
      import { RoomScreen } from "./rooms/RoomView";
      import { RoomComposer } from "./rooms/RoomComposer";
      import { AgentStrip } from "./rooms/AgentStrip";
      import { calendar } from "../lib/insforge/flow/dates";
      import { operations } from "../lib/insforge/flow/operations";
      import { practice } from "../lib/insforge/flow/practice";

      const day = "2026-01-03";
      const noop = () => {};
      const view = { day, cal: calendar("UTC"), prefs: {}, device: {}, mock: false, uid: "me", go: noop, setFocus: noop,
        run: write => write(), rows: { notifications: [], calendar_events: [], time_blocks: [], tasks: [], notes: [] },
        client: { list: async () => [] } };
      const root = createRoot(document.querySelector("main"));
      const draw = (child, over) => root.render(<LocaleProvider>
        <Context.Provider value={{ ...view, ...over }}>{child}</Context.Provider>
      </LocaleProvider>);

      const habit = { id: "h", name: "Read", version: 1, history: {}, days: [], goal: null, target: 1, minutes: 10 };
      function Habit({ stored }) {
        const [drafts] = useState(() => stored ? openDrafts(null) : null);
        const [focus, show] = useState();
        const [row, open] = useState(1);
        window.row = open;
        window.focusNow = focus;
        // As in flow/App.tsx with drafts, plain state without.
        const setFocus = next => {
          if (!drafts) return show(next);
          drafts.focus = typeof next === "function" ? next(drafts.focus) : next;
          show(drafts.focus);
        };
        window.start = receipt => setFocus({ startedAt: Date.now() - 120000, pausedAt: null, pausedMs: 0,
          taskId: null, label: "Read", habitId: "h", receipt });
        return <Context.Provider value={{ ...view, focus, setFocus }}><Drafts.Provider value={drafts}>
          {row > 0 && <HabitAction key={row} habit={habit} day={day}
            record={(op, h, args, after) => { if (op === "add") window.saved = after; }} />}
        </Drafts.Provider></Context.Provider>;
      }
      function Kept({ who }) {
        const [drafts] = useState(() => holdDrafts(who, () => openDrafts(who)));
        const [focus, showFocus] = useState(drafts.focus);
${setter}
        window.owner = who;
        window.focusNow = focus;
        window.start = receipt => setFocus({ startedAt: Date.now() - 120000, pausedAt: null, pausedMs: 0,
          taskId: null, label: "Read", habitId: "h", receipt });
        window.reopened = () => openDrafts(who).focus?.receipt;
        return <Context.Provider value={{ ...view, uid: who, focus, setFocus }}><Drafts.Provider value={drafts}>
          <HabitAction habit={habit} day={day} record={(op, h, args, after) => { if (op === "add") window.saved = after; }} />
        </Drafts.Provider></Context.Provider>;
      }
      const agent = (handle, status = "idle") => ({ room_id: "r", handle, display_name: handle, role: "", status });
      window.show = async (name, arg) => {
        if (name === "help") draw(<HelpDoor />);
        if (name === "habit") draw(<Habit stored={arg} />);
        if (name === "kept") draw(<Kept key={arg} who={arg} />);
        if (name === "keys") draw(<AiKeys />);
        if (name === "needs") draw(<NeedsYouScreen />);
        if (name === "room") draw(<Activity mode={arg?.covered ? "hidden" : "visible"}><RoomScreen id={arg?.id ?? arg ?? "r"} /></Activity>);
        if (name === "strip") draw(<AgentStrip roomId="r" agents={[agent("ann"), agent("bob")]}
          onStop={noop} onSaved={() => { window.saves = (window.saves ?? 0) + 1; }} />);
        if (name === "composer") {
          window.sent = [];
          draw(<RoomComposer agents={[{ handle: "coach", display_name: "Coach" }]}
            onSend={text => { window.sent.push(text); return false; }} />);
        }
        if (name === "projects") draw(<ProjectsArea tasks={arg.map(([_id, status]) => ({
          _id, title: "Task " + _id, status, projectId: "p", createdAt: 1, updatedAt: 1, priority: "medium" }))} />,
          { mock: true, screen: "project", id: "p",
            rows: { ...view.rows, notes: [{ _id: "p", title: "Kitchen", pageType: "project", body: "", updatedAt: 1 }] } });
        if (name === "planner") {
          const tasks = [{ _id: "t", title: "Pack", status: "todo", timeEstimate: 30, createdAt: 1, updatedAt: 1 }];
          draw(<Planner EventEditor={() => null} />, { client: { list: async (uid, key) =>
            key === "tasks" ? tasks : key === "time_blocks" ? window.blocks() : [] } });
        }
        if (name === "games") {
          const { client, account } = practice();
          const uid = account.user.id;
          window.undos = [];
          window.cards = async () => (await client.list(uid, "flow_items")).filter(r => r.kind === "card").length;
          draw(<StudyGames />, { uid, client, rows: { ...view.rows, flow_items: [] },
            ...operations(client, uid, item => window.undos.push(item)) });
        }
      };
    `),
  });
  if (!bundle.success) throw new Error(bundle.stderr.toString());
  script = bundle.stdout.toString();
  browser = await launchChrome({});
}, 60_000);
afterAll(async () => browser?.close());

type Body = Record<string, unknown> & { op: string };
type Answer = { json?: unknown; status?: number };
type Asked = { body: Body; route: Route };

/** `answer` replies at once. When it returns nothing, the request waits in `held` until the test answers it. */
async function screen(name: string, answer: (body: Body) => Answer | undefined, arg?: unknown) {
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error.stack)));
  const held: Asked[] = [];
  const asked: Body[] = [];
  await page.route("http://localhost/**", async (route) => {
    if (!route.request().url().includes("/api/"))
      return route.fulfill({ contentType: "text/html", body: "<main></main>" });
    const body = route.request().postDataJSON() as Body;
    asked.push(body);
    const now = answer(body);
    if (now) return route.fulfill(now);
    held.push({ body, route });
  });
  await page.goto("http://localhost/");
  await page.addScriptTag({ content: script });
  const show = (next: unknown) =>
    page.evaluate(([n, a]) => (window as unknown as { show: (n: unknown, a: unknown) => unknown }).show(n, a), [name, next]);
  /** The oldest or newest waiting request of this kind. */
  const take = async (op: string, newest = false) => {
    for (let tries = 0; tries < 200; tries++) {
      const index = newest ? held.findLastIndex((h) => h.body.op === op) : held.findIndex((h) => h.body.op === op);
      if (index >= 0) return held.splice(index, 1)[0];
      await sleep(20);
    }
    throw Error(`No waiting request for ${op}: ${JSON.stringify(asked)} ${errors.join("\n")}`);
  };
  const reply = async (one: Asked, out: Answer) => {
    const seen = page.waitForResponse((r) => r.request() === one.route.request());
    await one.route.fulfill(out);
    await (await seen).finished();
    await settle(page);
  };
  await show(arg);
  return { page, asked, take, reply, show };
}
const settle = (page: Page) =>
  page.evaluate(() => new Promise((done) => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(done)), 50)));
const failed: Answer = { status: 500, json: { error: "unavailable" } };
const no = () => undefined;

test("Help has one way out of its own and no second close button", async () => {
  const { page } = await screen("help", no);
  await page.getByRole("button", { name: "Help is available" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator('a[href="tel:101"], a[href="tel:1201"]').first().waitFor();
  expect(await dialog.locator('[data-slot="dialog-close"]').count()).toBe(0);
  await page.close();
});

for (const stored of [true, false])
  test(`a late habit save ends its own timer and never a newer one (${stored ? "with" : "without"} stored drafts)`, async () => {
    const { page } = await screen("habit", no, stored);
    const receipt = () => page.evaluate<string | undefined>("window.focusNow?.receipt");
    await page.evaluate("window.start('a')");
    await page.getByRole("button", { name: "Save minutes" }).click();
    await page.getByRole("button", { name: "Cancel" }).click();
    await page.evaluate("window.start('b')");
    await page.getByRole("timer").waitFor();
    await page.evaluate("window.saved()");
    await settle(page);
    expect(await receipt()).toBe("b");
    await page.getByRole("button", { name: "Save minutes" }).click();
    await page.evaluate("window.saved()");
    await settle(page);
    expect(await receipt()).toBeUndefined();
    await page.close();
  });

for (const stored of [true, false])
  test(`a habit save that ends after its row was closed and opened again ends its own timer only (${stored ? "with" : "without"} stored drafts)`, async () => {
    const { page } = await screen("habit", no, stored);
    const receipt = () => page.evaluate<string | undefined>("window.focusNow?.receipt");
    const timer = page.getByRole("timer");
    const reopen = async (key: number) => {
      await page.evaluate("window.row(0)");
      await timer.waitFor({ state: "detached" });
      await page.evaluate(`window.row(${key})`);
      await timer.waitFor();
    };
    await page.evaluate("window.start('a')");
    await page.getByRole("button", { name: "Save minutes" }).click();
    await reopen(2);
    await page.getByRole("button", { name: "Cancel" }).click();
    await page.evaluate("window.start('b')");
    await timer.waitFor();
    await page.evaluate("window.saved()");
    await settle(page);
    expect(await receipt()).toBe("b");
    // The same way round, but the timer is still the saved one: it ends.
    await page.getByRole("button", { name: "Save minutes" }).click();
    await reopen(3);
    await page.evaluate("window.saved()");
    await settle(page);
    expect(await receipt()).toBeUndefined();
    await page.close();
  });

for (const stored of [true, false])
  test(`a habit save that ends while every row is closed ends its own timer only (${stored ? "with" : "without"} stored drafts)`, async () => {
    const { page } = await screen("habit", no, stored);
    const receipt = () => page.evaluate<string | undefined>("window.focusNow?.receipt");
    const timer = page.getByRole("timer");
    const saveAndClose = async (name: string) => {
      await page.evaluate(`window.start('${name}')`);
      await page.getByRole("button", { name: "Save minutes" }).click();
      await page.evaluate("window.row(0)");
      await timer.waitFor({ state: "detached" });
    };
    await saveAndClose("a");
    await page.evaluate("window.saved()");
    await page.evaluate("window.row(2)");
    await page.locator(".habit-actions").waitFor();
    await settle(page);
    expect(await receipt()).toBeUndefined();
    expect(await timer.count()).toBe(0);
    await saveAndClose("b");
    await page.evaluate("window.start('c')");
    await page.evaluate("window.saved()");
    await page.evaluate("window.row(3)");
    await timer.waitFor();
    expect(await receipt()).toBe("c");
    await page.close();
  });

for (const cancelled of [true, false])
  test(`a saved timer never touches newer work (${cancelled ? "cancelled" : "still running"} when the workspace changed)`, async () => {
    const { page, show } = await screen("kept", no, "fern");
    const receipt = () => page.evaluate<string | undefined>("window.focusNow?.receipt");
    const reopened = () => page.evaluate<string | undefined>("window.reopened()");
    await page.evaluate("window.start('a')");
    await page.getByRole("button", { name: "Save minutes" }).click();
    expect(await reopened()).toBe("a");
    if (cancelled) await page.getByRole("button", { name: "Cancel" }).click();
    await show("lily");
    await page.waitForFunction("window.owner === 'lily'");
    await page.evaluate("window.start('b')");
    await page.getByRole("timer").waitFor();
    expect(await reopened()).toBe("b");
    await page.evaluate("window.saved()");
    await settle(page);
    expect(await receipt()).toBe("b");
    expect(await reopened()).toBe("b");
    await page.close();
  });

test("a saved timer ends in the stored work too, and one that is gone already writes nothing", async () => {
  const { page } = await screen("kept", no, "fern");
  const reopened = () => page.evaluate<string | undefined>("window.reopened()");
  const stored = () => page.evaluate<string | null>("sessionStorage.getItem('tempo:flow:tab:v1')");
  await page.evaluate("window.start('a')");
  const words = await stored();
  await page.getByRole("button", { name: "Save minutes" }).click();
  await page.evaluate("window.saved()");
  await settle(page);
  expect(await reopened()).toBeUndefined();
  // Newer stored work that this screen has not read.
  await page.evaluate((raw) => sessionStorage.setItem("tempo:flow:tab:v1", String(raw)), words);
  await page.evaluate("window.saved()");
  expect(await stored()).toBe(words);
  await page.close();
});

test("the Enter that ends an IME word neither sends nor picks", async () => {
  const { page } = await screen("composer", no);
  const box = page.locator("textarea");
  // Safari: isComposing is false already, only the key code tells.
  const confirm = () => box.evaluate((el) => {
    const event = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    Object.defineProperty(event, "keyCode", { value: 229 });
    el.dispatchEvent(event);
  });
  await box.fill("hello");
  await confirm();
  await box.fill("@co");
  await page.getByRole("option").waitFor();
  await confirm();
  await settle(page);
  expect(await box.inputValue()).toBe("@co");
  expect(await page.evaluate<string[]>("window.sent")).toEqual([]);
  await page.close();
});

test("Shift+Enter is a new line while the @ list is open, and Enter still picks", async () => {
  const { page } = await screen("composer", no);
  const box = page.locator("textarea");
  await box.pressSequentially("@co");
  await page.getByRole("option").waitFor();
  await box.press("Shift+Enter");
  expect(await box.inputValue()).toBe("@co\n");
  await box.press("Backspace");
  await page.getByRole("option").waitFor();
  await box.press("Enter");
  await settle(page);
  expect(await box.inputValue()).toBe("@coach ");
  expect(await page.evaluate<string[]>("window.sent")).toEqual([]);
  await page.close();
});

const card = (id: string) => ({ kind: "room", id, reason: "send", text: "Words of " + id, from: "ann", to: null, hop: null,
  where: { title: "Plan", href: "/rooms/r" }, created_at: "2026-01-0" + id });

test("an older answer never hides a newer request for a yes", async () => {
  const { page, take, reply } = await screen("needs", (b) =>
    b.op === "decide" ? { json: { ok: true } } : b.op === "pending" ? { json: { pending: [] } } : undefined);
  await reply(await take("needs_you"), { json: { items: [card("1"), card("2")] } });
  await page.getByRole("button", { name: "Approve" }).first().click();
  const older = await take("needs_you");
  await page.getByRole("button", { name: "Approve" }).last().click();
  const newer = await take("needs_you");
  await reply(newer, { json: { items: [card("3")] } });
  await page.getByText("Words of 3").waitFor();
  await reply(older, { json: { items: [] } });
  expect(await page.getByText("Words of 3").count()).toBe(1);
  await page.close();
});

test("an older failure leaves the newer list without a warning", async () => {
  const { page, take, reply } = await screen("needs", (b) =>
    b.op === "decide" ? { json: { ok: true } } : b.op === "pending" ? { json: { pending: [] } } : undefined);
  await reply(await take("needs_you"), { json: { items: [card("1"), card("2")] } });
  await page.getByRole("button", { name: "Approve" }).first().click();
  const older = await take("needs_you");
  await page.getByRole("button", { name: "Approve" }).last().click();
  await reply(await take("needs_you"), { json: { items: [card("3")] } });
  await reply(older, failed);
  expect(await page.getByText("Couldn’t refresh requests.").count()).toBe(0);
  await page.close();
});

test("a failed dashboard check is no empty inbox, and Retry asks both lists again", async () => {
  const { page, take, reply, asked } = await screen("needs", (b) => b.op === "needs_you" ? { json: { items: [] } } : undefined);
  await reply(await take("pending"), failed);
  await page.getByText("Couldn’t check dashboard approvals.").waitFor();
  expect(await page.getByText("All rooms").count()).toBe(0);
  const before = asked.length;
  await page.getByRole("button", { name: "Try again" }).click();
  await reply(await take("pending"), { json: { pending: [] } });
  await page.getByText("All rooms").waitFor();
  expect(asked.slice(before).map((b) => b.op).sort()).toEqual(["needs_you", "pending"]);
  await page.close();
});

const approval = { id: "x", room_id: "r", reason: "send", payload: { text: "May I?" }, created_at: "2026-01-01" };
const room = (status = "idle", id: unknown = "r", turns?: string[]) => ({ json: { room: { id, title: "Room " + id, purpose: null },
  agents: [{ id: "ann of " + id, room_id: id, handle: "ann", display_name: "Ann", role: "", status,
    ...(turns && { turns: Object.fromEntries(turns.map((turn) => [turn, "2026-01-03"])) }) }], messages: [], brief: null } });
const look = (page: Page) => page.evaluate(() => void document.dispatchEvent(new Event("visibilitychange")));

test("failed room reads keep cards, typed words and the room, say so and can be tried again", async () => {
  let down: string[] = [];
  const { page } = await screen("room", (b) =>
    down.includes(b.op) ? failed : b.op === "get" ? room() : b.op === "approvals" ? { json: { approvals: [approval] } } : { json: {} });
  const approve = page.getByRole("button", { name: "Approve" });
  const warning = page.getByText("Couldn’t refresh the room or its requests.");
  const again = () => page.evaluate(() => void document.dispatchEvent(new Event("visibilitychange")));
  await approve.waitFor();
  expect(await warning.count()).toBe(0);
  await page.locator("textarea").last().fill("My words");
  for (const ops of [["approvals"], ["get"], ["get", "approvals"]]) {
    down = ops;
    await again();
    await warning.waitFor();
    expect(await approve.count(), ops.join()).toBe(1);
    expect(await page.locator("textarea").last().inputValue()).toBe("My words");
    down = [];
    await page.getByRole("button", { name: "Try again" }).click();
    await warning.waitFor({ state: "detached" });
  }
  await page.close();
});

test("a Stop that did not go through says so, stays for another try, and clears when it works", async () => {
  let status = "working";
  let stopWorks = false;
  const { page } = await screen("room", (b) => {
    if (b.op === "stop") {
      if (!stopWorks) return failed;
      status = "idle";
      return { json: { stopped: 1 } };
    }
    return b.op === "get" ? room(status) : { json: { approvals: [] } };
  });
  const stop = page.getByRole("button", { name: "Stop @ann" });
  const error = page.getByRole("alert").filter({ hasText: "stop @ann" });
  await stop.click();
  await error.waitFor();
  // A later good read of the room does not take the message away.
  await page.waitForResponse((r) => r.url().endsWith("/api/rooms") && r.request().postDataJSON().op === "get");
  await settle(page);
  expect(await error.count()).toBe(1);
  expect(await stop.isEnabled()).toBe(true);
  stopWorks = true;
  await stop.click();
  await stop.waitFor({ state: "detached" });
  expect(await error.count()).toBe(0);
  // The next turn starts without the old warning.
  status = "working";
  await page.evaluate(() => void document.dispatchEvent(new Event("visibilitychange")));
  await stop.waitFor();
  expect(await error.count()).toBe(0);
  await page.close();
});

test("a Stop that failed in one room says nothing in another room, nor back in the first", async () => {
  const { page, show } = await screen("room", (b) =>
    b.op === "stop" ? failed : b.op === "get" ? room("working", b.room) : { json: { approvals: [] } });
  const stop = page.getByRole("button", { name: "Stop @ann" });
  const error = page.getByRole("alert").filter({ hasText: "stop @ann" });
  await stop.click();
  await error.waitFor();
  for (const id of ["s", "r"]) {
    await show(id);
    await page.getByRole("heading", { name: "Room " + id }).waitFor();
    expect(await error.count(), id).toBe(0);
    expect(await stop.isEnabled(), id).toBe(true);
  }
  await page.close();
});

test("a Stop answered after the room was left changes nothing there and asks for nothing", async () => {
  const { page, show, take, reply, asked } = await screen("room", (b) =>
    b.op === "stop" ? undefined : b.op === "get" ? room(b.room === "r" ? "working" : "idle", b.room) : { json: { approvals: [] } });
  const stop = page.getByRole("button", { name: "Stop @ann" });
  const error = page.getByRole("alert").filter({ hasText: "stop @ann" });
  for (const out of [failed, { json: { stopped: 1 } }]) {
    await show("r");
    await stop.click();
    const late = await take("stop");
    await show("s");
    await page.getByRole("heading", { name: "Room s" }).waitFor();
    await settle(page);
    const before = asked.length;
    await reply(late, out);
    expect(asked.slice(before)).toEqual([]);
    expect(await page.getByRole("heading", { name: "Room s" }).count()).toBe(1);
    expect(await error.count()).toBe(0);
  }
  // Back in the first room: its button was never left waiting, also while an old answer is still out.
  await show("r");
  await stop.click();
  const late = await take("stop");
  await show("s");
  await page.getByRole("heading", { name: "Room s" }).waitFor();
  await show("r");
  await stop.waitFor();
  expect(await stop.isEnabled()).toBe(true);
  await reply(late, failed);
  expect(await error.count()).toBe(0);
  await page.close();
});

test("a Stop answered after its turn ended changes nothing, also when the next turn runs", async () => {
  let status = "working";
  const { page, take, reply, asked } = await screen("room", (b) =>
    b.op === "stop" ? undefined : b.op === "get" ? room(status) : { json: { approvals: [] } });
  const stop = page.getByRole("button", { name: "Stop @ann" });
  const error = page.getByRole("alert").filter({ hasText: "stop @ann" });
  const turn = async (next: string) => {
    status = next;
    await look(page);
    await stop.waitFor({ state: next === "working" ? "visible" : "detached" });
  };
  await stop.click();
  const first = await take("stop");
  await turn("idle");
  await settle(page);
  const before = asked.length;
  await reply(first, failed);
  expect(asked.slice(before)).toEqual([]);
  await turn("working");
  expect(await error.count()).toBe(0);
  await stop.click();
  const second = await take("stop");
  await turn("idle");
  await turn("working");
  expect(await stop.isEnabled()).toBe(true);
  // The new turn has a Stop of its own on its way. The old answer leaves that one waiting.
  await stop.click();
  const third = await take("stop");
  await reply(second, failed);
  expect(await error.count()).toBe(0);
  expect(await stop.isDisabled()).toBe(true);
  await reply(third, failed);
  await error.waitFor();
  await page.close();
});

test("a turn that follows at once is a new one for Stop, and a turn beside it is not", async () => {
  let turns = ["one"];
  const { page, take, reply } = await screen("room", (b) =>
    b.op === "stop" ? undefined : b.op === "get" ? room("working", "r", turns) : { json: { approvals: [] } });
  const stop = page.getByRole("button", { name: "Stop @ann" });
  const error = page.getByRole("alert").filter({ hasText: "stop @ann" });
  const read = async (next: string[]) => {
    turns = next;
    const seen = page.waitForResponse((r) => r.request().postDataJSON()?.op === "get");
    await look(page);
    await (await seen).finished();
    await settle(page);
  };
  await stop.click();
  await reply(await take("stop"), failed);
  await error.waitFor();
  await read(["one", "two"]);
  expect(await error.count()).toBe(1);
  await read(["two"]);
  expect(await error.count()).toBe(0);
  await stop.click();
  const late = await take("stop");
  await read(["three"]);
  expect(await stop.isEnabled()).toBe(true);
  await reply(late, failed);
  expect(await error.count()).toBe(0);
  await page.close();
});

const covered = { id: "r", covered: true };
const stopParts = (page: Page) => ({
  stop: page.getByRole("button", { name: "Stop @ann" }),
  error: page.getByRole("alert").filter({ hasText: "stop @ann" }),
});

test("a Stop on its way still waits after the screen was covered, and then says it failed", async () => {
  const { page, show, take, reply } = await screen("room", (b) =>
    b.op === "stop" ? undefined : b.op === "get" ? room("working") : { json: { approvals: [] } });
  const { stop, error } = stopParts(page);
  await stop.click();
  const late = await take("stop");
  await show(covered);
  await stop.waitFor({ state: "hidden" });
  await show("r");
  await stop.waitFor();
  await settle(page);
  expect(await stop.isDisabled()).toBe(true);
  await reply(late, failed);
  expect(await error.count()).toBe(1);
  expect(await stop.isEnabled()).toBe(true);
  await page.close();
});

test("a Stop that failed while the screen was covered says so on return, until its turn ends", async () => {
  let status = "working";
  const { page, show, take, reply, asked } = await screen("room", (b) =>
    b.op === "stop" ? undefined : b.op === "get" ? room(status) : { json: { approvals: [] } });
  const { stop, error } = stopParts(page);
  const fail = async () => {
    await stop.click();
    const late = await take("stop");
    await show(covered);
    await stop.waitFor({ state: "hidden" });
    await settle(page);
    const before = asked.length;
    await reply(late, failed);
    expect(asked.slice(before)).toEqual([]);
  };
  await fail();
  await show("r");
  await error.waitFor();
  await settle(page);
  expect(await error.count()).toBe(1);
  expect(await stop.isEnabled()).toBe(true);
  // The turn ends under the cover: nothing is left of its Stop.
  await fail();
  status = "idle";
  await show("r");
  await stop.waitFor({ state: "detached" });
  status = "working";
  await look(page);
  await stop.waitFor();
  expect(await error.count()).toBe(0);
  await page.close();
});

test("another room under the cover ends a Stop and a send warning", async () => {
  const { page, show, take, reply } = await screen("room", (b) =>
    b.op === "stop" ? undefined : b.op === "post" ? failed : b.op === "get" ? room("working", b.room) : { json: { approvals: [] } });
  const { stop, error } = stopParts(page);
  await page.locator('[data-component="RoomComposer"] textarea').fill("My words");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  const unsent = page.getByText("That didn't send", { exact: false });
  await unsent.waitFor();
  await stop.click();
  const late = await take("stop");
  await show(covered);
  await show({ id: "s", covered: true });
  await settle(page);
  await show(covered);
  await show("r");
  await stop.waitFor();
  await settle(page);
  expect(await stop.isEnabled()).toBe(true);
  await reply(late, failed);
  expect(await error.count()).toBe(0);
  expect(await unsent.count()).toBe(0);
  await page.close();
});

for (const meanwhile of [false, true])
  test(`a message that was not sent keeps its words and its warning under a cover (${meanwhile ? "failed meanwhile" : "failed before"})`, async () => {
    const { page, show, take, reply } = await screen("room", (b) =>
      b.op === "post" ? undefined : b.op === "get" ? room() : { json: { approvals: [] } });
    const box = page.locator('[data-component="RoomComposer"] textarea');
    const warning = page.getByText("That didn't send", { exact: false });
    await box.fill("My words");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    const late = await take("post");
    if (!meanwhile) await reply(late, failed);
    await show(covered);
    await box.waitFor({ state: "hidden" });
    if (meanwhile) await reply(late, failed);
    await show("r");
    await box.waitFor();
    await settle(page);
    expect(await warning.count()).toBe(1);
    expect(await box.inputValue()).toBe("My words");
    await page.close();
  });

test("a message that ends late in one room leaves the next room as it is", async () => {
  const { page, show, take, reply, asked } = await screen("room", (b) =>
    b.op === "post" ? undefined : b.op === "get" ? room("idle", b.room) : { json: { approvals: [] } });
  const box = page.locator('[data-component="RoomComposer"] textarea');
  const send = page.getByRole("button", { name: "Send", exact: true });
  await box.fill("For the first room");
  await send.click();
  const late = await take("post");
  await show("s");
  await page.getByRole("heading", { name: "Room s" }).waitFor();
  await box.fill("For the second room");
  expect(await send.isEnabled()).toBe(true);
  await sleep(350); // The early look after a send.
  await settle(page);
  const before = asked.length;
  await reply(late, failed);
  expect(asked.slice(before)).toEqual([]);
  expect(await page.locator('[data-component="RoomComposer"]').getByRole("alert").count()).toBe(0);
  expect(await box.inputValue()).toBe("For the second room");
  await page.close();
});

test("a time typed while an already saved block is found stays in the form", async () => {
  let start = 0;
  let move: Body | undefined;
  const { page } = await screen("planner", (b) => {
    if (b.op === "check_time") start = Number(b.start);
    if (b.op === "move") {
      move = b;
      return { json: { item: { id: "b", version: 8, title: "Pack", startsAtMs: b.startsAtMs, endsAtMs: b.endsAtMs, localDate: "2026-01-03" } } };
    }
    return { json: b.op === "range" ? { blocks: [], events: [] } : {} };
  });
  await page.evaluate(() => {
    const w = window as unknown as { blocks: () => unknown; found: (rows: unknown[]) => void };
    w.blocks = () => [];
  });
  await page.evaluate("window.show('planner')");
  await page.getByRole("button", { name: /Find a place for one/ }).click();
  const time = page.locator("form [name=time]");
  await time.waitFor({ state: "attached" });
  await page.evaluate(() => {
    const w = window as unknown as { blocks: () => unknown; found: (rows: unknown[]) => void };
    w.blocks = () => new Promise((done) => { w.found = done; });
  });
  await page.getByRole("button", { name: "Yes, schedule it" }).click();
  await page.waitForFunction("!!window.found");
  await time.fill("17:45");
  await page.evaluate((at) => {
    const w = window as unknown as { blocks: () => unknown; found: (rows: unknown[]) => void };
    const rows = [{ _id: "b", taskId: "t", title: "Pack", status: "planned", startsAtMs: at, endsAtMs: at + 1_800_000,
      durationMinutes: 30, localDate: "2026-01-03", updatedAt: 7, createdAt: 1 }];
    w.blocks = () => rows;
    w.found(rows);
  }, start);
  await page.getByText("Your newer time is still here.").waitFor();
  expect(await time.inputValue()).toBe("17:45");
  // Saving again moves the block that was found. It makes no second one.
  await page.locator("form button[type=submit]").click();
  for (let i = 0; i < 100 && !move; i++) await sleep(20);
  expect(move).toMatchObject({ kind: "block", id: "b", version: 7 });
  expect(new Date(Number(move!.startsAtMs)).toISOString()).toContain("T17:45");
  await page.close();
});

test("advice for a stuck task stays with that task, also when it comes late or fails", async () => {
  const { page, take, reply, show } = await screen("projects", no, [["a", "todo"], ["b", "todo"]]);
  const stuck = page.getByRole("button", { name: "I'm stuck" });
  await stuck.click();
  await reply(await take("stuck"), { json: { firstStep: "Step for a", minutes: 2 } });
  await page.getByText("Step for a").waitFor();
  await show([["a", "done"], ["b", "todo"]]);
  await page.getByText("Task b").first().waitFor();
  expect(await page.getByText("Step for a").count()).toBe(0);
  // Asked for b, answered after b is done.
  await stuck.click();
  const late = await take("stuck");
  await show([["a", "todo"], ["b", "done"]]);
  await page.getByText("Step for a").waitFor();
  await reply(late, failed);
  expect(await page.getByText("Couldn’t get a step.").count()).toBe(0);
  expect(await page.getByText("Step for a").count()).toBe(1);
  await show([["a", "done"], ["b", "todo"]]);
  await page.getByText("Couldn’t get a step.").waitFor();
  await page.close();
});

test("an older key list never takes a saved key off the screen", async () => {
  const key = { id: "k", provider: "deepinfra", label: "Mine", base_url: "", models: ["m"], hint: "1234", version: 1 };
  for (const late of [{ json: { keys: [] } }, failed]) {
    const { page, take, reply } = await screen("keys", (b) => b.op === "add" ? { json: { ok: true } } : undefined);
    const first = await take("list");
    await page.getByTestId("aik-form").locator("button[type=submit]").click();
    await reply(await take("list"), { json: { keys: [key] } });
    await page.getByTestId("aik-list").waitFor();
    await reply(first, late);
    expect(await page.getByText("Mine").count()).toBeGreaterThan(0);
    expect(await page.getByTestId("aik-list").count()).toBe(1);
    await page.close();
  }
});

test("taking an example back out of Study leaves no second Undo that could double it", async () => {
  const { page } = await screen("games", no);
  await page.locator(".game-list button").first().click();
  const answer = page.getByRole("button", { name: "Show answer" });
  await answer.click();
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  const practise = page.getByRole("button", { name: "Practice again in Study" });
  await practise.click();
  await page.getByRole("button", { name: "Undo save" }).click();
  await practise.waitFor();
  expect(await page.evaluate<number>("window.cards()")).toBe(0);
  // Whatever Undo the workspace offers now, the same example must not end up in Study twice.
  await page.evaluate("Promise.all(window.undos.map(u => u.restore()))");
  await practise.click();
  await page.getByRole("button", { name: "Undo save" }).waitFor();
  expect(await page.evaluate<number>("window.cards()")).toBe(1);
  await page.close();
});

const settings = (b: Body): Answer | undefined =>
  b.op === "agent" ? { json: { agent: { name: String(b.handle), role: "", instructions: "", apps: [], version: 1 } } }
    : b.op === "apps" ? { json: { apps: [] } } : b.op === "agent_rooms" ? { json: { rooms: [] } } : undefined;

test("a late agent save closes only its own editor", async () => {
  const { page, take, reply } = await screen("strip", settings);
  const open = (who: string) => page.getByRole("button", { name: "Set up @" + who }).click();
  const role = (who: string) => page.getByRole("form", { name: "Settings for @" + who }).getByLabel("Role");
  await open("ann");
  await role("ann").waitFor();
  await page.getByRole("button", { name: "Save agent" }).click();
  const save = await take("agent_save");
  await open("bob");
  await role("bob").fill("Editor");
  await reply(save, { json: {} });
  expect(await role("bob").inputValue()).toBe("Editor");
  expect(await page.evaluate<number>("window.saves")).toBe(1);
  // The same agent, closed and opened again while the save is out.
  await page.getByRole("button", { name: "Save agent" }).click();
  const second = await take("agent_save");
  await open("bob");
  await open("bob");
  await role("bob").fill("Writer");
  await reply(second, { json: {} });
  expect(await role("bob").inputValue()).toBe("Writer");
  // Its own save still closes it.
  await page.getByRole("button", { name: "Save agent" }).click();
  await reply(await take("agent_save"), { json: {} });
  expect(await role("bob").count()).toBe(0);
  await page.close();
});

test("a new agent that joins late leaves an open editor alone", async () => {
  const { page, take, reply } = await screen("strip", settings);
  await page.getByRole("button", { name: "Add agent" }).click();
  await page.getByLabel("Agent name").fill("Cleo");
  await page.getByRole("button", { name: "Add to room" }).click();
  const add = await take("add_agent");
  await page.getByRole("button", { name: "Set up @bob" }).click();
  const role = page.getByRole("form", { name: "Settings for @bob" }).getByLabel("Role");
  await role.fill("Editor");
  await reply(add, { json: { agent: { handle: "cleo" } } });
  expect(await page.evaluate<number>("window.saves")).toBe(1);
  expect(await role.inputValue()).toBe("Editor");
  await page.close();
});
