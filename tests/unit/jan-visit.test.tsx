import { beforeAll, expect, test } from "bun:test";
import { join } from "node:path";
import { inflateSync } from "node:zlib";
import type { AppointmentLine } from "../../apps/web/components/flow/AppointmentPreview";
import { launchChrome } from "./launch-chrome";

const web = join(import.meta.dir, "../../apps/web");
const lines: AppointmentLine[] = [
  { id: "a1", section: "say", text: "My hands shake  after lunch.", place: "Monday, line 1" },
  { id: "a2", section: "say", text: "Keep this private.", place: "Monday, line 2" },
  { id: "b1", section: "ask", text: "Could my medicine affect sleep?", place: "Friday, line 1" },
  { id: "b2", section: "changed", text: "I wake up at 5 now.", place: "Friday, line 2" },
  { id: "c", section: "changed", text: "Untraceable", place: " " },
];

let bundle: string;
beforeAll(() => {
  const built = Bun.spawnSync([
    process.execPath,
    "build",
    join(import.meta.dir, "jan-visit.fixture.ts"),
    "--target",
    "browser",
    "--define",
    'process.env={"NODE_ENV":"production"}',
    "--loader",
    ".css:text",
  ]);
  if (!built.success) throw new Error(built.stderr.toString());
  bundle = built.stdout.toString();
}, 60000);

async function addStyles(page: import("@playwright/test").Page) {
  for (const file of ["app/globals.css", "components/flow/flow.css"]) {
    const css = await Bun.file(join(web, file)).text();
    await page.addStyleTag({ content: css.replace(/^@import .*$/gm, "") });
  }
}

// Read only Chromium's PDF subset for this ASCII fixture. Follow page content
// streams and font maps so hidden DOM text and PDF metadata cannot satisfy the test.
function printedText(pdf: Buffer) {
  const objects = new Map<string, string>();
  for (const [, id, body] of pdf.toString("latin1").matchAll(/^(\d+) 0 obj\n([\s\S]*?)\nendobj/gm)) {
    objects.set(id, body);
  }
  function stream(id: string) {
    const body = objects.get(id)!;
    const bytes = body.slice(body.indexOf("stream\n") + 7, body.lastIndexOf("endstream"));
    return body.includes("/FlateDecode") ? inflateSync(Buffer.from(bytes, "latin1")).toString() : bytes;
  }

  const fonts = new Map<string, Map<number, string>>();
  for (const [id, body] of objects) {
    const ref = body.match(/\/ToUnicode (\d+) 0 R/);
    if (!ref) continue;
    const glyphs = new Map<number, string>();
    // A bfchar maps one glyph. A bfrange maps consecutive glyphs from a starting code point.
    for (const [, first, second, third] of stream(ref[1]).matchAll(/^<(\w+)> <(\w+)>(?: <(\w+)>)?$/gm)) {
      const start = parseInt(first, 16);
      const end = third ? parseInt(second, 16) : start;
      const code = parseInt(third ?? second, 16);
      for (let i = start; i <= end; i++) glyphs.set(i, String.fromCodePoint(code + i - start));
    }
    fonts.set(id, glyphs);
  }

  let text = "";
  for (const page of objects.values()) {
    const contents = page.match(/\/Contents (\d+) 0 R/);
    if (!contents || !page.includes("/Type /Page\n")) continue;
    const resources = new Map<string, string>();
    for (const [, name, id] of page.matchAll(/\/(F\d+) (\d+) 0 R/g)) resources.set(name, id);
    let font: Map<number, string> | undefined;
    for (const [, name, hex] of stream(contents[1]).matchAll(/\/(F\d+) [\d.]+ Tf|<([0-9A-Fa-f]+)> Tj/g)) {
      if (name) font = fonts.get(resources.get(name)!);
      else for (const glyph of hex.match(/.{4}/g)!) text += font?.get(parseInt(glyph, 16)) ?? "�";
    }
    text += "\n";
  }
  return text;
}

