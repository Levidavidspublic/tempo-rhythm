import { execFileSync } from "node:child_process";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { suggestionClock } from "../../scripts/walk/today";
import { type Proposal, type Resource, uuid } from "../../apps/web/lib/insforge/flow/contract";
import { calendar, minutes } from "../../apps/web/lib/insforge/flow/dates";
import { practice } from "../../apps/web/lib/insforge/flow/practice";

// As in planner-forms.browser.ts, mount the real Workspace, including its
// providers, routing, forms and refresh after each decision. Only the session,
// rows and HTTP replies are synthetic. No live sign-in or database is involved.
let bundle: { js: string; css: string };
test.beforeAll(() => {
  bundle = JSON.parse(execFileSync("bun", ["-e", `
    const result = await Bun.build({
      entrypoints: ["./plan-test.tsx"],
      files: { "./plan-test.tsx": await Bun.stdin.text() },
      target: "browser", minify: true,
      define: { "process.env": '{"NODE_ENV":"production"}' },
      external: ["*.woff2"],
    });
    const file = async ext => result.outputs.find(o => o.path.endsWith(ext)).text();
    process.stdout.write(JSON.stringify({js: await file(".js"), css: await file(".css")}));
  `], {
    cwd: "apps/web", encoding: "utf8", maxBuffer: 32 * 1024 * 1024,
    input: `
      import { createRoot } from "react-dom/client";
      import { LocaleProvider } from "./components/providers/LocaleProvider";
      import { ThemeProvider } from "./components/providers/ThemeProvider";
      import { Workspace } from "./components/flow/App";
      import { practice } from "./lib/insforge/flow/practice";
      import "@tempo/ui/theme/tempo-flow-tokens.css";
      import "./components/flow/flow.css";
      const { client } = practice();
      client.list = window.readRows;
      for (const method of ["create", "update", "archive", "writeTimeBlock"])
        client[method] = () => window.unexpectedWrite(method);
      const session = {client, account: window.account, status: "approved"};
      createRoot(document.body).render(<LocaleProvider><ThemeProvider>
        <Workspace session={session} path={location.pathname} mock={false}
          exit={() => {}} invalidate={() => {}} />
      </ThemeProvider></LocaleProvider>);
    `,
  }));
});

const now = Date.parse("2027-01-14T01:00:00Z");
const { plan, preference, date, start } = suggestionClock(now);
const cal = calendar(plan);
const title = "Sketch cover";
const fixed = "Studio booking";
const minute = 60_000;

