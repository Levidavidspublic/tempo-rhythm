// Tries the real microphone button with real sound and the real packs (bun scripts/ear-files.ts --now brings them).
//   bun scripts/ear-sound.ts en sentence.wav [/tasks] [390]
// The browser plays the file as its microphone. Leave about two seconds of silence at the start. Prints what the field holds.
import { chromium } from "@playwright/test";
import { join, resolve } from "node:path";
import { serveFixture } from "../apps/web/components/look/serve";

const [lang, file, path = "/tasks", width = "1280"] = process.argv.slice(2);
if ((lang !== "en" && lang !== "he") || !file) throw Error("usage: bun scripts/ear-sound.ts en|he sentence.wav [/tasks] [390]");
const served = await serveFixture(join(import.meta.dir, "../apps/web/components/look/frame.fixture.tsx"), ["NEWLOOK", "DICTATION"]);
const browser = await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream",
  "--use-file-for-fake-audio-capture=" + resolve(file) + "%noloop"] });
try {
  const page = await browser.newPage({ viewport: { width: Number(width), height: 844 } });
  page.setDefaultTimeout(20_000);
  await page.goto(served.url);
  await page.waitForFunction(() => window.reviewFixture);
  await page.evaluate(([to, language]) => {
    localStorage.setItem("tempo:ear:lang", language);
    window.reviewFixture.open(to);
  }, [path, lang] as const);
  const button = page.locator(".ear-button:visible").first();
  await button.click();
  await page.getByRole("button", { name: /^Download/ }).click();
  await page.getByRole("button", { name: "Start speaking" }).click();
  await page.getByText("Listening. Speak now.").waitFor();
  const from = performance.now();
  await page.waitForFunction(() => (document.activeElement as HTMLInputElement | null)?.value?.length);
  const first = performance.now() - from;
  await page.waitForTimeout(7000);
  await button.click();
  await page.getByText("Check the words.").waitFor();
  const words = await page.evaluate(() => (document.activeElement as HTMLInputElement).value);
  console.log(JSON.stringify({ words, understood: await page.locator(".ear-times b").allTextContents(), firstWords: Math.round(first) }));
} finally {
  await browser.close();
  served.stop();
}
