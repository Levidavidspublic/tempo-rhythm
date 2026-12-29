// Standalone in-memory walk. No account, server, provider or private fixture.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";

const out = resolve("../reports/kit");
mkdirSync(out, { recursive: true });
const entry = resolve("apps/web/components/parts/screen/Screen.tsx");
const build = await Bun.build({
  entrypoints: [entry],
  target: "browser",
  format: "iife",
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  plugins: [
    {
      name: "mount",
      setup(builder) {
        builder.onLoad({ filter: /\/parts\/screen\/Screen\.tsx$/ }, () => ({
          contents:
            readFileSync(entry, "utf8") +
            '\nimport { createRoot } from "react-dom/client"; createRoot(document.body).render(<Screen />);',
          loader: "tsx",
        }));
      },
    },
  ],
});
if (!build.success) throw new AggregateError(build.logs);
// Run with xvfb-run -a bun scripts/walk/part-screen.ts --real-tab on Linux.
// Only the picker is automated. Let Chrome manage the actual tab visibility.
if (process.argv.includes("--real-tab")) {
  const chrome = await chromium.launch({
    headless: false,
    args: ["--auto-select-tab-capture-source-by-title=GardenFixture"],
  });
  try {
    const context = await chrome.newContext();
    await context.route("**/*", (route) =>
      route.fulfill({ contentType: "text/html", body: "<title>GardenFixture</title>Garden" })
    );
    const garden = await context.newPage();
    await garden.goto("http://localhost/garden");
    const page = await context.newPage();
    await page.goto("http://localhost/tempo");
    await page.evaluate(() => { document.title = "Tempo"; });
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setFocusEmulationEnabled", { enabled: false });
    for (const output of build.outputs) {
      if (output.path.endsWith(".js")) await page.addScriptTag({ content: await output.text() });
    }
    page.setDefaultTimeout(10000);
    await page.getByText("Share a window").click();
    await page.waitForFunction(() => document.querySelector("video")!.videoWidth > 0);
    const track = () => page.evaluate(() => {
      const stream = document.querySelector("video")!.srcObject as MediaStream | null;
      return stream?.getVideoTracks()[0].getSettings().displaySurface;
    });
    assert.equal(await track(), "browser");
    assert.equal(await page.evaluate(() => document.hidden), false);
    await page.getByText("Stop sharing").waitFor();
    await page.getByText("Take in 5 seconds").click();
    await garden.bringToFront();
    await page.waitForFunction(() => document.hidden, undefined, { polling: 100 });
    await page.waitForTimeout(5500);
    assert.equal(await track(), "browser");
    assert.equal(await page.locator("canvas").count(), 0);
    await page.bringToFront();
    await page.locator("canvas").waitFor();
    assert.equal(await track(), undefined);
    console.log("Real Chrome tab, hidden delay and return passed");
  } finally {
    await chrome.close();
  }
}
const globals = readFileSync("apps/web/app/globals.css", "utf8");
const tokens = globals.slice(
  globals.indexOf("--tp-ground:"),
  globals.indexOf("--tp-done:", globals.indexOf("--tp-ground:"))
);
const browser = await chromium.launch();
try {
  for (const width of [390, 768, 1280, 1440]) {
    const page = await browser.newPage({
      viewport: { width, height: 900 },
      reducedMotion: "reduce",
    });
    page.setDefaultTimeout(5000);
    page.on("pageerror", (e) => console.error(e.message));
    const requests: string[] = [];
    await page.route("**/*", (route) => {
      requests.push(route.request().method());
      return route.abort();
    });
    await page.setContent('<body style="margin:0"></body>');
    await page.addStyleTag({ content: ":root{" + tokens + "}" });
    for (const output of build.outputs) {
      if (output.path.endsWith(".css")) {
        const css = await output.text();
        const art = readFileSync("apps/web/components/flow/art/mountains.svg").toString("base64");
        await page.addStyleTag({
          content: css.replace(
            /background-image:\s*url\(.*?\);/g,
            'background-image: url("data:image/svg+xml;base64,' + art + '");'
          ),
        });
      }
    }
    const png = await page.evaluate((width) => {
      if (width === 768) document.documentElement.dir = "rtl";
      const sheet = document.createElement("canvas");
      sheet.width = 800;
      sheet.height = 420;
      const ctx = sheet.getContext("2d")!;
      ctx.fillStyle = "aliceblue";
      ctx.fillRect(0, 0, 800, 420);
      ctx.fillStyle = "midnightblue";
      ctx.font = "36px sans-serif";
      ctx.fillText("Join the garden club", 50, 70);
      ctx.fillText("Name    Robin", 50, 160);
      ctx.fillRect(500, 270, 200, 90);
      ctx.fillStyle = "white";
      ctx.fillText("Next", 562, 328);
      Object.defineProperty(navigator, "mediaDevices", {
        value:
          width === 390
            ? {}
            : {
                getDisplayMedia: () => {
                  const stream = sheet.captureStream();
                  setTimeout(() => ctx.drawImage(sheet, 0, 0), 100);
                  Object.assign(window, { shared: stream });
                  return Promise.resolve(stream);
                },
              },
      });
      return sheet.toDataURL().split(",")[1];
    }, width);
    for (const output of build.outputs) {
      if (output.path.endsWith(".js")) await page.addScriptTag({ content: await output.text() });
    }
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const upload = () =>
      page
        .locator("input")
        .setInputFiles({
          name: "garden.png",
          mimeType: "image/png",
          buffer: Buffer.from(png, "base64"),
        });
    const shot = async (label: string) => {
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.screenshot({
        path: out + "/screen-" + width + "-" + label + ".png",
        fullPage: true,
      });
    };
    await button("Choose a photo or screenshot").waitFor();
    if (width !== 390) await button("Share a window").waitFor();
    await shot("start");
    if (width !== 390) {
      const ended = () =>
        page.evaluate(
          () =>
            (window as Window & { shared?: MediaStream }).shared!.getTracks()[0].readyState ===
            "ended"
        );
      await button("Share a window").click();
      await button("Stop sharing").click();
      assert(await ended());
      await button("Share a window").click();
      if (width === 1280) await shot("sharing");
      await button("Take in 5 seconds").click();
      await page.evaluate(() => {
        Object.defineProperty(document, "hidden", { configurable: true, value: true });
        document.dispatchEvent(new Event("visibilitychange"));
      });
      assert.equal(await ended(), false, "switching tabs must preserve the delayed share");
      await page.evaluate(() => {
        Reflect.deleteProperty(document, "hidden");
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await page.locator("canvas").waitFor({ timeout: 10000 });
      assert(await ended());
      await button("Clear picture").click();
      await button("Share a window").click();
      await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
      assert(await ended());
      await button("Share a window").click();
      if (width === 1440) {
        await button("Take in 5 seconds").click();
        await page.locator("canvas").waitFor({ timeout: 10000 });
      } else await button("Take one picture").click();
      assert(await ended());
    } else await upload();
    const canvas = page.locator("canvas");
    await canvas.waitFor();
    const pixels = () => canvas.evaluate((c: HTMLCanvasElement) => c.toDataURL());
    const before = await pixels();
    await page.getByRole("button", { name: /Cover here/ }).focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Space");
    assert.notEqual(await pixels(), before);
    await button("Undo brush").click();
    assert.equal(await pixels(), before);
    const rect = (await canvas.boundingBox())!;
    await page.mouse.move(rect.x + rect.width * 0.21, rect.y + rect.height * 0.35);
    await page.mouse.down();
    await page.mouse.move(rect.x + rect.width * 0.38, rect.y + rect.height * 0.35);
    await page.mouse.up();
    assert.notEqual(await pixels(), before);
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      button("Save a copy").click(),
    ]);
    assert.equal(
      readFileSync(await download.path()).toString("base64"),
      (await pixels()).split(",")[1]
    );
    await shot("review");
    await button("Show example step").click();
    await button("Back to picture").waitFor();
    await shot("answer");
    console.log(
      width,
      "one PNG",
      Buffer.from((await pixels()).split(",")[1], "base64").length,
      "bytes, USD 0"
    );
    await button("Clear picture").click();
    await page.evaluate(() => {
      Object.assign(window, {
        TextDetector: class {
          async detect() {
            return [{ rawValue: "OTP", boundingBox: new DOMRect(10, 125, 100, 38) }];
          }
        },
      });
    });
    await upload();
    await canvas.waitFor();
    assert.equal(
      await canvas.evaluate((c: HTMLCanvasElement) => c.getContext("2d")!.getImageData(790, 150, 1, 1).data[0]),
      0
    );
    assert(await button("Undo brush").isDisabled());
    await button("Clear picture").click();
    await page.evaluate(() => {
      Object.assign(window, {
        TextDetector: class {
          async detect() {
            return [{ rawValue: "I want to kill myself", boundingBox: new DOMRect() }];
          }
        },
      });
    });
    await upload();
    await page.getByRole("alert").waitFor();
    assert.equal(await canvas.count(), 0);
    assert.deepEqual(requests, []);
    await page.close();
  }
} finally {
  await browser.close();
}
