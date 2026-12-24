// The shared controls of the Workspace: components/flow/ui.tsx keeps its names and props, and draws the
// parts in components/ui. Real browser, real components, the CSS that Tailwind makes from globals.css.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Browser, chromium, expect as browserExpect, type Page } from "@playwright/test";
import { spawnSync } from "bun";
import { Area, Empty, Field, Select } from "../../apps/web/components/flow/ui";
import { createElement as h } from "../../apps/web/node_modules/react";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";

// The same patience as the walk: the machine that runs this can be busy.
const seen = browserExpect.configure({ timeout: 15000 });
const web = join(import.meta.dir, "../../apps/web");
const flow = join(web, "components/flow");
const read = (path: string) => readFileSync(path, "utf8");

const fixture = `
  /** @jsxRuntime classic */
  /** @jsx React.createElement */
  /** @jsxFrag React.Fragment */
  import React, { useState } from "${web}/node_modules/react";
  import { createRoot } from "${web}/node_modules/react-dom/client";
  import * as ui from "${flow}/ui";
  import { Combobox } from "${web}/components/ui/combobox";
  import { DatePicker } from "${web}/components/ui/date-picker";
  const { Area, Button, Context, Empty, Field, Form, Links, Missing, Remove, Select, Sheet, To } = ui;
  window.log = []; window.sent = [];
  const levels = { "": "None", low: "Low", high: "High" };
  function All() {
    const [busy, setBusy] = useState(false);
    const [failure, setFailure] = useState();
    const [tick, redraw] = useState(0);
    const [level, setLevel] = useState("high");
    const [pair, setPair] = useState({ items: { a: "Apple", b: "Bread" }, value: "b" });
    const [dial, setDial] = useState(5);
    const [open, setOpen] = useState(false);
    const [city, setCity] = useState("haifa");
    const [day, setDay] = useState("2026-12-24");
    Object.assign(window, { setBusy, setFailure, redraw, setPair, setLevel });
    const view = { screen: "tasks", mock: true, failure, go: (...to) => window.log.push(["go", ...to]),
      run: async (write, after) => { await write(); after?.(); } };
    return <Context.Provider value={view}><div className="content"><fieldset disabled={busy} data-tick={tick}>
      <Form className="first" label="Save it" clear submit={async (d) => { window.sent.push(Object.fromEntries(d)); }}>
        <Field label="Title" name="title" required maxLength={20} />
        <Field label="Day" name="day" type="date" min="2026-01-01" max="2026-12-31" defaultValue="2026-12-24" />
        <Area label="Words" name="words" rows={6} />
        <Select label="Level" name="level" items={levels} />
        <Select label="Size" name="size" items={{ 1: "One", 2: "Two" }} defaultValue={2} />
        <Select label="Kept" name="kept" items={levels} value={level} onChange={(e) => { window.log.push(["kept", e.target.value, e.target.name]); setLevel(e.target.value); }} />
        <Select label="Shut" name="shut" items={levels} disabled defaultValue="low" />
      </Form>
      <Select label="Pair" items={pair.items} value={pair.value} onChange={(e) => window.log.push(["pair", e.target.value])} />
      <Field label={"Dial " + dial} type="range" min={0} max={10} value={dial} onChange={(e) => setDial(Number(e.target.value))} />
      <Links segmented to={["tasks", "priority"]} />
      <Links primary="newPage" to={["newPage", "daily"]} />
      <div className="line">
        <Button className="primary" onClick={() => window.log.push(["primary"])}>Primary</Button>
        <Button>Quiet</Button><Button className="link">Link</Button><Button className="text">Text</Button><Button aria-label="Icon"><svg width={20} height={20} /></Button>
        <Button aria-pressed>Pressed</Button><Button disabled onClick={() => window.log.push(["off"])}>Off</Button>
        <Remove onClick={async () => window.log.push(["remove"])} />
        <To screen="page" id="7">Open it</To>
      </div>
      <Empty /><Empty action={{ label: "Write one", onClick: () => window.log.push(["write"]) }}>No pages yet.</Empty>
      <Missing back="notes" />
      <Combobox label="City" name="city" value={city} onValueChange={setCity} items={[{ value: "haifa", label: "Haifa" }, { value: "eilat", label: "Eilat" }]} />
      <DatePicker label="Planned for" name="planned" value={day} onValueChange={setDay} min="2026-12-10" />
      <Button onClick={() => setOpen(true)}>Open sheet</Button>
      {open && <Sheet label="Details" close={() => setOpen(false)}><Field label="Inside" name="inside" /><Select label="Pick" items={levels} /></Sheet>}
    </fieldset></div></Context.Provider>;
  }
  createRoot(document.querySelector("main")).render(<All />);
`;

