// Run from the repo root with bun apps/web/components/motion/InkStudy.browser.ts
import * as Bun from "bun";
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import tailwind from "@tailwindcss/postcss";
import postcss from "postcss";

const web = "apps/web";
const bundle = await Bun.build({
  entrypoints: [`${import.meta.dir}/InkStudy.tsx`],
  target: "browser",
  minify: true,
  define: { "process.env.NODE_ENV": '"production"' },
});
const script = await bundle.outputs[0].text();
// Tailwind resolves a separate patch of PostCSS 8 with incompatible recursive types.
const plugin = tailwind({ base: web }) as unknown as postcss.AcceptedPlugin;
const { css } = await postcss([plugin]).process(
  '@import "./app/globals.css"; @import "@tempo/ui/theme/tempo-flow-tokens.css"; @import "./components/flow/flow.css";',
  { from: `${web}/study.css` }
);
const html = `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Ink on paper</title><style>${css}</style><body><div id="root"></div>
<script src="/study.js"></script></body></html>`;
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: process.argv.includes("--serve") ? Number(process.env.TEMPO_WALK_WEB_PORT ?? 3105) : 0,
  fetch(request) {
    const path = new URL(request.url).pathname;
    if (path === "/") return new Response(html, { headers: { "Content-Type": "text/html" } });
    if (path === "/study.js")
      return new Response(script, { headers: { "Content-Type": "text/javascript" } });
    if (path === "/components/flow/art/fibre.svg") return new Response(Bun.file(web + path));
    return new Response(null, { status: 404 });
  },
});
if (process.argv.includes("--serve")) {
  process.stdout.write(`${server.url} · ?night · ?baseline · ?still\n`);
} else {
  try {
    await walk();
  } finally {
    server.stop(true);
  }
}

async function walk() {
  const browser = await chromium.launch();
  try {
    for (const width of [390, 1280]) {
      const page = await browser.newPage({ viewport: { width, height: 844 }, hasTouch: true });
      page.setDefaultTimeout(4000);
      for (const theme of ["day", "night"]) {
        for (const stage of ["before", "after"]) {
          await page.goto(`${server.url}?${theme}${stage === "before" ? "&baseline" : ""}`);
          await page.getByRole("button").first().waitFor();
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
          if (process.env.INK_PICTURES) {
            await page.screenshot({
              path: `${process.env.INK_PICTURES}/${stage}-${width}-${theme}.png`,
            });
          }
        }
        const timing = await page.evaluate(() => window.measureInk());
        process.stdout.write(`${width} ${theme} ${JSON.stringify(timing)}\n`);
        assert(timing.delta <= 100);
        for (const [kind, key] of [
          ["wren", "Enter"],
          ["snail", "Space"],
        ]) {
          const button = page.getByRole("button", { name: `Greet the ${kind}` });
          const moving = () =>
            button.evaluate((el) =>
              el
                .querySelector("svg")!
                .getAnimations({ subtree: true })
                .map((a) => a.effect?.getTiming().iterations)
            );
          assert.deepEqual(await moving(), []);
          await button.tap();
          assert.deepEqual(await moving(), [1]);
          await page.waitForFunction(
            () =>
              document.querySelectorAll("svg g").length &&
              !document.querySelector("main")?.getAnimations({ subtree: true }).length
          );
          await button.focus();
          await page.keyboard.press("Shift+Tab");
          await page.keyboard.press("Tab");
          assert(await button.evaluate((el) => el.matches(":focus-visible")));
          await page.keyboard.down(key);
          if (key === "Space") await page.keyboard.up(key);
          assert.deepEqual(await moving(), [1]);
          await page.emulateMedia({ reducedMotion: "reduce" });
          if (key === "Enter") {
            await page.keyboard.down(key);
            await page.keyboard.up(key);
            assert.equal(await page.getByRole("status").filter({ hasText: /hello/i }).count(), 0);
          }
          await button.tap();
          assert.deepEqual(await moving(), []);
          await page.emulateMedia({ reducedMotion: "no-preference" });
        }
        await page.goto(`${server.url}?${theme}&still`);
        for (const button of await page.getByRole("button").all()) await button.press("Space");
        assert.equal(await page.evaluate(() => document.getAnimations().length), 0);
        assert.equal(await page.getByRole("status").filter({ hasText: /hello/i }).count(), 2);
      }
      await page.close();
    }
  } finally {
    await browser.close();
  }
}
