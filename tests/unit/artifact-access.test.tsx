import { spawnSync } from "bun";
import { expect, test } from "bun:test";
import { chromium } from "@playwright/test";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import {
  views,
  artifact,
  viewNames,
} from "../../apps/web/lib/dashboards/definition";

test("keyboard and accessible states across the catalog and saved dashboard layouts", async () => {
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
    { cwd: web },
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
    { cwd: web },
  );
  if (!css.success) throw Error(css.stderr.toString());
  const browser = await chromium.launch({
    executablePath: [chromium.executablePath(), "/usr/bin/chromium"].find(
      existsSync,
    ),
  });
  try {
    // Keep the same serialized boards for every viewport. Only fixture reads are allowed.
    const boards = [0, 10, 20].map((start) => ({
      id: "board-" + start,
      version: 1,
      definition: {
        name: "Garden " + start,
        purpose: "Plan the planting guide",
        layout: "columns",
        blocks: viewNames.slice(start, start + 10).map(artifact),
      },
    }));
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      timezoneId: "UTC",
      reducedMotion: "reduce",
    });
    page.setDefaultTimeout(5000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.clock.setFixedTime(new Date("2026-12-28T08:00:00Z"));
    await page.route("**/*", (route) => {
      const request = route.request();
      switch (new URL(request.url()).pathname) {
        case "/insights":
          return route.fulfill({
            contentType: "text/html",
            body: "<!doctype html><body></body>",
          });
        case "/api/rooms":
          return route.fulfill({ json: { items: [] } });
        case "/api/flow/updates":
          return route.fulfill({ json: { agents: [] } });
        case "/api/flow/dashboards":
          if (request.postDataJSON().op !== "list")
            errors.push("Unexpected write");
          return route.fulfill({
            json: { boards, pending: [], artifacts: [] },
          });
        default:
          return route.abort();
      }
    });
    await page.goto("https://fixture.invalid/insights");
    await page.addStyleTag({ content: css.stdout.toString() });
    await page.addScriptTag({ content: script.stdout.toString() });
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });
    await button("Artifact gallery").press("Enter");
    const gallery = page.getByRole("region", { name: "Artifact gallery" });
    const chooser = gallery.getByRole("combobox", { name: "Try an artifact" });
    const state = gallery.getByRole("combobox", { name: "Preview state" });
    const piece = gallery.locator(".art-piece");
    for (const [index, view] of viewNames.entries()) {
      if (index) await chooser.press("ArrowDown");
      expect(await chooser.inputValue()).toBe(view);
      await gallery
        .getByRole("heading", { name: views[view][0], exact: true })
        .waitFor();
      const tree = await piece.ariaSnapshot();
      expect(tree.trim().length).toBeGreaterThan(0);
      expect(tree).not.toMatch(/- (button|checkbox|slider|combobox)(?:$| \[)/m);
      await state.press("Tab");
      expect(
        await button("Ask the coach").evaluate(
          (el) => el === document.activeElement,
        ),
      ).toBe(true);
      for (const control of await piece
        .locator("button, input, select")
        .all()) {
        await page.keyboard.press("Tab");
        expect(
          await control.evaluate((el) => el === document.activeElement),
        ).toBe(true);
      }
      await page.keyboard.press("Tab");
      expect(
        await button("Add to my dashboard").evaluate(
          (el) => el === document.activeElement,
        ),
      ).toBe(true);
      switch (view) {
        case "timer":
        case "countdown":
        case "breathe":
          await button("Start").press("Enter");
          await button("Pause").press("Space");
          await button("Reset").press("Enter");
          expect(await piece.getByRole("timer").innerText()).toBe(view === "countdown" ? "1:00" : "0:00");
          break;
        case "stepper":
          await button("One more round").press("Enter");
          await button("One more round").press("Space");
          expect(await piece.getByRole("status").innerText()).toBe("2 rounds");
          break;
        case "mood":
        case "knob":
          for (const slider of await piece.getByRole("slider").all()) {
            await slider.press("End");
            expect(await slider.inputValue()).toBe("10");
          }
          break;
        case "flash":
          await button("Reveal answer").press("Enter");
          expect(await piece.getByRole("status").innerText()).toBe("Blue and yellow paint");
          await button("Next card").press("Space");
          expect(await piece.innerText()).toContain("What makes orange?");
          break;
        case "quiz":
          await button("Red and blue paint").press("Space");
          expect(await piece.getByRole("status").innerText()).toBe("Try again");
          await button("Blue and yellow paint").press("Enter");
          expect(await piece.getByRole("status").innerText()).toContain("Correct");
          break;
        case "picker":
        case "decide":
          await piece.getByRole("combobox").press("ArrowDown");
          if (view === "decide") {
            for (const option of await piece.getByRole("checkbox").all()) await option.press("Space");
          }
          expect(await piece.getByRole("status").innerText()).toBe(view === "picker" ? "Print a proof" : "Try it now");
          break;
        case "link":
          expect(await piece.getByRole("button", {name: /Open projects/}).isEnabled()).toBe(true);
          break;
      }
      for (const [value, message] of [
        ["empty", "Nothing here yet."],
        ["loading", "Loading this artifact…"],
        ["error", "This artifact couldn’t load."],
        ["offline", "Offline. Reconnect to load this artifact."],
      ]) {
        await state.press("ArrowDown");
        expect(await state.inputValue()).toBe(value);
        expect(
          await gallery
            .getByRole(value === "error" ? "alert" : "status")
            .innerText(),
        ).toBe(message);
        expect(await piece.count()).toBe(0);
      }
      await state.press("Home");
    }
    await chooser.selectOption("checklist");
    const check = piece.getByRole("checkbox").first();
    await check.press("Space");
    expect(await check.isChecked()).toBe(true);
    expect(
      await piece.evaluate((el) => el.getAnimations({ subtree: true }).length),
    ).toBe(0);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    expect(
      await piece.evaluate((el) => getComputedStyle(el).animationDuration),
    ).toBe("0.26s");
    expect(
      await check.evaluate((el) => getComputedStyle(el).animationDuration),
    ).toBe("0.35s");
    await chooser.selectOption("knob");
    await piece.getByRole("slider").press("ArrowRight");
    expect(await piece.getByRole("slider").inputValue()).toBe("6");
    const dial = piece.locator(".art-dial");
    expect(
      await dial.evaluate((el) => getComputedStyle(el).transitionDuration),
    ).toBe("0.3s, 0.3s");
    await page
      .locator(".tf")
      .first()
      .evaluate((el) => el.setAttribute("data-still", "true"));
    expect(
      await dial.evaluate((el) => getComputedStyle(el).transitionDuration),
    ).toBe("0s");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await button("Back to dashboards").press("Enter");
    const layout = page.locator(".dash-layout");
    for (const { definition } of boards.reverse()) {
      await button("Previous dashboard").press("Enter");
      await page
        .getByRole("heading", { name: definition.name, exact: true })
        .waitFor();
      expect(await layout.getByRole("heading").allTextContents()).toEqual(
        definition.blocks.map((block) => views[block.settings.view!][0]),
      );
      expect(await layout.locator(".art-piece").count()).toBe(
        definition.blocks.length,
      );
      for (const width of [390, 768, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        expect(
          await layout.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        ).toBe(true);
        if (process.env.ART_PREVIEW) {
          // Include the entire board inside the shell’s scrolling pane.
          await page.setViewportSize({width,height:3600});
          await layout.screenshot({
            path: "/tmp/dart2-" + width + "-" + definition.name + ".png",
          });
        }
      }
    }
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
}, 90000);
