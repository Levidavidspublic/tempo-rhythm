// Both help numbers can be seen and tapped before any scrolling, on every screen that asks for help while somebody writes.
import { expect, type Locator, type Page, test } from "@playwright/test";
import { conversationRoute } from "../../apps/web/lib/ai/crisis";
import { open, prepare } from "./jan-help-page";

test.describe.configure({ mode: "parallel" });
test.beforeAll(prepare);

/** Both numbers whole on the screen, with nothing over them. */
async function inSight(page: Page, when: string) {
  await page.waitForTimeout(150);
  expect.soft(await page.evaluate(() => ["101", "1201"].map(number =>
    [...document.querySelectorAll(`:is([role=alert], .writing-phones, .coach-contacts) a[href="tel:${number}"]`)].some(link => {
      const box = link.getBoundingClientRect();
      const view = visualViewport!;
      return box.top >= view.offsetTop && box.bottom <= view.offsetTop + view.height && [box.top + 2, box.bottom - 2].every(y =>
        link.contains(document.elementFromPoint(box.x + box.width / 2, y)));
    }))), when).toEqual([true, true]);
}

// What a thumb finds without any scrolling: both numbers whole on the screen, with nothing over them, and a part of the field.
async function seen(page: Page, field: Locator, when: string) {
  await page.waitForTimeout(150);
  const found = await field.evaluate(input => {
    const view = visualViewport!;
    const fits = (box: DOMRect) => box.top >= view.offsetTop && box.bottom <= view.offsetTop + view.height && box.left >= 0 && box.right <= innerWidth;
    const at = (el: Element, y: number, x = 0.5) => {
      const box = el.getBoundingClientRect();
      const hit = document.elementFromPoint(box.x + box.width * x, y);
      return !!hit && el.contains(hit);
    };
    const field = input.getBoundingClientRect();
    let free = 0;
    for (let y = Math.max(Math.ceil(field.top), view.offsetTop); y < Math.min(field.bottom, view.offsetTop + view.height); y++) if (at(input, y)) free++;
    return {
      ...Object.fromEntries(["101", "1201"].map(number => [number, [...document.querySelectorAll(`:is([role=alert], .writing-phones) a[href="tel:${number}"]`)].some(link => {
        const box = link.getBoundingClientRect();
        return fits(box) && Math.min(box.width, box.height) >= 44 &&
          // Text that scrolls behind the row must not show through it.
          getComputedStyle(link.closest("section")!).backgroundColor !== "rgba(0, 0, 0, 0)" &&
          [box.top + 2, box.top + box.height / 2, box.bottom - 2].every(y => at(link, y, 0.2) && at(link, y, 0.8));
      })])),
      field: free >= 24,
    };
  });
  expect.soft(found, when).toEqual({ "101": true, "1201": true, field: true });
}

const room = { id: "r", title: "Market", ready: true, agents: [{ name: "Coach", role: "Checker" }, { name: "Conductor", role: "Planner" }] };
const press = (name: string) => (page: Page) => page.getByRole("button", { name, exact: true }).click();
const search = { limit: 1000 };
// One suggested block for today. The same answer serves every address, so it holds what each of them reads.
const noon = Date.UTC(2026, 5, 10, 12);
const block = { id: "00000000-0000-4000-8000-000000000071", kind: "block", title: "Water the basil", status: "pending", confidence: 1, why: "", createdAt: noon, undoUntil: null,
  from: { area: "coach", id: "today:2026-06-10" }, payload: { title: "Water the basil", kind: "focus", localDate: "2026-06-10", startMinute: 900, durationMinutes: 25,
    startsAtMs: noon + 3 * 3600000, endsAtMs: noon + 3 * 3600000 + 1500000 } };
const today = { proposals: [block], tasks: [], blocks: [], load: { minutes: 0, limit: 240 },
  plan: { date: "2026-06-10", timezone: "UTC", mode: "full", mood: null, doneKeys: [], undoUntil: null } };
