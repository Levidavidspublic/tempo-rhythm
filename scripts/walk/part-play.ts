import assert from "node:assert/strict";
import { mkdirSync, readFileSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { chromium, expect, type Page } from "@playwright/test";
import { empty, type Snapshot } from "../../apps/web/lib/parts/play/book";
import type { AreaStep } from "../tempo-walk";

const output = process.env.TEMPO_PLAY_PICTURES || "playwright-report/play";
const pictures = (page: Page, width: number) => async (name: string) => {
  mkdirSync(output, { recursive: true });
  const el = page.locator(".play-page");
  await expect(el).toBeVisible();
  expect(await el.evaluate((root) => root.scrollWidth <= root.clientWidth + 1)).toBe(true);
  await el.screenshot({ path: join(output, name + width + ".png"), animations: "disabled" });
};
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
async function start(page: Page, width: number) {
  const part = page.locator(".play-page");
  await expect(button(page, "Turn on Play")).toBeVisible();
  await expect(part.locator("svg")).toHaveCount(0);
  await button(page, "Turn on Play").press("Enter");
  await expect(part.getByText("Water the basil")).toBeVisible();
  await button(page, "I took a first step").press("Enter");
  await expect(button(page, "Undo step")).toBeVisible();
  const sky = part.locator(".play-coast [data-sky]");
  await expect(sky).toBeVisible({ timeout: 1500 });
  const [day, night] = await sky.evaluate((el) => {
    const flow = el.closest<HTMLElement>("[data-zen-theme]")!;
    const original = flow.dataset.zenTheme;
    flow.dataset.zenTheme = "light";
    const light = getComputedStyle(el).fill;
    flow.dataset.zenTheme = "dark";
    const dark = getComputedStyle(el).fill;
    flow.dataset.zenTheme = original;
    return [light, dark];
  });
  expect(night).not.toBe(day);
  await pictures(page, width)("step");
  await button(page, "Undo step").click();
  await button(page, "I took a first step").click();
  await part.getByText("My stamps", { exact: true }).click();
  await button(page, "Add a word").click();
  const field = page.getByLabel("A word of your own");
  const phrase = width === 390 ? "Romeo dies" : "Die Katze";
  await field.fill(phrase);
  await expect(page.locator('.play-page a[href="tel:101"]')).toHaveCount(1);
  await expect(button(page, "Save word")).toHaveCount(0);
  await button(page, "Close").click();
  await expect(field).toHaveValue(phrase);
  await button(page, "Save word").click();
  await expect(part.getByText(phrase, { exact: true }).first()).toBeVisible();
  await part.getByText("My stamps", { exact: true }).click();
  await button(page, "Edit word").click();
  await expect(field).toHaveValue(phrase);
  await page.getByLabel("A word of your own").fill(width === 390 ? "Mint" : "Basil");
  await button(page, "Save word").click();
  await expect(button(page, "Turn off Play")).toBeVisible();
}
export const steps: AreaStep[] = [
  {
    name: "GAME-01 saves once, undoes and hides",
    async run({ page, flow, rows, user, other, width }) {
      await rows`insert into tasks(user_id,title,status,priority,created_at,updated_at)
      values(${user.id},'Water the basil','todo','high',1,1) on conflict do nothing`;
      await flow("play");
      await start(page, width);
      const [record] = await rows`select data from play_books where user_id=${user.id}`;
      assert.equal(record.data.stamps[0].word, width === 390 ? "Mint" : "Basil");
      assert.equal(record.data.stamps.length, 1);
      const [foreign] = await rows`select public.flow_play(${other.id},'read','{}') as data`;
      assert(!JSON.stringify(foreign.data).includes(width === 390 ? "Mint" : "Basil"));
      await flow("play");
      await button(page, "Mark task done").click();
      await expect(button(page, "Undo")).toBeVisible();
      await button(page, "Undo").click();
      await expect(button(page, "Mark task done")).toBeVisible();
      await button(page, "Turn off Play").click();
      await expect(button(page, "Turn on Play")).toBeVisible();
      await expect(page.locator(".play-page svg")).toHaveCount(0);
      await flow("today");
      await expect(button(page, "My journey")).toHaveCount(0);
    },
  },
];

// Local fixture for layout, slow requests and refused access. The integrated walk above uses Postgres.
if (import.meta.main) {
  const web = join(process.cwd(), "apps/web");
  const load = createRequire(join(web, "package.json"));
  const file = (path: string) => readFileSync(join(web, path), "utf8");
  const css = await load("postcss")([load("@tailwindcss/postcss")({ base: web })]).process(
    file("app/globals.css"),
    { from: join(web, "app/globals.css") }
  );
  const styles = [
    css.css,
    file("../../packages/ui/src/theme/tempo-flow-tokens.css"),
    file("components/flow/flow.css").replaceAll(/@import .*;/g, ""),
    file("components/parts/play/play.css"),
  ].join("\n");
  const source = `
    import React from "${web}/node_modules/react";
    import {createRoot} from "${web}/node_modules/react-dom/client";
    import {Drafts,openDrafts} from "${web}/components/flow/Pages";
    import {Context} from "${web}/components/flow/ui";
    import Play from "${web}/components/parts/play/Play";
    import {example} from "${web}/lib/parts/play/trail";
    const view={uid:"example",day:example.day,cal:{date:example.date},device:{reducedMotion:true},
      rows:{tasks:[...example.tasks,{...example.tasks[0],_id:"garden",title:"להשקות את הגינה",createdAt:2}],habits:[],habit_check_ins:[],focus_blocks:[]}};
    createRoot(document.querySelector("main")).render(React.createElement(Context.Provider,{value:view},React.createElement(Drafts.Provider,{value:openDrafts(view.uid)},React.createElement(Play))));
  `;
  const entry = join(mkdtempSync(join(tmpdir(), "play-layout-")), "entry.tsx");
  writeFileSync(entry, source);
  const bundle = Bun.spawnSync([
    process.execPath,
    "build",
    entry,
    "--target",
    "browser",
    "--minify",
    "--define",
    'process.env={"NODE_ENV":"production"}',
    "--loader",
    ".css:text",
  ]);
  if (!bundle.success) throw Error(bundle.stderr.toString());
  const browser = await chromium.launch();
  try {
    for (const width of [390, 768, 1280, 1440]) {
      const page = await browser.newPage({
        viewport: { width, height: 960 },
        reducedMotion: "reduce",
      });
      const picture = pictures(page, width);
      let value: Snapshot = { version: 0, data: empty };
      let status = 200;
      await page.route("**/*", (route) => {
        const url = new URL(route.request().url());
        if (url.pathname === "/api/flow/play") {
          const cmd = route.request().postDataJSON();
          if (cmd.op !== "read") value = { version: value.version + 1, data: cmd.data ?? empty };
          return route.fulfill({ status, json: value });
        }
        if (url.pathname === "/")
          return route.fulfill({
            contentType: "text/html",
            body: '<main class="tf" data-tempo-flow data-zen-theme="light" style="padding:12px;display:block;height:auto;overflow:visible"></main>',
          });
        return route.abort();
      });
      const open = async () => {
        await page.goto("http://play.invalid/");
        await page.addStyleTag({ content: styles });
        await page.addScriptTag({ content: bundle.stdout.toString() });
      };
      page.on("pageerror", (error) => console.error(error.message));
      await open();
      await start(page, width);
      assert.equal(value.data.stamps[0].word, width === 390 ? "Mint" : "Basil");
      await page.locator("main").evaluate((el) => (el.dir = "rtl"));
      await button(page, "Another task").click();
      await expect(page.getByText("להשקות את הגינה")).toBeVisible();
      await page.getByText("Play settings", { exact: true }).click();

      await picture("rtl");
      const thumb = page.getByRole("switch").first();
      expect(
        await thumb.evaluate((el) => {
          const track = el.getBoundingClientRect();
          const knob = el.firstElementChild!.getBoundingClientRect();
          return knob.left >= track.left && knob.right <= track.right;
        })
      ).toBe(true);
      await button(page, "Turn off Play").click();
      await expect(page.locator(".play-page svg")).toHaveCount(0);
      value = {
        version: 2,
        data: {
          ...value.data,
          settings: { ...value.data.settings, on: true, road: "Garden" },
          stamps: Array.from({ length: 30 }, (_, i) => ({
            id: "step:" + i,
            kind: "step",
            day: new Date(Date.parse("2026-10-01") + 86400000 * i).toISOString().slice(0, 10),
          })),
        },
      };
      await open();
      await button(page, "Keep page").click();
      await expect(page.getByText("Saved page · Garden")).toBeVisible();
      await page.getByText("My stamps", { exact: true }).click();
      await button(page, "Add a word").first().click();
      const field = page.getByLabel("A word of your own");
      await field.fill("to die for");
      await button(page, "Cancel").click();
      await page.getByText("My stamps", { exact: true }).click();
      await button(page, "Add a word").first().click();
      await expect(field).toHaveValue("to die for");
      await button(page, "Close").click();
      await field.fill("Keep my draft");
      await open();
      await expect(field).toHaveValue("Keep my draft");
      await field.fill("I want to kill myself");
      await expect(page.getByRole("alert")).toBeVisible();
      await expect(button(page, "Save word")).toHaveCount(0);
      await expect(page.locator('.play-page a[href="tel:1201"]')).toHaveCount(1);
      await expect(button(page, "Help is available")).toHaveCount(0);
      assert(!JSON.stringify(value).includes("kill"));
      status = 503;
      await open();
      await expect(button(page, "Load again")).toBeVisible();
      status = 403;
      await button(page, "Load again").click();
      await expect(page.getByText(/approved account/)).toBeVisible();
      await page.close();
      console.log(width, "PASS");
    }
  } finally {
    await browser.close();
  }
}
