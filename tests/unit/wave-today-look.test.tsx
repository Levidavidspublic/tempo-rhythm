// The look of Today: the coach's word, three things, one small step and the wooden rule.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Browser, chromium, expect as browserExpect } from "@playwright/test";
import { spawnSync } from "bun";
import { coachWord, type WordInput } from "../../apps/web/components/today/coach-word";
import { ruleDay, type RuleItem } from "../../apps/web/components/today/rule";
import { threeThings } from "../../apps/web/components/today/three";
import { calendar } from "../../apps/web/lib/insforge/flow/dates";

const HOUR = 3600000;
const zone = "Asia/Jerusalem";
const day = "2026-12-27";
const cal = calendar(zone);
const at = (time: string) => cal.at(day, time);
const item = (id: string, from: string, to: string, more: Partial<RuleItem> = {}): RuleItem => ({
  id, title: id, start: at(from), end: at(to), kind: "block", status: "planned", ...more,
});
const rule = (items: RuleItem[], now = at("10:12"), more = {}) =>
  ruleDay({ cal, day, items, now, since: now, ...more });

describe("the wooden rule", () => {
  test("a block is as long as its time, and starts at its time", () => {
    const { parts: [part] } = rule([item("a", "11:00", "12:30"), item("b", "14:00", "15:00")]);
    const [a, b] = part.placed;
    expect(a.top).toBeCloseTo(((a.start - part.start) / HOUR) * part.scale);
    expect(b.top - a.top).toBeCloseTo(3 * part.scale);
    expect(a.height / b.height).toBeCloseTo(1.5, 1);
    // An hour before now, and nine hours in view, as in the drawing.
    expect(cal.time(part.start)).toBe("09:00");
    expect(cal.time(part.end)).toBe("18:00");
    expect(part.marks.filter((m) => m.hour)).toHaveLength(10);
    expect(part.marks).toHaveLength(37);
  });

  test("no card and no free place ever lies on another", () => {
    const list = [
      item("one", "10:15", "10:20"), item("two", "10:25", "10:30"), item("three", "10:35", "10:40"),
      item("long", "11:00", "13:00"), item("inside", "11:30", "12:00"), item("last", "12:45", "13:15"),
      item("same", "15:00", "15:30"), item("same2", "15:00", "15:30"), item("same3", "15:00", "15:05"),
      item("same4", "15:10", "15:20"),
    ];
    for (const more of [{}, { inParts: true }]) {
      const { parts } = rule(list, at("10:12"), more);
      expect(parts.flatMap((p) => p.placed)).toHaveLength(list.length);
      for (const part of parts) {
        const boxes = [
          ...part.placed.map((p) => ({ x: p.lane / p.lanes, w: 1 / p.lanes, y: p.top, h: p.height })),
          ...part.free.map((f) => ({ x: 0, w: 1, y: f.top, h: f.height })),
        ];
        for (const [i, a] of boxes.entries()) {
          expect(a.y + a.h).toBeLessThanOrEqual(part.height + 0.01);
          for (const b of boxes.slice(i + 1)) {
            const apart = a.x + a.w <= b.x + 0.001 || b.x + b.w <= a.x + 0.001 || a.y + a.h <= b.y + 0.001 || b.y + b.h <= a.y + 0.001;
            expect(apart).toBe(true);
          }
        }
        // A card that had to move down for its words still shows its real length on the wood.
        for (const p of part.placed) {
          expect(p.from).toBeCloseTo(((p.start - part.start) / HOUR) * part.scale);
          expect(p.long).toBeCloseTo(((p.end - p.start) / HOUR) * part.scale);
        }
      }
    }
  });

  test("a block that is over, done or skipped is not now", () => {
    const states = (now: string) => rule([
      item("before", "09:00", "10:00"), item("current", "10:00", "11:00"),
      item("done", "10:00", "11:00", { status: "done" }), item("skipped", "10:00", "11:00", { status: "skipped" }),
    ], at(now)).parts[0].placed.filter((p) => p.now).map((p) => p.id);
    expect(states("10:00")).toEqual(["current"]);
    expect(states("10:59")).toEqual(["current"]);
    expect(states("11:00")).toEqual([]);
  });

  test("what ended before the rule begins is kept, by name", () => {
    const { earlier, parts } = rule([item("early", "06:00", "07:00"), item("half", "08:30", "09:30")]);
    expect(earlier.map((e) => e.id)).toEqual(["early"]);
    expect(parts[0].placed[0]).toMatchObject({ id: "half", top: 0, cut: true });
  });

  test("free time is what is left, never the past", () => {
    const { parts: [part] } = rule([item("a", "11:00", "12:00"), item("b", "12:15", "14:00")]);
    expect(part.free.map((f) => cal.time(f.start) + "-" + cal.time(f.end))).toEqual(["10:12-11:00", "14:00-18:00"]);
  });

  test("the phone has morning, afternoon and evening, and says when one is free", () => {
    const { parts } = rule([item("a", "10:30", "11:00"), item("b", "19:00", "20:00")], at("10:12"), { inParts: true });
    expect(parts.map((p) => p.name)).toEqual(["Morning", "Afternoon", "Evening"]);
    expect(parts.map((p) => p.placed.map((x) => x.id))).toEqual([["a"], [], ["b"]]);
    expect(cal.time(parts[1].start) + "-" + cal.time(parts[1].end)).toBe("12:00-18:00");
    // What is free around the drawn hours is said too.
    expect([parts[0].freeBefore, parts[0].freeAfter]).toEqual([undefined, at("12:00") - 3600000 === parts[0].end ? at("12:00") : undefined]);
    expect(cal.time(parts[2].freeBefore!)).toBe("19:00");
    expect(parts[2].freeAfter).toBe(cal.startOfDay("2026-12-28"));
    // A part of the day that is over is not drawn again.
    expect(rule([], at("19:10"), { inParts: true }).parts.map((p) => p.name)).toEqual(["Evening"]);
    // Something that runs past noon stays whole, in the part where it starts.
    const over = rule([item("long", "11:30", "13:30")], at("10:12"), { inParts: true }).parts;
    expect(over.map((p) => p.placed.length)).toEqual([1, 0, 0]);
    expect(over[1].start).toBe(at("14:00"));
  });

  for (const [place, date, hours] of [
    ["Europe/Paris", "2026-03-29", 23], ["Europe/Paris", "2026-10-25", 25],
    ["America/New_York", "2026-11-01", 25], ["America/Santiago", "2026-09-06", 23],
    ["Pacific/Honolulu", "2026-12-27", 24], ["Asia/Kolkata", "2026-12-27", 24],
  ] as const)
    test(`${place} on ${date} has ${hours} hours and its own day`, () => {
      const there = calendar(place);
      const start = there.startOfDay(date);
      const end = start + hours * HOUR;
      const all = { id: "all", title: "all", kind: "event" as const, start: start - HOUR, end: end + HOUR };
      const late = { id: "late", title: "late", kind: "event" as const, start: end - HOUR, end };
      const { parts: [part] } = ruleDay({ cal: there, day: date, items: [all, late], now: 0, since: 0 });
      expect([part.start, part.end]).toEqual([start, end]);
      expect(part.marks).toHaveLength(hours * 4 + 1);
      const labels = part.marks.flatMap((m) => (m.hour ? [there.time(m.at)] : []));
      expect(new Set(labels.map((l) => l.slice(3)))).toEqual(new Set(["00"]));
      const placed = part.placed.find((p) => p.id === "late")!;
      expect(placed.from).toBeCloseTo((hours - 1) * part.scale);
      expect(part.placed.every((p) => !p.now)).toBe(true);
    });

  test("it holds at every quarter hour of the day", () => {
    for (let minute = 0; minute < 1440; minute += 15) {
      const now = cal.startOfDay(day) + minute * 60000;
      for (const inParts of [false, true]) {
        const { parts, earlier } = ruleDay({ cal, day, items: [item("a", "07:10", "07:20"), item("b", "22:00", "23:30")], now, since: now, inParts });
        expect(parts.length).toBeGreaterThan(0);
        expect(parts.filter((p) => p.now !== undefined)).toHaveLength(1);
        expect(earlier.length + parts.flatMap((p) => p.placed).length).toBe(2);
      }
    }
  });
});