async function openPlan(page: Page, time = start) {
  const zone = await page.context().newCDPSession(page);
  const changeZone = async (timezoneId: string) => {
    await zone.send("Emulation.setTimezoneOverride", { timezoneId });
    await expect.poll(() => page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone)).toBe(timezoneId);
  };
  await changeZone(plan);
  await page.clock.install({ time: now - minute });
  await page.clock.pauseAt(now);
  const { account, client } = practice();
  const uid = account.user.id;
  account.profile = { name: null, fullName: null, onboardedAt: 1 };
  const taskId = await client.create(uid, "tasks", {
    id: uuid(), title, status: "todo", priority: "high", flexibility: "elastic", doOn: date,
  });
  await client.create(uid, "day_plans", {
    id: uuid(), localDate: date, timezone: plan, intention: "Finish artwork",
    status: "committed", topTaskIds: [taskId], energy: "high",
  });
  const slot = (time: string) => ({
    startsAtMs: cal.at(date, time), endsAtMs: cal.at(date, time) + 30 * minute,
  });
  await client.create(uid, "calendar_events", { id: uuid(), title: fixed, ...slot("13:45") });
  await client.writeTimeBlock(uid, {
    action: "create", id: uuid(), title: "Lunch", kind: "break", localDate: date,
    startMinute: minutes("12:00"), durationMinutes: 30, ...slot("12:00"),
  });
  const payload = {
    title, taskId, kind: "task" as const, localDate: date, startMinute: minutes(time),
    durationMinutes: 30, ...slot(time),
  };
  const proposal: Proposal = {
    id: uuid(), kind: "block", title, payload, status: "pending", undoUntil: null,
    createdAt: now, confidence: 0.8, why: null, from: { area: "coach", id: `today:${date}` },
  };

  // Keep the practice store outside the document so a real reload reads the
  // result of the preceding request. Never re-seed, deduplicate or roll back a snapshot.
  const read = (key: Resource) => client.list(uid, key);
  const blocks = () => client.list(uid, "time_blocks");
  const snapshot = () => Promise.all([read("tasks"), read("day_plans"), read("calendar_events"), blocks()]);
  const before = await snapshot();
  const writes: string[] = [];
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.exposeFunction("unexpectedWrite", (method: string) => writes.push(method));
  await page.exposeFunction("readRows", (owner: string, key: Resource) => client.list(owner, key));
  await page.addInitScript(value => Object.assign(window, { account: value }), account);
  await page.route("**/*", async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin !== "http://localhost:3000") return route.abort();
    const json = (body: unknown) => route.fulfill({ json: body });
    switch (url.pathname) {
      case "/plan":
        return route.fulfill({ contentType: "text/html", body:
          '<!doctype html><link rel="stylesheet" href="/plan.css"><body><script type="module" src="/plan.js"></script></body>' });
      case "/plan.js": return route.fulfill({ contentType: "text/javascript", body: bundle.js });
      case "/plan.css": return route.fulfill({ contentType: "text/css", body: bundle.css });
      case "/api/rooms": return json({ items: [] });
      case "/api/flow/today": break;
      default: return route.abort();
    }

    const body = req.postDataJSON();
    const { op, id } = body;
    if (op === "open_day") expect(body.date).toBe(date);
    if (op === "open_day" || op === "range") return json({
      plan: { date, timezone: plan, doneKeys: [], mode: "normal", mood: null, undoUntil: null },
      tasks: [{ id: taskId, title }], blocks: await blocks(), load: { minutes: 30, limit: 180 },
    });
    if (op === "proposals.list") {
      expect(body.from).toEqual(proposal.from);
      return json({ proposals: [proposal] });
    }
    writes.push(op);
    expect(id).toBe(proposal.id);
    const at = await page.evaluate(() => Date.now());
    if (op === "move" || op === "proposals.undo") {
      expect(proposal.status).toBe("accepted");
      const saved = (await blocks()).find(row => row._id === id);
      if (!saved) throw Error("No accepted block to move or undo");
      if (op === "move") {
        const { startsAtMs, endsAtMs, version } = body;
        expect(body.kind).toBe("block");
        await client.writeTimeBlock(uid, {
          action: "edit", id, version, kind: saved.kind, title: saved.title,
          startsAtMs, endsAtMs, startMinute: minutes(cal.time(startsAtMs)),
          durationMinutes: (endsAtMs - startsAtMs) / minute,
        });
        return json({ item: { id, startsAtMs, endsAtMs } });
      }
      expect(at).toBeLessThan(proposal.undoUntil ?? 0);
      await client.writeTimeBlock(uid, { action: "remove", id, version: saved.updatedAt });
      proposal.status = "undone";
    } else {
      expect(proposal.status).toBe("pending");
      if (op === "proposals.reject") proposal.status = "rejected";
      else {
        expect(op).toBe("proposals.accept");
        proposal.payload = body.payload ?? payload;
        await client.writeTimeBlock(uid, { action: "create", id, ...(body.payload ?? payload) });
        proposal.status = "accepted";
        proposal.undoUntil = at + 5 * minute;
        return json({ proposal, savedId: id });
      }
    }
    return json({ proposal });
  });

  const layout = page.locator(".plan-layout");
  const card = page.getByRole("region", { name: title, exact: true });
  const action = (name: string) => card.getByRole("button", { name, exact: true });
  const handle = layout.getByRole("button", { name: `Move ${title}`, exact: true });
  const ready = async () => {
    await expect(page.getByLabel("Date", { exact: true })).toHaveValue(date);
    await expect(page.locator(".content > fieldset")).toHaveAttribute("aria-busy", "false");
    await expect(layout.getByRole("textbox", { name: "Intention" })).toHaveValue("Finish artwork");
    await expect(layout.getByRole("checkbox", { name: title })).toBeChecked();
    await expect(layout.getByRole("button", { name: /12:00 PM.*12:30 PM.*Lunch/ })).toBeVisible();
    await expect(layout.getByRole("button", { name: /1:45 PM.*Studio booking/ })).toBeVisible();
    await expect(page.locator("#flow-error")).toHaveCount(0);
    expect(errors).toEqual([]);
  };
  await page.goto("http://localhost:3000/plan");
  await ready();
  await expect(action("Accept")).toBeVisible();
  await expect(handle).toHaveCount(0);
  const original = await layout.ariaSnapshot();
  const saved = async (time: string, range: RegExp) => {
    await ready();
    await expect(action("Undo")).toBeVisible();
    await expect(handle).toHaveCount(1);
    await expect(layout.getByRole("button", { name: range })).toBeVisible();
    const rows = await snapshot();
    expect(rows.slice(0, 3)).toEqual(before.slice(0, 3));
    expect(rows[3]).toEqual([...before[3], expect.objectContaining({
      ...payload, _id: proposal.id, ...slot(time), startMinute: minutes(time), status: "planned",
    })]);
  };
  const unchanged = async () => {
    await ready();
    // As in the Today walk, this summary requires both open_day and proposals.list.
    await expect(page.locator(".day-ideas > small")).toBeVisible();
    await expect(card).toHaveCount(0);
    expect(await layout.ariaSnapshot()).toBe(original);
    expect(await snapshot()).toEqual(before);
  };
  return { changeZone, action, handle, saved, unchanged, writes, layout, card, ready };
}

