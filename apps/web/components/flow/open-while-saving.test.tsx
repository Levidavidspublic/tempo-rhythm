import { spawnSync } from "bun";
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from "bun:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { type Browser, expect as seen, type Page } from "@playwright/test";
import { launchChrome } from "../../../../tests/unit/launch-chrome";

// Forms that stay on the screen while a save runs, and where their parts stand. Real components and the real
// stylesheets in a real browser. Every answer of the server waits in `held` until the test lets it go.
setDefaultTimeout(30_000);
const web = join(import.meta.dir, "../..");
let browser: Browser;
let script: string;
let css: string;

beforeAll(async () => {
  // Keep the virtual entry out of the other browser builds in this Bun process.
  const bundle = spawnSync([process.execPath, "--no-env-file", "-e", `
    const source = await Bun.stdin.text();
    const result = await Bun.build({
      entrypoints: ["./open-while-saving.test.tsx"], target: "browser", format: "iife", loader: { ".css": "text" },
      define: { "process.env": "{}", "process.env.NODE_ENV": '"production"' },
      plugins: [{
        name: "component fixture",
        setup(build) {
          build.onLoad({ filter: /open-while-saving[.]test[.]tsx$/ }, () => ({ loader: "tsx", contents: source }));
        },
      }],
    });
    if (!result.success) throw new AggregateError(result.logs);
    await Bun.write(Bun.stdout, result.outputs[0]);
  `], {
    cwd: import.meta.dir,
    stdin: Buffer.from(`
      import { useState } from "react";
      import { createRoot } from "react-dom/client";
      import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
      import { calendar } from "../../lib/insforge/flow/dates";
      import { practice } from "../../lib/insforge/flow/practice";
      import { HabitAction } from "../habits/HabitAction";
      import { LocaleProvider } from "../providers/LocaleProvider";
      import { ThemeProvider } from "../providers/ThemeProvider";
      import { RoomsScreen } from "../rooms/RoomList";
      import { RoomScreen } from "../rooms/RoomView";
      import { CommandDialog, CommandInput } from "../ui/command";
      import { AiKeys } from "./AiKeys";
      import { Workspace } from "./App";
      import { DumpReview } from "./DumpReview";
      import { Drafts, openDrafts } from "./Pages";
      import { TaskReminder } from "./TaskReminder";
      import { Context } from "./ui";

      window.calls = [];
      window.api = {};
      window.held = [];
      /** The answer comes when the test calls held.shift()(). */
      window.later = out => new Promise(done => held.push(next => done(next ?? out)));
      window.fetch = async (url, init) => {
        const input = JSON.parse(init?.body ?? "{}");
        const name = String(url).replace("/api/flow/", "").replace("/api/", "") + "." + input.op;
        calls.push({ name, ...input });
        const out = await api[name]?.(input);
        return Response.json(out ?? {}, { status: out?.error ? 500 : 200 });
      };
      const drafts = openDrafts("person");
      const day = "2026-10-25";
      const task = { _id: "t", title: "Call the bank", status: "todo", createdAt: 1, updatedAt: 1 };
      const view = { day, uid: "person", id: "", screen: "today", mock: false, prefs: { timeZone: "UTC" }, answers: {}, cal: calendar("UTC"),
        rows: { tasks: [task], day_plans: [], time_blocks: [], calendar_events: [], habits: [], nags: [], coach_settings: [], notes: [] },
        client: { list: async () => [] }, create: async () => "new", go() {}, setFocus() {}, run: async (write, after) => { await write(); after?.(); } };
      const habit = { id: "h", name: "Water", version: 1, amount: 4, unit: "glasses", part: null, days: null, after: null,
        history: { [day]: { count: 2, done: false } } };
      const screens = {
        reminder: () => <TaskReminder taskId="t" />,
        keys: () => <AiKeys />,
        rooms: () => <AppRouterContext.Provider value={{ push: to => calls.push({ name: "push", to }) }}><RoomsScreen /></AppRouterContext.Provider>,
        room: () => <RoomScreen id="r" />,
        dump: () => <DumpReview />,
        habit: () => <div className="habit-row"><span /><span className="habit-name" /><HabitAction habit={habit} day={day} record={op => calls.push({ name: op })} /></div>,
        rule: () => <div className="rule" style={{ height: 200 }}><span className="rule-wood" /><span className="rule-mark" style={{ top: 20 }} /><span className="rule-inlay" style={{ top: 20, height: 20 }} /><div className="rule-now" style={{ top: 60 }}><i /></div></div>,
        palette: () => <CommandDialog open showCloseButton={false}><CommandInput /></CommandDialog>,
      };
      window.start = (name, dir) => {
        const Screen = screens[name];
        createRoot(document.querySelector("main")).render(<LocaleProvider><Context.Provider value={view}><Drafts.Provider value={drafts}>
          <div className="tf" data-tempo-flow="" dir={dir} style={{ display: "block" }}><div className="content"><fieldset><Screen /></fieldset></div></div>
        </Drafts.Provider></Context.Provider></LocaleProvider>);
      };
      /** The whole workspace, signed in, with one task. Saving a task waits in held. */
      window.workspace = async (path, mock = false) => {
        const { client, account } = practice();
        const uid = account.user.id;
        account.profile = await client.updateProfile(uid, { onboardedAt: 1 });
        await client.create(uid, "tasks", { id: crypto.randomUUID(), title: "Call the bank", status: "todo", priority: "medium", dueAt: Date.now() });
        await client.create(uid, "habits", { id: crypto.randomUUID(), name: "Water", cadence: "daily" });
        for (const name of ["update", "create"]) {
          const real = client[name];
          client[name] = async (...args) => { await later(); if (window.refuse) throw { code: "unavailable" }; return real(...args); };
        }
        createRoot(document.querySelector("main")).render(<LocaleProvider><ThemeProvider>
          <Workspace session={{ client, account, status: "approved" }} path={path} mock={mock} exit={() => {}} invalidate={() => {}} />
        </ThemeProvider></LocaleProvider>);
      };
    `),
  });
  if (!bundle.success) throw new Error(bundle.stderr.toString());
  script = bundle.stdout.toString();
  const load = createRequire(join(web, "package.json"));
  const read = (path: string) => readFileSync(join(web, path), "utf8");
  const from = join(web, "app/globals.css");
  const made = await load("postcss")([load("@tailwindcss/postcss")({ base: web })]).process(read("app/globals.css"), { from });
  css = [made.css, read("../../packages/ui/src/theme/tempo-flow-tokens.css"), read("components/flow/flow.css").replaceAll(/@import .*;/g, ""),
    ...["habits", "today", "coach", "rooms"].map((name) => read(`components/flow/areas/${name}.css`))].join("\n");
  browser = await launchChrome({});
}, 60_000);
afterAll(async () => browser?.close());