for (const width of [390, 1280]) {
  test(`Appointment at ${width}: only chosen words and sources survive into large text and print`, async () => {
    const browser = await launchChrome({ args: ["--no-sandbox"] });
    try {
      const page = await browser.newPage({
        viewport: { width, height: 844 },
        reducedMotion: "reduce",
        colorScheme: width === 390 ? "dark" : "light",
      });
      page.setDefaultTimeout(4000);
      await page.setContent(`<!doctype html><meta name="color-scheme" content="light dark">
        <aside>Other private notes</aside><main class="tf" data-tempo-flow data-zen-theme="${width === 390 ? "dark" : "light"}" style="display:block"></main>`);
      await addStyles(page);
      await page.evaluate((data) => {
        Object.assign(window, { appointmentLines: data });
      }, lines);
      await page.addScriptTag({ content: bundle });
      const sheet = page.getByRole("article", { name: "Appointment" });
      await sheet.waitFor();
      expect(await sheet.locator("h3").allTextContents()).toEqual([
        "What I want to say",
        "What I want to ask",
        "What changed",
      ]);
      const checkLines = async (expected: AppointmentLine[]) => {
        expect(await sheet.locator("section p").allTextContents()).toEqual(
          expected.map((l) => l.text)
        );
        expect(await sheet.locator("section bdi").allTextContents()).toEqual(
          expected.map((l) => l.place)
        );
        for (const [i, key] of ["say", "ask", "changed"].entries()) {
          const section = sheet.locator("section").nth(i);
          expect(await section.locator("p").allTextContents()).toEqual(
            expected.filter((line) => line.section === key).map((line) => line.text)
          );
        }
      };
      await checkLines(lines.slice(0, 4));
      expect(await sheet.getByText("Lines without a source were left out.").count()).toBe(1);
      expect(await sheet.innerHTML()).not.toContain("Untraceable");
      if (process.env.TEMPO_VISIT_EVIDENCE) {
        await page.screenshot({
          path: join(process.env.TEMPO_VISIT_EVIDENCE, width + ".png"),
          fullPage: true,
        });
      }
      const remove = sheet.getByRole("button", { name: /Remove line 2/ });
      await remove.focus();
      await page.keyboard.press("Enter");
      const kept = [lines[0], lines[2], lines[3]];
      await checkLines(kept);
      expect(await sheet.getByRole("status").innerText()).toContain("1 line removed.");
      const size = () =>
        sheet
          .locator("section p")
          .first()
          .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
      const normal = await size();
      await page.keyboard.press("Tab");
      await page.keyboard.press("Space");
      await sheet.locator('[aria-pressed="true"]').waitFor();
      expect(await size()).toBeGreaterThan(normal);
      expect(await sheet.getByRole("button", { name: "Undo removal" }).isVisible()).toBe(true);
      await checkLines(kept);
      expect(await sheet.innerHTML()).not.toContain("Keep this private");
      expect(await sheet.innerHTML()).not.toContain("Monday, line 2");
      await page.addStyleTag({ content: "html { font-size: 200% }" });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      await sheet.getByRole("button", { name: "Print" }).click();
      expect(await page.locator("body").getAttribute("data-printed")).toBe("yes");
      await page.emulateMedia({ media: "print" });
      await checkLines(kept);
      const printed = await page.locator("body").innerText();
      for (const line of kept) {
        expect(printed).toContain(line.text);
        expect(printed).toContain(line.place);
      }
      expect(printed.replace(/\s+/g, " ").trim()).toBe(
        "Appointment What I want to say My hands shake after lunch. From Monday, line 1 " +
          "What I want to ask Could my medicine affect sleep? From Friday, line 1 " +
          "What changed I wake up at 5 now. From Friday, line 2"
      );
      const pdf = await page.pdf({ format: "A4" });
      expect(pdf.toString("latin1").match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
      if (process.env.TEMPO_VISIT_EVIDENCE) {
        await Bun.write(join(process.env.TEMPO_VISIT_EVIDENCE, width + ".pdf"), pdf);
      }
      await page.emulateMedia({ media: "screen" });
      await sheet.getByRole("button", { name: "Large text" }).click();
      await checkLines(kept);
      await sheet.getByRole("button", { name: "Undo removal" }).click();
      await checkLines(lines.slice(0, 4));
      for (let i = 0; i < 4; i++)
        await sheet
          .getByRole("button", { name: /Remove line/ })
          .first()
          .click();
      expect(await sheet.getByRole("button", { name: "Print" }).isDisabled()).toBe(true);
    } finally {
      await browser.close();
    }
  }, 30000);

  test(`Appointment at ${width}: every line prints across pages inside the app`, async () => {
    const selection = Array.from({ length: 40 }, (_, i): AppointmentLine => ({
      id: String(i),
      section: i < 14 ? "say" : i < 27 ? "ask" : "changed",
      text: `Entry${i} I noticed this at the start of the month.`,
      place: `Source${i}`,
    }));
    const browser = await launchChrome({ args: ["--no-sandbox"] });
    try {
      for (const path of ["/note", "/today"]) {
        const page = await browser.newPage({ viewport: { width, height: 844 }, reducedMotion: "reduce" });
        await page.route("**/*", (route) => route.request().url() === "http://localhost/"
          ? route.fulfill({ contentType: "text/html", body: "<!doctype html><body></body>" })
          : route.abort());
        await page.goto("http://localhost/");
        await addStyles(page);
        await page.addScriptTag({ content: bundle });
        await page.waitForFunction(() => window.reviewFixture);
        await page.evaluate((path) => window.reviewFixture.open(path), path);
        if (path === "/note") await page.getByLabel("Toggle").waitFor();
        else await page.locator(".today-main").first().waitFor();
        await page.evaluate((data) => window.mountAppointment(data), selection);
        await page.locator(".content .appointment .visit-line").nth(39).waitFor();
        // innerText includes clipped lines. Check the actual A4 output instead.
        const pdf = await page.pdf({ format: "A4" });
        const text = printedText(pdf);
        expect(text.match(/Entry\d+|Source\d+/g)).toEqual(
          selection.flatMap((line) => [`Entry${line.id}`, line.place])
        );
        expect(text).toContain("What changed");
        for (const line of selection) expect(text).toContain(line.text);
        expect(pdf.toString("latin1").match(/\/Type\s*\/Page\b/g)!.length).toBeGreaterThan(1);
        await page.close();
      }
    } finally {
      await browser.close();
    }
  }, 60000);
}
