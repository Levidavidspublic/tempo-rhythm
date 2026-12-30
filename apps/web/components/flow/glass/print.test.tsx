import { spawnSync } from "bun";
import { Script } from "node:vm";
import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { audible } from "./Controls";
import { Sea } from "./Sea";
import { Orb } from "./Orb";

test("the initial print shows all four wave layers before hydration", () => {
  const page = renderToStaticMarkup(<Sea still />);
  expect(page.match(/class="print-wave"/g)).toHaveLength(4);
  expect(page).toContain('data-still="true"');
  expect(page).toContain('class="fuji"');
  expect(page).toContain('class="boat"');
  expect(page).toContain('class="grain"');
});
test("focus keeps its elapsed text accessible while paused", () => {
  const page = renderToStaticMarkup(<Orb paused elapsed={61000}>1:01</Orb>);
  expect(page).toContain('role="timer"');
  expect(page).toContain('data-paused="true"');
  expect(page).toContain("1:01");
});
test("sound waits for settings and honors quiet intervals, time zone and pause", () => {
  const at = Date.UTC(2026, 11, 29, 21, 0);
  const prefs = { timezone: "Asia/Jerusalem", quietFrom: "23:00", quietTo: "07:00", pausedUntil:null };
  expect(audible(null,false,at)).toBe(false);
  expect(audible(prefs,false,at)).toBe(false);
  expect(audible(prefs,false,at+8*3600000)).toBe(true);
  expect(audible({...prefs,quietFrom:"22:00",quietTo:"23:30"},false,at)).toBe(false);
  expect(audible({...prefs,quietFrom:"12:00",quietTo:"14:00",pausedUntil:at+60000},false,at)).toBe(false);
});

import { skyAt } from "./Sky";
test("the clock moves east to west regardless of theme, then hands off to the moon", () => {
  const hour = (h: number) => skyAt(new Date(2026, 11, 29, h));
  expect(hour(8).daylight).toBe(true);
  expect(hour(8).x).toBeLessThan(hour(12).x);
  expect(hour(12).y).toBeLessThan(hour(16).y);
  expect(hour(12).x).toBeCloseTo(50);
  expect(hour(0).daylight).toBe(false);
  expect(hour(20).x).toBeLessThan(hour(4).x);
  expect(hour(0).phase).not.toBe(hour(20).phase);
});

test("Coach portraits let the Flow browser fixture load as a classic script", () => {
  const bundle = spawnSync([
    process.execPath, "build", import.meta.dir + "/../review.fixture.tsx",
    "--target", "browser", "--define", 'process.env={"NODE_ENV":"production"}',
    "--loader", ".css:text",
  ]);
  if (!bundle.success) throw Error(bundle.stderr.toString());
  expect(() => new Script(bundle.stdout.toString())).not.toThrow();
});

test("schedule drag handles stay on their ticks from the first frame", async () => {
  const { chromium } = await import("@playwright/test");
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent(`<html data-look="glass" style="--water-arrive:700ms;--water-spring:linear">
      <style>* { animation-play-state: paused !important }</style>
      <div class="tf" data-screen="today"><section class="today-day"><button data-move-id="1">Morning</button></section></div>
      <div class="tf" data-screen="calendar"><div id="flow-content"><button data-move-id="2">Lunch</button></div></div>
    </html>`);
    await page.addStyleTag({ path: import.meta.dir + "/glass.css" });
    const positions = () => page.locator("[data-move-id]").evaluateAll(items =>
      items.map(item => item.getBoundingClientRect().toJSON()));
    const initial = await positions();
    await page.evaluate(() => document.getAnimations().forEach(animation => { animation.finish(); }));
    expect(await positions()).toEqual(initial);
  } finally {
    await browser.close();
  }
});

test("relative media URLs resolve beside the Next stylesheet on nested routes", async () => {
  const { portrait, companions } = await import("./portraits");
  const { chromium } = await import("@playwright/test");
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.route("**/*", route => route.request().url().endsWith(".css")
      ? route.fulfill({ contentType: "text/css", body: ":root { --portrait-Liora: url(../media/Liora.hash.webp) }" })
      : route.fulfill({ contentType: "text/html", body: '<link rel="stylesheet" href="/_next/static/chunks/glass.css">' }));
    await page.goto("http://localhost/app/coach");
    await page.addScriptTag({ content: `const companions = ${JSON.stringify(companions)}` });
    const src = await page.evaluate(portrait, "Liora");
    expect(new URL(src, page.url()).pathname).toBe("/_next/static/media/Liora.hash.webp");
  } finally {
    await browser.close();
  }
});