// The walk's fingerDrag targets Today's variable ruler. Plan instead uses a
// 24 CSS pixel step for each quarter hour. Send a real finger, not mouse events.
async function dragHour(page: Page, handle: Locator) {
  const { x, y } = await handle.evaluate(el => {
    el.scrollIntoView({ block: "center" });
    const rect = el.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  });
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (const step of [24, 48, 72, 96]) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + step }] });
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } finally {
    await cdp.detach();
  }
}

const early = /1:15 PM.*1:45 PM.*Sketch cover/;
const late = /2:15 PM.*2:45 PM.*Sketch cover/;
for (const width of [390, 1280]) {
  test.describe(`Plan at ${width}px`, () => {
    test.use({ viewport: { width, height: 844 }, hasTouch: true, locale: "en-US" });

    test("reject once leaves the whole agenda intact after reload", async ({ page }) => {
      const p = await openPlan(page);
      await p.action("Reject").press("Enter");
      await p.unchanged();
      await page.reload();
      await p.unchanged();
      expect(p.writes).toEqual(["proposals.reject"]);
    });

    test("accept once, reload, drag past the booking and move back by keyboard", async ({ page }) => {
      const p = await openPlan(page);
      await p.action("Accept").tap();
      await p.saved(start, early);
      await page.reload();
      await p.saved(start, early);
      expect(p.writes).toEqual(["proposals.accept"]);

      await dragHour(page, p.handle);
      await p.saved("14:15", late);
      await p.handle.press("Enter");
      const field = page.getByLabel("New start", { exact: true });
      await expect(field).toHaveValue("14:15");
      await field.press("ArrowDown");
      await expect(field).toHaveValue(start);
      // Chromium can also tab through the native time picker button.
      for (let i = 0; i < 5 && await field.evaluate(el => el === document.activeElement); i++)
        await page.keyboard.press("Tab");
      const submit = page.getByRole("button", { name: "Move time", exact: true });
      await expect(submit).toBeFocused();
      await page.keyboard.press("Enter");
      await p.saved(start, early);
      await page.reload();
      await p.saved(start, early);
      expect(p.writes).toEqual(["proposals.accept", "move", "move"]);

      // The SQL window is half-open. Undo at the final millisecond of minute five.
      await page.clock.fastForward(5 * minute - 1);
      expect(await page.evaluate(() => Date.now())).toBe(now + 299_999);
      await p.action("Undo").press("Enter");
      await p.unchanged();
      await page.reload();
      await p.unchanged();
      expect(p.writes).toEqual(["proposals.accept", "move", "move", "proposals.undo"]);
    });

    test("edit the pending task across the booking before accepting it", async ({ page }) => {
      const p = await openPlan(page);
      await p.action("Edit").tap();
      const time = p.card.getByLabel("Start", { exact: true });
      await expect(time).toHaveValue(start);
      await time.press("ArrowUp");
      await expect(time).toHaveValue("14:15");
      await expect(p.handle).toHaveCount(0);
      expect(p.writes).toEqual([]);
      await p.action("Save and accept").press("Enter");
      await p.saved("14:15", late);
      await page.reload();
      await p.saved("14:15", late);
      expect(p.writes).toEqual(["proposals.accept"]);
    });

    test("at exactly five minutes the saved block stays and Undo expires", async ({ page }) => {
      const p = await openPlan(page);
      await p.action("Accept").press("Enter");
      await p.saved(start, early);
      await page.clock.fastForward(5 * minute - 1);
      await expect(p.action("Undo")).toBeVisible();
      await page.clock.fastForward(1);
      await expect(p.card).toHaveCount(0);
      await p.ready();
      await expect(p.layout.getByRole("button", { name: early })).toBeVisible();
      expect(p.writes).toEqual(["proposals.accept"]);
    });

    test("overnight block keeps its plan clock when the browser changes zone", async ({ page }) => {
      const p = await openPlan(page, "23:45");
      const overnight = /today 11:45 PM.*tomorrow 12:15 AM.*Sketch cover/;
      await p.action("Accept").press("Enter");
      await p.saved("23:45", overnight);
      await p.changeZone(preference);
      await page.reload();
      await p.saved("23:45", overnight);
      await expect(p.layout.getByRole("button", { name: overnight })).toContainText(plan);
      await expect(p.layout.getByRole("button", { name: /1:45 PM.*Studio booking/ })).toContainText(plan);
      await p.action("Undo").tap();
      await expect(p.handle).toHaveCount(0);
      await p.changeZone(plan);
      await page.reload();
      await p.unchanged();
      expect(p.writes).toEqual(["proposals.accept", "proposals.undo"]);
    });
  });
}
