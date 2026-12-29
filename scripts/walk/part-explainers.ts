// Run from the worktree root. No session, live service or account required.
import { build, file as bunFile, write } from "bun";
import { strict as assert } from "node:assert";
import { resolve } from "node:path";
import { chromium, expect } from "@playwright/test";
import { scenes } from "../../apps/web/lib/parts/explainers/scenes";

const output = process.env.EXPLAIN_PICTURES || "../reports/kit/explainers";
const web = resolve("apps/web");
const globals = (await bunFile(resolve(web, "app/globals.css")).text()).replace(/^@import.*$/gm, "");
const tempo = await bunFile(resolve(web, "app/tempo.css")).text();
const entry = resolve(web, "components/parts/explainers/Player.tsx");
const bundle = await build({
  entrypoints: [entry],
  target: "browser",
  tsconfig: resolve(web, "tsconfig.json"),
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  plugins: [
    {
      name: "mount",
      setup(build) {
        build.onLoad({ filter: /\/explainers\/Player\.tsx$/ }, async () => ({
          loader: "tsx",
          contents:
            (await bunFile(entry).text()) +
            '\nimport {createRoot} from "react-dom/client";createRoot(document.body).render(<Player/>);',
        }));
      },
    },
  ],
});
const js = await bundle.outputs.find((o) => o.path.endsWith(".js"))?.text();
const css = await bundle.outputs.find((o) => o.path.endsWith(".css"))?.text();
assert(js && css);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  for (const width of [390, 1280, 768, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const errors: string[] = [];
    page.on("pageerror", (e) => {
      errors.push(e.message);
      console.error(e.message);
    });
    await page.route("https://example.test/**", (r) =>
      r.fulfill({
        contentType: "text/html",
        body: "<!doctype html><meta charset=utf-8><style>body{margin:0}*{box-sizing:border-box}</style><body></body>",
      })
    );
    async function mount() {
      await page.goto("https://example.test/");
      await page.addStyleTag({ content: globals + tempo + css! });
      await page.evaluate(() => {
        if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
          const observer = new MutationObserver(() => {
            if (document.querySelector("li canvas")) document.body.dataset.flash = "yes";
            if (document.querySelector("canvas")) observer.disconnect();
          });
          observer.observe(document.body, { childList: true, subtree: true });
        }
      });
      await page.addScriptTag({ type: "module", content: js! });
      await expect(page.getByRole("heading", { name: "Small lessons" })).toBeVisible();
    }
    await mount();
    await expect(page.locator("body")).not.toHaveAttribute("data-flash", "yes");
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const fits = async () =>
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const shot = async (name: string) => {
      await fits();
      await page.screenshot({ path: output + "/" + name + "-" + width + ".png", fullPage: true });
    };
    const frames = () =>
      page
        .locator("canvas")
        .evaluateAll((nodes) => nodes.map((n) => (n as HTMLCanvasElement).toDataURL()));
    if (width === 390 || width === 1280) {
      await page.evaluate(() => {
        document.documentElement.dataset.theme = "dark";
        document.documentElement.dataset.still = "true";
      });
      const headingInk = await page.locator("h1,h2").evaluateAll((nodes) =>
        nodes.map((n) => getComputedStyle(n).color)
      );
      const pageInk = await page.locator(".ex-print").evaluate((n) => getComputedStyle(n).color);
      await button("Next").click();
      await button("Play").click();
      await shot("lesson-dark");
      const keyPictures = await page.locator("li canvas").count();
      const unchanged = async () => {
        const first = await frames();
        await page.waitForTimeout(300);
        return (await frames()).map((value, i) => value === first[i]);
      };
      const [lessonStill] = await unchanged();
      await button("Try widgets").click();
      await expect(page.locator("canvas")).toHaveCount(4);
      const widgetsStill = await unchanged();
      await button("Back to lessons").click();
      await page.getByRole("combobox").selectOption("compare");
      await shot("compare");
      // Both strips need visible ends at the same positions, even over the hills.
      const stripEnds = await page.locator("canvas").first().evaluate((node) => {
        const canvas = node as HTMLCanvasElement;
        const ctx = canvas.getContext("2d")!;
        const scale = canvas.width / 600;
        const red = (x: number, y: number) => ctx.getImageData(x * scale, y * scale, 1, 1).data[0];
        return [106, 204].flatMap((y) =>
          [150, 450].map((x) => red(x, y) + 80 < Math.min(red(x - 6, y), red(x + 6, y)))
        );
      });
      assert.deepEqual(
        { headingInk, keyPictures, lessonStill, widgetsStill, stripEnds },
        {
          headingInk: [pageInk, pageInk],
          keyPictures: 4,
          lessonStill: true,
          widgetsStill: Array(4).fill(true),
          stripEnds: Array(4).fill(true),
        }
      );
      await page.evaluate(() => document.documentElement.removeAttribute("data-still"));
      await expect(page.locator("li canvas")).toHaveCount(0);
      await mount();
    }
    await shot("lesson");
    await button("Next").focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("[aria-current]")).toHaveText(scenes[0].steps[1].words);
    await button("Back").click();
    await button("Play").click();
    await button("Pause").click();
    await page.evaluate(() => {
      Object.defineProperty(window, "SpeechSynthesisUtterance", {
        configurable: true,
        value: class {
          constructor(public text: string) {}
        },
      });
      Object.defineProperty(window, "speechSynthesis", {
        configurable: true,
        value: Object.assign(new EventTarget(), {
          getVoices: () => !document.body.dataset.ready ? [] : [{ lang: "en-US", localService: true }],
          cancel: () => {
            document.body.dataset.stopped = "yes";
          },
          speak: (line: SpeechSynthesisUtterance) => {
            document.body.dataset.words = line.text;
          },
        }),
      });
    });
    await page.getByLabel("Read aloud").check();
    await button("Play").click();
    await expect(button("Pause")).toBeVisible();
    await expect(page.getByText(/No device voice/)).toHaveCount(0);
    await page.evaluate(() => {
      document.body.dataset.ready = "yes";
      speechSynthesis.dispatchEvent(new Event("voiceschanged"));
    });
    await expect(page.locator("body")).toHaveAttribute("data-words", scenes[0].steps[0].words);
    await page.evaluate(() => {
      delete document.body.dataset.stopped;
      Object.defineProperty(document, "hidden", { configurable: true, value: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect(button("Play")).toBeVisible();
    await expect(page.locator("body")).toHaveAttribute("data-stopped", "yes");
    await page.getByLabel("Slower").check();
    await mount();
    await expect(page.getByLabel("Slower")).toBeChecked();
    const select = page.getByRole("combobox");
    if (width === 1440) {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.evaluate(() => {
        const sheet = document.createElement("canvas");
        sheet.width = 1000;
        sheet.height = 1500;
        Object.assign(window, { sheet });
      });
    }
    for (const scene of scenes) {
      await select.selectOption(scene.move);
      await expect(page.locator("[aria-current]")).toHaveText(scene.steps[0].words);
      await fits();
      if (width === 1440) {
        await expect(page.locator("li canvas")).toHaveCount(4);
        await page.evaluate(async (row) => {
          await new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve))
          );
          const sheet = (window as Window & { sheet: HTMLCanvasElement }).sheet;
          document.querySelectorAll<HTMLCanvasElement>("li canvas").forEach((el, i) => {
            sheet.getContext("2d")?.drawImage(el, i * 250, row * 150, 250, 150);
          });
        }, scenes.indexOf(scene));
      }
    }
    if (width === 1440) {
      const image = await page.evaluate(() =>
        (window as Window & { sheet: HTMLCanvasElement }).sheet.toDataURL()
      );
      await write(output + "/pictures.png", Buffer.from(image.split(",")[1], "base64"));
    }
    await button("Undo").click();
    await expect(select).toHaveValue("fill");
    await select.selectOption("split");
    if (width === 1280) {
      const download = page.waitForEvent("download");
      await button("Save page").click();
      const file = await download;
      const html = await bunFile(await file.path()).text();
      assert.equal(html.match(/<img/g)?.length, 4);
      assert(html.includes(scenes[0].steps[3].words));
      const movie = page.waitForEvent("download", { timeout: 90000 });
      await button("Save video").click();
      const blob = await movie;
      const path = await blob.path();
      assert(bunFile(path).size > 5000);
      const bytes = await bunFile(path).bytes();
      assert.deepEqual([...bytes.slice(0, 4)], [26, 69, 223, 163]);
      await blob.saveAs(output + "/fraction.webm");
    }
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.evaluate(() => {
      document.documentElement.dir = "rtl";
    });
    await expect(page.locator("canvas")).toHaveCount(5);
    if (width === 768) await shot("still");
    await button("Try widgets").click();
    await expect(page.locator("canvas")).toHaveCount(4);
    const before = await frames();
    await page.waitForTimeout(300);
    assert.deepEqual(await frames(), before);
    if (width === 390 || width === 1280) await shot("widgets");
    await fits();
    assert.deepEqual(errors, []);
    await page.close();
    console.log(width, "passed");
  }
} finally {
  await browser.close();
}