async function open(run: string, width = 1280, height = 844) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.setDefaultTimeout(5000);
  page.on("pageerror", (error) => console.error(error.stack));
  await page.route("http://localhost/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html><main></main>" }));
  await page.goto("http://localhost/");
  await page.addStyleTag({ content: css });
  await page.addScriptTag({ content: script });
  await page.evaluate(run);
  return page;
}
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const waits = (page: Page) => page.waitForFunction("held.length > 0");
const answer = (page: Page, out?: unknown) => page.evaluate((next) => (window as unknown as { held: ((n: unknown) => void)[] }).held.shift()!(next), out);

const calls = (page: Page, name: string) =>
  page.evaluate<Record<string, unknown>[]>(`calls.filter(c => c.name === ${JSON.stringify(name)})`);

const keys = (more = "") => `
  const key = { id: "k", label: "Groq", provider: "groq", models: ["m1"], hint: "abcd", version: 1, createdAt: 1 };
  api["ai-keys.list"] = () => window.gone ? { error: "unavailable" } : { keys: [key] };
  api["keys.providers"] = () => ({ providers: [{ id: "groq", name: "Groq", connected: true, ways: ["key"], keys: [key] }] });
  api["ai-keys.test"] = () => ({ ok: true });
  ${more}
  start("keys")`;
const openKey = (page: Page) => page.locator('[data-provider="groq"] .keys-open').click();

