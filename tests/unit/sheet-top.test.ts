import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { assertSurface } from "../../scripts/walk/surface";
import { launchChrome } from "./launch-chrome";

test("Event keeps the saving fieldset and clears Today at large text", async () => {
  const web = resolve("apps/web");
  const load = createRequire(web + "/package.json");
  const from = web + "/app/globals.css";
  const styles = await load("postcss")([load("@tailwindcss/postcss")({ base: web })])
    .process(await Bun.file(from).text(), { from });
  const built = Bun.spawnSync([
    process.execPath, "build", web + "/components/flow/review.fixture.tsx",
    "--target", "browser", "--minify", "--define", 'process.env={"NODE_ENV":"production"}',
    "--loader", ".css:text",
  ]);
  if (!built.success) throw Error(built.stderr.toString());
  const browser = await launchChrome({});
  try {
    for (const width of [390, 1280]) {
      const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : 900 }, hasTouch: true });
      await page.route("**/*", route => route.request().isNavigationRequest()
        ? route.fulfill({ contentType: "text/html", body: "<body></body>" }) : route.abort());
      await page.goto("http://127.0.0.1/");
      await page.addStyleTag({ content: styles.css });
      await page.addStyleTag({ path: "packages/ui/src/theme/tempo-flow-tokens.css" });
      const css = await Bun.file(web + "/components/flow/flow.css").text();
      await page.addStyleTag({ content: css.replaceAll(/@import .*;/g, "") });
      await page.addStyleTag({ content: "html { font-size: 125% }" });
      await page.addScriptTag({ content: built.stdout.toString() });
      await page.waitForFunction(() => window.reviewFixture);
      await page.evaluate(() => window.reviewFixture.open("/calendar"));
      const button = (name: string) => page.getByRole("button", { name, exact: true });
      await button("New").waitFor();
      for (const theme of ["light", "dark"]) {
        await page.locator(".tf").evaluate((el, theme) => el.setAttribute("data-zen-theme", theme), theme);
        const today = page.locator(".dock button").first();
        if (width === 390) expect(await today.isVisible()).toBe(true);
        await button("New").tap();
        await assertSurface(page, page.locator("[data-slot=popover-content]"));
        await button("Add event").tap();
        const save = button("Save");
        const dialog = page.getByRole("dialog", { name: "Event" });
        await assertSurface(page, dialog);
        const folder = process.env.TEMPO_SHEET_PICTURES;
        if (folder) await page.screenshot({ path: `${folder}/event-${width}-${theme}.png` });
        if (width === 390) {
          const session = await page.context().newCDPSession(page);
          const checkInset = async (bottom: number) => {
            await session.send("Emulation.setSafeAreaInsetsOverride", { insets: { bottom } });
            await assertSurface(page, dialog);
            await save.evaluate(el => el.scrollIntoView({ block: "end", behavior: "instant" }));
            const rect = (await save.boundingBox())!;
            const dock = (await page.locator(".dock").boundingBox())!;
            console.log({ width, theme, bottom, saveBottom: rect.y + rect.height, dockTop: dock.y });
            expect(rect.y + rect.height).toBeLessThan(dock.y);
            const point = (await today.boundingBox())!;
            await page.touchscreen.tap(point.x + point.width / 2, point.y + point.height / 2);
            expect(await dialog.isVisible()).toBe(true);
          };
          await checkInset(0);
          await checkInset(34);
          // A long sheet can align an interior action flush with the scroll
          // edge. Save itself has extra padding after it, so test both.
          await dialog.evaluate(el => {
            for (let i = 1; i <= 12; i++) {
              const action = document.createElement("button");
              action.textContent = "Choice " + i;
              el.append(action);
            }
          });
          expect(await dialog.evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true);
          await checkInset(0);
          await checkInset(34);
          await session.send("Emulation.setSafeAreaInsetsOverride", { insets: {} });
          await session.detach();
        }
        expect(await save.evaluate(el => !!el.closest(".content > fieldset"))).toBe(true);
        const fields = page.locator(".content > fieldset");
        await fields.evaluate(el => el.setAttribute("disabled", ""));
        expect(await save.isDisabled()).toBe(true);
        await fields.evaluate(el => el.removeAttribute("disabled"));
        await button("Close").tap();
        await page.getByRole("dialog").waitFor({ state: "hidden" });
      }
      await page.close();
    }
  } finally {
    await browser.close();
  }
}, 60000);
