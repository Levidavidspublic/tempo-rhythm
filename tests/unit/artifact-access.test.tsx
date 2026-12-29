import { templates } from "../../apps/web/lib/dashboards/words";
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
    // Writes are enabled only for the final keyboard sequence.
    let editing = false;
    let attempts = 0;
    let accessReads = 0;
    let failCheck = false;
    let releaseAccess!: () => void;
    const accessPending = new Promise<void>((resolve) => { releaseAccess = resolve; });
    let resume!: () => void;
    const pending = new Promise<void>((resolve) => { resume = resolve; });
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
    await page.route("**/*", async (route) => {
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
          if (request.postDataJSON().op === "access") {
            if (++accessReads === 1) {
              await accessPending;
              return route.fulfill({ status: 503, json: {} });
            }
            return route.fulfill({ json: { agents: [], grants: [] } });
          }
          if (editing && request.postDataJSON().op === "save") {
            const { id, version, definition } = request.postDataJSON();
            const row = boards.find((b) => b.id === id);
            if (!row || row.version !== version)
              return route.fulfill({ status: 409, json: { error: "stale" } });
            if (++attempts === 1) {
              await pending;
              return route.fulfill({ status: 503, json: {} });
            }
            if (attempts === 2)
              return route.fulfill({ json: { ...row, version: version + 1 } });
            row.definition = definition;
            row.version++;
            return route.fulfill({ json: row });
          }
          if (failCheck && request.postDataJSON().op === "list") {
            failCheck = false;
            return route.fulfill({ status: 503, json: {} });
          }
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
    const dashboards = page.locator(".dashboards");
    for (const [index, template] of templates.entries()) {
      if (index) await button("Next dashboard").press("Enter");
      expect(await dashboards.locator(".dash-board h2").innerText()).toBe(template.name);
      await button("Make a copy").press("Space");
      const draft = dashboards.locator("fieldset").filter({ has: button("Save dashboard") });
      const fields = await draft.locator("input, select, button:enabled").all();
      expect(fields.length).toBeGreaterThan(5);
      await fields[0].focus();
      for (const item of fields.slice(1)) {
        await page.keyboard.press("Tab");
        expect(await item.evaluate((el) => el === document.activeElement)).toBe(true);
      }
      const blocks = draft.locator("li");
      const before = await blocks.allTextContents();
      await draft.getByRole("button", { name: /^Move down/ }).first().press("Space");
      expect(await blocks.allTextContents()).not.toEqual(before);
      await button("Undo").press("Enter");
      expect(await blocks.allTextContents()).toEqual(before);
      await button("Add block").press("Enter");
      expect(await blocks.count()).toBe(before.length + 1);
      await draft.getByRole("button", { name: /^Remove/ }).last().press("Space");
      expect(await blocks.allTextContents()).toEqual(before);
      await draft.getByRole("button", { name: "Cancel" }).press("Enter");
    }
    for (let i = 1; i < templates.length; i++) await button("Previous dashboard").press("Space");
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
      // Start immediately before the board and use real Tab order in both directions.
      const controls = await layout.locator("button:enabled, input:enabled, select:enabled").all();
      const summary = page.locator(".artifact-editor summary");
      await button("Delete dashboard").focus();
      for (const control of [...controls, summary]) {
        await page.keyboard.press("Tab");
        expect(await control.evaluate((el) => el === document.activeElement)).toBe(true);
      }
      for (const control of controls.reverse()) {
        await page.keyboard.press("Shift+Tab");
        expect(await control.evaluate((el) => el === document.activeElement)).toBe(true);
      }
      for (const width of [390, 768, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        expect(
          await layout.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        ).toBe(true);
        if ((process.env.ART_PREVIEW || process.env.ART_DATE_PREVIEW) && width === 390 && definition.name === "Garden 20") {
          await layout.locator("select").screenshot({ path: "/tmp/art4-date.png" });
        }
        if (process.env.ART_PREVIEW) {
          // Include the entire board inside the shell’s scrolling pane.
          await page.setViewportSize({width,height:3600});
          await layout.screenshot({
            path: "/tmp/dart4-" + width + "-" + definition.name + ".png",
          });
        }
      }
    }
    const access = page.locator("details").filter({ has: page.getByText("Outside agents", { exact: true }) });
    await access.locator("summary").press("Enter");
    await access.getByText("Checking dashboard access…").waitFor();
    releaseAccess();
    await access.getByText("Couldn’t update access. Try again.").waitFor();
    await access.getByRole("button", { name: "Try again" }).press("Space");
    await access.getByText("No dashboard tokens are active.").waitFor();
    expect(accessReads).toBe(2);
    await access.getByRole("link").press("Escape");
    expect(await access.locator("summary").evaluate((el) => el === document.activeElement)).toBe(true);
    expect(await access.getByRole("link").count()).toBe(0);
    editing = true;
    const row = boards.find((b) => b.id === "board-0")!;
    const original = JSON.stringify(row.definition);
    const editor = page.locator(".artifact-editor");
    await editor.locator("summary").press("Enter");
    await button("Add artifact from JSON").press("Space");
    const field = editor.getByRole("textbox");
    expect(await field.evaluate((el) => el === document.activeElement)).toBe(true);
    for (const invalid of ["", "{", "null", "[]", " ".repeat(8192) + JSON.stringify(artifact("bar")),
      ...["0", "13", "1.00000000000000001", '"7"', "true"].map((limit) =>
        JSON.stringify(artifact("line")).replace('"limit":7', '"limit":' + limit)),
      JSON.stringify({...artifact("line"), settings:{limit:7, view:"line", extra:true}}),
      JSON.stringify({...artifact("line"), settings:{limit:7}}), '{"kind":"chart","kind":"chart","settings":{"limit":7,"view":"bar"},"source":"minutes"}',
      JSON.stringify({...artifact("line"), source:"notes"}), JSON.stringify({...artifact("bar"), script:"no"})]) {
      await field.fill(invalid);
      await editor.getByRole("alert").waitFor();
      expect(await button("Save artifact").count()).toBe(0);
    }
    expect(attempts).toBe(0);
    const preview = editor.getByRole("region", { name: "Artifact preview" });
    for (const view of viewNames) {
      await field.fill(JSON.stringify(artifact(view)));
      await button("Preview artifact").press("Enter");
      await preview.locator(".art-piece").waitFor();
      expect(await preview.getByRole("heading").innerText()).toBe(views[view][0]);
      if (view === "checklist") {
        expect(await preview.getByRole("checkbox").count()).toBe(0);
        expect(await preview.innerText()).toContain("Choose a cover photo");
      }
      if (view === "flash") expect(await preview.innerText()).toContain("What does a seed need");
      if (view === "calendar") expect(await preview.innerText()).toContain("Design call");
      await button("Hide preview").press("Space");
      expect(await preview.count()).toBe(0);
    }
    expect(attempts).toBe(0);
    const input = JSON.stringify(artifact("heat"));
    await field.fill(input);
    await field.press("Escape");
    expect(await field.isVisible()).toBe(false);
    expect(await editor.locator("summary").evaluate((el) => el === document.activeElement)).toBe(true);
    await page.keyboard.press("Enter");
    expect(await field.inputValue()).toBe(input);
    await button("Preview artifact").press("Space");
    await preview.locator(".art-piece").waitFor();
    for (const width of [390,768,1440]) {
      if (process.env.ART_EDITOR_PREVIEW) {
        await page.setViewportSize({width,height:1600});
        await editor.screenshot({path: "/tmp/art5-edit-"+width+".png"});
      }
      await page.setViewportSize({width,height:900});
      expect(await editor.evaluate((e) => e.scrollWidth <= e.clientWidth+1)).toBe(true);
      if (process.env.ART_PREVIEW) await editor.screenshot({path: "/tmp/art4-edit-"+width+".png"});
    }
    await field.press("Tab");
    expect(await button("Save artifact").evaluate((el) => el === document.activeElement)).toBe(true);
    await page.keyboard.press("Enter");
    await editor.getByText("Saving artifact…").waitFor();
    resume();
    await editor.getByRole("alert").waitFor();
    expect(await field.inputValue()).toBe(input);
    expect(JSON.stringify(row.definition)).toBe(original);
    await button("Save artifact").press("Enter");
    // A plausible version with the previous definition must not count as success.
    await editor.getByRole("alert").waitFor();
    expect(await field.inputValue()).toBe(input);
    expect(row.version).toBe(1);
    await button("Save artifact").press("Enter");
    await preview.getByText("Check-in heat week").waitFor();
    await button("Edit Check-in heat week at position 11").press("Enter");
    expect(JSON.parse(await field.inputValue())).toEqual(artifact("heat"));
    await field.fill(JSON.stringify(artifact("bar")));
    await button("Save artifact").press("Space");
    await preview.getByText("Focus bars").waitFor();
    await button("Delete Focus bars at position 11").press("Enter");
    expect(await button("Cancel").evaluate((el) => el === document.activeElement)).toBe(true);
    await page.keyboard.press("Space");
    expect(row.version).toBe(3);
    await button("Delete Focus bars at position 11").press("Enter");
    await button("Confirm deletion").press("Space");
    await button("Add artifact from JSON").waitFor();
    expect(row.version).toBe(4);
    expect(JSON.stringify(row.definition)).toBe(original);
    // A different session saves while this draft is open.
    await button("Add artifact from JSON").press("Enter");
    await field.fill(input);
    row.version++;
    await button("Save artifact").press("Space");
    await editor.getByText(/This version is out of date/).waitFor();
    expect(await field.inputValue()).toBe(input);
    expect(await button("Save artifact").count()).toBe(0);
    expect(JSON.stringify(row.definition)).toBe(original);
    failCheck = true;
    await button("Check saved version").press("Enter");
    await editor.getByText(/Couldn’t check the dashboard/).waitFor();
    expect(await field.inputValue()).toBe(input);
    row.definition.purpose = "  Keep these words exactly.  ";
    await button("Check saved version").press("Space");
    await editor.getByText(/The saved dashboard changed/).waitFor();
    expect(await button("Save artifact").count()).toBe(0);
    expect(await field.inputValue()).toBe(input);
    row.definition = JSON.parse(original);
    row.version++;
    await button("Check saved version").press("Space");
    await editor.getByText(/The dashboard still matches/).waitFor();
    expect(await field.inputValue()).toBe(input);
    expect(row.version).toBe(6);
    await button("Save artifact").press("Space");
    await preview.getByText("Check-in heat week").waitFor();
    expect(row.version).toBe(7);
    expect(row.definition.blocks.at(-1)).toEqual(artifact("heat"));
    await button("Add artifact from JSON").press("Enter");
    await field.fill(JSON.stringify(artifact("timer")));
    await button("Save artifact").press("Space");
    await editor.getByText("All 12 positions are in use.").waitFor();
    expect(await button("Add artifact from JSON").count()).toBe(0);
    expect(row.version).toBe(8);
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
}, 90000);
