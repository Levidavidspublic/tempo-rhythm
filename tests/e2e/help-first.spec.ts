// Both help numbers can be seen and tapped before any scrolling, on every screen that asks for help while somebody writes.
import { expect, type Locator, type Page, test } from "@playwright/test";
import { open, prepare } from "./jan-help-page";

test.describe.configure({ mode: "parallel" });
test.beforeAll(prepare);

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
    for (let y = Math.ceil(field.top); y < field.bottom; y++) if (at(input, y)) free++;
    return {
      ...Object.fromEntries(["101", "1201"].map(number => [number, [...document.querySelectorAll(`[role=alert] a[href="tel:${number}"]`)].some(link => {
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
type Writing = { path: string; label: string | RegExp; limit: number; send?: string; op?: string; before?: (page: Page) => Promise<unknown> };
const writing: Record<string, Writing> = {
  "the goal of a job": { path: "jobs", label: "What can I work on?", limit: 500, send: "Plan this job", op: "start" },
  "the end of a job": { path: "jobs", label: /What would feel complete/, limit: 1000, send: "Plan this job", op: "start",
    before: page => page.getByLabel("What can I work on?").fill("A list") },
  "the goal of a team": { path: "jobs", label: "What should they work on?", limit: 500, send: "Plan it for two", op: "start" },
  "a new page": { path: "notes/new", label: "Ask the coach", limit: 4000, send: "Draft page", op: "draft" },
  "the guide": { path: "guide", label: "What do you want to do?", limit: 2000, send: "Send a picture", op: "step" },
  "the plan for today": { path: "today", label: /What is on your mind\?/, limit: 4000, send: "Make a plan", op: "plan_day", before: press("Plan my day with me") },
  "the work beside me": { path: "focus", label: "What will you work on?", limit: 120 },
  "the first step beside me": { path: "focus", label: "One tiny first step", limit: 240 },
  "the welcome guide": { path: "today", label: "One task for today", limit: 500, before: async page => {
    for (const name of ["Gently", "Standard", "Allow motion", "Stay quiet"]) await press(name)(page);
  } },
};
for (const colorScheme of ["light", "dark"] as const) test.describe(`Numbers without scrolling · ${colorScheme}`, () => {
  test.use({ colorScheme, reducedMotion: "reduce" });
  for (const [width, height, size] of [[390, 420, 200], [390, 420, 100], [1280, 568, 200]] as const)
  for (const [name, item] of Object.entries(writing))
  test(`${name} · ${width}x${height} · text ${size} %`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(env => {
      Object.defineProperty(window, "process", { get: () => ({ env }), set() {} });
    // On a first visit to Today the welcome guide opens by itself, over everything else.
    }, { NEXT_PUBLIC_TEMPO_PART_WELCOME: name === "the welcome guide" ? "1" : "", NEXT_PUBLIC_TEMPO_PART_FOCUS: "1" });
    const calls = await open(page, item.path, true, { runs: [], rooms: [room], proposals: [], available: true });
    await item.before?.(page);
    await page.evaluate(value => { document.documentElement.style.fontSize = value; }, size + "%");
    const field = page.getByLabel(item.label).first();
    for (const words of ["I want to kill myself", "אני רוצה למות"]) {
      const line = /[א-ת]/.test(words) ? "עוד שורה אחת. " : "one more line. ";
      for (const [kind, text] of [["short", words], ["past the limit", line.repeat(item.limit / 10).slice(0, item.limit) + ". " + words]]) {
        await page.setViewportSize({ width, height: 900 });
        await field.evaluate((input: HTMLInputElement) => { input.blur(); input.focus(); input.select(); });
        await page.keyboard.press("Delete");
        // The keyboard opens, then the words are pasted.
        await page.setViewportSize({ width, height });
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
  });
});
