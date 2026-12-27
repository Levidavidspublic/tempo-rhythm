import { chromium } from "@playwright/test";
import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { calendar } from "@/lib/insforge/flow/dates";
import { Capture } from "./Capture";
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
    for (const width of [338, 266, 960]) {
      await page.locator(".tf").evaluate((el, size) => { el.style.width = size + "px"; }, width);
      const size = await box.boundingBox();
      expect(size!.height).toBeGreaterThan(300);
      expect(size!.width).toBeLessThanOrEqual(Math.min(width, 760));
      const actions = page.locator(".capture-actions");
      expect(await actions.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      for (const action of await actions.locator("label, button:not([role=checkbox])").all()) {
        const rect = await action.boundingBox();
        expect(rect!.height).toBeGreaterThanOrEqual(await action.evaluate((el) => el.matches(".primary")) ? 60 : 48);
        expect(rect!.y + rect!.height).toBeLessThan(740);
      }
    }
  } finally {
    await browser.close();
  }
}, 15000);