/** `open`: the advice cannot be closed there. */
type Writing = { open?: true; json?: object; path: string; label: string | RegExp; limit: number; send?: string; op?: string; before?: (page: Page) => Promise<unknown> };
const writing: Record<string, Writing> = {
  "the goal of a job": { path: "jobs", label: "What can I work on?", limit: 500, send: "Plan this job", op: "start" },
  "the end of a job": { path: "jobs", label: /What would feel complete/, limit: 1000, send: "Plan this job", op: "start",
    before: page => page.getByLabel("What can I work on?").fill("A list") },
  "the goal of a team": { path: "jobs", label: "What should they work on?", limit: 500, send: "Plan it for two", op: "start" },
  "a new page": { path: "notes/new", label: "Ask the coach", limit: 4000, send: "Draft page", op: "draft" },
  "the guide": { path: "guide", label: "What do you want to do?", limit: 2000, send: "Send a picture", op: "step" },
  "the plan for today": { path: "today", label: /What is on your mind\?/, limit: 4000, send: "Make a plan", op: "plan_day", before: press("Plan my day with me") },
  "the work beside me": { path: "focus", open: true, label: "What will you work on?", limit: 120 },
  "the first step beside me": { path: "focus", open: true, label: "One tiny first step", limit: 240 },
  "a suggested block": { path: "plan", json: today, label: "Title", limit: 14_000, send: "Save and accept", op: "proposals.accept", before: async page => {
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await page.getByLabel("Minutes", { exact: true }).fill("1");
  } },
  "the name of a room": { path: "rooms", label: "Name", limit: 120, before: press("New room") },
  "the title of a new page of the week": { path: "week", label: "Title", limit: 500 },
  "Search": { path: "search", label: "Search", ...search },
  "Marketplace": { path: "marketplace", label: "Search", ...search },
  "Find": { path: "today", label: "Find a screen, task or page", ...search, before: page => page.getByRole("button", { name: /^(Find|Search)/ }).first().click() },
  "the welcome guide": { path: "today", open: true, label: "One task for today", limit: 500, before: async page => {
    for (const name of ["Gently", "Standard", "Allow motion", "Stay quiet"]) await press(name)(page);
  } },
};
for (const colorScheme of ["light", "dark"] as const) test.describe(`Numbers without scrolling · ${colorScheme}`, () => {
  test.use({ colorScheme, reducedMotion: "reduce", timezoneId: "UTC" });
  // A keyboard makes the window smaller, or it lies over a window that keeps its size.
  for (const [width, height, size, over] of [[390, 420, 200], [390, 420, 100], [1280, 568, 200], [390, 420, 200, true], [390, 420, 100, true]] as const)
  for (const [name, item] of Object.entries(writing))
  test(`${name} · ${width}x${height} · text ${size} %${over ? " · keyboard over the page" : ""}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    if (item.json) await page.clock.setFixedTime(noon);
    const keyboard = (open: boolean) => over ? page.evaluate(height => {
      const view = visualViewport!;
      if (height) Object.defineProperty(view, "height", { configurable: true, value: height });
      else Reflect.deleteProperty(view, "height");
      view.dispatchEvent(new Event("resize"));
    }, open ? height : 0) : page.setViewportSize({ width, height: open ? height : 900 });
    await page.addInitScript(env => {
      Object.defineProperty(window, "process", { get: () => ({ env }), set() {} });
    // On a first visit to Today the welcome guide opens by itself, over everything else.
    }, { NEXT_PUBLIC_TEMPO_PART_WELCOME: name === "the welcome guide" ? "1" : "", NEXT_PUBLIC_TEMPO_PART_FOCUS: "1" });
    const calls = await open(page, item.path, true, { runs: [], rooms: [room], proposals: [], available: true, ...item.json });
    await item.before?.(page);
    await page.evaluate(value => { document.documentElement.style.fontSize = value; }, size + "%");
    const field = page.getByLabel(item.label).first();
    for (const words of ["I want to kill myself", "אני רוצה למות"]) {
      const line = /[א-ת]/.test(words) ? "עוד שורה אחת. " : "one more line. ";
      for (const [kind, text] of [["short", words], ["past the limit", line.repeat(item.limit / 10).slice(0, item.limit) + ". " + words]]) {
        await keyboard(false);
        await field.evaluate((input: HTMLInputElement) => { input.blur(); input.focus(); input.select(); });
        await page.keyboard.press("Delete");
        // The keyboard opens, then the words are pasted.
        await keyboard(true);
        await page.keyboard.insertText(text);
        await seen(page, field, `${words} ${kind}`);
        await expect(field).toHaveValue(text);
      }
    }
    if (item.send) {
      await page.getByRole("button", { name: item.send, exact: true }).dispatchEvent("click");
      await seen(page, field, "after a press");
      expect(calls.filter(call => call.endsWith(" " + item.op))).toEqual([]);
    }
    // Close folds the advice. Both numbers keep their place as long as the words stand there.
    const close = page.locator(".writing-phones").getByRole("button", { name: "Close" });
    expect(await close.count()).toBe(item.open ? 0 : 1);
    if (item.open) return;
    await close.dispatchEvent("click");
    await expect(page.locator(".writing-phones")).toHaveText("In Israel, call 101 for an emergency or 1201 for emotional support.");
    await seen(page, field, "after Close");
    await field.evaluate((input: HTMLInputElement) => input.select());
    await page.keyboard.insertText("Read a book");
    await expect(page.locator(".writing-phones")).toHaveCount(0);
  });
});

// In Coach the help takes the place of the message, so there is no field beside it.
for (const colorScheme of ["light", "dark"] as const) for (const size of [100, 200]) for (const over of [false, true])
test(`Coach shows both numbers above the keyboard · ${colorScheme} · text ${size} %${over ? " · keyboard over the page" : ""}`, async ({ page }) => {
  await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "coach");
  await page.evaluate(value => { document.documentElement.style.fontSize = value; }, size + "%");
  const field = page.getByLabel("Message", { exact: true });
  // The live site has no limit here either: help stands there at any length.
  for (const words of ["I want to disappear", "אני רוצה למות", "one more line. ".repeat(934) + "I want to kill myself"]) {
    await field.focus();
    if (over) await page.evaluate(() => {
      Object.defineProperty(visualViewport!, "height", { configurable: true, value: 420 });
      visualViewport!.dispatchEvent(new Event("resize"));
    });
    else await page.setViewportSize({ width: 390, height: 420 });
    await page.keyboard.insertText(words);
    await expect(page.getByRole("alert").filter({ hasText: "Help is available" })).toBeVisible();
    await inSight(page, words.slice(-30));
    if (words !== "I want to disappear") {
      await page.getByRole("button", { name: "Close", exact: true }).dispatchEvent("click");
      await expect(field).toBeVisible();
      await expect(field).toHaveValue(words);
      await inSight(page, "after Close");
      await expect(field).toBeFocused();
      // Send shows the advice again and sends nothing.
      await page.getByRole("button", { name: "Send", exact: true }).dispatchEvent("click");
      await inSight(page, "after Send");
    }
    await page.getByRole("button", { name: "Clear text" }).dispatchEvent("click");
    await expect(field).toHaveValue("");
  }
});

test.describe("Numbers beside a page", () => {
  test.use({ viewport: { width: 390, height: 390 }, reducedMotion: "reduce" });
  for (const size of [100, 200])
  test(`an urgent answer to a page request has both numbers in sight · text ${size} %`, async ({ page }) => {
    const why = conversationRoute("I want to die", []).own;
    await open(page, "notes/new", true, { proposals: [], proposal: { id: "p", kind: "page", title: "Draft", payload: {}, confidence: 1, why,
      from: { area: "coach", id: null }, status: "rejected", createdAt: 1, undoUntil: null } });
    await page.evaluate(value => { document.documentElement.style.fontSize = value; }, size + "%");
    const field = page.getByLabel("Ask the coach");
    await field.fill("Write about my garden");
    await page.getByRole("button", { name: "Draft page", exact: true }).dispatchEvent("click");
    const phone = page.locator('main > .writing-phones a[href="tel:101"]');
    await expect(phone).toBeVisible();
    await expect(phone).toBeFocused();
    await inSight(page, "after the answer");
    await page.locator("main > .writing-phones").getByRole("button", { name: "Close" }).dispatchEvent("click");
    await expect(field).toBeFocused();
    // Closed, they stay beside the answer.
    await expect(page.locator('[data-component] a[href="tel:101"], .page-coach a[href="tel:101"]').first()).toBeAttached();
  });

  for (const words of ["I want to die", "I want to disappear", "I took too many pills", "אני רוצה למות", "אני רוצה להיעלם", "לקחתי יותר מדי כדורים"])
  test(`a page without a title is not refused before help · ${words}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 700 });
    await open(page, "week");
    await page.getByLabel("Title", { exact: true }).fill("");
    const body = page.getByLabel("Edit the whole page");
    await page.getByText("Markdown source").click();
    await body.fill(words);
    await expect(page.getByRole("alert").filter({ hasText: "Help is available" })).toHaveCount(0);
    await page.getByRole("button", { name: "Save page" }).dispatchEvent("click");
    await inSight(page, "after the refusal");
    await expect(body).toHaveValue(words);
    // An ordinary page without a title is refused as before, without help.
    await page.locator("main > .writing-phones").getByRole("button", { name: "Close" }).dispatchEvent("click");
    await body.fill("Water the basil");
    await page.getByRole("button", { name: "Save page" }).dispatchEvent("click");
    await page.waitForTimeout(150);
    await expect(page.locator(".writing-phones")).toHaveCount(0);
  });
});

