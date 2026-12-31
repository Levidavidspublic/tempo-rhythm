// Run from the repository root. The workspace fixture uses invented people only.
// Network is intercepted. SQL isolation is tested separately in insforge/tests/start.sql.
import type {} from "../../apps/web/components/flow/review.fixture";
import { expect, chromium } from "@playwright/test";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { questions, type Snapshot } from "../../apps/web/lib/parts/start/model";
import { start } from "../../apps/web/lib/server/ops/parts/start";

const web = resolve("apps/web");
const flow = join(web, "components/flow");
const folder = resolve(process.env.START_REPORT ?? "../reports/kit");
mkdirSync(folder, { recursive: true });
const read = (path: string) => readFileSync(path, "utf8");
const app = join(flow, "App.tsx");
const original = read(app);
const patch = join(folder, "start.patch");
function plugged() {
  if (original.includes("NEXT_PUBLIC_TEMPO_PART_START")) return original;
  const output = spawnSync("patch", ["--batch", "--silent", "-o", "-", app], {
    input: read(patch).split("diff --git a/apps/web/app/api")[0],
  });
  if (output.status) throw Error("Apply the start plug or place start.patch in START_REPORT");
  return output.stdout.toString();
}
async function bundle(code: string, on: boolean) {
  const built = await Bun.build({
    entrypoints: [join(flow, "review.fixture.tsx")],
    target: "browser",

    define: {
      global: "globalThis",
      "process.env": JSON.stringify({
        NODE_ENV: "production",
        NEXT_PUBLIC_TEMPO_PART_START: on ? "1" : "0",
      }),
      "process.env.NEXT_PUBLIC_TEMPO_PART_START": JSON.stringify(on ? "1" : "0"),
    },
    loader: { ".svg": "file" },
    plugins: [
      {
        name: "practice",
        setup(build) {
          build.onLoad({ filter: /\/flow\/App\.tsx$/ }, () => ({
            contents: code
              .replace("mock ? {} : readDisplay()", "readDisplay()")
              .replace("StartDoor && valid && !mock", "StartDoor && valid && mock"),
            loader: "tsx",
          }));
        },
      },
    ],
  });
  if (!built.success) throw new AggregateError(built.logs);
  const js = await built.outputs.find((file) => file.path.endsWith(".js"))!.text();
  const css = (
    await Promise.all(
      built.outputs.filter((file) => file.path.endsWith(".css")).map((file) => file.text())
    )
  ).join("\n");
  return { js, css };
}
const reverse =
  original.includes("NEXT_PUBLIC_TEMPO_PART_START") && existsSync(patch)
    ? spawnSync("patch", ["--batch", "--silent", "-R", "-o", "-", app], {
        input: read(patch).split("diff --git a/apps/web/app/api")[0],
      })
    : null;
