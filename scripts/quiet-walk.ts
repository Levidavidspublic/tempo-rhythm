import { chromium, expect } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";
// Run with Bun after the Next dev server has compiled the Workspace styles.
const chunks = "apps/web/.next/dev/static/chunks/";
const css = readdirSync(chunks)
  .filter((name) => name.endsWith(".single.css"))
  .map((name) => readFileSync(chunks + name, "utf8"))
  .join("\n");
if (!css.includes("data-tempo-flow"))
  throw Error("Compile Workspace CSS first");
const result = Bun.spawnSync([
  process.execPath,
  "build",
  "apps/web/components/flow/review.fixture.tsx",
  "--target",
  "browser",
  "--define",
  'process.env={"NODE_ENV":"production"}',
  "--loader",
  ".css:text",
]);
if (!result.success) throw Error(result.stderr.toString());
const browser = await chromium.launch();
const shownDates: (string | null)[] = [];
try {
  for (const width of [390, 1280]) {
    const page = await browser.newPage({
      viewport: { width, height: 900 },
      timezoneId: "America/New_York",
      colorScheme: width === 390 ? "dark" : "light",
      reducedMotion: "reduce",
    });
    page.setDefaultTimeout(12000);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const button = (name: string) =>
      page
        .getByRole("button", { name, exact: true })
        .filter({ visible: true })
        .first();
    const input = (name: string) =>
      page.getByLabel(name, { exact: true }).first();
    const photo = async (name: string) => {
      await page.waitForTimeout(300);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page.screenshot({
        path: "../reports/i-rest/" + width + "-" + name + ".png",
      });
    };
    try {
      await page.clock.setFixedTime(new Date("2026-03-06T21:15Z"));
      await page.route("http://localhost/", (r) =>
        r.fulfill({
          contentType: "text/html",
          body: "<!doctype html><html><body></body></html>",
        }),
      );
      await page.goto("http://localhost/");
      await page.addStyleTag({
        content:
          css +
          readFileSync("apps/web/components/flow/areas/quiet.css", "utf8"),
      });
      // Seed the fixture’s planned tasks on Monday.
      await page.clock.setFixedTime(new Date("2026-03-09T15:00Z"));
      await page.addScriptTag({ content: result.stdout.toString() });
      await page.waitForFunction(() => window.reviewFixture);
      await page.clock.setFixedTime(new Date("2026-03-06T15:00Z"));
      await page.evaluate(() => window.reviewFixture.open("/habits"));
      await input("Habit").fill("Water");
      await button("Add habit").click();
      await button("Water Did it").click();
      await expect(button("Water Undo")).toBeVisible();
      await page.clock.setFixedTime(new Date("2026-03-06T21:15Z"));
      await page.evaluate(() => window.reviewFixture.open("/today"));
      await button("Quiet times").click();
      await button("Add quiet time").click();
      await input("Name").fill("Family time");
      await button("Close").press("Enter");
      await button("Add quiet time").click();
      await expect(input("Name")).toHaveValue("Family time");
      await input("Start day").fill("2026-03-06");
      await input("End day").fill("2026-03-07");
      await page.getByText("Sunset and prayer times", { exact: true }).click();
      await input("Place").fill("New York");
      await button("Show hours").click();
      await button("End at Sunset").click();
      await page.getByText("Sunset and prayer times", { exact: true }).click();
      await input("End hour").fill("17:30");
      await page.getByRole("checkbox", { name: "Each week" }).press("Space");
      await input("Stop work before it begins (optional)").fill("15:30");
      const sizes = await page
        .getByRole("dialog")
        .locator(
          "form input, form button, form label, form legend, form summary",
        )
        .evaluateAll((els) =>
          els
            .filter((e) => e.getClientRects().length)
            .map((e) => [e.tagName, parseFloat(getComputedStyle(e).fontSize)]),
        );

      expect(sizes.every(([, size]) => Number(size) >= 17)).toBe(true);
      await page.getByRole("dialog").evaluate((node) => (node.scrollTop = 0));
      await photo("editor");
      await button("Save quiet time").click();
      await expect(button("Edit")).toBeVisible();
      await input("My day ends at").fill("08:00");
      await button("Save day end").click();
      await button("Close").click();
      await page.context().setOffline(true);
      await page.context().setOffline(false);
      const band = page
        .getByText("Quiet until Saturday 17:30", { exact: true })
        .first();
      await band.scrollIntoViewIfNeeded();
      await expect(page.getByText(/Habits rest during quiet time\. Your progress stays as it is\./)).toBeVisible();
      await photo("today");
      await page.evaluate(() => window.reviewFixture.open("/calendar"));
      await expect(band).toBeVisible();
      await photo("calendar");
      await button("New").click();
      await button("Add event").click();
      for (const [name, value] of Object.entries({
        title: "Walk",
        start: "2026-03-06",
        startTime: "16:30",
        end: "2026-03-06",
        endTime: "17:00",
      }))
        await page
          .locator('[name="' + name + '"]')
          .first()
          .fill(value);
      let warnings = 0;
      page.on("dialog", async (d) => {
        expect(d.message()).toContain("Save anyway?");
        if (++warnings === 1) await d.dismiss();
        else await d.accept();
      });
      await button("Save").click();
      await expect(
        page.getByText("Your event is still here.").first(),
      ).toBeVisible();
      await expect(page.locator('[name="title"]').first()).toHaveValue("Walk");
      await button("Save").click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      expect(warnings).toBe(2);
      await page.clock.setFixedTime(new Date("2026-03-07T22:35Z"));
      await page.evaluate(() => window.reviewFixture.open("/today"));
      await page.getByText("While it was quiet").click();
      await expect(
        page.locator("details[open]").getByText("Walk", { exact: true }),
      ).toBeVisible();
      await page
        .getByText("While it was quiet")
        .evaluate((el) => el.scrollIntoView({ block: "center" }));
      await photo("return");
      await button("Quiet times").click();
      await button("Add quiet time").click();
      await input("Name").fill("Daylight");
      await page.getByText("Sunset and prayer times", { exact: true }).click();
      await input("Place").fill("New York");
      await button("Show hours").click();
      await button("30 days from dawn to sunset").scrollIntoViewIfNeeded();
      await photo("hours");
      await button("30 days from dawn to sunset").click();
      await page.getByRole("checkbox", { name: "All", exact: true }).click();
      await page
        .getByRole("checkbox", { name: "Suggestions", exact: true })
        .click();
      await button("Save quiet time").click();
      await expect(page.getByText("Daylight", { exact: true })).toHaveCount(30);
      const entries = await page
        .getByRole("dialog")
        .locator("section")
        .allTextContents();
      expect(entries[1].slice(19, 24)).not.toBe(entries[30].slice(19, 24));
      await button("Close").click();
      await page.clock.setFixedTime(new Date("2026-03-08T15:00Z"));
      // The workspace refreshes its calendar day every 15 seconds.
      await page.waitForTimeout(15100);
      await page.evaluate(() => window.reviewFixture.open("/habits"));
      await page.getByRole("tab", { name: "Progress" }).click();
      const history = await page.locator(".habit-progress p").first().innerText();
      await page.clock.setFixedTime(new Date("2026-03-13T14:00Z"));
      await page.evaluate(() => window.reviewFixture.open("/today"));
      await expect(button("Quiet times")).toBeVisible();
      const available = await button("Water Did it").isVisible();
      await page.clock.setFixedTime(new Date("2026-03-09T15:00Z"));
      await page.waitForTimeout(15100);
      await button("Water Did it").click();
      await expect(button("Water Undo")).toBeVisible();
      await expect(page.locator(".today-three")).toContainText("One");
      await page.clock.setFixedTime(new Date("2026-03-10T11:59Z"));
      await page.waitForTimeout(15100);
      await page.evaluate(() => window.reviewFixture.open("/calendar"));
      await expect(button("New")).toBeVisible();
      const heading = await page.locator("h2").allInnerTexts();
      await page.evaluate(() => window.reviewFixture.open("/today"));
      await expect(button("Quiet times")).toBeVisible();
      const date = await page.locator("time.display").getAttribute("datetime");
      console.log({ history, available, heading, date });
      expect(history).toMatch(/^1 of/);
      expect(available).toBe(true);
      expect(heading.join(" ")).toContain("9 Mar");
      const tasks = await page.locator(".today-three").innerText();
      await input("Quick add").fill("Keep this draft");
      await page.evaluate(() => window.reviewFixture.open("/habits"));
      await expect(page.getByRole("tab", { name: "Progress" })).toBeVisible();
      const mondayTick = await button("Water Undo").isVisible();
      console.log({ tasks, mondayTick });
      expect(mondayTick).toBe(true);
      expect(tasks).toContain("One");
      shownDates.push(date);
      await page.evaluate(() => window.reviewFixture.open("/plan"));
      await expect(input("Date")).toHaveValue("2026-03-09");
      await page.clock.setFixedTime(new Date("2026-03-10T12:00Z"));
      await page.evaluate(() => window.reviewFixture.open("/notifications"));
      await expect(button("Quiet times")).toBeVisible();
      await page.evaluate(() => window.reviewFixture.open("/plan"));
      await expect(input("Date")).toHaveValue("2026-03-10");
      await page.evaluate(() => window.reviewFixture.open("/today"));
      await expect(page.locator("time.display")).toHaveAttribute("datetime", "2026-03-10");
      await expect(input("Quick add")).toHaveValue("Keep this draft");
      await expect(button("Water Did it")).toBeVisible();
      expect(errors).toEqual([]);
      console.log(width, "Today at 07:59", date);
    } catch (e) {
      console.error(
        errors,
        (await page.locator("body").innerText()).slice(-900),
      );
      throw e;
    } finally {
      await page.close();
    }
  }
  expect(shownDates).toEqual(["2026-03-09", "2026-03-09"]);
} finally {
  await browser.close();
}
