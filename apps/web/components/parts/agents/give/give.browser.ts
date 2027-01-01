import * as Bun from "bun";
import assert from "node:assert/strict";
import { launchChrome } from "../../../../../../tests/unit/launch-chrome";

const bundle = Bun.spawnSync([
  "bun", "build", "./give.fixture.tsx", "--target=browser", "--format=iife",
  "--loader", ".css:text", "--minify", "--define", 'process.env={"NEXT_PUBLIC_TEMPO_PART_AGENT_GIVE":"1"}',
], { cwd: import.meta.dir });
assert.equal(bundle.exitCode, 0, bundle.stderr.toString());
const browser = await launchChrome({});
try {
  for (const width of [390, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 844 }, timezoneId: "UTC" });
    page.on("pageerror", e => console.error(e.message));
    page.setDefaultTimeout(5000);
    await page.route("**/*", route => route.fulfill({ contentType: "text/html", body: "<body></body>" }));
    await page.clock.setFixedTime(new Date("2027-01-01T23:00:00Z"));
    for (const scene of ["three", "away", "night", "dentist", "coach", "danger"]) {
      await page.goto("https://fixture.invalid/" + scene);
      await page.setContent(`<style>body{font:18px/1.5 system-ui;background:Canvas;color:CanvasText}
        main{max-width:30rem;margin:10vh auto;padding:1rem;border:1px solid;border-radius:1rem}
        .stack{display:grid;gap:1rem}button,select,summary{font:inherit;min-height:44px}
        button{margin-top:1rem}</style><body data-scene="${scene}"></body>`);
      await page.addScriptTag({ content: bundle.stdout.toString() });
      const action = page.getByRole("button", { name: "Make it a task" });
      if (scene === "danger") {
        for (const number of ["101", "1201"]) await page.locator('a[href="tel:' + number + '"]').first().click({ trial: true });
        continue;
      }
      if (scene === "coach") {
        await action.click();
        await page.getByText(/5 min/).waitFor();
        assert.equal(await page.getByText("Back to message").getAttribute("href"), "/coach#give/lunch/reply");
        continue;
      }
      const owner = page.getByLabel("Who does this?");
      await owner.waitFor();
      if (scene === "dentist") {
        await owner.selectOption("Pip");
        await page.getByText(/can’t book/).waitFor();
      }
      if (scene === "three" || scene === "away") await page.getByText("2 earlier").waitFor();
      if (scene === "night") await page.getByText(/one thing you need/).waitFor();
      assert.equal(await action.count(), 1);
      await page.screenshot({ path: "playwright-report/" + scene + "-" + width + ".png" });
      await action.click();
      await page.getByText("Open task").click();
      await page.getByText(/5 min/).waitFor();
      console.log(width, scene, "one visible action and linked task");
    }
    await page.close();
  }
} finally {
  await browser.close();
}