describe("the coach's word", () => {
  const base: WordInput = {
    now: at("10:12"), time: (ms) => cal.time(ms), small: false, mood: null, allDone: false,
    next: { id: "1", title: "Send Maya the invoice", priority: "medium", status: "todo", picked: false },
    items: [],
  };
  const say = (more: Partial<WordInput> = {}) => coachWord({ ...base, ...more }).replace(/[\u2068\u2069]/g, "");
  const scenes: [string, Partial<WordInput>, RegExp][] = [
    ["a gap", { items: [item("Lunch", "12:30", "13:30")] }, /about two free hours before “Lunch”.*“Send Maya the invoice”, because/],
    ["something on now", { items: [item("Lunch", "10:00", "10:30")] }, /“Lunch” runs until 10:30/],
    ["its own time", { items: [item("x", "10:00", "10:30", { taskId: "1" })] }, /time you kept for “Send Maya the invoice”/],
    ["a good mood", { mood: 5 }, /feel very good/],
    ["a small day", { small: true, mood: 1 }, /One small step is enough today, because you feel very low/],
    ["a small day with an empty list", { small: true, mood: 2, next: undefined }, /because you feel low.*slow breath/],
    ["an idea", { idea: { title: "Send Maya the invoice", taskId: "1", start: at("14:05"), why: "It fits before lunch." } }, /could start at 14:05.*It fits before lunch\./],
    ["all done", { allDone: true, next: undefined }, /finished your three things.*because/],
    ["the timer", { focused: true }, /are on “Send Maya the invoice” now/],
    ["nothing", { next: undefined }, /What’s one small step\?/],
  ];
  for (const [name, more, expected] of scenes)
    test(name, () => {
      const word = say(more);
      expect(word).toMatch(expected);
      expect(word.split(/(?<=[.?!])\s+/).length).toBeLessThanOrEqual(2);
      expect(word).not.toMatch(/overdue|\blate\b|behind|fail|should have|must/i);
    });
  test("each reason comes from what is known, and a long title is cut at a whole sign", () => {
    const why = (next: object) => say({ next: { ...base.next!, ...next } });
    expect(why({ status: "in_progress" })).toContain("because you already began it");
    expect(why({ dueAt: at("14:00"), timed: true })).toContain("because it is due by 14:00");
    // A time that has passed is no reason.
    expect(why({ dueAt: at("10:00"), timed: true })).toContain("because it is first on your list");
    expect(why({ picked: true })).toContain("because you picked it for today");
    expect(why({ priority: "high" })).toContain("because it matters most on your list");
    expect(why({ minutes: 10 })).toContain("because it is short");
    expect(why({})).toContain("because it is first on your list");
    expect(why({ title: "🙂".repeat(100) })).toContain("🙂".repeat(59) + "…");
  });
});

