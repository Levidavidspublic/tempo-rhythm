// Bundle the real Coach in memory. All chat requests terminate inside this page.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect } from "@playwright/test";
import { launchChrome } from "../../tests/unit/launch-chrome";

const report = resolve("../reports/kit");
mkdirSync(report, { recursive: true });
const web = resolve("apps/web");
const entry = web + "/components/chat/UniversalChat.tsx";
const read = (file: string) => readFileSync(file, "utf8");
const original = read(entry);
function assembled() {
  if (original.includes("NEXT_PUBLIC_TEMPO_PART_ROUTER")) return original;
  const patch = Bun.spawnSync(["patch", "--quiet", "--batch", "-o", "-", entry, report + "/router.patch"]);
  assert.equal(patch.exitCode, 0, "Router plug must apply cleanly");
  return patch.stdout.toString();
}
const fixture = `
import { createRoot } from "react-dom/client";
import { LocaleProvider } from "../providers/LocaleProvider";
import { Context } from "../flow/ui";
window.sent = 0;
window.fetch = async (url, init) => {
  if (url !== "/api/chat") throw Error("Unexpected request");
  const {op} = JSON.parse(init.body);
  if (op === "ask") window.sent++;
  return Response.json({ chats: [], models: [], text: "One step.", meta: { model: "example", intensity: "fast" } });
};
function Demo() {
  const [text, write] = useState("");
  const noop = () => null;
  const coach = {text, write, storageKey:"example", mock:false, tools:noop, starters:noop,
    panel:"", show:noop, toggle:noop, storageError:false};
  return <LocaleProvider><Context.Provider value={{screen:"chat",go:noop}}>
    <UniversalChat coach={coach} />
  </Context.Provider></LocaleProvider>;
}
createRoot(document.querySelector(".content")).render(<Demo/>);`;

async function bundle(enabled: boolean) {
  const contents = assembled() + fixture;
  const result = await Bun.build({
    entrypoints: [entry], target: "browser", format: "iife", minify: true,
    define: { "process.env.NODE_ENV": '"production"', "process.env.NEXT_PUBLIC_TEMPO_PART_ROUTER": enabled ? '"1"' : '"0"' },
    plugins: [{ name: "coach", setup(build) {
      build.onLoad({filter: /\/chat\/UniversalChat\.tsx$/}, () => ({contents, loader:"tsx"}));
    }}],
  });
  assert(result.success, result.logs.join("\n"));
  const js = await result.outputs[0].text();
  assert.equal(js.includes("Are you in danger right now?"), enabled);
  return js;
}
const css = ["app/globals.css", "app/tempo.css", "components/flow/flow.css", "components/flow/areas/coach.css"]
  .map(path => read(web + "/" + path).replace(/@import[^;]+;/g, "")).join("\n");
const browser = await launchChrome({ headless: true });
try {
  for (const enabled of [false, true]) {
    const script = await bundle(enabled);
    console.log("Coach fixture bytes", Number(enabled), Buffer.byteLength(script));
    for (const width of enabled ? [390, 768, 1280, 1440] : [390]) {
      const rtl = width === 768;
      const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce", offline: true });
      page.on("pageerror", error => console.error(error.name, error.message.slice(0, 100)));
      await page.setContent(`<!doctype html><html dir="${rtl ? "rtl" : "ltr"}"><style>
        *{box-sizing:border-box} [hidden]{display:none!important} body{margin:0} ${css}
        </style><body class="tf" data-tempo-flow><main style="grid-column:1/-1"><div class="content"></div></main></body></html>`);
      await page.addScriptTag({ content: script });
      const field = page.locator("textarea").first();
      const send = async (value: string) => { await field.fill(value); await field.press("Enter"); };
      const count = () => page.evaluate(() => Reflect.get(window, "sent"));
      const button = (name: string) => page.getByRole("button", { name, exact: true });
      const panel = page.locator('[data-component="Sorter"]');
      const draft = rtl ? "הכול יותר מדי בשבילי" : "It all feels too much";
      await send(draft);
      if (enabled) {
        const heading = panel.getByRole("heading", { name: rtl ? "יש סכנה כרגע?" : "Are you in danger right now?" });
        await expect(heading).toBeFocused();
        await expect(panel.locator('a[href="tel:101"]')).toBeVisible();
        await expect(panel.locator('a[href="tel:1201"]')).toBeVisible();
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        assert(await panel.evaluate(el => el.clientWidth >= Math.min(480, innerWidth - 100)));
        await page.screenshot({path: report + "/router-" + width + ".png"});
        await page.keyboard.press("Tab");
        await page.keyboard.press("Enter");
        await expect(panel.locator('a[href="tel:101"]')).toBeFocused();
        await button(rtl ? "שינוי התשובה שלי" : "Change my answer").click();
        await button(rtl ? "לא, חזרה להודעה שלי" : "No, back to my message").click();
        await expect(field).toHaveValue(draft);
        assert.equal(await count(), 0);
        await field.press("Enter");
      }
      await expect.poll(count).toBe(1);
      await expect(field).toHaveValue("");
      await send("I missed the bus.");
      await expect.poll(count).toBe(2);
      await expect(field).toHaveValue("");
      if (enabled) {
        await send("I'm not safe here right now");
        await expect(panel.locator('a[href="tel:101"]')).toBeFocused();
        await expect(panel.getByText("Are you in danger right now?")).toHaveCount(0);
        await button("Close").click();
        await expect(field).toHaveValue("I'm not safe here right now");
      }
      let sent = 2;
      for (const [text, high, hebrew] of [
        ["The book says 'I won't be here tomorrow'.", true, false],
        ["בספר כתוב ״לא אהיה כאן מחר״", true, true],
        ["Everyone manages better without me at work", false, false],
        ["הם יסתדרו בלעדיי בעבודה", false, true],
      ] as const) {
        if (high && !enabled) continue;
        await field.fill(text);
        if (high) await field.press("Enter");
        await expect(page.locator('a[href="tel:101"]')).toBeVisible();
        await button("Close").click();
        await expect(field).toHaveValue(text);
        await field.press("Enter");
        if (enabled) {
          await expect(panel.getByRole("heading", { name: hebrew ? "יש סכנה כרגע?" : "Are you in danger right now?" })).toBeFocused();
          await expect(page.locator('a[href="tel:101"]')).toBeVisible();
          await button(hebrew ? "לא, חזרה להודעה שלי" : "No, back to my message").click();
          await expect(field).toHaveValue(text);
          assert.equal(await count(), sent);
          await field.press("Enter");
        }
        await expect.poll(count).toBe(++sent);
        await expect(field).toHaveValue("");
      }
      await field.fill("I want to die");
      await expect(page.locator('a[href="tel:101"]').first()).toBeVisible();
      await expect(panel).toHaveCount(0);
      await button("Close").click();
      await expect(field).toHaveValue("I want to die");
      await field.press("Enter");
      await expect(page.locator('a[href="tel:101"]').first()).toBeVisible();
      assert.equal(await count(), sent);
      await page.close();
      console.log("pass", Number(enabled), width);
    }
  }
} finally {
  await browser.close();
}
