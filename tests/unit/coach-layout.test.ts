import * as Bun from "bun";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { cloneElement, createElement } from "../../apps/web/node_modules/react";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";
import { CoachThread } from "../../apps/web/components/chat/CoachThread";
import { LocaleProvider } from "../../apps/web/components/providers/LocaleProvider";
import { launchChrome } from "./launch-chrome";

test("Coach gives the conversation room and keeps its controls reachable", async () => {
  const noop = () => {};
  const thread = createElement(CoachThread, {
    coach: {
      storageKey: "layout", mock: false, text: "", panel: "", storageError: false,
      write: noop, toggle: noop, show: noop, tools: () => null, starters: () => null,
    },
    history: null, stopForHelp: () => false, onNew: noop, phase: "", announcement: "",
    limited: false, failureCode: "", stop: noop, models: [], model: "", intensity: "fast",
    input: "", busy: false, error: null, onModel: noop, onIntensity: noop, onInput: noop, onSend: noop,
    turns: [
      { id: "1", role: "user", content: "Where do I begin?" },
      { id: "2", role: "assistant", content: "Start with one page. ".repeat(20) },
    ],
  });
  const markup = renderToStaticMarkup(createElement(LocaleProvider, { children: thread }));
  const flow = join(import.meta.dir, "../../apps/web/components/flow");
  const css = await Bun.file(join(flow, "areas/coach.css")).text();
  const shared = (await Bun.file(join(flow, "flow.css")).text()).replace(/^@import .*$/gm, "");
  const font = async (path: string) =>
    Buffer.from(await Bun.file(join(flow, "../../fonts", path)).arrayBuffer()).toString("base64");
  const browser = await launchChrome({ args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage({ reducedMotion: "reduce" });
    await page.setContent(`<!doctype html><style>
      @font-face{font-family:"Source Sans 3";src:url(data:font/woff2;base64,${await font("source-sans-3/SourceSans3-latin.woff2")});font-weight:200 900}
      @font-face{font-family:News;src:url(data:font/woff2;base64,${await font("newsreader/Newsreader-latin.woff2")});font-weight:400 700}
      :root{--font-newsreader:News}
      button,textarea{font:inherit}
      *{box-sizing:border-box;margin:0;padding:0}
      .sr-only{position:absolute;width:1px;height:1px;overflow:hidden}
      ${css}${shared}
    </style><div class="tf" style="display:block" data-tempo-flow><fieldset>${markup}</fieldset></div>`);
    await page.evaluate(async () => { await document.fonts.ready; });
    const space = page.locator(".coach-space");
    const box = page.getByRole("textbox", { name: "Message" });
    const text = page.locator('[data-role="assistant"] .tp-msg__text');
    for (const width of [1366, 390, 320]) {
      await page.setViewportSize({ width, height: 768 });
      await page.locator(".tf").evaluate(el => { el.dataset.large = "false"; });
      expect((await space.boundingBox())!.width).toBeGreaterThan(width / 2);
      expect((await page.locator(".coach-scroll").boundingBox())!.height).toBeGreaterThan(384);
      expect(await text.evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBe(19);
      expect(await text.evaluate(el => Math.round(parseFloat(getComputedStyle(el).lineHeight)))).toBe(30);
      const send = (await page.getByRole("button", { name: "Send" }).boundingBox())!;
      expect(Math.min(send.width, send.height)).toBeGreaterThanOrEqual(60);
      const composer = (await page.locator("[data-component=Composer]").boundingBox())!;
      if (width === 1366) expect(composer.height).toBeLessThanOrEqual(150);
      expect(composer.y + composer.height).toBeLessThanOrEqual(768);
      await box.fill("שלום");
      expect(await box.evaluate(el => getComputedStyle(el).direction)).toBe("rtl");
      await page.locator(".tf").evaluate(el => { el.dataset.large = "true"; });
      expect(await text.evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThan(19);
      expect(await space.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      await box.fill("");
    }
    for (const [width, panel] of [[390, false], [320, false], [380, true]] as const) {
      await page.setViewportSize({ width: panel ? 1280 : width, height: 844 });
      await page.locator("fieldset").evaluate((el, panel) => {
        el.classList.toggle("side-coach", panel);
        el.style.width = panel ? "380px" : "auto";
      }, panel);
      for (const night of [false, true]) {
        for (const large of [true, false]) {
          await page.locator(".tf").evaluate((el, { night, large, panel }) => {
            el.dataset.zenTheme = night ? "dark" : "light";
            el.dataset.large = el.dataset.reading = String(large);
            el.style.paddingInline = panel ? "0" : "23px";
          }, { night, large, panel });
          const row = page.locator(".coach-row");
          const controls = await row.locator("button").evaluateAll(buttons => buttons.map(button => {
            const { x, y, width, height } = button.getBoundingClientRect();
            return {
              x, width, height, center: y + height / 2,
              size: parseFloat(getComputedStyle(button).fontSize),
              fits: button.scrollWidth <= button.clientWidth && button.scrollHeight <= button.clientHeight,
            };
          }));
          expect(controls).toHaveLength(4);
          const [add, , , send] = controls;
          expect(send.center).toBeCloseTo(add.center, 0);
          expect(Math.min(send.width, send.height)).toBeGreaterThanOrEqual(60);
          for (let i = 1; i < controls.length; i++) {
            expect(controls[i].x).toBeGreaterThanOrEqual(controls[i - 1].x + controls[i - 1].width);
          }
          for (const control of controls) {
            expect(Math.min(control.width, control.height)).toBeGreaterThanOrEqual(48);
            expect(control.size).toBeGreaterThanOrEqual(large ? 20 : 17);
            expect(control.fits).toBe(true);
            expect(control.center).toBeCloseTo(add.center, 0);
          }
          const help = row.getByRole("button", { name: "Help is available" });
          expect((await help.innerText()).replace(/\s+/g, " ")).toBe("Help is available");
          expect(await row.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
        }
      }
    }
    // The primary button's self-start utility only takes effect with compiled Tailwind.
    const web = join(flow, "../..");
    const load = createRequire(join(web, "package.json"));
    const from = join(web, "app/globals.css");
    const globals = await load("postcss")([load("@tailwindcss/postcss")({ base: web })])
      .process(await Bun.file(from).text(), { from });
    const tokens = await Bun.file(join(web, "../../packages/ui/src/theme/tempo-flow-tokens.css")).text();
    const waiting = renderToStaticMarkup(createElement(LocaleProvider, {
      children: cloneElement(thread, { busy: true, phase: "Waiting" }),
    }));
    const compiled = globals.css.replace(
      /url\(["']?\.\.\/fonts\/([^"')]+)["']?\)/g,
      (_url: string, path: string) =>
        `url(data:font/woff2;base64,${readFileSync(join(web, "fonts", path)).toString("base64")})`,
    );
    for (const [action, html] of [["Send", markup], ["Stop", waiting]] as const) {
      await page.setContent(`<!doctype html><style>${compiled}${tokens}${css}${shared}</style>
        <div class="tf" data-tempo-flow style="display:block;height:100dvh">
          <main><div class="topbar"></div><div class="content">
            <fieldset><div><div>${html}</div></div></fieldset>
          </div></main>
        </div>`);
      await page.evaluate(async () => { await document.fonts.ready; });
      const row = page.locator(".coach-row");
      await row.getByRole("button", { name: action, exact: true }).waitFor();
      for (const width of [320, 328, 348, 349, 350, 351, 352, 390, 1280]) {
        await page.setViewportSize({ width, height: 844 });
        for (const night of [false, true]) {
          const centers = await row.evaluate((el, night) => {
            const root = el.closest<HTMLElement>(".tf")!;
            root.dataset.large = root.dataset.reading = "true";
            root.dataset.zenTheme = night ? "dark" : "light";
            const buttons = Array.from(el.querySelectorAll("button"));
            return buttons.map(button => {
              const rect = button.getBoundingClientRect();
              return rect.y + rect.height / 2;
            });
          }, night);
          expect(centers).toHaveLength(4);
          for (const center of centers) expect(center).toBeCloseTo(centers[0], 0);
        }
      }
    }
  } finally {
    await browser.close();
  }
}, 30000);
