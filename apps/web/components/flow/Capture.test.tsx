import { chromium } from "@playwright/test";
import * as Bun from "bun";
import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { calendar } from "@/lib/insforge/flow/dates";
import { Capture } from "./Capture";
import { Drafts } from "./Pages";
import { Context, type View } from "./ui";

test("the writing area keeps its measure and actions in reach as the pane narrows", async () => {
  const cal = calendar("UTC");
  const view = { cal, day: cal.date(), screen: "dump", mock: false } as View;
  const html = renderToStaticMarkup(
    <Context.Provider value={view}>
      <Capture />
    </Context.Provider>
  );
  const css = await Bun.file(import.meta.dir + "/areas/capture.css").text();
  const browser = await chromium.launch({ executablePath: Bun.which("chromium") ?? undefined });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.setContent(`<!doctype html><style>
      * { box-sizing: border-box }
      .stack, [data-slot="field-label"] { display: flex; flex-direction: column }
      textarea { width: 100% }
      ${css}
    </style><div class="tf" data-tempo-flow>${html}</div>`);
    const box = page.getByLabel("What’s on your mind?");
    await page.keyboard.press("Tab");
    expect(await box.evaluate((el) => el === document.activeElement)).toBe(true);
    await page.keyboard.press("Tab");
    const keep = page.getByRole("checkbox", { name: "Also keep the original as a note" });
    expect(await keep.evaluate((el) => el === document.activeElement)).toBe(true);
    for (const width of [338, 266, 960]) {
      await page.locator(".tf").evaluate((el, size) => { el.style.width = size + "px"; }, width);
      const size = await box.boundingBox();
      expect(size!.height).toBeGreaterThan(300);
      expect(size!.width).toBeLessThanOrEqual(Math.min(width, 760));
      expect(await box.evaluate((el) => getComputedStyle(el).fontSize)).toBe("19px");
      expect(size!.x).toBe((await page.locator(".tf").boundingBox())!.x);
      expect(await box.evaluate((el) => getComputedStyle(el).resize)).toBe("vertical");
      const actions = page.locator(".capture-actions");
      expect(await actions.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      const targets = await actions.locator("label, button:not([role=checkbox])").all();
      expect(targets).toHaveLength(3);
      for (const action of targets) {
        const rect = await action.boundingBox();
        const primary = await action.evaluate((el) => el.matches(".primary"));
        expect(rect!.height).toBeGreaterThanOrEqual(primary ? 60 : 48);
        expect(rect!.y + rect!.height).toBeLessThan(740);
      }
    }
    // A previous day's cards also set rows=5. A continued draft keeps its writing space.
    await box.evaluate((el) => el.setAttribute("rows", "5"));
    for (const width of [960, 338, 266]) {
      await page.locator(".tf").evaluate((el, size) => { el.style.width = size + "px"; }, width);
      const layout = page.locator(".capture-layout");
      await layout.evaluate((el) => { el.dataset.reviewing = "false"; });
      expect((await box.boundingBox())!.height).toBeGreaterThan(300);
      await layout.evaluate((el) => {
        el.dataset.reviewing = "true";
        el.querySelector(".capture-results")!.textContent = "Your cards";
      });
      const compact = await box.boundingBox();
      expect(compact!.height).toBeLessThan(250);
      const lines = await box.evaluate((el) => {
        const style = getComputedStyle(el);
        return (el.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)) /
          parseFloat(style.lineHeight);
      });
      expect(lines).toBeCloseTo(width === 960 ? 6 : 3, 1);
      expect(await box.evaluate((el) => parseFloat(getComputedStyle(el).paddingTop))).toBeGreaterThanOrEqual(8);
      const cards = await page.locator(".capture-results").boundingBox();
      if (width === 960) expect(cards!.x).toBeGreaterThanOrEqual(compact!.x + compact!.width);
      else {
        expect(cards!.y).toBeGreaterThanOrEqual(compact!.y + compact!.height);
        expect(cards!.y - compact!.y).toBeLessThan(250);
      }
    }
  } finally {
    await browser.close();
  }
}, 15000);

test("a draft that needs help puts both telephone links immediately after the editor", async () => {
  const cal = calendar("UTC");
  const view = { cal, day: cal.date(), screen: "dump", mock: false } as View;
  const capture = {
    text: "I took too many pills", rows: [], keep: false, noteId: "draft", saved: false, planDay: view.day,
  };
  const html = renderToStaticMarkup(
    <Context.Provider value={view}>
      <Drafts.Provider value={{ capture, pages: new Map(), flush() {}, clear() {} }}>
        <Capture />
      </Drafts.Provider>
    </Context.Provider>
  );
  const css = await Bun.file(import.meta.dir + "/areas/capture.css").text();
  const browser = await chromium.launch({ executablePath: Bun.which("chromium") ?? undefined });
  try {
    const page = await browser.newPage();
    await page.setContent(`<!doctype html><style>
      * { box-sizing: border-box }
      .stack, [data-slot="field-label"] { display: flex; flex-direction: column }
      textarea { width: 100% }
      ${css}
    </style><div class="tf" data-tempo-flow>${html}</div>`);
    const box = page.getByLabel("What’s on your mind?");
    for (const width of [390, 1280, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await box.focus();
      for (const number of ["101", "1201"]) {
        await page.keyboard.press("Tab");
        const link = page.locator(`[role=alert] a[href="tel:${number}"]`);
        expect(await link.evaluate((el) => el === document.activeElement)).toBe(true);
        const rect = await link.boundingBox();
        expect(rect!.y + rect!.height).toBeLessThan(600);
      }
      expect(await box.inputValue()).toBe(capture.text);
    }
  } finally {
    await browser.close();
  }
}, 15000);
