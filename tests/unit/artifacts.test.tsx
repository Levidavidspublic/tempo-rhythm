import { spawnSync } from "bun";
import { expect, test } from "bun:test";
import { chromium } from "@playwright/test";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import {
  checked,
  proposedView,
  artifact,
  viewNames,
} from "../../apps/web/lib/dashboards/definition";
import { templates } from "../../apps/web/lib/dashboards/words";

test("gallery examples fit, stay local and require consent", async () => {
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
      const writes: string[] = [];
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
          if (["save", "delete", "undo"].includes(body.op)) writes.push(body.op);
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

      const button = (name: string) => page.getByRole("button", { name, exact: true });
      await button("Artifact gallery").press("Enter");
      const gallery = page.locator(".art-gallery");
      const select = gallery.locator("select").first();
      for (const view of viewNames) {
        await select.selectOption(view);
        await gallery.locator(".art-piece").waitFor();
        expect(
          await gallery.evaluate(
            (g) =>
              g.scrollWidth <= g.clientWidth + 1 && g.getAnimations({ subtree: true }).length === 0
          )
        ).toBe(true);
        if (process.env.ART_PREVIEW && (width === 390 || view === "line"))
          await (width === 390 ? gallery.locator(".art-piece") : gallery).screenshot({
            path: "/tmp/dart-" + width + "-" + view + ".png",
          });
        if (width === 390) {
          for (const state of ["empty", "error", "offline", "loading"]) {
            await gallery.locator("select").nth(1).selectOption(state);
            await gallery.locator('[role="status"],[role="alert"]').waitFor();
          }
          await gallery.locator("select").nth(1).selectOption("ready");
        }
      }
      await button("Ask the coach").click();
      await button("Decline").click();
      expect(writes).toEqual([]);
      await button("Ask the coach").click();
      await gallery.locator("input").first().press("Space");
      await button("Add to my dashboard").click();
      await button("Save dashboard").waitFor();
      expect(writes).toEqual([]);
      await button("Save dashboard").click();
      await button("Undo save").click();
      await page
        .locator(".dash-strip [aria-pressed=true]")
        .getByText(templates[0].name, { exact: true })
        .waitFor();
      expect(copy.blocks.at(-1)).toEqual(artifact("checklist"));
      expect(writes).toEqual(["save", "delete"]);
      expect(errors).toEqual([]);
      await page.close();
    }
  } finally {
    await browser.close();
  }
}, 90000);

test("only catalogued data bindings with bounded settings survive JSON", () => {
  expect(viewNames.length).toBeGreaterThanOrEqual(24);
  for (const view of viewNames) {
    const block = artifact(view);
    expect(proposedView(block)).toBe(view);
    expect(proposedView({ ...block, save: true })).toBeNull();
    const check = (b: unknown) => checked({ ...templates[0], blocks: [b] });
    expect(check(JSON.parse(JSON.stringify(block)))?.blocks).toEqual([block]);
    for (const extra of [
      { url: "https://example.invalid" },
      { html: "<p>" },
      { script: "x" },
      { view: "constructor" },
      { limit: 0 },
    ])
      expect(check({ ...block, settings: { ...block.settings, ...extra } })).toBeNull();
    expect(check({ ...block, source: "agents", kind: "agent" })).toBeNull();
  }
});