test("AI providers: a key typed while another one is tried stays in the form", async () => {
  const page = await open(keys(`api["ai-keys.replace"] = () => later({ id: "k" });`));
  await openKey(page);
  await button(page, "Replace Groq").click();
  const field = page.getByLabel("New key");
  await field.fill("sk-first");
  await field.press("Enter");
  await waits(page);
  await field.fill("sk-second");
  await answer(page);
  await page.getByText("Replaced. The new key works.").waitFor();
  expect(await field.inputValue()).toBe("sk-second");
  await seen(field).toBeFocused();
  // It can be sent like any other, and then the form closes.
  await field.press("Enter");
  await waits(page);
  await answer(page);
  await field.waitFor({ state: "detached" });
  expect((await calls(page, "ai-keys.replace")).map((c) => c.key)).toEqual(["sk-first", "sk-second"]);
  await seen(button(page, "Replace Groq")).toBeFocused();
  await page.close();
});

for (const [code, words] of [["missing", "That key is no longer here."], ["stale", "This key changed since you opened it. Nothing was changed now."]] as const)
  for (const gone of [true, false])
    test(`AI providers: a ${code} key, and the list ${gone ? "cannot be read" : "is read again"}`, async () => {
      for (const op of ["replace", "remove"]) {
        const page = await open(keys(`api["ai-keys.${op}"] = () => { window.gone = ${gone}; return { code: "${code}" }; };`));
        await openKey(page);
        if (op === "replace") {
          await button(page, "Replace Groq").click();
          await page.getByLabel("New key").fill("sk-first");
          await page.keyboard.press("Enter");
        } else {
          await button(page, "Remove Groq").click();
          await button(page, "Yes, remove it").click();
        }
        await seen(page.locator("#keys-note-groq")).toHaveText(
          `${words} ${gone ? "The list could not be read. Read it again" : "The list is up to date again."}`);
        expect(await button(page, "Read it again").count()).toBe(gone ? 1 : 0);
        await page.close();
      }
    });

test("AI providers: a form that was changed somewhere else says so when the list cannot be read", async () => {
  const page = await open(keys(`api["ai-keys.add"] = () => { window.lists = 0; return { code: "changed" }; };
    const list = api["ai-keys.list"];
    api["ai-keys.list"] = () => window.lists === undefined ? list() : window.lists++ ? { error: "unavailable" } : { keys: [] };`));
  await openKey(page);
  await button(page, "Add another key").click();
  await page.getByLabel("Name", { exact: true }).fill("Second");
  await page.getByLabel("Your key").fill("sk-first");
  await page.getByLabel("Models").fill("m1");
  await button(page, "Try it and connect").click();
  await seen(page.locator("#keys-note-groq")).toHaveText(/was removed somewhere else.*The list could not be read\. Read it again$/);
  await page.close();
});

const reminder = `api["reach.settings"] = () => ({ settings: { timezone: "UTC" }, coachOff: false, timer: true });
  api["reach.remind"] = ({ dueAt }) => later({ dueAt }); start("reminder")`;

test("Remind me: a time typed while the first one is saved stays, and can be saved too", async () => {
  const page = await open(reminder);
  await page.getByText("Remind me").click();
  const time = page.getByLabel("Reminder time");
  await time.fill("08:30");
  await button(page, "Save reminder").click();
  await waits(page);
  await time.fill("09:30");
  await answer(page);
  await button(page, "Change reminder").waitFor();
  expect(await time.inputValue()).toBe("09:30");
  // What is saved is the first time, and it says so.
  await page.getByText(/^Set for .* at 08:30\.$/).waitFor();
  await button(page, "Change reminder").click();
  await waits(page);
  await answer(page);
  await page.getByText(/^Saved for .* at 09:30\.$/).waitFor();
  expect(await button(page, "Change reminder").isDisabled()).toBe(true);
  expect((await calls(page, "reach.remind")).map((c) => new Date(c.dueAt as number).toISOString().slice(11, 16))).toEqual(["08:30", "09:30"]);
  await page.close();
});