let browser: Browser;
let js = "";
let css = "";
beforeAll(async () => {
  // Bundled in its own process, so it shares nothing with the other tests of this run.
  const folder = mkdtempSync(join(tmpdir(), "wave-parts-"));
  try {
    writeFileSync(join(folder, "fixture.tsx"), fixture);
    const made = spawnSync([
      process.execPath, "build", join(folder, "fixture.tsx"), "--target", "browser", "--minify",
      "--define", 'process.env={"NODE_ENV":"production"}',
    ]);
    if (!made.success) throw new Error(made.stderr.toString());
    js = made.stdout.toString();
  } finally {
    rmSync(folder, { recursive: true });
  }
  const load = createRequire(join(web, "package.json"));
  const from = join(web, "app/globals.css");
  const made = await load("postcss")([load("@tailwindcss/postcss")({ base: web })]).process(read(from), { from });
  css = [
    made.css,
    read(join(web, "../../packages/ui/src/theme/tempo-flow-tokens.css")),
    read(join(flow, "flow.css")).replaceAll(/@import .*;/g, ""),
  ].join("\n");
  browser = await chromium.launch({
    executablePath: [chromium.executablePath(), "/usr/bin/chromium", "/usr/bin/google-chrome", Bun.which("chromium") ?? ""].find(existsSync),
    args: ["--no-sandbox"],
  });
}, 60000);
afterAll(async () => {
  await browser?.close();
});

type Win = {
  log: unknown[][];
  sent: Record<string, string>[];
  setBusy: (busy: boolean) => void;
  setFailure: (code: string) => void;
  redraw: (n: number) => void;
  setLevel: (value: string) => void;
  setPair: (pair: { items: Record<string, string>; value: string }) => void;
};

