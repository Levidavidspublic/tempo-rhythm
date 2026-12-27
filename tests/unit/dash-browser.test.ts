import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { launchChrome } from "./launch-chrome";

const web = join(import.meta.dir, "../../apps/web");
const read = (file: string) => readFileSync(join(web, file), "utf8");

test("touch and keyboard moves, reload and account changes", async () => {
  const built = Bun.spawnSync([
    process.execPath,
    "build",
    join(import.meta.dir, "dash-fixture.tsx"),
    "--target",
    "browser",
    "--minify",
    "--define",
    'process.env={"NODE_ENV":"production"}',
  ]);
  if (!built.success) throw Error(built.stderr.toString());
  const load = createRequire(join(web, "package.json"));
  const from = join(web, "app/globals.css");
  const styles = await load("postcss")([load("@tailwindcss/postcss")({ base: web })]).process(
    read("app/globals.css"),
    { from }
  );
  const css = [
    styles.css,
    read("../../packages/ui/src/theme/tempo-flow-tokens.css"),
    read("components/flow/flow.css").replaceAll(/@import .*;/g, ""),
  ].join("\n");
  const browser = await launchChrome({
    executablePath: Bun.which("chromium") ?? undefined,
    args: ["--no-sandbox"],
  });
  try {
    for (const width of [390, 1280])
      for (const theme of ["light", "dark"]) {
        const touch = width === 390;
        const page = await browser.newPage({ viewport: { width, height: 900 }, hasTouch: touch });
        page.setDefaultTimeout(5000);
        const errors: string[] = [];
        const layouts = new Map<string, unknown>();
        let owner = "River";
        let rejectWrite = false;
        let rejectRead = false;
        page.on("pageerror", (e) => errors.push(e.message));
        await page.route("**/*", (route) =>
          route.fulfill({
            contentType: "text/html",
            body: `<!doctype html><meta name="viewport" content="width=device-width"><style>${css}</style>
          <main class="tf" data-tempo-flow data-screen="dashboard" data-zen-theme="${theme}" style="display:block;height:auto;min-height:100vh">
          <div class="content"><h1>Dashboard</h1><fieldset></fieldset></div></main>`,
          })
        );
        await page.route("**/api/flow/jobs", (route) =>
          route.fulfill({ json: { runs: [{ status: "waiting", goal: "Plan a trip" }] } })
        );
        await page.route("**/api/flow/dash", (route) => {
          const { op, preset, orders, version } = route.request().postDataJSON();
          if (op === "read" && rejectRead) return route.fulfill({ status: 503, json: {} });
          if (op === "save") {
            if (rejectWrite) return route.fulfill({ status: 503, json: {} });
            layouts.set(owner, { preset, orders, version: version + 1 });
          }
          return route.fulfill({
            json: layouts.get(owner) ?? { preset: "calm", orders: {}, version: 0 },
          });
        });
        await page.goto("http://dashboard.test/");
        const mount = () => page.addScriptTag({ type: "module", content: built.stdout.toString() });
        await mount();
        const picker = page.getByRole("combobox");
        const headings = page.getByRole("heading", { level: 2 });
        const shot = async (stage: string) => {
          expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
          if (process.env.DASH_PICTURES)
            await page.screenshot({
              fullPage: true,
              path: join(process.env.DASH_PICTURES, `${stage}-${width}-${theme}.png`),
            });
        };
        await page.getByText("River draft", { exact: true }).first().waitFor();
        await shot("before");
        const layoutWidth = (await picker.boundingBox())?.width;
        await page.evaluate('window.show("River","approved",true)');
        await page.getByText("Started", { exact: true }).waitFor();
        expect(await page.locator("li").allTextContents()).toEqual([
          "Started",
          "Plan",
          "Read",
          "Walk",
        ]);
        await page.getByText("1 more task", { exact: true }).waitFor();
        await page.evaluate('window.show("River")');
        await page.getByText("River draft", { exact: true }).waitFor();
        for (const label of ["Many projects", "Habits and energy", "Directing agents", "Student"]) {
          if (touch) await picker.tap();
          else await picker.press("Enter");
          const option = page.getByRole("option", { name: label, exact: true });
          if (touch) await option.tap();
          else {
            await option.focus();
            await page.keyboard.press("Enter");
          }
          await page.getByRole("option").first().waitFor({ state: "hidden" });
          await page.getByText("Saved to your account.", { exact: true }).waitFor();
          expect(await picker.textContent()).toContain(label);
          expect(await picker.evaluate((el) => document.activeElement === el)).toBe(true);
          expect((await picker.boundingBox())?.width).toBe(layoutWidth);
          if (label === "Directing agents") await page.getByText("Plan a trip").waitFor();
        }
        await page.getByText("River question").waitFor();
        const second = await headings.nth(1).textContent();
        const up = page.getByRole("button", { name: /^Move .* up$/ }).first();
        if (touch) await up.tap();
        else await up.press("Enter");
        await page.getByRole("button", { name: "Move Planned today down" }).waitFor();
        await page.getByRole("button", { name: "Move Flashcards up" }).waitFor();
        expect(await headings.first().textContent()).toBe(second);
        if (!touch)
          expect(await page.evaluate(() => document.activeElement?.tagName)).toBe("BUTTON");
        await page.reload();
        await mount();
        await page.getByText("River question").waitFor();
        expect(await headings.first().textContent()).toBe(second);
        await shot("after");
        expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(
          "River question"
        );
        rejectRead = true;
        await page.reload();
        await mount();
        const retry = page.getByRole("button", { name: "Reload layout" });
        await retry.waitFor();
        expect(await page.getByRole("alert").innerText()).toContain(
          "We couldn’t open your dashboard."
        );
        expect(await page.locator("body").innerText()).not.toContain("last change");
        expect(await picker.count()).toBe(0);
        expect(await headings.count()).toBe(0);
        expect(await page.locator("body").innerText()).not.toContain("River");
        expect(await retry.evaluate((el) => el === document.activeElement)).toBe(true);
        rejectRead = false;
        await page.keyboard.press("Enter");
        await page.getByText("River question").waitFor();
        expect(await picker.textContent()).toContain("Student");
        expect(await headings.first().textContent()).toBe(second);
        expect(await picker.evaluate((el) => document.activeElement === el)).toBe(true);
        owner = "Brook";
        await page.evaluate('window.show("Brook")');
        await page.getByText("Brook draft", { exact: true }).first().waitFor();
        expect(await picker.textContent()).toContain("A calm day");
        expect(await page.locator("body").innerText()).not.toContain("River");
        await page.evaluate('window.show("River","revoked")');
        await picker.waitFor({ state: "hidden" });
        owner = "River";
        await page.evaluate('window.show("River")');
        await page.getByText("River question").waitFor();
        expect(await headings.first().textContent()).toBe(second);
        rejectWrite = true;
        await up.click();
        await page.getByText("Check the saved layout before trying again.").waitFor();
        expect(await headings.first().textContent()).toBe(second);
        expect(await page.evaluate(() => document.activeElement?.textContent)).toBe(
          "Reload layout"
        );
        rejectWrite = false;
        await page.getByRole("button", { name: "Reload layout" }).click();
        await page.getByText("River question").waitFor();
        await page.waitForFunction(
          () => document.activeElement?.getAttribute("role") === "combobox"
        );
        await page.route("**/api/flow/jobs", (route) => route.fulfill({ status: 503, json: {} }));
        await picker.click();
        await page.getByRole("option", { name: "Directing agents" }).click();
        await page.getByText("Open Jobs to try again.").first().waitFor();
        await page.route("**/api/flow/dash", (route) =>
          route.fulfill({ status: 403, body: "Forbidden" })
        );
        await up.click();
        await page.locator('[data-workspace-refusal="session"]').waitFor();
        await page.getByText("Sign in again", { exact: true }).waitFor();
        expect(errors).toEqual([]);
        await page.close();
      }
  } finally {
    await browser.close();
  }
}, 90000);