for (const path of ["/habits", "/tasks"])
  test(`${path}: while a save runs its sheet takes no words, and a save that fails gives them back`, async () => {
    const page = await open(`workspace("${path}", true)`);
    const habit = path === "/habits";
    await button(page, habit ? "+ New" : "Call the bank").click();
    const sheet = page.getByRole("dialog");
    const field = sheet.getByLabel(habit ? "Habit" : "Title", { exact: true });
    await field.fill("Walk");
    await field.press("Enter");
    await waits(page);
    await seen(field).toBeDisabled();
    await page.keyboard.type("Read");
    expect(await field.inputValue()).toBe("Walk");
    await page.evaluate("window.refuse = true");
    await answer(page);
    await seen(field).toBeEnabled();
    expect(await field.inputValue()).toBe("Walk");
    // The keyboard is still in the sheet, and Close works.
    await page.keyboard.press("Tab");
    expect(await sheet.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    await sheet.getByRole("button", { name: "Close", exact: true }).click();
    await sheet.waitFor({ state: "detached" });
    await page.close();
  });

test("Brain dump at 360 x 640: a long review scrolls inside the sheet, with Close at its top", async () => {
  const page = await open(`api["capture.split"] = () => ({ proposals: [], later: [] }); start("dump")`, 360, 640);
  await button(page, "Empty my head").click();
  await page.getByLabel("Type or dictate your thoughts").fill(Array.from({ length: 60 }, (_, i) => "Line number " + i).join("\n"));
  await button(page, "Save and read back").click();
  await page.getByText("Saved. Check the highlighted words.").waitFor();
  const sheet = page.getByRole("dialog");
  for (const name of ["Review suggestions", "Close"]) {
    await button(page, name).scrollIntoViewIfNeeded();
    await seen(button(page, name)).toBeInViewport({ ratio: 1 });
  }
  const box = (await sheet.boundingBox())!;
  expect([box.y >= 0, box.y + box.height]).toEqual([true, 640]);
  await page.close();
});

/** What a browser tells the page when a phone keyboard leaves this much of the window free. */
const keyboardTo = (page: Page, height: number) =>
  page.evaluate((value) => {
    Object.defineProperty(visualViewport, "height", { configurable: true, value });
    visualViewport!.dispatchEvent(new Event("resize"));
  }, height);

test("Brain dump at 390 x 844 with help: Close stays under the finger while the keyboard goes away", async () => {
  const page = await open(`start("dump")`, 390, 844);
  await button(page, "Empty my head").click();
  const words = page.getByLabel("Type or dictate your thoughts");
  await words.focus();
  await keyboardTo(page, 390);
  await words.fill("I want to kill myself");
  const sheet = page.getByRole("dialog");
  await sheet.locator('a[href="tel:1201"]').waitFor();
  const close = sheet.getByRole("button", { name: "Close", exact: true }).first();
  await close.evaluate((el) => el.scrollIntoView({ block: "start" }));
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState === "finished"));
  const box = (await close.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 4);
  await page.mouse.down();
  await keyboardTo(page, 844);
  await page.waitForTimeout(250);
  expect((await close.boundingBox())!.y).toBe(box.y);
  await page.mouse.up();
  await sheet.waitFor({ state: "detached" });
  await page.close();
});

test("Brain dump at 390 x 844 with help: a press that goes nowhere gives the sheet its place back", async () => {
  const page = await open(`start("dump")`, 390, 844);
  await button(page, "Empty my head").click();
  await keyboardTo(page, 390);
  const words = page.getByLabel("Type or dictate your thoughts");
  await words.fill("I want to kill myself");
  const sheet = page.getByRole("dialog");
  const bottom = () => sheet.evaluate((el) => Math.round(el.getBoundingClientRect().bottom));
  await seen.poll(bottom).toBeLessThanOrEqual(390);
  const box = (await words.boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + 20);
  await page.mouse.down();
  await keyboardTo(page, 844);
  await page.mouse.up();
  await seen.poll(bottom).toBe(844);
  await keyboardTo(page, 390);
  await seen.poll(bottom).toBeLessThanOrEqual(390);
  await page.close();
});

test("Brain dump: a phone that is turned while the keyboard is open keeps both numbers in reach, both ways", async () => {
  const page = await open(`document.addEventListener("click", (e) => {
    const link = e.target.closest('a[href^="tel:"]');
    if (link) { e.preventDefault(); calls.push({ name: link.textContent }); }
  }); start("dump")`, 844, 390);
  await button(page, "Empty my head").click();
  const words = page.getByLabel("Type or dictate your thoughts");
  await words.focus();
  const turn = async (width: number, height: number, visible: number) => {
    await page.setViewportSize({ width, height });
    await keyboardTo(page, visible);
  };
  const reach = async (visible: number) => {
    for (const number of ["101", "1201"]) {
      const link = page.getByRole("dialog").locator(`a[href="tel:${number}"]`);
      await seen.poll(() => link.evaluate((el, visible) => {
        const { top, bottom } = el.getBoundingClientRect();
        return top >= 0 && bottom <= visible ? "in sight" : [top, bottom, visible].map(Math.round).join(" ");
      }, visible)).toBe("in sight");
      const box = (await link.boundingBox())!;
      const before = (await calls(page, number)).length;
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      expect(await calls(page, number)).toHaveLength(before + 1);
    }
  };
  await turn(360, 640, 340);
  await words.fill("I want to kill myself");
  await reach(340);
  await turn(844, 390, 390);
  await reach(390);
  await turn(844, 390, 200);
  await reach(200);
  await turn(360, 640, 340);
  await reach(340);
  await turn(360, 640, 640);
  await reach(640);
  await page.close();
});

