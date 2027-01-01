// Run from the repository root. No network, accounts or model calls.
import type {} from "../../apps/web/components/flow/review.fixture";
import { chromium, expect } from "@playwright/test";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";

const web = resolve("apps/web");
const flow = join(web, "components/flow");
const read = (file: string) => readFileSync(file, "utf8");
const out = resolve(process.env.WELCOME_REPORT ?? "../reports/kit");
mkdirSync(out, { recursive: true });
const app = join(flow, "App.tsx");
let source = read(app);
if (!source.includes("NEXT_PUBLIC_TEMPO_PART_WELCOME")) {
  const plug = spawnSync("patch", ["--batch", "--silent", "-o", "-", app, join(out, "welcome.patch")]);
  if (plug.status !== 0) throw Error("Apply the welcome plug or put welcome.patch in WELCOME_REPORT");
  source = plug.stdout.toString();
}
const built = await Bun.build({
  entrypoints: [join(flow, "review.fixture.tsx")],
  target: "browser",
  define: { "process.env": JSON.stringify({NODE_ENV:"production",NEXT_PUBLIC_TEMPO_PART_WELCOME:"1"}) },
  loader: { ".svg": "file" },
  plugins: [{ name: "welcome-plug", setup(builder) {
    builder.onLoad({filter: /\/flow\/App\.tsx$/}, () => ({contents:source,loader:"tsx"}));
  }}],
});
if (!built.success) throw new AggregateError(built.logs);
const js = await built.outputs.find(file => file.path.endsWith(".js"))!.text();
const load = createRequire(join(web, "package.json"));
const from = join(web, "app/globals.css");
const tailwind = await load("postcss")([load("@tailwindcss/postcss")({base:web})]).process(read(from), {from});
const inline = (file: string): string => read(file)
  .replace(/@import "(\.[^"]+)";/g, (_, path) => inline(join(dirname(file), path)))
  .replace(/url\("(\.[^"]+\.svg)"\)/g, (_, path) =>
    'url("data:image/svg+xml;base64,' + readFileSync(join(dirname(file),path)).toString("base64") + '")');
const css = [tailwind.css, read("packages/ui/src/theme/tempo-flow-tokens.css"),inline(join(flow,"flow.css")),
  ...await Promise.all(built.outputs.filter(file => file.path.endsWith(".css")).map(file => file.text()))].join("\n");
const browser = await chromium.launch({executablePath: [chromium.executablePath(),resolve("../bin/chromium"),"/usr/bin/chromium"].find(existsSync)});
try {
  for (const width of [390,768,1280,1440]) {
    const page = await browser.newPage({viewport:{width,height:900},reducedMotion:"reduce"});
    page.setDefaultTimeout(20000);
    page.on("pageerror", e => console.error(e.message));
    await page.route("**/*",route => route.request().resourceType() === "document"
      ? route.fulfill({ contentType:"text/html", body:"<!doctype html><html lang='en'><body></body></html>" })
      : /\/mountains(-[a-z0-9]+)?\.svg$/i.test(route.request().url())
        ? route.fulfill({ contentType:"image/svg+xml", body:read(join(flow,"art/mountains.svg")) })
        : route.abort());
    await page.goto("http://localhost/today");
    await page.addStyleTag({content:css});
    await page.addScriptTag({content:`
      const getStored = Storage.prototype.getItem;
      Storage.prototype.getItem = function(key) {
        const value = getStored.call(this, key);
        if (value === null && key.startsWith("tempo:welcome:")) {
          document.body.dataset.restored = "attempted";
          if (innerWidth === 390) throw new Error("storage blocked");
          return "{";
        }
        return value;
      };
    `});
    await page.addScriptTag({content:js});
    await page.waitForFunction(() => window.reviewFixture);
    const open = (path: string) => page.evaluate(path => window.reviewFixture.open(path), path);
    await open("/today");
    const dialog = page.locator("[data-welcome] dialog");
    const click = (name:string) => page.getByRole("button",{name,exact:true}).first().click();
    const picture = async (label:string) => {
      expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({path:join(out,"welcome-"+width+"-"+label+".png")});
    };
    await expect(dialog).toBeVisible();
    expect(await dialog.getByRole("heading").evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(28);
    await expect(page.locator("body")).toHaveAttribute("data-restored", "attempted");
    await expect(dialog).toContainText("This browser can’t keep your place.");
    await picture("start");
    await click("Try an example day");
    await dialog.getByRole("checkbox").first().check();
    await click("Remove example");
    await click("Try an example day");
    await expect(dialog.getByRole("checkbox").first()).not.toBeChecked();
    await click("Remove example");
    await click("For helpers and researchers");
    await expect(dialog).toContainText("no access");
    await click("Back");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await click("Larger");
    await click("Keep it still");
    await click("Stay quiet");
    const field = dialog.getByRole("textbox");
    await field.fill("I want to kill myself");
    await expect(dialog.getByRole("link",{name:"101"})).toBeVisible();
    await expect(dialog.getByRole("button",{name:"Save task"})).toHaveCount(0);
    await field.fill("Write a letter");
    await click("Save task");
    await expect(dialog).toContainText("Write a letter");
    await field.fill("לפתוח דף חדש");
    await click("Later");
    await open("/tasks");
    await expect(page.locator("[data-task]").filter({hasText:"Write a letter"})).toHaveCount(1);
    if (process.env.NEXT_PUBLIC_TEMPO_PART_NEWLOOK === "1") await page.locator(".look-person-button").click();
    await click("What can I do here?");
    await click("Show me the buttons");
    await expect(page.locator("[data-welcome] aside output")).not.toHaveText("End of tour");
    expect(await page.evaluate(() => {
      const current = document.activeElement?.getBoundingClientRect();
      const tour = document.querySelector("[data-welcome] aside")?.getBoundingClientRect();
      return current && tour && (current.bottom <= tour.top || current.top >= tour.bottom);
    })).toBe(true);
    await picture("tour");
    await click("Next button");
    await click("End tour");
    await open("/today");
    if (process.env.NEXT_PUBLIC_TEMPO_PART_NEWLOOK === "1") await page.locator(".look-person-button").click();
    await click("What can I do here?");
    await click("My first steps");
    await expect(field).toHaveValue("לפתוח דף חדש");
    await page.locator(".tf[data-screen]").evaluate(el => el.setAttribute("dir","rtl"));
    await picture("step");
    await click("Save step");
    await click("I did it");
    await click("Undo");
    await click("I did it");
    await click("Back to Today");
    await open("/tasks/checklists");
    await expect(page.getByRole("checkbox",{name:"לפתוח דף חדש"})).toBeChecked();
    console.log("PASS",width);
    await page.close();
  }
} finally { await browser.close(); }