async function open(width = 1280, theme = "light") {
  const page = await browser.newPage({ viewport: { width, height: 844 }, hasTouch: width === 390 });
  page.setDefaultTimeout(15000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.route("**/*", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html><body><main class="tf" data-tempo-flow data-zen-theme="${theme}" style="display:block"></main></body></html>`,
    })
  );
  await page.goto("http://127.0.0.1/");
  await page.addStyleTag({ content: css });
  await page.addScriptTag({ content: js, type: "module" });
  await page.getByRole("button", { name: "Open sheet" }).waitFor();
  return {
    page,
    log: () => page.evaluate(() => (window as unknown as Win).log),
    sent: () => page.evaluate(() => (window as unknown as Win).sent),
    list: (name: string) => page.getByRole("combobox", { name, exact: true }),
    close: async () => {
      expect(errors).toEqual([]);
      await page.close();
    },
  };
}
const option = (page: Page, name: string) => page.getByRole("option", { name, exact: true });

describe("what the server draws", () => {
  test("a list shows its value before any script runs, and a wrong value shows the first one", () => {
    const items = { "": "None", low: "Low" };
    const draw = (value?: string) => renderToStaticMarkup(h(Select, { label: "Level", items, value, onChange: () => {} }));
    expect(draw("low")).toContain(">Low</span>");
    expect(draw("gone")).toContain(">None</span>");
    expect(draw("low")).toContain('role="combobox"');
  });
  test("fields keep their direction, and Empty keeps its old use", () => {
    expect(renderToStaticMarkup(h(Field, { label: "A", type: "time" }))).toContain('dir="ltr"');
    expect(renderToStaticMarkup(h(Field, { label: "A" }))).toContain('dir="auto"');
    expect(renderToStaticMarkup(h(Field, { label: "A", dir: "ltr" }))).toContain('dir="ltr"');
    expect(renderToStaticMarkup(h(Area, { label: "A" }))).toMatch(/dir="auto" rows="5"|rows="5" dir="auto"/);
    expect(renderToStaticMarkup(h(Empty, null, "No plans yet."))).toContain("No plans yet.");
    expect(renderToStaticMarkup(h(Empty))).not.toContain("<button");
  });
  test("the parts use tokens, one primitive base and no second theme", () => {
    const folder = join(web, "components/ui");
    const all = readdirSync(folder).map((name) => read(join(folder, name))).join("\n");
    expect(all).not.toMatch(/#[0-9a-f]{3,8}\b|\b(?:rgb|hsl|oklch)\(|(?:bg|text|border)-(?:white|black|gray|zinc|slate|neutral)/i);
    expect(all).not.toMatch(/@base-ui|next-themes|recharts|\bdark:/);
    expect(read(join(flow, "ui.tsx"))).not.toMatch(/<(?:select|input|textarea|button|dialog)[\s>]/);
  });
});

describe("forms", () => {
  test("a form sends every value under its name, and a control that is off is not sent", async () => {
    const t = await open();
    await t.page.getByLabel("Title", { exact: true }).fill("Talk");
    await t.page.getByLabel("Words", { exact: true }).fill("two\nlines");
    await t.page.getByRole("button", { name: "Save it" }).click();
    expect(await t.sent()).toEqual([
      { title: "Talk", day: "2026-12-24", words: "two\nlines", level: "", size: "2", kept: "high" },
    ]);
    await t.close();
  }, 60000);
  test("required, min and max still stop a form", async () => {
    const t = await open();
    await t.page.getByRole("button", { name: "Save it" }).click();
    expect(await t.sent()).toEqual([]);
    const day = t.page.getByLabel("Day", { exact: true });
    await t.page.getByLabel("Title", { exact: true }).fill("Talk");
    await day.fill("2027-02-01");
    await t.page.getByRole("button", { name: "Save it" }).click();
    expect(await t.sent()).toEqual([]);
    expect(await day.evaluate((el: HTMLInputElement) => [el.min, el.max, el.validity.rangeOverflow])).toEqual(["2026-01-01", "2026-12-31", true]);
    await t.close();
  }, 60000);
  test("after a save the form is empty again, and a list the screen controls keeps its value", async () => {
    const t = await open();
    await t.page.getByLabel("Title", { exact: true }).fill("Talk");
    await t.list("Level").click();
    await option(t.page, "Low").click();
    await t.list("Kept").click();
    await option(t.page, "Low").click();
    await t.page.getByRole("button", { name: "Save it" }).click();
    await t.page.waitForFunction(() => (window as unknown as Win).sent.length === 1);
    expect((await t.sent())[0]).toMatchObject({ level: "low", kept: "low" });
    await t.page.waitForTimeout(100);
    expect(await t.page.getByLabel("Title", { exact: true }).inputValue()).toBe("");
    await seen(t.list("Level")).toHaveText("None");
    await seen(t.list("Kept")).toHaveText("Low");
    expect(await t.log()).toEqual([["kept", "low", "kept"]]);
    await t.close();
  }, 60000);
  test("typed text and the caret stay when the screen draws again", async () => {
    const t = await open();
    const title = t.page.getByLabel("Title", { exact: true });
    await title.pressSequentially("Half a wo");
    await t.page.evaluate(() => (window as unknown as Win).redraw(1));
    await t.page.locator("fieldset[data-tick='1']").waitFor();
    await t.page.keyboard.type("rd");
    expect(await title.inputValue()).toBe("Half a word");
    await t.close();
  }, 60000);
  test("while a save runs, everything is off", async () => {
    const t = await open();
    await t.page.evaluate(() => (window as unknown as Win).setBusy(true));
    await t.page.locator("fieldset:disabled").waitFor();
    for (const control of [t.list("Level"), t.page.getByLabel("Title", { exact: true }), t.page.getByRole("button", { name: "Quiet" })])
      expect(await control.isDisabled()).toBe(true);
    await t.close();
  }, 60000);
});

describe("the list", () => {
  test("by keyboard: arrows, letters, Enter and Escape", async () => {
    const t = await open();
    // While the list is open, the rest of the page is hidden from screen readers, so find it by its place.
    const level = t.page.locator("label", { hasText: "Level" }).locator("[data-slot=select-trigger]");
    await level.focus();
    await t.page.keyboard.press("ArrowDown");
    await seen(option(t.page, "None")).toBeFocused();
    expect(await level.getAttribute("aria-expanded")).toBe("true");
    await t.page.keyboard.press("Escape");
    await option(t.page, "High").waitFor({ state: "detached" });
    await seen(level).toHaveText("None");
    await seen(level).toBeFocused();
    await t.page.keyboard.press("Enter");
    // The focus moves just after each key, so see it arrive before the next one.
    await seen(option(t.page, "None")).toBeFocused();
    await t.page.keyboard.press("ArrowDown");
    await seen(option(t.page, "Low")).toBeFocused();
    await t.page.keyboard.press("ArrowDown");
    await seen(option(t.page, "High")).toBeFocused();
    await t.page.keyboard.press("Enter");
    await seen(level).toHaveText("High");
    await t.page.keyboard.press("l");
    await seen(level).toHaveText("Low");
    await t.close();
  }, 60000);
  test("new choices and a new value together never call the screen or lose the value", async () => {
    const t = await open();
    await t.page.evaluate(() => (window as unknown as Win).setPair({ items: { c: "Corn", d: "Dates" }, value: "d" }));
    await t.page.getByText("Dates", { exact: true }).waitFor();
    await t.page.evaluate(() => (window as unknown as Win).setLevel("low"));
    await t.page.waitForTimeout(150);
    await seen(t.list("Pair")).toHaveText("Dates");
    await seen(t.list("Kept")).toHaveText("Low");
    expect(await t.log()).toEqual([]);
    await t.close();
  }, 60000);
  test("pressing the words focuses the list and does not open it", async () => {
    const t = await open();
    await t.page.getByText("Level", { exact: true }).click();
    await seen(t.list("Level")).toBeFocused();
    expect(await t.page.getByRole("option").count()).toBe(0);
    expect(await t.list("Shut").isDisabled()).toBe(true);
    await t.close();
  }, 60000);
  test("at 390 a thumb can use it, and nothing goes past the edge", async () => {
    const t = await open(390);
    await t.list("Level").tap();
    const high = option(t.page, "High");
    await high.waitFor();
    // It grows into place once. Measure it when it stands still.
    await t.page.waitForFunction(() => document.getAnimations().length === 0);
    const box = await high.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(390);
    await high.tap();
    await seen(t.list("Level")).toHaveText("High");
    expect(await t.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await t.close();
  }, 60000);
});

describe("buttons, links and empty places", () => {
  test("they do what the screen asked, and one that is off does nothing", async () => {
    const t = await open();
    const press = (name: string) => t.page.getByRole("button", { name, exact: true }).first().click();
    await press("Primary");
    await press("Remove");
    await press("Open it");
    await press("Write one");
    await press("Go back");
    await t.page.getByRole("button", { name: "Off" }).click({ force: true });
    expect(await t.log()).toEqual([["primary"], ["remove"], ["go", "page", "7"], ["write"], ["go", "notes", undefined]]);
    expect(await t.page.locator(".segmented [aria-current=page]").allTextContents()).toEqual(["Tasks"]);
    expect(await t.page.getByRole("button", { name: "Pressed" }).getAttribute("aria-pressed")).toBe("true");
    expect(await t.page.getByRole("button", { name: "Quiet" }).getAttribute("type")).toBe("button");
    // An icon keeps the size the screen gave it.
    expect((await t.page.getByRole("button", { name: "Icon" }).locator("svg").boundingBox())!.width).toBe(20);
    await t.close();
  }, 60000);
  test("the dial has its name and moves by keyboard, not past its ends", async () => {
    const t = await open();
    const dial = t.page.getByRole("slider", { name: "Dial 5" });
    await dial.focus();
    await t.page.keyboard.press("ArrowRight");
    const moved = t.page.getByRole("slider", { name: "Dial 6" });
    await moved.waitFor();
    await t.page.keyboard.press("End");
    await t.page.keyboard.press("ArrowRight");
    expect(await t.page.getByRole("slider", { name: "Dial 10" }).getAttribute("aria-valuenow")).toBe("10");
    await t.close();
  }, 60000);
});

describe("the sheet", () => {
  test("it takes the focus, keeps it, keeps typed text, and gives the focus back", async () => {
    const t = await open();
    const opener = t.page.getByRole("button", { name: "Open sheet" });
    await opener.focus();
    await t.page.keyboard.press("Enter");
    const sheet = t.page.getByRole("dialog", { name: "Details" });
    await sheet.waitFor();
    for (let i = 0; i < 6; i++) {
      expect(await sheet.evaluate((el) => el.contains(document.activeElement))).toBe(true);
      await t.page.keyboard.press("Tab");
    }
    await sheet.getByLabel("Inside", { exact: true }).fill("Keep me");
    await t.page.mouse.click(5, 5);
    expect(await sheet.getByLabel("Inside", { exact: true }).inputValue()).toBe("Keep me");
    await sheet.getByRole("combobox", { name: "Pick" }).click();
    await option(t.page, "Low").waitFor();
    await t.page.keyboard.press("Escape");
    expect(await sheet.isVisible()).toBe(true);
    await t.page.evaluate(() => (window as unknown as Win).setFailure("validation"));
    await sheet.getByRole("alert").waitFor();
    await t.page.keyboard.press("Escape");
    await sheet.waitFor({ state: "detached" });
    await seen(opener).toBeFocused();
    await t.close();
  }, 60000);
  test("while a save runs, the sheet is off too", async () => {
    const t = await open();
    await t.page.getByRole("button", { name: "Open sheet" }).click();
    await t.page.getByRole("dialog").waitFor();
    await t.page.evaluate(() => (window as unknown as Win).setBusy(true));
    await t.page.locator("fieldset:disabled").waitFor();
    expect(await t.page.getByLabel("Inside", { exact: true }).isDisabled()).toBe(true);
    await t.close();
  }, 60000);
});

test("the search list and the day picker work by keyboard, and refuse a day before the first", async () => {
  const t = await open();
  await t.page.getByRole("combobox", { name: "City: Haifa" }).focus();
  await t.page.keyboard.press("Enter");
  await t.page.getByRole("combobox", { name: "City", exact: true }).last().waitFor();
  await t.page.keyboard.type("eil");
  await t.page.keyboard.press("Enter");
  await t.page.getByRole("combobox", { name: "City: Eilat" }).waitFor();
  expect(await t.page.locator("input[name=city]").inputValue()).toBe("eilat");
  await t.page.getByRole("button", { name: /^Planned for: Thu/ }).click();
  await t.page.getByRole("grid").waitFor();
  expect(await t.page.locator("[data-slot=calendar] td[data-day='2026-12-09'] button").isDisabled()).toBe(true);
  await t.page.locator("[data-slot=calendar] td[data-day='2026-12-24'] button").focus();
  await t.page.keyboard.press("ArrowRight");
  await t.page.keyboard.press("Enter");
  await t.page.getByRole("button", { name: /^Planned for: Fri/ }).waitFor();
  expect(await t.page.locator("input[name=planned]").inputValue()).toBe("2026-12-25");
  await t.close();
}, 60000);

/** Contrast of every text on the page against what is really behind it. */
function faint() {
  const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
  const over = (colors: string[]) => {
    canvas.clearRect(0, 0, 1, 1);
    for (const color of colors) {
      canvas.fillStyle = color;
      canvas.fillRect(0, 0, 1, 1);
    }
    const lum = [...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v) => {
      const s = v / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * lum[0] + 0.7152 * lum[1] + 0.0722 * lum[2];
  };
  const low: string[] = [];
  let seen = 0;
  const walker = document.createTreeWalker(document.querySelector(".tf")!, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node.parentElement!;
    if (!node.textContent?.trim() || el.closest("[aria-hidden=true],select,option") || !el.getClientRects().length) continue;
    const behind: string[] = [];
    for (let up: Element | null = el; up; up = up.parentElement) behind.unshift(getComputedStyle(up).backgroundColor);
    const [a, b] = [over(behind), over([...behind, getComputedStyle(el).color])];
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    seen++;
    if (ratio < 4.5) low.push(`${node.textContent.trim()} ${ratio.toFixed(2)}`);
  }
  return { seen, low };
}
for (const theme of ["light", "dark"])
  test(`${theme}: text is at least 4.5 to 1, focus shows on every control, controls are 44 high`, async () => {
    const t = await open(390, theme);
    const { seen: texts, low } = await t.page.evaluate(faint);
    expect(texts).toBeGreaterThan(30);
    expect(low).toEqual([]);
    const small = await t.page.locator(":is(button, input, textarea)[data-slot]").evaluateAll((all) =>
      all.filter((el) => el.getBoundingClientRect().height < 44).map((el) => el.textContent || el.getAttribute("name"))
    );
    expect(small).toEqual([]);
    await t.page.locator("body").press("Tab");
    const names = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const at = await t.page.evaluate(() => {
        const el = document.activeElement as HTMLElement;
        if (el === document.body) return null;
        const style = getComputedStyle(el);
        return { slot: el.dataset.slot ?? "", name: el.getAttribute("name") ?? el.textContent, style: style.outline, ring: style.outlineStyle !== "none" && Number.parseFloat(style.outlineWidth) >= 2 };
      });
      if (at) {
        names.add(at.slot);
        expect(at).toMatchObject({ ring: true });
      }
      await t.page.keyboard.press("Tab");
    }
    for (const slot of ["button", "input", "textarea", "select-trigger", "slider-thumb"]) expect(names).toContain(slot);
    await t.page.getByRole("button", { name: "Open sheet" }).click();
    await t.page.getByRole("combobox", { name: "Pick" }).click();
    await option(t.page, "Low").waitFor();
    await t.page.waitForTimeout(300);
    expect((await t.page.evaluate(faint)).low).toEqual([]);
    await t.close();
  }, 60000);