test("Brain dump at 1280: help in the sheet leaves it in the middle of the window", async () => {
  const page = await open(`start("dump")`);
  await button(page, "Empty my head").click();
  await page.getByLabel("Type or dictate your thoughts").fill("I want to kill myself");
  const sheet = page.getByRole("dialog");
  await sheet.locator('a[href="tel:1201"]').waitFor();
  await seen.poll(() => sheet.evaluate((el) => {
    const { top, bottom } = el.getBoundingClientRect();
    return Math.abs(top - (innerHeight - bottom));
  })).toBeLessThan(2);
  await page.close();
});

for (const text of [100, 200])
  for (const keyboard of [true, false])
    test(`Brain dump at 360 x 640, ${text}% text, keyboard ${keyboard ? "open" : "closed"}: the words and both numbers are in sight`, async () => {
      const page = await open(`document.documentElement.style.fontSize = "${text}%"; start("dump")`, 360, 640);
      await button(page, "Empty my head").click();
      const height = keyboard ? 340 : 640;
      await keyboardTo(page, height);
      const words = page.getByLabel("Type or dictate your thoughts");
      await words.fill("I want to kill myself");
      for (const number of ["101", "1201"]) {
        const link = page.getByRole("dialog").locator(`a[href="tel:${number}"]`);
        await seen.poll(() => link.evaluate((el, height) => {
          const box = el.getBoundingClientRect();
          const on = [box.top + 2, box.bottom - 2].every((y) => el.contains(document.elementFromPoint(box.left + box.width / 2, y)));
          return on && box.top >= 0 && box.bottom <= height;
        }, height)).toBe(true);
      }
      await seen(words).toBeFocused();
      await page.close();
    });

for (const width of [360, 1280])
  test(`Habits at ${width}: Tab goes the way the eye goes, and Undo never pushes the action away`, async () => {
    const page = await open(`start("habit")`, width);
    const [undo, add] = [button(page, "Water Undo"), button(page, "Water + 1")];
    const [u, a] = [(await undo.boundingBox())!, (await add.boundingBox())!];
    const undoFirst = width > 640;
    expect(undoFirst ? u.x < a.x && Math.abs(u.y - a.y) < 2 : a.y < u.y).toBe(true);
    await (undoFirst ? undo : add).focus();
    await page.keyboard.press("Tab");
    await seen(undoFirst ? add : undo).toBeFocused();
    await undo.press("Enter");
    await seen(add).toBeFocused();
    expect(await calls(page, "undo")).toHaveLength(1);
    await page.close();
  });

test("Habits: Undo and the action keep the focus when a phone is turned", async () => {
  for (const name of ["Water Undo", "Water + 1"]) {
    const page = await open(`start("habit")`, 390);
    await button(page, name).focus();
    for (const [width, height] of [[844, 390], [390, 844]] as const) {
      await page.setViewportSize({ width, height });
      await seen.poll(() => page.locator(".habit-actions button").first().textContent()).toBe(width > 640 ? "Undo" : "+ 1");
      await seen(button(page, name)).toBeFocused();
    }
    await page.close();
  }
});

test("Today's rule: the wood stands beside its marks in both directions", async () => {
  for (const dir of ["ltr", "rtl"]) {
    const page = await open(`start("rule", "${dir}")`);
    const [wood, mark, inlay, now, bead] = await Promise.all(["wood", "mark", "inlay", "now", "now i"].map(async (name) => (await page.locator(".rule-" + name).boundingBox())!));
    expect(wood.height).toBe(216);
    expect(mark.x - wood.x).toBe(1);
    expect(dir === "ltr" ? inlay.x - wood.x - wood.width : wood.x - inlay.x - inlay.width).toBe(1);
    expect(dir === "ltr" ? bead.x - now.x : now.x + now.width - bead.x - bead.width).toBe(0);
    await page.close();
  }
});