describe("three things", () => {
  const t = (id: string) => ({ _id: id });
  const ids = (list: { _id: string }[]) => list.map((x) => x._id).join("");
  test("the plan's three come first, in its order, finished ones in their place", () => {
    expect(ids(threeThings({ open: [t("d"), t("c"), t("b")], done: [t("a")], top: ["a", "b", "c"], kept: [] }))).toBe("abc");
    expect(ids(threeThings({ open: [t("d"), t("c")], done: [], top: ["gone", "c"], kept: [] }))).toBe("cd");
  });
  test("finishing one moves nothing, and something new does not push in", () => {
    const kept = ["a", "b", "c"];
    expect(ids(threeThings({ open: [t("new"), t("b"), t("c")], done: [t("a")], top: [], kept }))).toBe("abc");
    expect(ids(threeThings({ open: [t("d"), t("a")], done: [], top: [], kept }))).toBe("ad");
  });
  test("what is being worked on is always one of them", () => {
    const open = ["a", "b", "c", "d"].map(t);
    expect(ids(threeThings({ open, done: [], top: ["a", "b", "c"], kept: ["a", "b", "c"], current: "d" }))).toBe("dab");
    expect(ids(threeThings({ open, done: [], top: [], kept: [], current: "b" }))).toBe("bac");
  });
});

