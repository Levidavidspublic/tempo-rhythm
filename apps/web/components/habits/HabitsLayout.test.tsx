import { chromium } from "@playwright/test";
import { which } from "bun";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { Life } from "../flow/Life";
import { Context, type View } from "../flow/ui";
import { Progress } from "./History";

const day = "2028-03-01";
const water = {
  id: "water", version: 1, name: "Water", cadence: "daily" as const,
  amount: 4, unit: "glasses", days: 4, after: null, part: null,
  history: { [day]: { count: 2, done: false } },
};

function screen(screen: "habits" | "routine" | "tracking" | "goal") {
  const view = {
    mock: true, day, screen, prefs: {}, id: screen === "routine" ? "r" : screen === "goal" ? "g" : undefined,
    focus: screen === "tracking" ? { startedAt: 1000, pausedAt: 301000, pausedMs: 0 } : undefined,
    rows: {
      tasks: [], focus_blocks: [], goals: [{ _id: "g", title: "Read", progressPercent: 40 }],
      habits: [{ ...water, _id: water.id }], habit_check_ins: [],
      flow_items: [{ _id: "r", title: "Morning", body: "Open the window\nMake tea" }],
    },
  } as unknown as View;
  return renderToStaticMarkup(<Context.Provider value={view}><Life /></Context.Provider>);
}

test("the selected habit and current routine step lead without crowding the seven days", async () => {
  const browser = await chromium.launch({ executablePath: which("chromium") ?? undefined });
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 844 } });
    const css = (name: string) => readFileSync(import.meta.dir + "/../flow/" + name, "utf8");
    const history = renderToStaticMarkup(<Progress habit={water} day={day} />);
    await page.setContent(`
      <style>
        * { box-sizing: border-box }
        .sr-only { position: absolute; width: 1px; overflow: hidden }
        .tf { --font-newsreader: serif; --tp-space-2: 8px; --tp-space-1: 4px; --tp-space-3: 12px; --tp-space-4: 16px; --tp-space-5: 20px; --tp-space-6: 24px }
        ${css("flow.css")}
        ${css("areas/habits.css")}
      </style>
      <div class="tf" data-tempo-flow data-large="true">
        <main style="width:266px">
          ${screen("habits")}
          <div class="habits"><div class="habit-facts"><div>${history}</div></div></div>
          ${screen("routine")}
        </main>
      </div>
      <div class="tf" data-tempo-flow data-screen="tracking">${screen("tracking")}</div>
      <div class="tf" data-tempo-flow data-screen="goal"><main style="width:266px">${screen("goal")}</main></div>`);
    const row = page.locator(".habit-row[aria-current=true]");
    expect(await row.locator(".habit-actions").evaluate(el =>
      el.getBoundingClientRect().top >= el.previousElementSibling!.getBoundingClientRect().bottom
    )).toBe(true);
    const step = page.locator("h2[aria-live]");
    expect(await step.evaluate(el => parseFloat(getComputedStyle(el).fontSize)))
      .toBeGreaterThan(await step.evaluate(el => parseFloat(getComputedStyle(el.parentElement!.querySelector("h2")!).fontSize)));
    const dates = page.locator(".habit-facts .habit-day");
    const weekday = page.locator(".habit-facts .habit-day small").first();
    expect(await weekday.evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(17);
    expect(await dates.count()).toBe(28);
    expect(await dates.evaluateAll(days => days.every(day => day.scrollWidth <= day.clientWidth + 1))).toBe(true);
    expect(await dates.locator('[data-state="part"]').count()).toBe(1);
    const size = (selector: string) => page.locator(selector).first().evaluate(el => parseFloat(getComputedStyle(el).fontSize));
    const largeStep = await size("h2[aria-live]");
    await page.locator(".tf[data-large]").evaluate(el => el.removeAttribute("data-large"));
    expect(await weekday.evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(17);
    expect(await size(".habit-row .habit-name bdi")).toBeGreaterThan(await size(".habit-row small"));
    expect(largeStep).toBeGreaterThan(await size("h2[aria-live]"));
    expect(await size(".focus-layout .feature")).toBeGreaterThan(42);
    expect(await page.locator('[data-screen="goal"] .habit-layout').evaluate(el =>
      el.children[0].getBoundingClientRect().top < el.children[1].getBoundingClientRect().top
    )).toBe(true);
  } finally {
    await browser.close();
  }
}, 30000);
