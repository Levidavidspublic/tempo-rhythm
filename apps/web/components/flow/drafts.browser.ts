import { spawnSync } from "bun";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { type Browser, chromium } from "@playwright/test";

let script: string;
let browser: Browser;

beforeAll(async () => {
  const built = spawnSync([
    process.execPath, "build", import.meta.dir + "/review.fixture.tsx",
    "--target", "browser", "--define", 'process.env={"NODE_ENV":"production"}',
    "--loader", ".css:text",
  ]);
  if (!built.success) throw new Error(built.stderr.toString());
  script = built.stdout.toString();
  browser = await chromium.launch({
    executablePath: [chromium.executablePath(), "/usr/bin/chromium"].find(existsSync),
  });
});

afterAll(async () => {
  await browser?.close();
});

test("returning to capture or a note preserves edits until a confirmed save", async () => {
  for (const width of [390, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 844 } });
    await page.route("**/*", (route) =>
      route.request().url() === "http://127.0.0.1/"
        ? route.fulfill({ contentType: "text/html", body: "<body></body>" })
        : route.abort()
    );
    await page.goto("http://127.0.0.1/");
    await page.addScriptTag({ type: "module", content: script });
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
    const proposal = page.locator(".coach-task-review li").first().locator("textarea");
    expect(await proposal.inputValue()).toBe("One thought");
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
    await page.keyboard.press("F8");
    expect(await page.getByRole("dialog", { name: "Page covered" }).count()).toBe(1);
    await page.getByRole("button", { name: "Show page" }).click();
    expect(await source.evaluate(node => node === document.activeElement)).toBe(true);
    await page.keyboard.type("!");
    expect((await source.inputValue()).split("```json tempo")[0]).toBe("Keep these words!\n");
    await page.keyboard.press("Backspace");
    await page.getByRole("button", { name: "Cover page" }).click();
    await page.getByRole("button", { name: "Show page" }).click();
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
}, 60000);

test("Back cannot put another workspace’s words into a fresh editor", async () => {
  for (const [path, selector] of [
    ["/brain-dump", ".capture textarea"],
    ["/coach", 'textarea[aria-label="Message"]'],
    ["/tasks", 'input[name="task"]'],
    ["/today", 'input[name="task"]'],
    ["/note", ".editor-head input"],
    ["/onboarding", 'input[name="name"]'],
    ["/plan", '[data-slot="select-trigger"][data-name="energy"]'],
  ]) {
    const page = await browser.newPage();
    const field = page.locator(selector).first();
    // Each document creates a new practice account. Hold the parser until its
    // editor exists so Chromium can restore the previous document's form state.
    page.on("dialog", dialog => dialog.accept());
    const parser = { gate: Promise.withResolvers<void>() };
    await page.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.pathname === "/fixture.js") {
        return route.fulfill({ contentType: "text/javascript", body: script });
      }
      if (url.pathname === "/hold.js") {
        await parser.gate.promise;
        return route.fulfill({ contentType: "text/javascript", body: "" });
      }
      if (!route.request().isNavigationRequest()) return route.abort();
      return route.fulfill({
        contentType: "text/html",
        body: url.pathname === path
          ? '<!doctype html><body><script>import("/fixture.js")</script><script src="/hold.js"></script>'
          : "<body>Away</body>",
      });
    });
    async function mount() {
      try {
        await page.waitForFunction(() => window.reviewFixture);
        await page.evaluate(path => window.reviewFixture.open(path), path);
        await field.waitFor({ state: "attached" });
        if (path === "/plan") {
          // The native list must exist before Chromium restores the form.
          await page.locator('select[name="energy"] option[value="low"]').waitFor({ state: "attached" });
        }
      } finally {
        parser.gate.resolve();
      }
      await page.waitForLoadState("load");
      return page.evaluate(async () => (await window.reviewFixture.notes())[0]._id);
    }
    await page.goto("http://127.0.0.1" + path, { waitUntil: "commit" });
    const before = await mount();
    if (path === "/plan") {
      await field.click();
      await page.locator('[role="option"][data-value="low"]').click();
      expect(await field.getAttribute("data-value")).toBe("low");
      expect(await page.locator('select[name="energy"]').inputValue()).toBe("low");
    } else {
      await field.fill(path === "/onboarding" ? "Ada" : "Previous draft");
    }
    await page.goto("http://127.0.0.1/away");
    parser.gate = Promise.withResolvers<void>();
    await page.goBack({ waitUntil: "commit" });
    expect(await mount()).not.toBe(before);
    if (path === "/plan") {
      // The trigger can say Medium while the hidden select submits Low.
      expect(await field.getAttribute("data-value")).toBe("medium");
      await page.getByRole("button", { name: "Commit plan", exact: true }).click();
      await page.locator(".saved").waitFor();
      expect((await page.evaluate(() => window.reviewFixture.plans()))[0].energy).toBe("medium");
      await page.close();
      continue;
    }
    if (path === "/onboarding") {
      expect(await field.inputValue()).toBe("");
      await page.getByRole("button", { name: "Start my day", exact: true }).click();
      expect(await field.evaluate(el => el.matches(":invalid"))).toBe(true);
      expect(await page.evaluate(async () => (await window.reviewFixture.profile())?.name)).toBeNull();
    }
    const initial = path === "/note" ? "Inline" : "";
    expect(await field.inputValue()).toBe(initial);
    expect(await field.getAttribute("autocomplete")).toBe("off");
    await field.press("End");
    await field.press("x");
    expect(await field.inputValue()).toBe(initial + "x");
    await page.close();
  }
}, 60000);