// ---- The real screen, in a real browser, on a stand-in server ------------------------------------
const web = join(import.meta.dir, "../../apps/web");
const flow = join(web, "components/flow");
const read = (path: string) => readFileSync(path, "utf8");
const fixture = `
  /** @jsxRuntime classic */
  /** @jsx React.createElement */
  import React from "${web}/node_modules/react";
  import { createRoot } from "${web}/node_modules/react-dom/client";
  import { LocaleProvider } from "${web}/components/providers/LocaleProvider";
  import { ThemeProvider } from "${web}/components/providers/ThemeProvider";
  import { uuid } from "${web}/lib/insforge/flow/contract";
  import { calendar } from "${web}/lib/insforge/flow/dates";
  import { practice } from "${web}/lib/insforge/flow/practice";
  import { Workspace } from "${flow}/App";
  window.start = async ({ theme = "light", mock = false, mood = 3, empty = false, planZone, path = "/today", message, late, about, hold = false }) => {
    const { client: c, account, signOut } = practice();
    const uid = account.user.id, zone = "Asia/Jerusalem", cal = calendar(zone), day = cal.date(), at = (t) => cal.at(day, t);
    account.profile = await c.updateProfile(uid, { onboardedAt: 1, name: "Dana" });
    await c.create(uid, "user_preferences", { timeZone: zone, theme });
    const list = c.list; const fresh = new Set();
    c.list = async (o, k) => (await list(o, k)).map((r) => k === "tasks" && !fresh.has(r.title) ? { ...r, createdAt: 1 } : r);
    const ids = [], blocks = [], log = window.log = []; let waiting = [];
    window.state = { mood, hold, message, cards: [] };
    window.release = () => { window.state.hold = false; waiting.splice(0).forEach((go) => go()); };
    const task = async (title, more = {}) => { const id = uuid(); await c.create(uid, "tasks", { id, title, status: "todo", priority: "medium", dueAt: at("00:00"), ...more }); ids.push(id); return id; };
    window.addFresh = async (title) => { fresh.add(title); await task(title); };
    if (!empty) {
      for (const t of ["Invoice", "Talk", "Plants", "Tape", "Photos"]) await task(t, t === "Invoice" ? { priority: "high", timeEstimate: 20, ...(about && { energy: "low", projectName: "Studio" }) } : {});
      await task("Bank", { dueAt: cal.at("2026-12-24") }); ids.pop();
      if (about) await c.create(uid, "day_plans", { id: uuid(), localDate: day, timezone: zone, status: "committed", intention: "Finish before lunch", energy: "medium" });
      const block = async (title, s, m, kind, taskId) => { const id = uuid(), start = at(s); await c.writeTimeBlock(uid, { action: "create", id, localDate: day, title, startMinute: Number(s.slice(0,2))*60+Number(s.slice(3)), durationMinutes: m, startsAtMs: start, endsAtMs: start+m*60000, kind, ...(taskId && { taskId }) });
        blocks.push({ id, taskId: taskId ?? null, firstStep: taskId ? "Open the old one." : null, status: "planned" }); };
      await block("Invoice", "10:30", 30, "task", ids[0]); await block("Lunch", "12:30", 60, "break"); await block("Early", "07:00", 30, "focus");
      if (late) await block(late, "15:30", 5, "focus");
      await c.create(uid, "calendar_events", { id: uuid(), title: "Call", startsAtMs: at("14:00"), endsAtMs: at("15:00") });
      await c.create(uid, "habits", { id: uuid(), name: "Walk", cadence: "daily" });
      window.state.cards = [{ id: "c1", kind: "block", title: "Tape", confidence: .75, why: "There is room.", from: { area: "coach", id: "today:" + day }, status: "pending", createdAt: 1, undoUntil: null,
        payload: { title: "Tape", localDate: day, startMinute: 960, durationMinutes: 15, startsAtMs: at("16:00"), endsAtMs: at("16:15") } }];
    }
    window.fetch = async (url, init) => {
      const u = String(url), b = JSON.parse(init.body), J = (x) => Response.json(x); log.push(u.split("/").pop() + ":" + b.op);
      if (u.endsWith("/today")) {
        const small = window.state.mood <= 2;
        if (b.op === "open_day") {
          if (window.state.hold) await new Promise((go) => waiting.push(go));
          const tasks = await c.list(uid, "tasks");
          return J({ plan: { date: b.date, timezone: planZone ?? zone, doneKeys: window.state.done ?? [], mood: window.state.mood, mode: window.state.mood && window.state.mood <= 2 ? "small" : "normal", undoUntil: null },
            blocks: planZone ? [] : blocks, tasks: ids.flatMap((id) => tasks.filter((t) => t._id === id && t.status === "todo")).map((t) => ({ id: t._id, title: t.title })), load: { minutes: 90, limit: small ? 15 : 240 } });
        }
        if (b.op === "range") return J({ blocks, events: [] });
        if (b.op === "proposals.list") return J({ proposals: window.state.cards });
        if (b.op === "set_mood") { window.state.mood = b.mood; if (window.state.holdAfterMood) window.state.hold = true; return J({}); }
        if (b.op === "set_step") { window.state.done = b.done ? [b.key] : []; return J({ doneKeys: window.state.done }); }
        if (b.op === "move") {
          if (window.state.stale) return Response.json({ error: "stale" }, { status: 409 });
          const row = (await list(uid, "time_blocks")).find((r) => r._id === b.id); window.moved = { minutes: (b.startsAtMs - row.startsAtMs) / 60000, length: (b.endsAtMs - b.startsAtMs) / 60000 };
          await c.writeTimeBlock(uid, { action: "edit", id: b.id, version: b.version, title: row.title, kind: row.kind, startMinute: 0, durationMinutes: row.durationMinutes, startsAtMs: b.startsAtMs, endsAtMs: b.endsAtMs }); return J({});
        }
      }
      if (u.endsWith("/coach")) return J({ firstStep: "Find the envelope.", minutes: 1 });
      if (u.endsWith("/reach")) return J(b.op === "inbox" ? { items: window.state.message ? [{ id: "r", kind: "morning", body: "Good morning.", dueAt: Date.now(), sentAt: Date.now(), state: "sent", targetId: null }] : [] } : { settings: { timezone: zone, pausedUntil: null }, here: false });
      return J({});
    };
    window.seen = [];
    new MutationObserver(() => { for (const c of ["today-day", "today-three", "small-day", "day-shape"]) if (document.querySelector("." + c) && window.seen.at(-1) !== c && !window.seen.includes(c)) window.seen.push(c); }).observe(document.body, { childList: true, subtree: true });
    const root = createRoot(document.body);
    window.go = (path) => root.render(<LocaleProvider><ThemeProvider><Workspace session={{ status: "approved", client: c, account }} mock={mock} path={path} exit={signOut} invalidate={signOut} /></ThemeProvider></LocaleProvider>);
    window.go(path);
  };
`;

