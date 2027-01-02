// Run from the repository root with bun scripts/walk/part-focus.ts.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const report = process.env.FOCUS_REPORT ?? "../reports/kit";
mkdirSync(report, { recursive: true });
const folder = "apps/web/components/parts/focus";
const build = Bun.spawnSync([process.execPath, "build", folder + "/walk.fixture.tsx",
  "--target", "browser", "--define", 'process.env={"NODE_ENV":"production"}', "--loader", ".css:text"]);
if (!build.success) throw new Error(build.stderr.toString());
const source = (file: string) => readFileSync(file, "utf8");
const tokens = source("apps/web/app/globals.css").replace(/@import[^;]+;/g, "");
const css = source("apps/web/components/flow/flow.css").replace(/@import[^;]+;/g, "") +
  source(folder + "/focus.css");
const browser = await chromium.launch({ args: ["--no-sandbox"] });
try {
  for (const width of [390, 768, 1280, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
    page.setDefaultTimeout(7000);
    const pageErrors: Error[] = [];
    page.on("pageerror", error => pageErrors.push(error));
    await page.route("**/*", route => {
      const file = new URL(route.request().url()).pathname.split("/").pop();
      if (file === "tempo-wood.svg" || file === "mountains.svg") return route.fulfill({
        contentType: "image/svg+xml", body: source("apps/web/components/flow/art/" + file),
      });
      if (file) return route.abort();
      return route.fulfill({ contentType: "text/html", body:
        '<!doctype html><meta charset="utf-8"><style>*{box-sizing:border-box}fieldset{border:0;min-width:0;padding:0}body{margin:16px}</style>' +
        '<main id="root" class="tf" data-tempo-flow dir="' + (width === 768 ? "rtl" : "ltr") + '"></main>' });
    });
    await page.goto("http://localhost/");
    await page.clock.install();
    await page.addStyleTag({ content: tokens + css });
    await page.addScriptTag({ content: build.stdout.toString() });
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const field = (name: string) => page.getByLabel(name);
    const goal = field("What will you work on?");
    await goal.fill("I want to kill myself");
    await page.getByRole("alert").waitFor();
    assert.equal(await button("Start together").isVisible(), false);
    await goal.fill(width === 768 ? "לקרוא ספר" : "Read a chapter");
    await field("One tiny first step").fill(width === 768 ? "לפתוח בעמוד 8" : "Open page eight");
    const picture = async (name: string) => {
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.locator(".beside").screenshot({ path: report + "/focus-" + width + "-" + name + ".png" });
    };
    await picture("start");
    const sizes = await page.locator(".beside label, .beside input[type=number]").evaluateAll(elements =>
      elements.map(element => parseFloat(getComputedStyle(element).fontSize)));
    assert(sizes.every(size => size >= 18), "Label and Minutes sizes: " + sizes);
    await button("Start together").focus();
    await page.keyboard.press("Enter");
    await button("Where was I?").waitFor();
    await button("Soft air").click();
    await button("Turn sound off").click();
    if (await button("Small window").isVisible()) {
      await button("Small window").click();
      await page.locator("output").filter({ hasText: "Small window is unavailable." })
        .or(button("Close small window")).waitFor();
      if (await button("Close small window").isVisible()) {
        await button("Close small window").click();
        console.log("PiP opened and closed", width);
      } else console.log("PiP unavailable", width);
    }
    await page.clock.fastForward(10 * 60000 + 1000);
    await page.getByText("Still on it?").waitFor();
    await picture("check");
    await button("Smaller step").click();
    await field("My next step").fill("Read the first line");
    await button("Use this step").click();
    await button("Leave a note").click();
    await field("Remember this").fill("Page nine next");
    await button("Save note").click();
    await button("Take a break").click();
    await page.clock.fastForward(60 * 60000);
    await button("Reopen").click();
    await page.getByText("On a break").waitFor();
    await button("Go on").click();
    await button("Where was I?").click();
    await page.getByText("Read the first line").waitFor();
    await page.getByText("Page nine next").waitFor();
    await button("Go on").click();
    await button("Quiet mode").click();
    await page.clock.fastForward(11 * 60000);
    assert.equal(await button("Go on").isVisible(), false);
    await button("Reopen").click();
    await page.clock.fastForward(5 * 60000);
    await field("What I did").fill("I want to kill myself");
    await page.getByRole("alert").waitFor();
    assert.equal(await button("Save to my day").isVisible(), false);
    await field("What I did").fill("I read a page");
    await button("Save to my day").click();
    await page.getByText("Saved in your journal").waitFor();
    await button("Undo").click();
    assert.equal(await field("What I did").inputValue(), "I read a page");
    await button("Save to my day").click();
    await button("Start another session").click();
    await goal.fill("A new book");
    await field("One tiny first step").fill("Find the cover");
    await field("Quiet ·").check();
    await button("Start together").click();
    const failures: string[] = [];
    for (const [open, label, words, save] of [
      ["Leave a note", "Remember this", "My note words", "Save note"],
      ["Smaller step", "My next step", "My step words", "Use this step"],
    ]) {
      await button(open).click();
      await field(label).fill(words);
      await button(save).click();
      await button("Undo").click();
      if (!await field(label).isVisible()) await button(open).click();
      if (await field(label).inputValue() !== words) failures.push("Undo " + save);
      await field(label).fill(words);
      await button("Go back").click();
    }
    await button("Stop for today").click();
    await field("What I did").fill("Found it");
    await button("Save to my day").click();
    await page.getByText("Saved in your journal").waitFor();
    const journal = () => page.locator("#journal").getAttribute("data-body");
    for (const words of ["My note words", "My step words"]) {
      if (!(await journal())?.includes(words)) failures.push("Finish lost " + words);
    }
    await button("Undo").click();
    assert.equal(await field("What I did").inputValue(), "Found it");
    await button("Go back").click();
    await button("Smaller step").click();
    if (await field("My next step").inputValue() !== "My step words") failures.push("Undo finish step");
    await button("Go back").click();
    await button("Leave a note").click();
    if (await field("Remember this").inputValue() !== "My note words") failures.push("Undo finish note");
    await field("Remember this").fill("Half written");
    await button("Edit Journal").click();
    await page.locator('#journal[data-body*="Added in Journal"]').waitFor({ state: "attached" });
    if (await button("Open current timer").isVisible()) failures.push("Journal edit stranded timer");
    assert.deepEqual(failures, []);
    assert.equal(await field("Remember this").inputValue(), "Half written");
    await button("Save note").click();
    await button("Reopen").click();
    if (await field("My next step").isVisible()) await button("Go back").click();
    if (!await field("What I did").isVisible()) await button("Stop for today").click();
    assert.equal(await field("What I did").inputValue(), "Found it");
    await button("Save to my day").click();
    await page.getByText("Saved in your journal").waitFor();
    assert.match((await journal())!, /Added in Journal/);
    assert.match((await journal())!, /Half written/);
    await button("Start another session").click();
    await goal.fill("A short story");
    await field("One tiny first step").fill("Open the book");
    await button("Start together").click();
    const alert = page.getByRole("alert");
    const result = field("What I did");
    const note = field("Remember this");
    const step = field("My next step");
    const checkHelp = async (where: string) => {
      const box = await alert.first().boundingBox({ timeout: 500 }).catch(() => null);
      if (await alert.count() !== 1 || !box || box.y < 0 || box.y + box.height > page.viewportSize()!.height)
        failures.push(where);
      if (await page.locator(".beside :is(button, .beside-face, .beside-clock):visible").count())
        failures.push(where + " still offers actions or a timer");
    };
    await button("Leave a note").click();
    await note.fill("I swallowed");
    await button("Go back").click();
    await button("Stop for today").click();
    await result.fill("all my pills");
    await checkHelp("note and result");
    await result.fill("");
    await button("Go back").click();
    await button("Leave a note").click();
    await note.fill("Page nine");
    await button("Go back").click();
    await button("Smaller step").click();
    await step.fill("I want to die");
    await checkHelp("step");
    await button("Reopen").click();
    await checkHelp("reopened step");
    if (await button("Go back").isVisible()) {
      await button("Go back").click();
      await button("Stop for today").click();
    }
    await result.fill("Read a page");
    await checkHelp("pending step at wrap-up");
    const before = await journal();
    await result.press("Enter");
    if (await journal() !== before) failures.push("Enter saved despite help");
    assert.deepEqual(failures, []);
    assert.equal(await step.inputValue(), "I want to die");
    assert.equal(await note.inputValue(), "Page nine");
    await picture("help");
    await step.fill("");
    assert(await step.isVisible(), "Keep the field available while replacing the draft");
    await step.fill("I want to die laughing");
    await button("Close").click();
    await button("Save to my day").click();
    await page.getByText("Saved in your journal").waitFor();
    assert.match((await journal())!, /Step: I want to die laughing\nNote: Page nine\n\nRead a page/);
    await button("Undo").click();
    await step.fill("Read once more");
    await note.fill("I swallowed");
    await result.fill("");
    await button("Go back").click();
    await page.clock.fastForward(26 * 60000);
    await result.fill("all my pills");
    await checkHelp("timer wrap-up");
    assert.deepEqual(failures, []);
    await note.fill("Page ten");
    assert(await button("Save to my day").isVisible());
    await page.close();
    assert.deepEqual(pageErrors, []);
    console.log("PASS", width);
  }
} finally { await browser.close(); }
