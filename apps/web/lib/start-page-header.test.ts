/**
 * The start page header as a browser draws it, with the page's own markup, styles, fonts and script.
 * On a phone the closed bar stays low, also with doubled letters, and never lies over the demo tabs.
 */
import { build, file, serve } from "bun";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { type Browser, chromium, type Page } from "@playwright/test";
import { betaStartPage } from "./beta-start-page.fixture";

const repo = resolve(import.meta.dir, "../../..");
const ALL_LINKS = ["#top", "#demo", "/about", "/about/amit", "/pricing", "/contact", "/sign-in"];
const MENU_WORDS = ["See it work", "About", "About me", "Pricing", "Contact"];
// The order of the imports in ComingSoon.tsx.
const STYLES = [
  "packages/ui/src/theme/tempo-flow-tokens.css",
  "apps/web/components/coming-soon/coming-soon.css",
  "apps/web/components/coming-soon/export.generated.css",
  "apps/web/components/coming-soon/sections/launch.css",
];

let server: ReturnType<typeof serve>;
let browser: Browser;

function browserExecutable() {
  const candidates = [
    chromium.executablePath(),
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
  ];
  const found = candidates.find((path) => existsSync(path));
  if (!found) throw new Error(`No Chromium found; checked ${candidates.join(", ")}`);
  return found;
}

beforeAll(async () => {
  const entry = join(import.meta.dir, "start-page-header.entry.ts");
  const built = await build({
    entrypoints: [entry],
    files: {
      [entry]: `
        import { createElement } from "react";
        import { createRoot } from "react-dom/client";
        import { ComingSoonEffects } from "../components/coming-soon/ComingSoonEffects";
        createRoot(document.getElementById("effects")).render(createElement(ComingSoonEffects));
      `,
    },
    target: "browser",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  const script = await built.outputs[0]?.text();
  if (!script) throw new Error("The page script was not built");
  const html = `<!doctype html><html lang="en" dir="ltr"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <style>@font-face{font-family:"Source Sans 3";src:url("/apps/web/fonts/source-sans-3/SourceSans3-latin.woff2");font-weight:200 900}</style>
    ${STYLES.map((path) => `<link rel="stylesheet" href="/${path}">`).join("")}
    </head><body style="margin:0">${betaStartPage()}<div id="effects"></div>
    <script type="module" src="/effects.js"></script></body></html>`;
  server = serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      const { pathname } = new URL(request.url);
      if (pathname === "/") return new Response(html, { headers: { "content-type": "text/html" } });
      if (pathname === "/effects.js")
        return new Response(script, { headers: { "content-type": "text/javascript" } });
      if (STYLES.includes(pathname.slice(1)) || /^\/apps\/web\/fonts\/[\w/-]+\.woff2$/.test(pathname))
        return new Response(file(join(repo, pathname)));
      return new Response(null, { status: 404 });
    },
  });
  browser = await chromium.launch({ executablePath: browserExecutable(), args: ["--no-sandbox"] });
}, 60_000);

afterAll(async () => {
  await browser?.close();
  server?.stop(true);
});

/** The start page in a window of this width. At 200 only the letters double, the window stays. */
async function open(width: number, text: 100 | 200): Promise<Page> {
  const page = await browser.newPage({
    viewport: { width, height: 844 },
    reducedMotion: "reduce",
  });
  await page.goto(server.url.href, { waitUntil: "networkidle" });
  await page.evaluate(async (double) => {
    if (double) {
      const all = [...document.querySelectorAll<HTMLElement>(".tf-page *:not(svg, svg *)")];
      const sizes = all.map((element) => Number.parseFloat(getComputedStyle(element).fontSize));
      all.forEach((element, index) => {
        element.style.setProperty("font-size", `${(sizes[index] ?? 0) * 2}px`, "important");
      });
    }
    await document.fonts.ready;
  }, text === 200);
  // Without the real fonts the measured height would mean nothing.
  expect(
    await page.evaluate(() =>
      ["Source Sans 3", "Newsreader Opsz"].every((name) =>
        [...document.fonts].some((font) => font.family.includes(name) && font.status === "loaded")
      )
    )
  ).toBe(true);
  return page;
}

/** Every link in the header a person can hit now: address, words and size. */
function reachable(page: Page) {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("header a")].flatMap((link) => {
      const box = link.getBoundingClientRect();
      const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      if (!box.width || !link.contains(hit)) return [];
      return [
        {
          href: link.getAttribute("href") ?? "",
          words: link.textContent?.trim() ?? "",
          thumb: box.width >= 44 && box.height >= 44 && box.left >= 0 && box.right <= innerWidth,
        },
      ];
    })
  );
}

describe("start page header, drawn", () => {
  for (const width of [320, 390]) {
    for (const text of [100, 200] as const) {
      test(`${width} px, ${text} % text: a low closed bar, nothing over the demo tabs, all links in reach`, async () => {
        const page = await open(width, text);
        try {
          const height = await page.evaluate(
            () => document.querySelector("header")?.getBoundingClientRect().height ?? 999
          );
          expect(height).toBeGreaterThan(44);
          expect(height).toBeLessThan(200);
          expect((await reachable(page)).map((link) => link.href)).toEqual(["#top", "/sign-in"]);

          const menu = page.locator("header summary");
          expect((await menu.boundingBox())?.height).toBeGreaterThanOrEqual(44);
          expect((await menu.boundingBox())?.width).toBeGreaterThanOrEqual(44);
          expect(await menu.ariaSnapshot()).toContain("Menu");

          // Keyboard: Enter opens the menu, Escape closes it and leaves the focus on its button.
          await menu.focus();
          await page.keyboard.press("Enter");
          const links = await reachable(page);
          expect(links.map((link) => link.href).sort()).toEqual([...ALL_LINKS].sort());
          expect(links.filter((link) => !link.thumb)).toEqual([]);
          expect(links.slice(1, -1).map((link) => link.words)).toEqual(MENU_WORDS);
          await page.keyboard.press("Tab");
          await page.keyboard.press("Escape");
          const closed = () =>
            page.evaluate(() => !document.querySelector<HTMLDetailsElement>("header details")?.open);
          expect(await closed()).toBe(true);
          expect(await page.evaluate(() => document.activeElement?.tagName)).toBe("SUMMARY");

          // A tap on a link closes the menu as well.
          await menu.click();
          await page.locator('header details a[href="#demo"]').click();
          expect(await closed()).toBe(true);

          const tabs = await page.locator('[role="tab"]').count();
          expect(tabs).toBe(3);
          for (let index = 0; index < tabs; index++) {
            const hit = await page.evaluate((at) => {
              const tab = document.querySelectorAll('[role="tab"]')[at];
              if (!tab) return "no tab";
              tab.scrollIntoView({ block: "start", behavior: "instant" });
              const box = tab.getBoundingClientRect();
              if (Math.abs(box.top) > 2) return `tab at ${box.top}, not at the top edge`;
              const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
              return tab.contains(top) ? "tab" : `covered by ${top?.tagName}`;
            }, index);
            expect(hit).toBe("tab");
          }
        } finally {
          await page.close();
        }
      }, 30_000);
    }
  }

  for (const width of [768, 1280]) {
    test(`${width} px: the links stand in one row and there is no menu`, async () => {
      const page = await open(width, 100);
      try {
        const links = await reachable(page);
        expect(links.map((link) => link.href)).toEqual(ALL_LINKS);
        expect(links.slice(1, -1).map((link) => link.words)).toEqual(MENU_WORDS);
        expect(await page.locator("header summary").isVisible()).toBe(false);
      } finally {
        await page.close();
      }
    }, 30_000);
  }
});