let browser: Browser;
let js = "";
let css = "";
beforeAll(async () => {
  const folder = mkdtempSync(join(tmpdir(), "wave-today-look-"));
  try {
    writeFileSync(join(folder, "fixture.tsx"), fixture);
    const made = spawnSync([
      process.execPath, "build", join(folder, "fixture.tsx"), "--target", "browser", "--minify", "--loader", ".css:text",
      "--define", 'process.env={"NODE_ENV":"production"}', "--tsconfig-override", join(web, "tsconfig.json"),
    ], { cwd: web });
    if (!made.success) throw new Error(made.stderr.toString());
    js = made.stdout.toString();
  } finally {
    rmSync(folder, { recursive: true });
  }
  const load = createRequire(join(web, "package.json"));
  const from = join(web, "app/globals.css");
  const inline = (file: string): string => read(file).replace(/@import "(.*?)";/g, (_, p) => inline(join(file, "..", p)));
  const made = await load("postcss")([load("@tailwindcss/postcss")({ base: web })]).process(read(from), { from });
  css = [made.css, read(join(web, "../../packages/ui/src/theme/tempo-flow-tokens.css")), inline(join(flow, "flow.css"))].join("\n");
  browser = await chromium.launch({
    executablePath: [chromium.executablePath(), "/usr/bin/chromium", "/usr/bin/google-chrome", Bun.which("chromium") ?? ""].find(existsSync),
    args: ["--no-sandbox"],
  });
}, 90000);
afterAll(async () => {
  await browser?.close();
});