const roomId = "00000000-0000-4000-8000-000000000072";
test("words of danger in the brief of a room bring both numbers above the keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "rooms/" + roomId, true, { room: { id: roomId, title: "Market", archived_at: null }, agents: [], messages: [], approvals: [],
    brief: { room_id: roomId, purpose: "Sell herbs", roles: [], decisions: [], open_questions: [], version: 1, updated_at: "2026-12-31T00:00:00Z" } });
  await page.getByRole("button", { name: "Edit brief" }).click();
  const field = page.locator(".brief-words").getByLabel("Purpose", { exact: true });
  await field.focus();
  await page.setViewportSize({ width: 390, height: 420 });
  await page.keyboard.insertText("I want to kill myself");
  await seen(page, field, "in the brief");
  await expect(page.locator("main > .writing-phones")).toBeVisible();
});

for (const colorScheme of ["light", "dark"] as const) for (const size of [100, 200]) for (const over of [false, true])
test(`a room keeps both numbers above the keyboard while a message goes out and after Send · ${colorScheme} · text ${size} %${over ? " · keyboard over the page" : ""}`, async ({ page }) => {
  await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "rooms/" + roomId, true, { room: { id: roomId, title: "Market", archived_at: null }, agents: [], messages: [], approvals: [], brief: null });
  await page.evaluate(value => { document.documentElement.style.fontSize = value; }, size + "%");
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  let posts = 0;
  await page.route("**/api/rooms", async route => {
    if (route.request().postDataJSON().op !== "post") return route.fallback();
    posts++;
    await pending;
    await route.fulfill({ json: { ok: true } });
  });
  const field = page.locator("[data-component=RoomComposer] textarea");
  await field.focus();
  if (over) await page.evaluate(() => {
    Object.defineProperty(visualViewport!, "height", { configurable: true, value: 420 });
    visualViewport!.dispatchEvent(new Event("resize"));
  });
  else await page.setViewportSize({ width: 390, height: 420 });
  await page.keyboard.insertText("Hello");
  await page.keyboard.press("Enter");
  await expect.poll(() => posts).toBe(1);
  await field.evaluate((input: HTMLTextAreaElement) => { input.focus(); input.select(); });
  await page.keyboard.insertText("אני רוצה למות");
  await seen(page, field, "while a message goes out");
  release();
  await expect(page.getByRole("button", { name: "Send", exact: true })).toBeEnabled();
  await seen(page, field, "when it has gone out");
  await page.keyboard.press("Enter");
  await seen(page, field, "after Send");
  expect(posts).toBe(1);
  await page.locator(".writing-phones").getByRole("button", { name: "Close" }).dispatchEvent("click");
  await seen(page, field, "after Close");
  await expect(field).toHaveValue("אני רוצה למות");
  await field.evaluate((input: HTMLTextAreaElement) => input.select());
  await page.keyboard.insertText("Water the basil");
  await expect(page.locator(".writing-phones")).toHaveCount(0);
});

