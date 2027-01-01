import { spawn, type Subprocess, which } from "bun";
import { afterAll, beforeAll, test } from "bun:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { type Browser, chromium } from "@playwright/test";
import { launchChrome } from "../../../../tests/unit/launch-chrome";

let browser: Browser;
let server: Subprocess;
let url: string;
beforeAll(async () => {
  const executablePath = existsSync(chromium.executablePath())
    ? chromium.executablePath()
    : which("chromium") ?? which("google-chrome") ?? which("google-chrome-stable") ?? undefined;
  browser = await launchChrome({ executablePath });
  // Build in a fresh Bun process so earlier browser bundles cannot affect this one.
  const child = spawn([process.execPath, import.meta.dir + "/InkStudyServer.ts", "--serve"], {
    env: { ...process.env, TEMPO_WALK_WEB_PORT: "0" },
    stdout: "pipe",
    stderr: "inherit",
  });
  server = child;
  const reader = child.stdout.getReader();
  let line = "";
  while (!line.includes("\n")) {
    const { done, value } = await reader.read();
    if (done) throw new Error("InkStudy server exited before announcing its URL");
    line += new TextDecoder().decode(value);
  }
  url = new URL(line.split(" ")[0]).href;
}, 30000);
afterAll(async () => {
  server?.kill();
  await server?.exited;
  await browser?.close();
});

test("paper, mountains and both typefaces load from the study server", async () => {
  const page = await browser.newPage();
  try {
    const responses = new Map<string, number>();
    page.on("response", (response) =>
      responses.set(new URL(response.url()).pathname, response.status())
    );
    await page.goto(url);
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    for (const asset of [
      "/components/flow/art/paper.svg",
      "/components/flow/art/mountains.svg",
      "/fonts/source-sans-3/SourceSans3-latin.woff2",
      "/fonts/frank-ruhl-libre/FrankRuhlLibre-latin.woff2",
    ])
      assert.equal(responses.get(asset), 200, asset);
  } finally {
    await page.close();
  }
}, 15000);

test("each rapid greeting updates the live reply, then both friends rest", async () => {
  const page = await browser.newPage({ hasTouch: true });
  try {
    await page.goto(`${url}?still`);
    for (const kind of ["wren", "snail"]) {
      const button = page.getByRole("button", { name: `Greet the ${kind}` });
      const reply = page.getByRole("status").filter({ hasText: kind });
      for (let press = 0; press < 4; press++) {
        const previous = await reply.evaluateHandle((el) => el.firstChild);
        await button.tap();
        assert.equal(await reply.textContent(), `The ${kind} says hello.`);
        assert(await reply.evaluate((el, node) => el.firstChild !== node, previous));
        await previous.dispose();
      }
    }
    await page.waitForFunction(
      () =>
        document.querySelectorAll("output").length === 2 &&
        Array.from(document.querySelectorAll("output")).every((el) =>
          el.textContent?.includes("resting")
        ),
      undefined,
      { timeout: 4000 }
    );
  } finally {
    await page.close();
  }
}, 15000);

for (const width of [390, 1280]) {
  test(`touch, keyboard, stillness and render cost at ${width} in both themes`, async () => {
    const page = await browser.newPage({ viewport: { width, height: 844 }, hasTouch: true });
    page.setDefaultTimeout(4000);
    try {
      for (const theme of ["day", "night"]) {
        for (const stage of ["before", "after"]) {
          await page.goto(`${url}?${theme}${stage === "before" ? "&baseline" : ""}`);
          await page.getByRole("button").first().waitFor();
          await page.evaluate(async () => {
            await document.fonts.ready;
          });
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
          if (process.env.INK_PICTURES) {
            await page.screenshot({
              path: `${process.env.INK_PICTURES}/${stage}-${width}-${theme}.png`,
            });
          }
        }
        if (width === 1280) {
          const tops = await page
            .getByRole("button")
            .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().top));
          assert.equal(tops[0], tops[1]);
        }
        const timing = await page.evaluate(() => window.measureInk());
        process.stdout.write(`${width} ${theme} ${JSON.stringify(timing)}\n`);
        assert(timing.delta <= 100);
        for (const [kind, key] of [
          ["wren", "Enter"],
          ["snail", "Space"],
        ]) {
          const button = page.getByRole("button", { name: `Greet the ${kind}` });
          const moving = () =>
            button.evaluate((el) =>
              el
                .querySelector("svg")!
                .getAnimations({ subtree: true })
                .map((a) => a.effect?.getTiming().iterations)
            );
          assert.deepEqual(await moving(), []);
          await button.tap();
          assert.deepEqual(await moving(), [1]);
          await page.waitForFunction(
            () =>
              document.querySelectorAll("svg g").length &&
              !document.querySelector("main")?.getAnimations({ subtree: true }).length
          );
          await button.focus();
          await page.keyboard.press("Shift+Tab");
          await page.keyboard.press("Tab");
          assert(await button.evaluate((el) => el.matches(":focus-visible")));
          await page.keyboard.down(key);
          if (key === "Space") await page.keyboard.up(key);
          assert.deepEqual(await moving(), [1]);
          const reply = page.getByRole("status").filter({ hasText: kind });
          assert.equal(await reply.textContent(), `The ${kind} says hello.`);
          await page.emulateMedia({ reducedMotion: "reduce" });
          if (key === "Enter") {
            await page
              .getByRole("status")
              .filter({ hasText: /hello/i })
              .waitFor({ state: "hidden" });
            await page.keyboard.down(key);
            await page.keyboard.up(key);
            assert.equal(await page.getByRole("status").filter({ hasText: /hello/i }).count(), 0);
          }
          await button.tap();
          assert.deepEqual(await moving(), []);
          await page.emulateMedia({ reducedMotion: "no-preference" });
        }
        await page.goto(`${url}?${theme}&still`);
        for (const button of await page.getByRole("button").all()) await button.press("Space");
        assert.equal(await page.evaluate(() => document.getAnimations().length), 0);
        assert.equal(await page.getByRole("status").filter({ hasText: /hello/i }).count(), 2);
      }
    } finally {
      await page.close();
    }
  }, 30000);
}
