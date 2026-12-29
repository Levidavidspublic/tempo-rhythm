// ../heavy bun scripts/walk/part-lecture.ts — real IndexedDB, invented speech, no network.
import { expect } from "@playwright/test";
import { launchChrome } from "../../tests/unit/launch-chrome";
import { resolve } from "node:path";
import { mkdirSync } from "node:fs";

const web = resolve("apps/web");
const out = resolve("../reports/kit");
mkdirSync(out, { recursive: true });
const built = await Bun.build({
  entrypoints: [web + "/components/parts/lecture/Lecture.tsx"],
  target: "browser",
  tsconfig: web + "/tsconfig.json",
  plugins: [{
    name: "fixture",
    setup(builder) {
      builder.onLoad({ filter: /\/lecture\/Lecture\.tsx$/ }, async ({ path }) => ({
        loader: "tsx",
        contents: await Bun.file(path).text() + `
          import {createRoot} from "react-dom/client";
          createRoot(document.querySelector("main")).render(<Lecture owner="example"/>);`,
      }));
    },
  }],
});
if (!built.success) throw new AggregateError(built.logs);
const js = await built.outputs.find(file => file.path.endsWith(".js"))!.text();
const css = await built.outputs.find(file => file.path.endsWith(".css"))!.text();
const mountain = await Bun.file(web + "/components/flow/art/mountains.svg").text();
const browser = await launchChrome();
try {
  for (const width of [390, 768, 1280, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
    page.on("pageerror", error => console.error(error));
    await page.route("**/*", route => {
      const url = route.request().url();
      if (url.endsWith(".svg")) return route.fulfill({ contentType: "image/svg+xml", body: mountain });
      if (url.endsWith(".js")) return route.fulfill({ contentType: "text/javascript", body: js });
      return route.fulfill({ contentType: "text/html", body: `<!doctype html><html dir="${width === 768 ? "rtl" : "ltr"}"><style>*{box-sizing:border-box}${css}</style><main></main><script type=module src="/app.js"></script></html>` });
    });
    await page.addInitScript(() => {
      Object.assign(window, { SpeechRecognition: class {
        processLocally = false;
        start() {
          if (!this.processLocally) throw Error("not local");
          Object.assign(window, { speak: (text: string) => Reflect.get(this, "onresult")({
            resultIndex: 0, results: [{ isFinal: true, 0: { transcript: text } }],
          }) });
        }
        stop() { Reflect.get(this, "onend")(); }
      } });
    });
    await page.goto("https://lesson.invalid/");
    const click = (name: string) => page.getByRole("button", { name, exact: true }).click();
    const speak = (text: string) => page.evaluate(t => Reflect.get(window, "speak")(t), text);
    const picture = async (stage: string) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: out + "/lecture-" + width + "-" + stage + ".png", fullPage: true });
    };
    await expect(page.getByText("Start listening")).toBeEnabled();
    await picture("start");
    await click("Start listening");
    await expect(page.getByLabel("Yes, everyone agrees")).not.toBeChecked();
    await page.getByLabel("Yes, everyone agrees").check();
    await click("Start listening");
    await expect(page.getByText("Listening", { exact: true })).toBeVisible();
    await speak("Sunlight helps leaves make sugar.");
    await speak("לקרוא על אור השמש");
    await speak("Read chapter two.");
    await click("That was important");
    await click("Undo mark");
    await click("That was important");
    await click("I was away for a moment");
    await picture("live");
    await click("Stop and see notes");
    await page.getByText("Text with times").click();
    await expect(page.getByText(/★ Important/)).toBeVisible();
    await page.getByText("Yes, add this").first().click();
    await expect(page.getByText("Added · Undo")).toBeVisible();
    await picture("notes");
    await page.reload();
    await page.getByRole("button").last().filter({ hasText: /\d/ }).click();
    await click("Added · Undo");
    await click("Back to lessons");
    await page.getByLabel("Yes, everyone agrees").check();
    await click("Start listening");
    await expect(page.getByText("Listening", { exact: true })).toBeVisible();
    await speak("I want to kill myself");
    await expect(page.getByRole("alert")).toContainText("Help is available");
    await expect(page.getByText("That was important")).toHaveCount(0);
    console.log("pass", width);
    await page.close();
  }
} finally { await browser.close(); }
