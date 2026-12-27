import { spawnSync } from "bun";
import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { chromium } from "@playwright/test";

test("returning to capture or a note preserves edits until a confirmed save", async () => {
  const built = spawnSync([
    process.execPath, "build", import.meta.dir + "/review.fixture.tsx",
    "--target", "browser", "--define", 'process.env={"NODE_ENV":"production"}',
    "--loader", ".css:text",
  ]);
  if (!built.success) throw new Error(built.stderr.toString());
  const browser = await chromium.launch({
    executablePath: [chromium.executablePath(), "/usr/bin/chromium"].find(existsSync),
  });
  try {
    for (const width of [390, 1280]) {
      const page = await browser.newPage({ viewport: { width, height: 844 } });
      await page.route("**/*", (route) =>
        route.request().url() === "http://127.0.0.1/"
          ? route.fulfill({ contentType: "text/html", body: "<body></body>" })
          : route.abort()
      );
      await page.goto("http://127.0.0.1/");
      await page.addScriptTag({ type: "module", content: built.stdout.toString() });
      await page.waitForFunction(() => window.reviewFixture);
      const open = async (path: string, screen: string) => {
        await page.evaluate((path) => window.reviewFixture.open(path), path);
        await page.locator(`[data-screen="${screen}"] .content > fieldset`).waitFor();
      };
      const unload = () => page.evaluate(() =>
        window.dispatchEvent(new Event("beforeunload", { cancelable: true }))
      );
      const text = page.locator("textarea").first();
      await open("/brain-dump", "dump");
      await text.fill("One thought");
      await open("/command", "command");
      await open("/brain-dump", "dump");
      expect(await text.inputValue()).toBe("One thought");
      await page.getByRole("button", { name: "Review tasks", exact: true }).click();
      const proposal = page.locator(".proposal input").first();
      await proposal.fill("Edit after review");
      await open("/command", "command");
      await open("/brain-dump", "dump");
      expect(await proposal.inputValue()).toBe("Edit after review");
      await page.getByText("Start over").click();
      await text.fill("");
      expect(await unload()).toBe(true);
      await open("/note", "page");
      const title = page.getByLabel("Title", { exact: true });
      await title.fill("Edited note");
      // This fixture has a task block immediately after the Markdown.
      const source = page.getByLabel("Edit the whole page");
      await page.getByText("Markdown source", { exact: true }).click();
      await source.focus();
      await page.keyboard.press("Control+Home");
      await page.keyboard.press("Shift+End");
      await page.keyboard.type("Keep these words");
      const beforeTask = async () => (await source.inputValue()).split("```json tempo")[0];
      expect(await beforeTask()).toBe("Keep these words\n");
      await open("/command", "command");
      expect(await unload()).toBe(false);
      await open("/note", "page");
      expect(await title.inputValue()).toBe("Edited note");
      expect(await beforeTask()).toBe("Keep these words\n");
      expect(await page.getByLabel("Toggle").count()).toBe(1);
      await page.getByText("Unsaved changes").waitFor();
      await page.evaluate(() => window.reviewFixture.release());
      await page.getByText("Save page").click();
      await page.getByText("Unsaved changes").waitFor({ state: "hidden" });
      expect(await unload()).toBe(true);
      await page.close();
    }
  } finally {
    await browser.close();
  }
}, 60000);