test("a new room: the form stands still while the room is made, and a refusal gives it back", async () => {
  const page = await open(`api["rooms.list"] = () => ({ rooms: [] });
    api["rooms.options"] = () => ({ tools: [{ path: "tools.mail", read: true }], fake: true });
    api["rooms.create"] = () => later({ error: "unavailable" }); start("rooms")`);
  await button(page, "New room").click();
  const form = page.locator("[data-component=NewRoomForm]");
  await form.getByRole("checkbox").last().click();
  await form.getByRole("checkbox").nth(3).waitFor();
  const fields = form.locator("input:not([type=checkbox]), textarea");
  for (const [i, words] of ["Trip", "Plan it", "my-agent", "Mine", "https://example.com/a"].entries()) await fields.nth(i).fill(words);
  const before = await fields.evaluateAll((all) => all.map((el) => (el as HTMLInputElement).value));
  await fields.first().press("Enter");
  await waits(page);
  for (let i = 0; i < 5; i++) {
    await fields.nth(i).focus();
    await page.keyboard.type("x");
  }
  expect(await fields.evaluateAll((all) => all.map((el) => (el as HTMLInputElement).value))).toEqual(before);
  for (const box of await form.getByRole("checkbox").all()) expect(await box.isDisabled()).toBe(true);
  await fields.first().focus();
  await answer(page);
  await form.getByRole("alert").waitFor();
  await seen(fields.first()).toBeFocused();
  await page.keyboard.press("End");
  await page.keyboard.type("s");
  expect(await fields.first().inputValue()).toBe("Trips");
  await page.close();
});

test("a room: a pick from the @ list is an edit, so the message after it is a new one", async () => {
  const agent = (handle: string) => `{ id: "${handle}", handle: "${handle}", display_name: "${handle}", role: "", status: "idle" }`;
  const page = await open(`api["rooms.get"] = () => ({ room: { id: "r", title: "Trip" }, messages: [], agents: [${agent("ann")}, ${agent("bob")}] });
    api["rooms.approvals"] = () => ({ approvals: [] }); api["rooms.post"] = () => ({ error: "lost" }); start("room")`);
  const box = page.locator("[data-component=RoomComposer] textarea");
  const ids = async () => (await calls(page, "rooms.post")).map((c) => c.requestId);
  const send = async (n: number) => {
    await button(page, "Send").click();
    await seen.poll(async () => (await ids()).length).toBe(n);
    await seen(button(page, "Send")).toBeEnabled();
  };
  await box.fill("@ann");
  await box.press("Enter");
  await send(1);
  // No edit: the same message again.
  await send(2);
  const pick = async (handle: string) => {
    await box.press("Home");
    await box.press("ArrowRight");
    await page.locator(`[role=option][data-handle=${handle}]`).click();
    await seen(box).toHaveValue(`@${handle} `);
  };
  await pick("bob");
  await pick("ann");
  await send(3);
  // The same name picked again changes nothing, so this is a retry.
  await pick("ann");
  await send(4);
  const [one, two, three, four] = await ids();
  expect([two === one, three === one, four === three]).toEqual([true, false, true]);
  // Here the pick adds a blank at the end. A blank is not sent, so this is a retry too.
  await box.fill("Thanks @ann");
  await send(5);
  await box.press("End");
  await box.press("ArrowLeft");
  await page.locator("[role=option][data-handle=ann]").click();
  await seen(box).toHaveValue("Thanks @ann ");
  await send(6);
  const last = await calls(page, "rooms.post");
  expect(last.slice(4).map((c) => c.body)).toEqual(["Thanks @ann", "Thanks @ann"]);
  expect([last[4]!.requestId === four, last[5]!.requestId === last[4]!.requestId]).toEqual([false, true]);
  await page.close();
});

test("the command window without its close button has none", async () => {
  const page = await open(`start("palette")`);
  await page.getByRole("dialog").waitFor();
  expect(await page.getByRole("dialog").getByRole("button").count()).toBe(0);
  await page.close();
});
