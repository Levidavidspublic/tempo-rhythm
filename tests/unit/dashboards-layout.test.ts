import { spawnSync } from "bun";
import { expect, test } from "bun:test";
import { chromium } from "@playwright/test";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { templates } from "../../apps/web/lib/dashboards/words";

test("dashboard columns, words and controls fit the signed-in workspace", async () => {
  const web = resolve(import.meta.dir, "../../apps/web");
  const script = spawnSync(
    [
      process.execPath,
      "build",
      "components/flow/dashboard.fixture.tsx",
      "--target",
      "browser",
      "--production",
      "--define",
      'process.env={"NODE_ENV":"production"}',
      "--loader",
      ".css:text",
    ],
    { cwd: web }
  );
  if (!script.success) throw Error(script.stderr.toString());
  const css = spawnSync(
    [
      "node",
      "-e",
      `
    require("postcss")([require("@tailwindcss/postcss")()]).process(
      '@import "./app/globals.css"; @import "@tempo/ui/theme/tempo-flow-tokens.css"; @import "./components/flow/flow.css"; @import "./components/flow/areas/dashboards.css"; @import "./components/flow/areas/artifacts.css";',
      {from:process.cwd()+"/fixture.css"}).then(result=>process.stdout.write(result.css))
  `,
    ],
    { cwd: web }
  );
  if (!css.success) throw Error(css.stderr.toString());
  const browser = await chromium.launch({
    executablePath: [chromium.executablePath(), "/usr/bin/chromium"].find(existsSync),
  });
  try {
    for (const width of [390, 768, 1440]) {
      const page = await browser.newPage({
        viewport: { width, height: width === 390 ? 844 : 1024 },
        reducedMotion: "reduce",
        timezoneId: "UTC",
      });
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.setDefaultTimeout(5000);
      await page.clock.setFixedTime(new Date("2026-12-28T08:00:00Z"));
      let copy = templates[0];
      await page.route("**/*", (route) => {
        const path = new URL(route.request().url()).pathname;
        if (path === "/insights")
          return route.fulfill({ contentType: "text/html", body: "<!doctype html><body></body>" });
        if (/^\/(fonts|components\/flow\/art)\/[\w./-]+\.(svg|woff2)$/.test(path))
          return route.fulfill({ path: web + path });
        if (path === "/api/rooms")
          return route.fulfill({
            json: { items: [{ text: "Send the planting guide to Eli?", from: "Robin" }] },
          });
        if (path === "/api/flow/updates")
          return route.fulfill({
            json: {
              agents: [
                {
                  who: { name: "Reed" },
                  state: "working",
                  doing: "Checking the guide for broken links",
                },
                {
                  who: { name: "Robin" },
                  state: "needs_yes",
                  doing: "Preparing a note for the seed club",
                },
              ],
            },
          });
        if (path === "/api/flow/dashboards") {
          const body = route.request().postDataJSON();
          if (body.op === "save") copy = body.definition;
          if (["save", "delete", "restore"].includes(body.op))
            return route.fulfill({
              json: { id: "copy", version: (body.version ?? 0) + 1, definition: copy },
            });
        }
        if (path === "/api/flow/dashboards")
          return route.fulfill({
            json: {
              boards: [],
              pending: [],
              artifacts: [
                {
                  kind: "openui",
                  program: 'root = Card("Seed swap", "Bring basil seeds and paper bags.")',
                  fallback: "Seed swap",
                },
              ],
            },
          });
        return route.abort();
      });
      await page.goto("https://fixture.invalid/insights");
      await page.addStyleTag({
        content:
          css.stdout.toString() +
          "@font-face{font-family:Newsreader;src:url(/fonts/newsreader/Newsreader-latin.woff2)}:root{--font-newsreader:Newsreader;--font-ibm-mono:monospace}",
      });
      await page.addScriptTag({ content: script.stdout.toString() });
      await page
        .locator(".dash-block")
        .first()
        .waitFor()
        .catch((e) => {
          throw Error(errors.join(" ") + e.message);
        });
      await page.evaluate(() => document.fonts.ready);
      for (const [i, template] of templates.entries()) {
        if (i) await page.getByRole("button", { name: "Next dashboard" }).press("Enter");
        await page
          .locator(".dash-strip [aria-pressed=true]")
          .getByText(template.name, { exact: true })
          .waitFor();
        await page.evaluate(
          () =>
            new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())))
        );
        const issues = await page.evaluate(() => {
          const panel = document.querySelector("#flow-content")!;
          const bounds = panel.getBoundingClientRect();
          const issues: string[] = [];
          if (
            innerWidth < 920 &&
            panel.scrollHeight > panel.clientHeight &&
            !["auto", "scroll"].includes(getComputedStyle(panel).overflowY)
          )
            issues.push("uncontained scroll");
          if (
            innerWidth >= 1440 &&
            document.querySelector(".dash-block")!.getBoundingClientRect().width <
              bounds.width * 0.52
          )
            issues.push("narrow main block");
          if (
            panel.scrollWidth > panel.clientWidth + 1 ||
            document.documentElement.scrollWidth > innerWidth
          )
            issues.push("overflow");
          for (const node of panel.querySelectorAll(
            ".dash-block, .dash-strip button, .dash-tools button, .dash-switch button, .dash-block li"
          )) {
            const box = node.getBoundingClientRect();
            if (
              box.left < bounds.left - 1 ||
              box.right > bounds.right + 1 ||
              box.top < bounds.top - 1 ||
              box.bottom > bounds.top + panel.scrollHeight + 1
            )
              issues.push("outside " + node.textContent);
            if (
              innerWidth >= 1440 &&
              node.matches(".dash-block,.dash-strip button") &&
              box.width < 240
            )
              issues.push("narrow " + node.textContent);
            const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
            for (let t = walker.nextNode(); t; t = walker.nextNode()) {
              for (const m of (t.textContent ?? "").matchAll(/[\p{L}\p{N}]+/gu)) {
                const range = document.createRange();
                range.setStart(t, m.index!);
                range.setEnd(t, m.index! + m[0].length);
                if (range.getClientRects().length > 1) issues.push("split " + m[0]);
              }
            }
          }
          return issues;
        });
        expect(issues).toEqual([]);
        expect(errors).toEqual([]);
        if (process.env.DASHBOARD_PICTURES) {
          // Check the ordinary viewport first, then include the entire scrolling paper in the picture.
          const size = page.viewportSize()!;
          const extra = await page
            .locator("#flow-content")
            .evaluate((node) => node.scrollHeight - node.clientHeight);
          if (extra > 0) await page.setViewportSize({ width, height: size.height + extra + 2 });
          await page.screenshot({
            path: resolve(process.env.DASHBOARD_PICTURES, i + 1 + "-" + width + ".png"),
            fullPage: true,
          });
          if (extra > 0) await page.setViewportSize(size);
        }
      }
      const button = (name: string) => page.getByRole("button", { name, exact: true });
      await button("Make a copy").press("Enter");
      await page.getByRole("textbox", { name: "Name", exact: true }).fill("My launch");
      await button("Add block").press("Enter");
      await page
        .getByRole("button", { name: /Move up/ })
        .last()
        .press("Space");
      await page
        .getByRole("button", { name: /Remove/ })
        .first()
        .press("Enter");
      await button("Undo").press("Enter");
      await button("Save dashboard").press("Enter");
      await button("Delete dashboard").press("Enter");
      await button("Undo delete").press("Enter");
      await page
        .getByRole("heading", { name: "My launch", exact: true })
        .waitFor({ state: "attached" });
      expect(copy.blocks[3].kind).toBe("number");
      const check = page.locator(".dash-block").getByRole("checkbox").first();
      await check.press("Space");
      await page.locator(".dash-task [aria-checked=true]").nth(1).waitFor();
      expect(errors).toEqual([]);
      await button("Artifact gallery").click();
      await page.locator(".art-line circle").first().waitFor();
      const offsets = await page.locator(".art-line circle").evaluateAll((points) => {
        const labels = document.querySelectorAll(".art-week b");
        const center = (node: Element) => {
          const box = node.getBoundingClientRect();
          return box.left + box.width / 2;
        };
        return points.map((point, i) => Math.abs(center(point) - center(labels[i])));
      });
      expect(offsets).toHaveLength(7);
      expect(Math.max(...offsets)).toBeLessThan(1);
      await page.close();
    }
  } finally {
    await browser.close();
  }
}, 90000);