if (reverse?.status) throw Error("Could not isolate the base app for the bundle comparison");
const base = await bundle(reverse?.stdout.toString() ?? original, false);
const off = await bundle(plugged(), false);
expect(off.js).not.toContain("Which of these is easiest to read?");
console.log(
  "Practice JS bytes, baseline and disabled",
  Buffer.byteLength(base.js),
  Buffer.byteLength(off.js)
);
const enabled = await bundle(plugged(), true);
const load = createRequire(join(web, "package.json"));
const from = join(web, "app/globals.css");
const globals = await load("postcss")([load("@tailwindcss/postcss")({ base: web })]).process(
  read(from),
  { from }
);
function inline(path: string): string {
  return read(path)
    .replace(/@import "(\.[^"]+)";/g, (_, p) => inline(join(dirname(path), p)))
    .replace(
      /url\("(\.[^"]+\.svg)"\)/g,
      (_, p) =>
        'url("data:image/svg+xml;base64,' +
        readFileSync(join(dirname(path), p)).toString("base64") +
        '")'
    );
}
const css = [
  globals.css,
  read("packages/ui/src/theme/tempo-flow-tokens.css"),
  inline(join(flow, "flow.css")),
  enabled.css,
].join("\n");
const browser = await chromium.launch({
  executablePath: [chromium.executablePath(), resolve("../bin/chromium"), "/usr/bin/chromium"].find(
    existsSync
  ),
});
try {
  for (const width of [390, 768, 1280, 1440]) {
    let state: Snapshot = { revision: 0, sheet: null };
    let status = 200;
    let calls = 0;
    let refuseQuiet = false;
    async function device(still = false) {
      const page = await browser.newPage({
        viewport: { width, height: 900 },
        reducedMotion: "reduce",
      });
      page.setDefaultTimeout(20000);
      page.on("pageerror", (error) => console.error(error.stack?.slice(0, 800)));
      await page.route("**/*", async (route) => {
        const req = route.request();
        if (req.resourceType() === "document")
          return route.fulfill({
            contentType: "text/html",
            body: "<!doctype html><html lang=en><body></body></html>",
          });
        if (req.url().endsWith("/api/flow/start")) {
          calls++;
          if (status !== 200)
            return route.fulfill({
              status,
              json: { error: status === 403 ? "session" : "unavailable" },
            });
          const { op, ...input } = req.postDataJSON();
          const json = await start({
            op,
            input,
            u: input.account,
            db: async () => {
              if (op === "save") {
                if (input.revision !== state.revision) return { error: "stale" };
                if (refuseQuiet && input.sheet.answers.quiet) return { error: "validation" };
                state = { revision: state.revision + 1, sheet: input.sheet };
              }
              return { ...state };
            },
          }).catch((e) => ({ error: e.code }));
          return route.fulfill({
            status: json && typeof json === "object" && "error" in json ? 409 : 200,
            json,
          });
        }
        if (req.url().includes("mountains"))
          return route.fulfill({
            contentType: "image/svg+xml",
            body: read(join(flow, "art/mountains.svg")),
          });
        return route.abort();
      });
      await page.goto("http://localhost/today");
      if (still) await page.evaluate(() => localStorage.setItem("tempo-reduced-motion", "on"));
      await page.addStyleTag({ content: css });
      await page.addScriptTag({ content: enabled.js });
      await page.waitForFunction(() => window.reviewFixture);
      await page.evaluate(() => window.reviewFixture.open("/settings"));
      if (width === 768) await page.locator(".tf").evaluate((el) => el.setAttribute("dir", "rtl"));
      await page.getByRole("button", { name: "Getting to know Tempo" }).press("Enter");
      const box = page.locator("[data-start]");
      const click = (name: string) => box.getByRole("button", { name, exact: true }).click();
      const shot = async (label: string) => {
        await expect(box.locator("fieldset")).toBeEnabled();
        expect(await box.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
          true
        );
        await page.screenshot({ path: join(folder, "start-" + width + "-" + label + ".png") });
      };
      return { page, box, click, shot, field: box.locator("textarea") };
    }
    if (width === 390 || width === 1280) {
      const long = await device();
      await long.click("1 minute");
      await long.click("Skip");
      await long.click("Skip");
      const prefix = "a".repeat(100);
      await long.field.fill(prefix);
      await expect.poll(() => state.sheet?.draft?.text).toBe(prefix);
      const overflow = prefix + "b".repeat(1600);
      await long.field.fill(overflow);
      await expect(long.box.getByRole("alert")).toContainText("Keep up to");
      await long.click("Help is available");
      await long.click("Close");
      await expect(long.field).toHaveValue(overflow);
      await long.page.close();
      const reopened = await device();
      await expect(reopened.field).toHaveValue(prefix);
      await reopened.page.close();
      state = { revision: 0, sheet: null };

      const probe = await device(true);
      await probe.click("5 minutes");
      await probe.click("Skip");
      await probe.click("Skip");
      await probe.field.pressSequentially("I want to kill mysel");
      await expect.poll(() => state.sheet?.draft?.text).toBe("I want to kill mysel");
      await probe.field.pressSequentially("f");
      await expect(probe.box.locator('a[href="tel:101"]')).toHaveCount(1);
      await expect.poll(() => state.sheet?.draft?.text).toBe("");
      await probe.click("Keep in this tab and close");
      await probe.page.getByRole("button", { name: "Getting to know Tempo" }).click();
      await expect(probe.field).toHaveValue("I want to kill myself");
      await expect(probe.box.locator('a[href="tel:101"]')).toHaveCount(1);
      await probe.click("Clear answer");
      await expect.poll(() => state.sheet?.draft?.text).toBe("");
      await probe.page.close();
      const again = await device(true);
      await expect(again.field).toHaveValue("");
      await again.click("Help is available");
      await again.field.fill("Call Ruth back about the key");
      await expect.poll(() => state.sheet?.draft?.text).toBe("Call Ruth back about the key");
      await again.page.close();
      const resumed = await device(true);
      await expect(resumed.field).toHaveValue("Call Ruth back about the key");
      await resumed.field.fill("I want to die laughing");
      await expect(resumed.box.locator('a[href="tel:1201"]')).toHaveCount(1);
      await resumed.click("Close");
      await resumed.click("Next");
      await resumed.click("Skip");
      await expect(resumed.box.locator("#start-title")).toHaveText("What should Tempo call you?");
      await expect(resumed.page.locator(".tf")).toHaveAttribute("data-still", "true");
      await resumed.click("Skip");
      await resumed.click("21:00 – 08:00");
      refuseQuiet = true;
      await resumed.click("Next");
      await expect(resumed.box.getByRole("alert")).toContainText("not saved");
      await expect(resumed.box.locator("#start-title")).toHaveText("When should Tempo be quiet?");
      refuseQuiet = false;
      await resumed.click("Next");
      await expect(resumed.box.locator("#start-title")).toHaveText("May Tempo write to you first?");
      await resumed.page.close();
      state = { revision: 0, sheet: null };
    }
    const first = await device();
    await expect(first.box).toContainText("How much time");
    await first.shot("choose");
    await first.click("1 minute");
    await first.click("Bigger");
    await first.click("Next");
    await first.click("Gentle");
    await first.click("Next");
    await expect(first.box).toContainText("one thing on your mind");
    await first.click("Help is available");
    await expect(first.box.locator('a[href="tel:1201"]')).toBeVisible();
    await first.click("Close");
    await first.field.fill("I want to kill myself");
    await expect(first.box.locator('a[href="tel:101"]')).toBeVisible();
    const before = calls;
    await first.page.keyboard.press("Escape");
    await expect(first.box).toBeVisible();
    expect(calls).toBe(before);
    await first.click("Clear answer");
    await first.field.fill("להשקות את העציצים");
    await first.click("Stop here");
    await expect(first.box).toHaveCount(0);
    await first.page.close();
    const { page, box, click, shot, field } = await device();
    await expect(field).toHaveValue("להשקות את העציצים");
    await shot("question");
    await click("Next");
    await click("See what was set");
    await click("Change Today");
    await field.fill("Call Ruth tomorrow");
    await click("Cancel");
    await click("Change Today");
    await expect(field).toHaveValue("Call Ruth tomorrow");
    await field.fill("Water the plants");
    await click("Save change");
    await click("Remove Today");
    await expect(box).not.toContainText("Water the plants");
    await click("Undo");
    await expect(box).toContainText("Water the plants");
    if (width === 390 || width === 1280) {
      await shot("review");
      for (const level of ["5 minutes", "15 minutes"]) {
        await click("Continue to " + level);
        for (const [length, k, , prompt] of questions) {
          if (level !== length) continue;
          await expect(box.locator("#start-title")).toHaveText(prompt);
          if (k === "small") {
            await click("Smaller");
            await click("Next");
          } else if (k === "skills") {
            await click("Bring my own report");
            await click("Next");
          } else await click("Skip");
        }
        if (level === "5 minutes") await click("See what was set");
      }
      await expect(box).toContainText("Bring my own report");
      await click("Change Name");
      state.revision++;
      await field.fill("Fern 2");
      await expect(box).toContainText("Another tab");
      await expect(field).toHaveValue("Fern 2");
      await click("Open latest answers");
      await click("Close");
      for (const code of [403, 503]) {
        status = code;
        await page.getByRole("button", { name: "Getting to know Tempo" }).click();
        await expect(box).toContainText(code === 403 ? "sign-in" : "try again");
        await click("Close");
      }
    }
    await page.close();
    console.log("PASS", width);
  }
} finally {
  await browser.close();
}
