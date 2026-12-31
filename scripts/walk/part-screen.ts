// Standalone in-memory walk. No account, server, provider or private fixture.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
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
  const profile = mkdtempSync(resolve(tmpdir(), "screen-walk-"));
  const js = await build.outputs.find((file) => file.path.endsWith(".js"))!.text();
  let painted = false;
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      const path = new URL(request.url).pathname;
      if (path === "/painted") {
        painted = true;
        return new Response(null, { status: 204 });
      }
      if (path === "/screen.js") return new Response(js, { headers: { "Content-Type": "text/javascript" } });
      const html = path === "/garden"
        ? "<title>GardenFixture</title><body style='background:aliceblue'>Garden<script>requestAnimationFrame(() => requestAnimationFrame(() => fetch('/painted')))</script>"
        : "<meta charset=utf-8><title>Tempo</title><body><script src='/screen.js'></script>";
      return new Response(html, { headers: { "Content-Type": "text/html" } });
    },
  });
  const chrome = Bun.spawn([
    chromium.executablePath(), "--no-sandbox", "--no-first-run", "--no-default-browser-check",
    "--user-data-dir=" + profile, "--remote-debugging-port=0",
    "--auto-select-tab-capture-source-by-title=GardenFixture", server.url + "garden",
  ], { stderr: "ignore" });
  try {
    const endpoint = resolve(profile, "DevToolsActivePort");
    for (let i = 0; i < 100 && !Bun.file(endpoint).size; i++) await Bun.sleep(100);
    const port = readFileSync(endpoint, "utf8").split("\n")[0];
    const debug = "http://127.0.0.1:" + port + "/json";
    type Tab = { title: string; id: string; url: string; webSocketDebuggerUrl: string };
    let garden: Tab | undefined;
    for (let i = 0; i < 100 && !garden; i++) {
      const tabs = await fetch(debug).then((r) => r.json()) as Tab[];
      garden = tabs.find((tab) => tab.url === server.url + "garden" && tab.title === "GardenFixture");
      if (!garden) await Bun.sleep(100);
    }
    assert(garden, "the capture fixture opened");
    // Chrome can leave a newly backgrounded tab without any painted surface.
    for (let i = 0; i < 100 && !painted; i++) await Bun.sleep(100);
    assert(painted, "the static garden page painted before the picker opened");
    const tempo = await fetch(debug + "/new?" + server.url, { method: "PUT" }).then((r) => r.json()) as Tab;
    const socket = new WebSocket(tempo.webSocketDebuggerUrl);
    await new Promise<void>((resolve, reject) => {
      socket.onopen = () => resolve();
      socket.onerror = reject;
    });
    let id = 0;
    const evaluate = (expression: string) => new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => reject(Error(expression)), 5000);
      socket.onmessage = ({ data }) => {
        const reply = JSON.parse(String(data));
        if (reply.id !== id) return;
        clearTimeout(timer);
        resolve(reply.result?.result?.value);
      };
      socket.send(JSON.stringify({ id: ++id, method: "Runtime.evaluate", params: { expression, userGesture: true } }));
    });
    async function until(expression: string) {
      for (let i = 0; i < 100; i++) {
        if (await evaluate(expression)) return;
        await Bun.sleep(100);
      }
      console.log(await evaluate("JSON.stringify([document.hidden,document.querySelector('video')?.readyState,document.body?.innerText])"));
      assert.fail(expression);
    }
    const button = (name: string) => `[...document.querySelectorAll("button")].find(b => b.textContent === "${name}" && !b.disabled)`;
    await until(`!!${button("Share a window")}`);
    await until("document.readyState === 'complete' && document.hasFocus() && !document.hidden");
    await Bun.sleep(1000);
    await evaluate(`${button("Share a window")}.click()`);
    await until(`!!${button("Stop sharing")} && !!${button("Take in 5 seconds")}`);
    await Bun.sleep(300);
    assert.equal(await evaluate("document.hidden"), false);
    await evaluate("window.shared = document.querySelector('video').srcObject.getVideoTracks()[0]");
    assert.equal(await evaluate("shared.getSettings().displaySurface"), "browser");
    await evaluate(`${button("Take in 5 seconds")}.click()`);
    await fetch(debug + "/activate/" + garden.id);
    await until("document.hidden");
    await Bun.sleep(5500);
    assert.equal(await evaluate("document.hidden && !shared.enabled && shared.readyState === 'live' && !document.querySelector('canvas')"), true);
    await fetch(debug + "/activate/" + tempo.id);
    await until("shared.readyState === 'ended' && !!document.querySelector('canvas')");
    await until("document.querySelector('canvas').getContext('2d').getImageData(100, 100, 1, 1).data[0] === 240");
    socket.close();
    console.log("Real Chrome tab, hidden delay and return passed");
  } finally {
    server.stop(true);
    chrome.kill();
    await chrome.exited;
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
                  const refresh = () => {
                    if (stream.getVideoTracks()[0].readyState === "ended") return;
                    ctx.drawImage(sheet, 0, 0);
                    setTimeout(refresh, 100);
                  };
                  refresh();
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
    if (width === 768) {
      await page.setViewportSize({ width: 390, height: 900 });
      await button("Share a window").waitFor({ state: "hidden" });
      await page.setViewportSize({ width, height: 900 });
      await button("Share a window").waitFor();
    }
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
      if (width === 1280) {
        await page.waitForFunction(() => document.querySelector("video")!.readyState >= 2);
        await shot("sharing");
      }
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
    const help = page.getByRole("alert");
    assert.equal(await help.count(), 1);
    await button("Close").click();
    await upload();
    await help.waitFor();
    await button("Close").click();
    await page.evaluate(() => {
      Object.assign(window, {
        TextDetector: class {
          async detect() {
            return [{ rawValue: "I will die on this hill", boundingBox: new DOMRect() }];
          }
        },
      });
    });
    await upload();
    await help.waitFor();
    await button("Close").click();
    await upload();
    await canvas.waitFor();
    assert.equal(await help.count(), 0);
    await button("Clear picture").click();
    await upload();
    await help.waitFor();
    assert.deepEqual(requests, []);
    await page.close();
  }
} finally {
  await browser.close();
}
