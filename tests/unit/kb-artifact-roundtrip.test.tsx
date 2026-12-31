import { chromium, type Locator } from "@playwright/test";
import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import {
  artifact,
  viewNames,
  views,
  type Dashboard,
  type Saved,
} from "../../apps/web/lib/dashboards/definition";
import { dashboards } from "../../apps/web/lib/server/ops/flow/dashboards";

test("keyboard saves, reopens and removes every catalog view through the dashboard handler", async () => {
  const script = Bun.spawnSync(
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
    { cwd: resolve(import.meta.dir, "../../apps/web") },
  );
  if (!script.success) throw Error(script.stderr.toString());
  const browser = await chromium.launch({
    executablePath: [chromium.executablePath(), "/usr/bin/chromium"].find(
      existsSync,
    ),
  });
  try {
    const page = await browser.newPage({
      reducedMotion: "reduce",
      timezoneId: "UTC",
    });
    page.setDefaultTimeout(5000);
    await page.clock.setFixedTime(new Date("2026-12-28T08:00:00Z"));
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const original: Dashboard = {
      name: "Print studio",
      purpose: "  Keep   the paper’s grain & colour.  ",
      layout: "stack",
      blocks: [artifact("line")],
    };
    const owner = crypto.randomUUID();
    let row: Saved = {
      id: crypto.randomUUID(),
      version: 1,
      definition: structuredClone(original),
    };
    // Only the storage boundary is simulated for dashboard reads and writes.
    // Fail on either side of the commit boundary. A missing receipt must
    // never cause an automatic replay of a successful write.
    let fault: "before" | "after" | undefined;
    let writes = 0;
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
        case "/api/flow/dashboards": {
          const { op, ...input } = request.postDataJSON();
          if (op === "save") {
            writes++;
            if (fault === "before") {
              fault = undefined;
              return route.fulfill({ status: 503, json: {} });
            }
          }
          const json = await dashboards({
            op,
            input,
            u: owner,
            db: async (name, args) => {
              if (name !== "flow_dashboards" || args.u !== owner)
                throw Error("Unexpected scope");
              if (args.op === "list")
                return { boards: [row], pending: [], artifacts: [] };
              const a = args.a as Saved;
              if (
                args.op !== "save" ||
                a.id !== row.id ||
                a.version !== row.version
              )
                throw Error("Unexpected write");
              row = {
                ...row,
                version: row.version + 1,
                definition: a.definition,
              };
              return { ...row };
            },
          });
          if (op === "save" && fault === "after") {
            fault = undefined;
            return route.abort();
          }
          return route.fulfill({ json });
        }
        default:
          return route.abort();
      }
    });
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });
    const editor = page.locator(".artifact-editor");
    const summary = editor.locator("summary");
    const field = editor.getByLabel("Artifact type");
    const layout = page.locator(".dash-layout");
    async function focused(target: Locator) {
      // Check uniqueness and focus in the same browser turn after each key.
      expect(await target.evaluateAll((matches) =>
        matches.length === 1 && matches[0] === document.activeElement
      )).toBe(true);
    }
    async function tabTo(target: Locator) {
      await page.keyboard.press("Tab");
      await focused(target);
    }
    // Traverse both ways before operating the actual saved widget. The
    // gallery uses examples and cannot prove that the saved feed is wired.
    async function exercise(view: (typeof viewNames)[number], block: Locator) {
      const controls = await block.locator("button:enabled, input:enabled, select:enabled").all();
      const before = writes;
      for (const control of [...controls].reverse()) {
        await page.keyboard.press("Shift+Tab");
        await focused(control);
      }
      const press = (key: string) => page.keyboard.press(key);
      const output = block.getByRole("status");
      switch (view) {
        case "link":
          await press("Enter");
          await page.waitForURL("**/projects");
          await reopen();
          await focused(summary);
          expect(writes).toBe(before);
          return;
        case "timer":
        case "breathe":
        case "countdown":
          await press("Enter");
          await block.getByRole("button", { name: "Pause" }).waitFor();
          await press("Space");
          await tabTo(controls[1]);
          await press("Enter");
          expect(await block.getByRole("timer").innerText()).toBe(
            view === "countdown" ? "1:00" : "0:00",
          );
          break;
        case "mood":
        case "knob":
          for (const [i, slider] of controls.entries()) {
            if (i) await tabTo(slider);
            await press("Home");
            await press("ArrowRight");
            expect(await slider.inputValue()).toBe("1");
          }
          break;
        case "stepper":
          await tabTo(controls[1]);
          await press("Space");
          await press("Enter");
          expect(await output.innerText()).toBe("2 rounds");
          break;
        case "picker":
        case "decide":
          await press("ArrowDown");
          expect(await controls[0].evaluate(el => (el as HTMLSelectElement).selectedIndex)).toBe(1);
          if (view === "decide") {
            for (const check of controls.slice(1)) {
              await tabTo(check);
              await press("Space");
            }
            expect(await output.innerText()).toBe("Try it now");
          } else {
            const text = await controls[0].locator("option:checked").innerText();
            const picked = (await output.innerText()).trim();
            expect(picked).not.toBe("");
            expect(text).toContain(picked);
          }
          break;
        case "flash":
        case "quiz": {
          const question = await block.locator("p").first().innerText();
          const answer = question.includes("roots") ? "Hydrotropism." : "Water, oxygen and warmth.";
          if (view === "quiz" && (await controls[0].innerText()) !== answer)
            await tabTo(controls[1]);
          await press("Space");
          expect(await output.innerText()).toContain(answer);
          if (view === "quiz" && (await controls[0].innerText()) === answer)
            await tabTo(controls[1]);
          await tabTo(controls.at(-1)!);
          await press("Enter");
          expect(await block.locator("p").first().innerText()).not.toBe(question);
          expect(await output.innerText()).toBe("");
          break;
        }
        case "checklist": {
          const checked = await controls[0].isChecked();
          await press("Space");
          await block.locator("label:first-of-type input" + (checked ? ":not(:checked)" : ":checked")).waitFor();
          expect(await controls[0].isChecked()).toBe(!checked);
          break;
        }
      }
      if (controls.length) {
        for (let i = 0; i < controls.length; i++) {
          await press("Tab");
          if (await summary.evaluate((el) => el === document.activeElement)) break;
        }
      }
      await focused(summary);
      expect(writes).toBe(before);
    }
    // Install the bundle once. Each navigation still mounts a fresh workspace.
    await page.addInitScript({
      content: `if (location.pathname === "/insights") {
        document.addEventListener("DOMContentLoaded", () => {
          ${script.stdout.toString()}
        }, { once: true });
      }`,
    });
    async function reopen() {
      await page.goto("https://fixture.invalid/insights");
      await button("Previous dashboard").press("Enter");
      await summary.waitFor();
      expect(await layout.locator("h3").allTextContents()).toEqual(
        row.definition.blocks.map((block) => views[block.settings.view!][0]),
      );
      // Enter the board through its last toolbar action. A saved board
      // may have Undo available in addition to Delete.
      const toolbar = page.locator(".dashboards > fieldset button:enabled");
      await toolbar.last().focus();
      for (const control of await layout.locator("button:enabled, input:enabled, select:enabled").all())
        await tabTo(control);
      await tabTo(summary);
      await page.keyboard.press("Space");
    }
    async function add() {
      await tabTo(editor.getByRole("button", { name: /at position 1$/ }));
      await tabTo(button("Add artifact"));
      await page.keyboard.press("Enter");
      await focused(field);
    }
    async function save(limit: number, index: number) {
      const block = artifact(viewNames[index]);
      await focused(field);
      // Traverse from the closer edge, still using the real keyboard for every view.
      const fromEnd = viewNames.length - 1 - index;
      await page.keyboard.press(index <= fromEnd ? "Home" : "End");
      for (let i = 0; i < Math.min(index, fromEnd); i++)
        await page.keyboard.press(index <= fromEnd ? "ArrowDown" : "ArrowUp");
      expect(await field.inputValue()).toBe(viewNames[index]);
      const size = editor.getByLabel("Items to show");
      const limited = ["checklist", "kanban", "timeline", "calendar", "table", "picker", "decide", "flash", "quiz"].includes(viewNames[index]);
      expect(await size.count()).toBe(limited ? 1 : 0);
      if (limited) {
        block.settings.limit = limit;
        await tabTo(size);
        await page.keyboard.press(limit === 1 ? "Home" : "End");
      }
      await tabTo(button("Save artifact"));
      if (limit === 1) {
        const previous = structuredClone(row);
        fault = "before";
        await page.keyboard.press("Enter");
        await editor.getByText(/Couldn’t confirm the save/).waitFor();
        await focused(summary);
        expect(row).toEqual(previous);
        await tabTo(field);
        expect(await field.inputValue()).toBe(viewNames[index]);
        if (limited) {
          await tabTo(size);
          expect(await size.inputValue()).toBe(String(limit));
        }
        await tabTo(button("Save artifact"));
      }
      await page.keyboard.press("Enter");
      await field.waitFor({ state: "detached" });
      expect(
        await summary.evaluate((el) => el === document.activeElement),
      ).toBe(true);
      expect(await layout.locator("h3").allTextContents()).toEqual(
        row.definition.blocks.map((entry) => views[entry.settings.view!][0]),
      );
      expect(row.definition).toEqual({
        ...original,
        blocks: [...original.blocks, block],
      });
    }
    await reopen();
    for (const label of ["Tasks done", "Habit check-ins", "Pages edited", "Focus minutes"]) {
      const metric = page.locator(".stats section").filter({ hasText: label });
      expect(await metric.locator("strong").isVisible()).toBe(true);
    }
    const warned = () => page.evaluate(() =>
      !window.dispatchEvent(new Event("beforeunload", { cancelable: true })));
    await button("Edit").click();
    const purpose = page.getByRole("textbox", { name: "Purpose", exact: true });
    await purpose.fill("Save the sunflower seeds");
    expect(await warned()).toBe(true);
    expect(await purpose.inputValue()).toBe("Save the sunflower seeds");
    await purpose.fill("I want to kill myself");
    await button("Save dashboard").click();
    await page.getByText("Help is available", { exact: true }).waitFor();
    expect(writes).toBe(0);
    await button("Cancel").click();
    expect(await warned()).toBe(false);
    await summary.click();
    await button("Add artifact").click();
    await editor.getByLabel("Artifact type").selectOption("table");
    await editor.getByLabel("Items to show").selectOption("4");
    expect(await field.inputValue()).toBe("table");
    expect(await warned()).toBe(true);
    await button("Next dashboard").click();
    await button("Previous dashboard").click();
    await summary.click();
    expect(await field.inputValue()).toBe("table");
    expect(await editor.getByLabel("Items to show").inputValue()).toBe("4");
    await button("Cancel").click();
    expect(await warned()).toBe(false);
    await reopen();
    for (const [index, view] of viewNames.entries()) {
      await page.setViewportSize({
        width: [390, 768, 1440][index % 3],
        height: 900,
      });
      const name = views[view][0];
      await add();
      // Legacy malformed drafts are exercised on reload in artifact-access.
      expect(await editor.locator("textarea").count()).toBe(0);
      expect(row.version).toBe(1 + 3 * index);
      await save(1, index);
      await tabTo(button("Hide preview"));
      await tabTo(button("Edit Focus line at position 1"));
      await tabTo(button("Delete Focus line at position 1"));
      await tabTo(button(`Edit ${name} at position 2`));
      await page.keyboard.press("Space");
      expect(await field.inputValue()).toBe(view);
      const previous = structuredClone(row);
      await page.keyboard.press("Escape");
      await focused(summary);
      await page.keyboard.press("Enter");
      await tabTo(field);
      expect(await field.inputValue()).toBe(view);
      expect(row).toEqual(previous);
      await save(12, index);
      await reopen();
      const second = layout.locator(".dash-block").nth(1);
      await exercise(view, second);
      const loaded = await second.locator(".art-piece").count() > 0;
      const words = await second.innerText();
      await page.context().setOffline(true);
      await layout
        .getByText("Offline · showing last loaded data")
        .first()
        .waitFor();
      const local = [
        "timer",
        "breathe",
        "countdown",
        "mood",
        "knob",
        "stepper",
      ];
      expect(await second.innerText()).toContain(
        local.includes(view)
          ? "Offline · available on this device"
          : loaded ? "Offline · showing last loaded data" : "Offline. Reconnect to load this artifact.",
      );
      if (["note", "table", "checklist"].includes(view)) {
        expect(loaded).toBe(true);
        expect((await second.innerText()).replace("Offline · showing last loaded data", "").replace(/\s+/g, " ")).toBe(words.replace(/\s+/g, " "));
      }
      if (view === "stepper") expect(await second.innerText()).toContain("2 rounds");
      if (view === "knob" || view === "mood") {
        for (const slider of await second.getByRole("slider").all())
          expect(await slider.inputValue()).toBe("1");
      }
      await page.context().setOffline(false);
      await layout.locator(".art-piece").nth(1).waitFor();
      await focused(summary);
      await tabTo(button("Edit Focus line at position 1"));
      await tabTo(button("Delete Focus line at position 1"));
      await tabTo(button(`Edit ${name} at position 2`));
      await tabTo(button(`Delete ${name} at position 2`));
      await page.keyboard.press("Enter");
      expect(
        await button("Cancel").evaluate((el) => el === document.activeElement),
      ).toBe(true);
      await page.keyboard.press("Shift+Tab");
      expect(
        await button("Confirm deletion").evaluate(
          (el) => el === document.activeElement,
        ),
      ).toBe(true);
      const beforeDelete = structuredClone(row);
      fault = "before";
      await page.keyboard.press("Space");
      await editor.getByText(/Couldn’t confirm the save/).waitFor();
      // Failed requests return to the summary, never to the destructive action.
      await focused(summary);
      expect(row).toEqual(beforeDelete);
      await tabTo(button("Confirm deletion"));
      await tabTo(button("Check saved version"));
      await page.keyboard.press("Enter");
      await editor.getByText(/The dashboard still matches/).waitFor();
      await focused(summary);
      expect(row).toEqual(beforeDelete);
      await tabTo(button("Confirm deletion"));
      await page.keyboard.press("Space");
      await button("Add artifact").waitFor();
      expect(row.version).toBe(1 + 3 * (index + 1));
      expect(row.definition).toEqual(original);
      expect(
        await editor.getByRole("button", { name: /^Delete/ }).count(),
      ).toBe(0);
    }
    await reopen();
    expect(writes).toBe(5 * viewNames.length);
    await add();
    await field.selectOption("note");
    await tabTo(button("Save artifact"));
    fault = "after";
    await page.keyboard.press("Enter");
    await editor.getByText(/Couldn’t confirm the save/).waitFor();
    await focused(summary);
    await tabTo(field);
    await tabTo(button("Save artifact"));
    await tabTo(button("Check saved version"));
    await page.keyboard.press("Space");
    await editor.getByText(/The saved dashboard changed/).waitFor();
    expect(await field.inputValue()).toBe("note");
    expect(await button("Save artifact").count()).toBe(0);
    await reopen();
    expect(row.definition).toEqual({
      ...original,
      blocks: [...original.blocks, artifact("note")],
    });
    expect(writes).toBe(5 * viewNames.length + 1);
    await button("Add artifact").click();
    await field.selectOption("number");
    await button("Save artifact").click();
    await layout.getByText("Open task count", { exact: true }).waitFor();
    await button("Edit").click();
    await purpose.fill("Sort the seeds");
    fault = "before";
    await button("Save dashboard").click();
    await page.getByText(/Couldn’t confirm the dashboard save/).waitFor();
    expect(await purpose.inputValue()).toBe("Sort the seeds");
    await button("Save dashboard").click();
    await button("Delete dashboard").waitFor();
    expect(row.definition.purpose).toBe("Sort the seeds");
    expect(row.definition.blocks.at(-1)).toEqual(artifact("number"));
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
}, 120000);
