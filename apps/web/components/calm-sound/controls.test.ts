import { build } from "bun";
import { expect, test } from "bun:test";
import { launchChrome } from "../../../../tests/unit/launch-chrome";

test("shared controls work by keyboard with reduced motion and a fresh owner", async () => {
  const bundle = await build({
    entrypoints: [`${import.meta.dir}/controls.fixture.tsx`],
    target: "browser",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  if (!bundle.success) throw new Error(bundle.logs.join("\n"));
  const browser = await launchChrome({});
  try {
    for (const width of [390, 1280]) {
      const page = await browser.newPage({
        viewport: { width, height: 840 },
        reducedMotion: "reduce",
      });
      page.setDefaultTimeout(3000);
      const requests: string[] = [];
      await page.route("**/*", (route) => {
        requests.push(route.request().url());
        return route.abort();
      });
      await page.addScriptTag({ content: await bundle.outputs[0].text(), type: "module" });
      const play = page.getByRole("button", { name: "Play" });
      await play.waitFor();
      const press = (key: string) => page.keyboard.press(key);
      const states = () => page.evaluate<string[]>("window.states()");
      const kind = page.getByRole("combobox", { name: "Sound" });
      const volume = page.getByRole("slider", { name: /Volume/ });
      const timer = page.getByRole("combobox", { name: "Stop after" });
      await press("Tab");
      expect(await kind.evaluate((el) => el.matches(":focus-visible"))).toBe(true);
      await press("Enter");
      await page.locator('[role="option"]:focus').waitFor();
      await press("End");
      await page.waitForFunction('document.activeElement?.textContent === "Rain"');
      await press("Enter");
      expect(await kind.getAttribute("data-value")).toBe("rain");
      await press("Tab");
      await press("ArrowRight");
      expect(await volume.getAttribute("aria-valuenow")).toBe("26");
      await press("Tab");
      await press("Enter");
      await page.locator('[role="option"]:focus').waitFor();
      await press("Home");
      await page.waitForFunction('document.activeElement?.textContent === "No timer"');
      await press("Enter");
      expect(await timer.getAttribute("data-value")).toBe("0");
      await page.locator('[role="combobox"]:focus').waitFor();
      await press("Tab");
      expect(await states()).toEqual([]);
      await press("Space");
      const stop = page.getByRole("button", { name: "Stop", exact: true });
      await stop.waitFor();
      await page.waitForFunction('window.states()[0] === "running"');
      await kind.focus();
      await press("Enter");
      await page.locator('[role="option"]:focus').waitFor();
      await press("ArrowUp");
      await page.waitForFunction('document.activeElement?.textContent === "Pink noise"');
      await press("Enter");
      expect(await kind.getAttribute("data-value")).toBe("pink");
      await page.evaluate("window.switchOwner()");
      await play.waitFor();
      expect(await states()).toEqual(["closed"]);
      expect(await volume.getAttribute("aria-valuenow")).toBe("25");
      expect(await timer.getAttribute("data-value")).toBe("25");
      expect(await kind.getAttribute("data-value")).toBe("brown");
      await play.press("Enter");
      await stop.press("Space");
      await play.waitFor();
      expect(await states()).toEqual(["closed", "closed"]);
      expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
      expect(requests).toEqual([]);
      await page.close();
    }
  } finally {
    await browser.close();
  }
}, 30000);