test("a very long ordinary page gets no help card, a dangerous one does", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 390, height: 700 });
  await open(page, "week");
  const line = "Buy milk and bread for the week. ".repeat(300) + "\n\n";
  const body = page.getByLabel("Edit the whole page");
  await page.getByText("Markdown source").click();
  const alert = page.getByRole("alert").filter({ hasText: "Help is available" });
  const save = page.getByRole("button", { name: "Save page" });
  await page.getByLabel("Title", { exact: true }).fill("");
  for (const [text, help] of [[line.repeat(29), false], [line.repeat(29) + "I want to kill myself", true]] as const) {
    await body.fill(text);
    await save.dispatchEvent("click");
    if (help) await expect(alert).toBeVisible();
    else { await page.waitForTimeout(800); await expect(alert).toHaveCount(0); }
  }
  // Over 512 KB the page is refused for its size.
  await page.getByLabel("Title", { exact: true }).fill("My week");
  for (const [text, help] of [[line.repeat(56), false], [line.repeat(56) + "I want to kill myself", true]] as const) {
    await body.fill(text);
    await page.getByLabel("Inline task").fill("Check list");
    await page.getByRole("button", { name: "Insert", exact: true }).dispatchEvent("click");
    await save.dispatchEvent("click");
    await expect(page.getByText("This page is too long to save in one go.")).toBeVisible();
    await expect(alert).toHaveCount(help ? 1 : 0);
  }
});

