import { chromium } from "@playwright/test";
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
    const field = editor.getByRole("textbox");
    const layout = page.locator(".dash-layout");
    async function reopen() {
      await page.goto("https://fixture.invalid/insights");
      await page.addScriptTag({ content: script.stdout.toString() });
      await button("Previous dashboard").press("Enter");
      await summary.waitFor();
      expect(await layout.locator("h3").allTextContents()).toEqual(
        row.definition.blocks.map((block) => views[block.settings.view!][0]),
      );
      await summary.press("Space");
    }
    async function save(limit: number, index: number) {
      const block = artifact(viewNames[index]);
      block.settings.limit = limit;
      expect(await field.evaluate((el) => el === document.activeElement)).toBe(
        true,
      );
      await page.keyboard.press("Control+a");
      await page.keyboard.insertText(JSON.stringify(block));
      await page.keyboard.press("Tab");
      expect(
        await button("Save artifact").evaluate(
          (el) => el === document.activeElement,
        ),
      ).toBe(true);
      await page.keyboard.press("Enter");
      await field.waitFor({ state: "detached" });
      expect(
        await summary.evaluate((el) => el === document.activeElement),
      ).toBe(true);
      expect(row.definition).toEqual({
        ...original,
        blocks: [...original.blocks, block],
      });
    }
    await reopen();
    for (const [index, view] of viewNames.entries()) {
      await page.setViewportSize({
        width: [390, 768, 1440][index % 3],
        height: 900,
      });
      const name = views[view][0];
      await button("Add artifact from JSON").press("Enter");
      const draft = artifact(view);
      const invalid = JSON.stringify({ ...draft, owner: "another" });
      await page.keyboard.press("Control+a");
      await page.keyboard.insertText(invalid);
      await editor.getByRole("alert").waitFor();
      expect(await button("Save artifact").count()).toBe(0);
      expect(await field.inputValue()).toBe(invalid);
      expect(row.version).toBe(1 + 3 * index);
      await save(1, index);
      await button(`Edit ${name} at position 2`).press("Space");
      expect(JSON.parse(await field.inputValue())).toEqual(
        row.definition.blocks[1],
      );
      await save(12, index);
      await reopen();
      await page.context().setOffline(true);
      await layout
        .getByText("Offline. Reconnect to load this artifact.")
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
      const second = layout.locator(".dash-block").nth(1);
      expect(await second.innerText()).toContain(
        local.includes(view)
          ? "Offline · available on this device"
          : "Offline. Reconnect to load this artifact.",
      );
      await page.context().setOffline(false);
      await layout.locator(".art-piece").nth(1).waitFor();
      await button(`Delete ${name} at position 2`).press("Enter");
      expect(
        await button("Cancel").evaluate((el) => el === document.activeElement),
      ).toBe(true);
      await page.keyboard.press("Shift+Tab");
      expect(
        await button("Confirm deletion").evaluate(
          (el) => el === document.activeElement,
        ),
      ).toBe(true);
      await page.keyboard.press("Space");
      await button("Add artifact from JSON").waitFor();
      expect(row.version).toBe(1 + 3 * (index + 1));
      expect(row.definition).toEqual(original);
      expect(
        await editor.getByRole("button", { name: /^Delete/ }).count(),
      ).toBe(0);
    }
    await reopen();
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
}, 120000);
