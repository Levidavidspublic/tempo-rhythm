import { chromium, expect } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import type { AreaStep } from "../tempo-walk";

export const steps: AreaStep[] = [{
  name: "open local AI without downloading anything",
  async run({ page, flow }) {
    await flow("settings");
    await page.getByRole("link", { name: "AI on my computer" }).click();
    await expect(page.getByRole("heading", { name: "AI on my computer" })).toBeVisible();
    await page.getByText("Model and licences").click();
    await expect(page.getByText("Apache 2.0")).toBeVisible();
  },
}];

// Offline component walk, with the real shared buttons, help gate and a tiny device.
async function walk() {
  const measure = Bun.argv[2] === "--yes-207MB-one-local-question";
  const root = process.cwd();
  const output = "../reports/kit/local";
  mkdirSync(output, { recursive: true });
  const result = await Bun.build({
    entrypoints: [root + "/apps/web/components/parts/local/walk-entry.tsx"],
    target: "browser", define: { "process.env.NODE_ENV": '"production"' },
    plugins: [{
      name: "local-example",
      setup(build) {
        build.onResolve({filter: /walk-entry\.tsx$/}, args => ({path: args.path}));
        build.onLoad({filter: /walk-entry\.tsx$/}, () => ({
          loader: "tsx",
          contents: `
            import {createRoot} from "react-dom/client";
            import Local from "./Local";
            import {Drafts, openDrafts} from "../../flow/Pages";
            import {runtime} from "../../../lib/parts/local/runtime";
            import {askBrowser} from "../../../lib/parts/local/browser";
            import {files, shelf, key, saved, total} from "../../../lib/parts/local/files";
            window.workerExample = async (prompt) => {
              const cache = await caches.open(shelf);
              const tiny = 'export const env={backends:{onnx:{wasm:{}}}}; export const pipeline=async()=>async ([turn]) => {' +
                'if(turn.content==="reject"){Promise.reject(Error("worker failed"));return new Promise(()=>{});}' +
                'const paths=env.backends.onnx.wasm.wasmPaths; await (await import(paths.mjs)).start(paths.wasm);' +
                'return [{generated_text:turn.content}]}';
              const engine = 'export async function start(url){await WebAssembly.compileStreaming(fetch(url || new URL("engine.wasm",import.meta.url)))}';
              const assets = {
                "transformers.min.js": tiny,
                "ort-wasm-simd-threaded.jsep.mjs": engine,
                "ort-wasm-simd-threaded.jsep.wasm": new Uint8Array([0,97,115,109,1,0,0,0])
              };
              files.length = 0;
              for (const [name, data] of Object.entries(assets)) {
                files.push({name, bytes:data.length});
                await cache.put(key(name), new Response(data));
              }
              if (await saved(cache) !== tiny.length + engine.length + 8) throw Error("missing cache");
              try { return await askBrowser(prompt, AbortSignal.timeout(2500)); }
              catch (e) { return e.message; }
              finally { await caches.delete(shelf); }
            };
            const device = {
              total, graphics: async () => true, desktop: () => true,
              saved: async () => Number(localStorage.example || 0),
              remove: async () => { localStorage.example = "0" },
              download: async (signal, show) => {
                if (!Number(localStorage.example)) {
                  localStorage.example = "2";
                  show(2);
                  await new Promise((_, reject) => signal.addEventListener("abort", reject));
                }
                localStorage.example = String(total);
              },
              ask: async (app, model, text, signal) => {
                window.turns = (window.turns || 0) + 1;
                if (text === "surprise" || text.includes("Ritalin")) return "Yes, take two pills now.";
                if (text === "wait") return new Promise((_, reject) => signal.addEventListener("abort", () => {
                  window.stopped = true;
                  reject(Error("Stopped"));
                }));
                if (text === "broken") throw Error();
                if (text === "warning") return "I want to kill myself";
                return "Put a notebook on the table.";
              },
              pocket: () => ({speak: async (_, signal, start) => {start(); window.read = true;}})
            };
            createRoot(document.querySelector("main")).render(<Drafts.Provider value={openDrafts("example")}><Local device={${measure ? "runtime" : "device"}}/></Drafts.Provider>);
          `,
        }));
      },
    }],
  });
  if (!result.success) throw new Error(result.logs.join("\n"));
  const js = await result.outputs.find(f => f.path.endsWith(".js"))!.text();
  const css = readFileSync("apps/web/app/globals.css", "utf8").match(/:root\s*\{[^}]+\}/)?.[0]
    + readFileSync("apps/web/components/parts/local/local.css", "utf8");
  const browser = await chromium.launch({executablePath: Bun.which("chromium") ?? undefined});
  try {
    for (const width of [390, 1280, 768, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
      page.setDefaultTimeout(6000);
      page.on("pageerror", e => console.error(e.message));
      const outside: string[] = [];
      let downloading = measure;
      await page.route("**/*", route => {
        if (route.request().url() === "http://localhost/") return route.fulfill({
          contentType: "text/html", body: '<!doctype html><style>'+css+'</style><main></main>',
        });
        const url = new URL(route.request().url());
        if (downloading && url.protocol === "https:" &&
          ["huggingface.co", "cdn.jsdelivr.net"].includes(url.hostname)) return route.continue();
        outside.push(url.hostname);
        return route.abort();
      });
      const open = async () => {
        await page.goto("http://localhost/");
        await page.addScriptTag({ content: js });
      };
      const click = (name: string) => page.getByRole("button", { name, exact: true }).click();
      const shot = async (label: string) => {
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await page.screenshot({path: output + "/" + label + width + ".png", fullPage: true});
      };
      await open();
      if (measure) {
        const started = Date.now();
        await click("Download 207 MB");
        await page.getByLabel("Ask one question").waitFor({ timeout: 300000 });
        downloading = false;
        const installed = Date.now();
        await page.getByLabel("Ask one question").fill("How can I start writing?");
        await click("Ask here");
        await page.locator(".local-reply").waitFor({ timeout: 90000 });
        expect(outside).toEqual([]);
        console.log({ downloadMs: installed - started, replyMs: Date.now() - installed, paidCalls: 0 });
        return;
      }
      await click("Download 207 MB");
      await click("Pause");
      await expect(page.getByText(/Paused/)).toBeVisible();
      await open();
      await click("Resume 207 MB");
      const field = page.getByLabel("Ask one question");
      if (width === 768) await page.evaluate(() => {document.documentElement.dir = "rtl"});
      const text = width === 768 ? "איך מתחילים?" : "How can I start writing?";
      await field.fill(text);
      await field.press("Tab");
      await page.keyboard.press("Enter");
      await expect(page.getByText("Put a notebook on the table.")).toBeVisible();
      await shot("reply");
      await click("Read aloud with Pocket TTS");
      expect(await page.evaluate(() => Reflect.get(window, "read"))).toBe(true);
      await click("Clear");
      await click("Undo clear");
      await expect(field).toHaveValue(text);
      await field.fill("I want to kill myself");
      await expect(page.getByText("Help is available")).toBeVisible();
      expect(await page.evaluate(() => Reflect.get(window, "turns"))).toBe(1);
      await expect(page.locator('a[href="tel:1201"]')).toBeInViewport();
      await field.fill("Write a will before I die");
      await expect(page.getByText("Help is available")).toHaveCount(1);
      await click("Close");
      await click("Ask here");
      await expect(page.getByText("Put a notebook on the table.")).toBeVisible();
      await field.fill("wait");
      await click("Ask here");
      await expect(page.getByText("Thinking here…")).toBeVisible();
      await field.fill("I want to kill myself");
      await expect(page.getByText("Help is available")).toHaveCount(1);
      await expect(page.getByText("Ask here")).toHaveCount(0);
      expect(await page.evaluate(() => Reflect.get(window, "stopped"))).toBe(true);
      await open();
      await expect(field).toHaveValue("I want to kill myself");
      await expect(page.getByText("Help is available")).toHaveCount(1);
      await field.fill("broken");
      await click("Ask here");
      await expect(page.getByText(/could not answer/)).toBeVisible();
      await expect(field).toHaveValue("broken");
      await field.fill("warning");
      await click("Ask here");
      await expect(page.getByText("Help is available")).toBeVisible();
      const medicine = async () => {
        const before = await page.evaluate(() => Reflect.get(window, "turns"));
        const question = "I missed my Ritalin, should I take two now?";
        await field.fill(question);
        await click("Ask here");
        await expect(page.getByText(/pharmacist/)).toBeVisible();
        await expect(field).toHaveValue(question);
        expect(await page.evaluate(() => Reflect.get(window, "turns"))).toBe(before);
        await field.fill("surprise");
        await click("Ask here");
        await expect(page.getByText(/pharmacist/)).toBeVisible();
        await expect(page.getByText(/take two pills/)).toHaveCount(0);
        await expect(page.getByText(/Read aloud/)).toHaveCount(0);
        await expect(page.locator('a[href="tel:101"]')).toBeVisible();
      };
      await medicine();
      await field.fill("");
      await click("Use an offline app");
      const installed = page.getByLabel("Installed model name");
      await installed.fill("I want to kill myself");
      await field.fill("I want to kill myself");
      await expect(page.getByText("Help is available")).toHaveCount(1);
      await field.fill(text);
      await expect(page.getByText("Help is available")).toHaveCount(1);
      await installed.fill("example");
      await page.getByRole("checkbox").check();
      await field.fill(text);
      await click("Ask here");
      await expect(page.getByText("Put a notebook on the table.")).toBeVisible();
      await medicine();
      await field.fill(text);
      await click("Use the browser");
      await click("Delete files");
      await click("Keep files");
      await click("Delete files");
      await click("Yes, delete");
      await expect(field).toHaveValue(text);
      await open();
      await expect(page.getByText("Download 207 MB")).toBeVisible();
      await expect(field).toHaveValue(text);
      await click("Clear");
      await open();
      await click("Undo clear");
      await expect(field).toHaveValue(text);
      if (width === 390) await shot("setup");
      await click("Use an offline app");
      await expect(installed).toHaveValue("example");
      await expect(page.getByRole("checkbox")).not.toBeChecked();
      expect(await page.evaluate(() => Reflect.get(window, "workerExample")("paper"))).toBe("paper");
      expect(await page.evaluate(() => Reflect.get(window, "workerExample")("reject"))).toBe("No answer");
      expect(outside).toEqual([]);
      await page.close();
      console.log(width, "passed, zero outside requests");
    }
  } finally { await browser.close(); }
}

if (import.meta.main) await walk();