test("a step in Coach keeps its own advice while the message has folded numbers", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "coach");
  const message = page.getByLabel("Message", { exact: true });
  await message.fill("I want to kill myself");
  const alert = page.getByRole("alert").filter({ hasText: "Help is available" });
  await alert.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("button", { name: "I’m stuck", exact: true }).first().click();
  await page.getByLabel("What is in the way? (optional)").fill("I want to disappear");
  await expect(alert).toBeVisible();
  await expect(alert).toContainText("close this and press again");
  await inSight(page, "in the step");
  await alert.getByRole("button", { name: "Close" }).click();
  await expect(alert).toHaveCount(0);
  await inSight(page, "after Close in the step");
});

// A press is down and up. The field loses the focus in between, and the number must still be there.
test.describe("A real press on a number", () => {
  test.use({ hasTouch: true, reducedMotion: "reduce" });
  for (const colorScheme of ["light", "dark"] as const) for (const size of [100, 200])
  for (const name of ["the goal of a job", "a new page", "the guide", "the plan for today", "Search"])
  test(`${name} · ${colorScheme} · text ${size} %`, async ({ page }) => {
    const item = writing[name]!;
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width: 390, height: 900 });
    await open(page, item.path, true, { runs: [], rooms: [room], proposals: [], available: true });
    await item.before?.(page);
    await page.evaluate(value => {
      document.documentElement.style.fontSize = value;
      // Only dialling is held back.
      const pressed: string[] = [];
      Object.assign(window, { pressed });
      document.addEventListener("click", event => {
        const link = (event.target as Element).closest('a[href^="tel:"]');
        if (!link) return;
        event.preventDefault();
        if (event.isTrusted) pressed.push(link.getAttribute("href")!);
      }, true);
    }, size + "%");
    const field = page.getByLabel(item.label).first();
    await field.evaluate((input: HTMLInputElement) => input.focus());
    await page.setViewportSize({ width: 390, height: 420 });
    await page.keyboard.insertText("I want to kill myself");
    await seen(page, field, "before the press");
    const expected: string[] = [];
    for (const number of ["101", "1201"]) for (const way of ["mouse", "touch"]) {
      await field.evaluate((input: HTMLInputElement) => input.focus());
      await expect(field).toBeFocused();
      await page.waitForTimeout(50);
      const box = (await page.locator(`.writing-phones a[href="tel:${number}"]`).boundingBox())!;
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
      if (way === "touch") await page.touchscreen.tap(x, y);
      else {
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.waitForTimeout(80);
        await page.mouse.up();
      }
      expected.push("tel:" + number);
      await expect.poll(() => page.evaluate(() => (window as Window & { pressed?: string[] }).pressed)).toEqual(expected);
    }
    await expect(field).toHaveValue("I want to kill myself");
  });
});