// biome-ignore lint/suspicious/noExplicitAny: the fixture's own names on window
type Win = any;
const seen = browserExpect.configure({ timeout: 15000 });
async function show(options: Record<string, unknown> = {}, width = 1366, reducedMotion: "reduce" | "no-preference" = "no-preference") {
  const page = await browser.newPage({
    viewport: { width, height: width === 390 ? 844 : 768 }, timezoneId: "Asia/Jerusalem", locale: "en-GB", hasTouch: width === 390, reducedMotion,
  });
  page.setDefaultTimeout(15000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // The clock is the test's own, so it holds at any hour.
  await page.clock.install({ time: new Date("2026-12-27T10:12:00+02:00") });
  await page.route("**/*", (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html><html><body style='margin:0'></body></html>" }));
  await page.goto("http://127.0.0.1/");
  await page.addStyleTag({ content: css });
  await page.addScriptTag({ content: js, type: "module" });
  await page.waitForFunction(() => (window as Win).start);
  await page.evaluate((o) => (window as Win).start(o), options);
  await page.locator(".content > fieldset").waitFor({ state: "attached" });
  const button = (name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" });
  const ready = () => page.locator(".content > fieldset[aria-busy=false]").waitFor({ state: "attached" });
  const feel = async (name: string) => {
    await button(/^(Feeling .*|How are you feeling\?)$/).click();
    await button(name).click();
  };
  return { page, button, ready, feel, close: async () => {
    expect(errors).toEqual([]);
    await page.close();
  } };
}

describe("Today on the screen", () => {
  test("at 1366 by 768 the three things and the day are both in view, with one filled button", async () => {
    const { page, button, close } = await show();
    await seen(page.locator(".today-three > .today-list > li")).toHaveCount(3);
    const inView = async (selector: string) => {
      const boxes = await page.locator(selector).evaluateAll((all) => all.map((el) => el.getBoundingClientRect().toJSON()));
      expect(boxes.length).toBeGreaterThan(0);
      for (const b of boxes) expect(b.top >= 0 && b.bottom <= 768 && b.left >= 0 && b.right <= 1366).toBe(true);
    };
    await inView(".today-three > .today-list > li");
    await inView(".rule, .rule-item:visible".replace(":visible", ":not([hidden] *, [data-state=closed] *)"));
    expect((await page.locator(".today-day").boundingBox())!.x).toBeGreaterThan((await page.locator(".today-main").boundingBox())!.x + 400);
    await seen(page.locator(".content button.primary:visible").filter({ hasText: "Start" })).toHaveCount(1);
    // "Accept" of an idea has the quiet look here.
    const fill = (name: string) => button(name).first().evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(await fill("Accept")).not.toBe(await fill("Start"));
    // Only the first is open, and the rest is named.
    await seen(page.locator(".day-start")).toHaveCount(1);
    await seen(page.locator(".day-start")).toContainText("One small step: Open the old one.");
    await button("2 more").click();
    await seen(page.locator("[data-task]").getByText("Photos", { exact: true })).toBeVisible();
    await close();
  }, 60000);

  test("the intention and the energy stand behind the feeling, also in practice", async () => {
    for (const mock of [false, true]) {
      const { page, button, close } = await show({ mock, about: true });
      await page.locator(".today-three li").first().waitFor();
      await seen(page.getByText(/Finish before lunch|Energy|Studio/)).toHaveCount(0);
      await button(mock ? "About today" : "Feeling okay").click();
      for (const words of ["Intention: Finish before lunch", "Energy today: medium", "Invoice: energy low, Studio"])
        await seen(page.locator(".day-about").getByText(words, { exact: true })).toBeVisible();
      await close();
    }
  }, 60000);

  for (const width of [1366, 390])
    for (const theme of ["light", "dark"])
      test(`contrast, controls, cards and width at ${width} in ${theme}`, async () => {
        const scenes = [{ message: true }, { mood: 1, message: true }, { empty: true }, { mock: true }];
        await Promise.all(scenes.map(async (options) => {
          const { page, close } = await show({ ...options, theme }, width);
          await page.locator(".coach-says").waitFor();
          if ("message" in options) await page.getByText(options.mood ? "The coach left you a message" : "Good morning.").first().waitFor();
          const found = await page.evaluate(() => {
            const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
            const rgba = (color: string) => {
              canvas.clearRect(0, 0, 1, 1); canvas.fillStyle = color; canvas.fillRect(0, 0, 1, 1);
              return [...canvas.getImageData(0, 0, 1, 1).data];
            };
            const light = ([r, g, b]: number[]) => [r, g, b].map((v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; })
              .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
            const root = document.querySelector(".content")!;
            const paper = getComputedStyle(document.querySelector(".tf")!).getPropertyValue("--tp-paper");
            const low: string[] = [];
            const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
            while (walk.nextNode()) {
              const el = walk.currentNode.parentElement!;
              if (!walk.currentNode.textContent!.trim() || !el.checkVisibility() || el.closest(".sr-only")) continue;
              let behind = rgba(paper);
              for (let p: Element | null = el; p && p !== root; p = p.parentElement) {
                const c = rgba(getComputedStyle(p).backgroundColor);
                if (c[3] > 250) { behind = c; break; }
              }
              const [a, b] = [light(rgba(getComputedStyle(el).color)), light(behind)].sort((x, y) => y - x);
              if ((a + 0.05) / (b + 0.05) < 4.5) low.push(walk.currentNode.textContent!.trim());
            }
            const own = [...root.querySelectorAll("button,input,select,textarea,summary,progress")].filter((el) => !el.getAttribute("data-slot") && el.getAttribute("aria-hidden") !== "true").map((el) => el.outerHTML.slice(0, 120));
            const cards = root.querySelectorAll("[data-slot=card] [data-slot=card], .reach-card [data-slot=card], .day-start .day-start").length;
            const short = [...root.querySelectorAll("button")].filter((el) => el.checkVisibility() && el.getBoundingClientRect().height < 24 && getComputedStyle(el, "::after").content === "none").map((el) => el.outerHTML.slice(0, 90));
            return { low, own, cards, short, sideways: document.documentElement.scrollWidth - innerWidth };
          });
          expect(found).toEqual({ low: [], own: [], cards: 0, short: [], sideways: 0 });
          await close();
        }));
      }, 90000);

  test("a small day never shows the full page first, on Today and on Plan", async () => {
    for (const path of ["/today", "/plan"]) {
      const { page, close } = await show({ mood: 1, hold: true, path });
      await page.locator(".day-shape").first().waitFor({ state: "attached" });
      await page.evaluate(() => (window as Win).release());
      await page.locator(".small-day").waitFor();
      expect(await page.evaluate(() => (window as Win).seen)).toEqual(["day-shape", "small-day"]);
      await close();
    }
  }, 60000);

  test("a small day is one thing and one step, says what came in, and one press brings the full day", async () => {
    const { page, button, feel, ready, close } = await show({ mood: 1, message: true }, 390);
    await seen(page.locator(".small-steps li:visible")).toHaveCount(1);
    await seen(page.locator(".day-start")).toContainText("Open the old one.");
    await button("Pick another small thing").click();
    await seen(page.locator(".small-steps li:visible")).toHaveCount(3);
    await button("The coach left you a message").click();
    await seen(page.getByText("Good morning.")).toBeVisible();
    // Something accepted a moment ago, on another screen.
    await page.evaluate(async () => { await (window as Win).addFresh("Buy bread"); (window as Win).go("/tasks"); });
    await page.locator("[data-screen=tasks] fieldset").waitFor();
    await page.evaluate(() => (window as Win).go("/today"));
    await button("1 more thing is waiting").click();
    await seen(page.locator("[data-task]").getByText("Buy bread", { exact: true })).toBeVisible();
    await button("Show the full day").click();
    await seen(page.locator(".today-day")).toBeVisible();
    // Nobody said that the feeling changed.
    expect(await page.evaluate(() => (window as Win).log.filter((x: string) => x === "today:set_mood"))).toEqual([]);
    await seen(button("Feeling very low")).toBeVisible();
    await button("Back to the small day").click();
    await seen(page.locator(".small-day")).toBeVisible();
    // A low feeling chosen again asks for the small day again.
    await button("Show the full day").click();
    await feel("Low");
    await seen(page.locator(".small-day")).toBeVisible();
    await page.locator(".small-steps").getByRole("checkbox", { name: "Invoice" }).click();
    await ready();
    await seen(page.locator(".small-steps li").first()).toContainText("Done for today");
    await close();
  }, 60000);

  test("a saved first step shows on a small day when the plan has another clock", async () => {
    for (const mood of [1, 3]) {
      const { page, close } = await show({ mood, planZone: "Pacific/Kiritimati" });
      await seen(page.locator(".day-start")).toContainText("Open the old one.");
      await close();
    }
  }, 60000);

  for (const how of ["the button is off", "the answer comes late"])
    test(`a low mood never closes an open edit form: ${how}`, async () => {
      const { page, button, feel, ready, close } = await show();
      const card = page.locator("[data-component=ProposalCard]");
      await card.waitFor();
      if (how === "the answer comes late") {
        await page.evaluate(() => { (window as Win).state.holdAfterMood = true; });
        await feel("Very low");
        await ready();
      }
      await card.getByRole("button", { name: "Edit" }).click();
      await card.getByLabel("Title").fill("My own words");
      if (how === "the answer comes late") await page.evaluate(() => (window as Win).release());
      else {
        await button("Feeling okay").click();
        await seen(button("Very low")).toBeDisabled();
        await seen(button("Low")).toBeDisabled();
        await seen(button("Good")).toBeEnabled();
        await seen(button("Okay")).toHaveAttribute("aria-pressed", "true");
        await page.keyboard.press("Escape");
      }
      await seen(button("Back to the small day")).toHaveCount(0);
      if (how === "the answer comes late")
        await seen(page.getByText("Your small day begins when you save or cancel your edits.")).toBeVisible();
      await seen(card.getByLabel("Title")).toHaveValue("My own words");
      await card.getByRole("button", { name: "Cancel" }).click();
      if (how === "the answer comes late") await seen(page.locator(".small-day")).toBeVisible();
      await close();
    }, 60000);

  test("a finished thing gets one stroke, once, and nothing changes place", async () => {
    const { page, ready, close } = await show();
    const names = () => page.locator(".today-three > .today-list").first().locator("bdi:not(.day-start bdi)").allTextContents();
    await page.locator(".today-three li").first().waitFor();
    const before = await names();
    await page.getByRole("checkbox", { name: "Invoice", exact: true }).click();
    await ready();
    const row = page.locator("[data-task]").filter({ has: page.getByRole("checkbox", { name: "Invoice", exact: true }) });
    await seen(row.locator(".struck path")).toHaveCount(1);
    await seen(row).toContainText("done at 10:12");
    expect(await names()).toEqual(before);
    const moving = () => page.evaluate(() => document.getAnimations().map((a) => (a as CSSAnimation).animationName).filter((n) => n === "today-ink").length);
    expect(await row.locator(".struck path").evaluate((el) => getComputedStyle(el).animationIterationCount)).toBe("1");
    await seen.poll(moving).toBe(0);
    // The next one is open now, and it has the step.
    await seen(page.locator("[data-task]").filter({ has: page.locator(".day-start") }).getByRole("checkbox")).toHaveAccessibleName(before[1]);
    await page.evaluate(() => (window as Win).go("/tasks"));
    await page.locator("[data-screen=tasks] fieldset").waitFor();
    await page.evaluate(() => (window as Win).go("/today"));
    await page.locator(".today-three li").first().waitFor();
    await seen(page.locator(".ink-drawn")).toHaveCount(0);
    await close();
    const still = await show({}, 1366, "reduce");
    await still.page.getByRole("checkbox", { name: "Invoice", exact: true }).click();
    await seen(still.page.locator(".struck path").first()).toHaveCSS("animation-name", "none");
    await still.close();
  }, 60000);

  for (const width of [1366, 390])
    test(`a block moves by drag, by keyboard and by button at ${width}`, async () => {
      const { page, button, ready, close } = await show({}, width);
      const row = page.locator(".rule-item").filter({ has: page.getByText("Lunch", { exact: true }) });
      const handle = button("Move Lunch");
      await handle.waitFor();
      await handle.evaluate((el) => el.scrollIntoView({ block: "center" }));
      const hour = await handle.evaluate((el) => { const r = el.closest<HTMLElement>("[data-rule]")!; return (r.offsetHeight / Number(r.dataset.long)) * Number(r.dataset.hour); });
      const box = (await handle.boundingBox())!;
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y + hour / 2, { steps: 5 });
      await seen(row).toContainText("13:00 – 14:00");
      expect((await handle.boundingBox())!.y - box.y).toBeCloseTo(hour / 2, 0);
      // Escape lets go without a move.
      await handle.press("Escape");
      await page.mouse.up();
      await seen(row).toContainText("12:30 – 13:30");
      expect(await page.evaluate(() => (window as Win).moved)).toBeUndefined();
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y + hour / 2, { steps: 5 });
      await page.mouse.up();
      await page.getByText("Time moved.", { exact: true }).waitFor();
      expect(await page.evaluate(() => (window as Win).moved)).toEqual({ minutes: 30, length: 60 });
      await seen(row).toContainText("13:00 – 14:00");
      await ready();
      await handle.press("Enter");
      const field = page.getByLabel("New start");
      await seen(field).toHaveValue("13:00");
      await field.fill("16:15");
      await field.press("Enter");
      await seen(row).toContainText("16:15 – 17:15");
      await ready();
      await seen(handle).toBeFocused();
      if (width === 390) await handle.tap();
      else await handle.click();
      await seen(field).toHaveValue("16:15");
      await page.keyboard.press("Escape");
      await seen(field).toHaveCount(0);
      await seen(handle).toBeFocused();
      await page.evaluate(() => { (window as Win).state.stale = true; });
      await handle.press("Enter");
      await field.fill("17:00");
      await button("Move time").click();
      await seen(page.getByText("The time changed in another tab. Reload to see the new time.")).toBeVisible();
      await seen(row).toContainText("16:15 – 17:15");
      await close();
    }, 60000);

  test("a block opens its editor, and Done stays Done", async () => {
    const { page, button, close } = await show({ late: "A very long name for a very short thing that has five minutes" });
    await page.locator(".rule-item").getByText("Invoice", { exact: true }).click();
    const sheet = page.getByRole("dialog", { name: "Time block" });
    await sheet.getByRole("button", { name: "Finish" }).click();
    await seen(sheet).toHaveCount(0);
    await seen(page.locator(".rule-item").filter({ has: page.getByText("Invoice", { exact: true }) })).toContainText("Done");
    await button("Earlier today").click();
    await seen(page.locator(".rule-item").getByText("Early", { exact: true })).toBeVisible();
    // The red weight never lies on a card.
    const boxes = await page.locator(".rule .rule-item, .rule-now i").evaluateAll((all) => all.map((el) => el.getBoundingClientRect().toJSON()));
    const weight = boxes.pop()!;
    for (const b of boxes) expect(weight.right <= b.left || weight.bottom <= b.top || weight.top >= b.bottom).toBe(true);
    await close();
  }, 60000);

  test("I'm stuck brings another step, and Start starts it", async () => {
    const { page, button, close } = await show();
    await button("I'm stuck").click();
    await seen(page.locator(".day-start")).toContainText("Find the envelope.");
    await seen(page.locator(".day-start")).toContainText("1 minute");
    await button("Left over from before").click();
    await seen(page.locator("[data-task]").getByText("Bank", { exact: true })).toBeVisible();
    await button("Tomorrow").click();
    await seen(page.getByText("Bank", { exact: true })).toHaveCount(0);
    await close();
  }, 60000);
});
