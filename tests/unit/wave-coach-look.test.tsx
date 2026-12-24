import { expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, expect as check } from "@playwright/test";

test("Coach at page and panel widths keeps a Hebrew draft, retries once and protects practice", async () => {
  const web = join(import.meta.dir, "../../apps/web");
  const file = join(mkdtempSync(join(tmpdir(), "coach-width-")), "entry.tsx");
  writeFileSync(
    file,
    `
    /** @jsxRuntime classic */
    /** @jsx React.createElement */
    import React from "${web}/node_modules/react";
    import {createRoot} from "${web}/node_modules/react-dom/client";
    import {Context} from "${web}/components/flow/ui";
    import {Coach, Chat} from "${web}/components/flow/Coach";
    const view={uid:"local",id:"",mock:location.pathname==="/practice",rows:location.pathname==="/chat"?{}:{coach_settings:[]},client:{list:async(_,table)=>table==="coach_settings"?[{dial:7}]:[]}};
    const Screen=location.pathname==="/chat"?Chat:Coach;
    createRoot(document.querySelector("fieldset")).render(<Context.Provider value={view}><Screen/></Context.Provider>);
  `,
  );
  const bundle = Bun.spawnSync([
    process.execPath,
    "build",
    file,
    "--target",
    "browser",
    "--minify",
    "--define",
    'process.env={"NODE_ENV":"production"}',
  ]);
  if (!bundle.success) throw Error(bundle.stderr.toString());
  const css = await Bun.file(join(web, "components/flow/areas/coach.css")).text();
  const browser = await chromium.launch({
    executablePath: Bun.which("chromium") ?? undefined,
    args: ["--no-sandbox"],
  });
  try {
    for (const width of [1366, 380, 390]) {
      const page = await browser.newPage({
        viewport: { width: width === 380 ? 1366 : width, height: 768 },
      });
      let asks = 0;
      const chats = Array.from({ length: 13 }, (_, i) => ({
        id: "12345678-0000-0000-0000-" + String(i).padStart(12, "0"),
        title: "Report " + i + " for the next meeting",
        updatedAt: 13 - i,
      }));
      const turns = Array.from({ length: 60 }, (_, i) => ({
        role: i % 2 ? "assistant" : "user",
        content: "Saved message " + i,
        createdAt: i,
      }));
      await page.route("**/*", (route) => {
        if (route.request().method() === "GET")
          return route.fulfill({
            contentType: "text/html",
            body: `<style>*{box-sizing:border-box}fieldset{margin:0;padding:0;border:none;min-width:0}${css}</style>
          <div class="tf" data-tempo-flow style="width:${width}px"><fieldset></fieldset></div>`,
          });
        const { op, archived } = route.request().postDataJSON();
        if (op === "threads") return route.fulfill({ json: { chats: archived ? [] : chats } });
        if (op === "open") return route.fulfill({ json: { chat: { turns } } });
        if (op === "ask" && asks === 2) {
          asks++;
          return;
        }
        return route.fulfill({
          json:
            op === "ask"
              ? ++asks === 1
                ? { error: "Offline" }
                : {
                    text: "Small steps",
                    proposals: [],
                    meta: { model: "private-model", byok: true, intensity: "think" },
                  }
              : { chats: [] },
        });
      });
      const open = async (screen: string) => {
        await page.goto("http://localhost:3115/" + screen);
        await page.addScriptTag({ type: "module", content: bundle.stdout.toString() });
      };
      await open("coach");
      const box = page.locator("textarea");
      await box.fill("שלום");
      await box.press("Shift+Enter");
      await open("chat");
      await check(box).toHaveValue("שלום\n");
      const settings = page.getByRole("button", { name: "Settings", exact: true });
      await settings.click();
      await check(page.getByText("Coach intensity · 7")).toBeVisible();
      await settings.click();
      await box.press("Enter");
      await check(box).toHaveValue("שלום\n");
      await page.getByRole("button", { name: "Try again", exact: true }).click();
      await check(page.getByText("Small steps")).toBeVisible();
      expect(asks).toBe(2);
      await check(page.getByText(/your key/)).toBeVisible();
      expect(await page.locator("body").innerText()).not.toContain("private-model");
      expect(
        await page.locator("fieldset").evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true);
      const rect = await page.locator("[data-component=Composer]").boundingBox();
      expect(rect?.height).toBeLessThanOrEqual(150);
      expect((rect?.y ?? 0) + (rect?.height ?? 0)).toBeLessThanOrEqual(768);
      if (width === 380) {
        const button = (name: string) => page.getByRole("button", { name, exact: true });
        await button("Your chats").click();
        await button("Older").press("Enter");
        await button("Rename: Report 12 for the next").click();
        await page.locator("input[name=name]").fill("Meeting notes");
        await button("Save name").press("Enter");
        await page.getByTitle("Meeting notes").press("Enter");
        await check(page.locator("[data-role]")).toHaveCount(60);
        const thread = page.locator("[data-component=UniversalThread]");
        await box.fill("Next step");
        await box.press("Enter");
        await check(page.getByText("Waiting for Coach…")).toBeVisible();
        await button("Stop").click();
        await check(box).toHaveValue("Next step");
        await check(page.getByText("Answer stopped.")).toBeVisible();
        await thread.evaluate((el) => {
          el.scrollTop = 0;
          el.dispatchEvent(new Event("scroll"));
        });
        await button("Try again").click();
        await check(button("New answer below")).toBeVisible();
        expect(await thread.evaluate((el) => el.scrollTop)).toBe(0);
        await button("New answer below").click();
        await check(page.getByText("Small steps")).toBeInViewport();
        expect(asks).toBe(4);
      }
      await open("practice");
      await box.fill("אני רוצה למות");
      await check(page.getByRole("alert")).toContainText("1201");
      await check(page.getByRole("button")).toHaveCount(1);
      await page.close();
    }
  } finally {
    await browser.close();
  }
}, 90000);
