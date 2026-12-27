import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { calendar } from "@/lib/insforge/flow/dates";
import { launchChrome } from "../../../../tests/unit/launch-chrome";
import { Timeline } from "../calendar/Timeline";

test("the day stream leaves the clock, quarter-hour slots and clash count clear", async () => {
  const cal = calendar("UTC");
  const day = "2026-09-30";
  const startsAtMs = cal.at(day, "09:15");
  const items = ["Garden", "Studio", "Walk"].map((title) => ({
    id: title,
    title,
    version: 1,
    startsAtMs,
    endsAtMs: cal.at(day, "10:15"),
  }));
  const html = renderToStaticMarkup(
    <fieldset className="cal" data-view="Day">
      <Timeline
        cal={cal}
        day={day}
        today={day}
        now={cal.at(day, "09:30")}
        entries={new Map([[day, items]])}
        choose={() => {}}
        more={() => {}}
        add={() => {}}
        render={(item) => <bdi>{item.title}</bdi>}
      />
    </fieldset>
  );
  const browser = await launchChrome({ args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage({ reducedMotion: "reduce" });
    await page.setContent(`<div class="tf">${html}</div>`);
    await page.addStyleTag({
      content: "* { box-sizing: border-box }" + readFileSync(join(import.meta.dir, "areas/calendar.css"), "utf8"),
    });
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      const grid = await page.locator(".cal-column").evaluate((column) => {
        const pieces = column.querySelectorAll<HTMLElement>(".cal-piece");
        const more = column.querySelector<HTMLElement>(".cal-more")!;
        const now = column.querySelector<HTMLElement>(".cal-now")!;
        const hour = column.querySelector<HTMLElement>(".cal-hour")!;
        return {
          tops: Array.from(pieces, (piece) => piece.offsetTop),
          heights: Array.from(pieces, (piece) => piece.offsetHeight),
          now: now.offsetTop,
          badgeHeight: now.firstElementChild?.clientHeight,
          hourSize: getComputedStyle(hour.firstElementChild!).fontSize,
          clear: pieces[1].getBoundingClientRect().right <= more.getBoundingClientRect().left + 0.1,
          mark: more.offsetTop,
        };
      });
      expect(grid).toEqual({
        tops: [888, 888],
        heights: [96, 96],
        now: 912,
        badgeHeight: 24,
        hourSize: "17px",
        clear: true,
        mark: 888,
      });
    }
  } finally {
    await browser.close();
  }
}, 30000);
