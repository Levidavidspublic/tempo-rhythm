// The shared controls of the Workspace: components/flow/ui.tsx keeps its names and props, and draws the
// parts in components/ui. Real browser, real components, the CSS that Tailwind makes from globals.css.
import { fixtureScript } from "./fixture-script";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { type Browser, chromium, expect as browserExpect, type Page } from "@playwright/test";
import { spawnSync } from "bun";
import { Area, Empty, Field, Loading, Problem, Select } from "../../apps/web/components/flow/ui";
import { createElement as h } from "../../apps/web/node_modules/react";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";
import { tempoWaveColors, tempoWaveColorsDark } from "../../packages/ui/src/theme/tokens";
import { launchChrome } from "./launch-chrome";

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
  const { Area, Button, Context, Empty, Field, Form, Links, Missing, Select, Sheet, To } = ui;
  // The app takes things away with useRemovalRows now. The plain red button is still one to look at.
  function Remove({ onClick }) {
    const { run } = ui.useFlow();
    return <Button className="remove" onClick={() => run(onClick)}>Remove</Button>;
  }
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

// Every part that has a value, by itself: one form for each, one that is off, and one inside a fieldset that is off.
const values = `
  /** @jsxRuntime classic */
  /** @jsx React.createElement */
  /** @jsxFrag React.Fragment */
  import React, { useState } from "${web}/node_modules/react";
  import { createRoot } from "${web}/node_modules/react-dom/client";
  import { Context, Field, Select as List } from "${flow}/ui";
  import { Checkbox } from "${web}/components/ui/checkbox";
  import { Combobox } from "${web}/components/ui/combobox";
  import { DatePicker } from "${web}/components/ui/date-picker";
  import { Progress } from "${web}/components/ui/progress";
  import { RadioGroup, RadioGroupItem } from "${web}/components/ui/radio-group";
  import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "${web}/components/ui/select";
  import { Slider } from "${web}/components/ui/slider";
  import { Switch } from "${web}/components/ui/switch";
  import { Tabs, TabsContent, TabsList, TabsTrigger } from "${web}/components/ui/tabs";
  import { ToggleGroup, ToggleGroupItem } from "${web}/components/ui/toggle-group";
  const towns = [{ value: "haifa", label: "Haifa" }, { value: "eilat", label: "Eilat" }];
  const Town = (p) => { const [v, set] = useState("haifa"); return <Combobox label="Town" name="town" items={towns} value={v} onValueChange={set} {...p} />; };
  const Day = (p) => { const [v, set] = useState("2026-12-24"); return <DatePicker label="Day" name="day" value={v} onValueChange={set} {...p} />; };
  const Held = (p) => { const [v, set] = useState(4); return <Field label="Held" name="held" type="range" min={0} max={10} value={v} onChange={(e) => set(Number(e.target.value))} {...p} />; };
  const parts = {
    range: (p) => <Field label="Range" name="range" type="range" min={2} max={8} {...p} />,
    set: (p) => <Field label="Set" name="set" type="range" min={0} max={10} defaultValue={7} {...p} />,
    held: (p) => <Held {...p} />,
    plain: (p) => <Slider aria-label="Plain" name="plain" {...p} />,
    pair: (p) => <Slider aria-label="Pair" name="pair" defaultValue={[20, 60]} {...p} />,
    list: (p) => <List label="List" name="list" items={{ a: "Ann", b: "Ben" }} defaultValue="b" {...p} />,
    select: (p) => <Select name="select" defaultValue="b" {...p}><SelectTrigger aria-label="Select"><SelectValue /></SelectTrigger>
      <SelectContent><SelectItem value="a">Ann</SelectItem><SelectItem value="b">Ben</SelectItem></SelectContent></Select>,
    ticked: (p) => <Checkbox aria-label="Ticked" name="ticked" value="yes" defaultChecked {...p} />,
    empty: (p) => <Checkbox aria-label="Empty" name="empty" {...p} />,
    on: (p) => <Switch aria-label="On" name="on" defaultChecked {...p} />,
    off: (p) => <Switch aria-label="Off" name="off" {...p} />,
    radio: (p) => <RadioGroup aria-label="Radio" name="radio" defaultValue="b" {...p}><RadioGroupItem value="a" aria-label="Ann" /><RadioGroupItem value="b" aria-label="Ben" /></RadioGroup>,
    unset: (p) => <RadioGroup aria-label="Unset" name="unset" {...p}><RadioGroupItem value="a" aria-label="Ann" /><RadioGroupItem value="b" aria-label="Ben" /></RadioGroup>,
    town: (p) => <Town {...p} />,
    day: (p) => <Day {...p} />,
  };
  function Values() {
    return <Context.Provider value={{ screen: "tasks", mock: true }}><div className="content">
      {Object.entries(parts).map(([name, draw]) => <React.Fragment key={name}>
        <form id={name}>{draw({})}</form>
        <form id={name + "-off"}>{draw({ disabled: true })}</form>
        <form id={name + "-shut"}><fieldset disabled>{draw({})}</fieldset></form>
      </React.Fragment>)}
      <form id="none"><Tabs defaultValue="b"><TabsList><TabsTrigger value="a">Ann</TabsTrigger><TabsTrigger value="b">Ben</TabsTrigger><TabsTrigger value="c" disabled>Cat</TabsTrigger></TabsList>
        <TabsContent value="a">About Ann</TabsContent><TabsContent value="b">About Ben</TabsContent></Tabs>
        <Field label="Odd" id="odd" className="mine" dir="rtl" aria-describedby="why" type="range" min={0} max={5} step={2} />
        <ToggleGroup type="single" defaultValue="b" aria-label="Toggles"><ToggleGroupItem value="a">One</ToggleGroupItem><ToggleGroupItem value="b">Two</ToggleGroupItem></ToggleGroup></form>
      <Progress aria-label="Some" value={2} max={4} /><Progress aria-label="Percent" value={30} />
      <Progress aria-label="Under" value={-3} max={4} /><Progress aria-label="Over" value={9} max={4} />
      <Progress aria-label="Zero" value={0} max={4} /><Progress aria-label="No tasks" value={0} max={0} />
      <Progress aria-label="Waiting" max={4} /><Progress aria-label="Null" value={null} />
    </div></Context.Provider>;
  }
  createRoot(document.querySelector("main")).render(<Values />);
`;

// The Workspace itself. With window.hold on, a save has to wait for let(), and so has the reload after it.
const slow = `
  /** @jsxRuntime classic */
  /** @jsx React.createElement */
  import React from "${web}/node_modules/react";
  import { createRoot } from "${web}/node_modules/react-dom/client";
  import { LocaleProvider } from "${web}/components/providers/LocaleProvider";
  import { ThemeProvider } from "${web}/components/providers/ThemeProvider";
  import { Workspace } from "${flow}/App";
  import { practice } from "${web}/lib/insforge/flow/practice";
  const { client, account, signOut } = practice();
  const uid = account.user.id;
  account.profile = await client.updateProfile(uid, { onboardedAt: 1 });
  for (const title of ["First", "Second", "Third"])
    await client.create(uid, "tasks", { id: crypto.randomUUID(), title, status: "todo", priority: "medium", dueAt: Date.now() });
  const { update, list } = client;
  let held = [];
  const wait = () => window.hold && new Promise((done) => held.push(done));
  window.waiting = () => held.length;
  window.let = () => { const now = held; held = []; for (const done of now) done(); };
  client.update = async (...a) => { await wait(); return update(...a); };
  client.list = async (...a) => { await wait(); if (window.broken) throw new Error("offline"); return list(...a); };
  createRoot(document.querySelector("main")).render(<LocaleProvider><ThemeProvider>
    <Workspace session={{ status: "approved", client, account }} mock path="/tasks" exit={signOut} invalidate={signOut} />
  </ThemeProvider></LocaleProvider>);
`;

let browser: Browser;
let js = "";
let valuesJs = "";
let slowJs = "";
let pageJs = "";
let css = "";
let lookCss = "";
beforeAll(async () => {
  // Bundled in its own process, so it shares nothing with the other tests of this run.
  const folder = mkdtempSync(join(tmpdir(), "wave-parts-"));
  const bundle = (source: string) => {
    writeFileSync(join(folder, "fixture.tsx"), source);
    const made = spawnSync([
      process.execPath, "build", join(folder, "fixture.tsx"), "--target", "browser", "--minify",
      "--define", 'process.env={"NODE_ENV":"production"}', "--loader", ".css:text",
    ]);
    if (!made.success) throw new Error(made.stderr.toString());
    return made.stdout.toString();
  };
  try {
    js = bundle(fixture);
    valuesJs = bundle(values);
    slowJs = bundle(slow);
    pageJs = bundle(`import "${flow}/parts.fixture";`);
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
  // The same with the texture and the letters of the app, for what is measured on a picture.
  const uri = (file: string, type: string) => `url("data:${type};base64,${readFileSync(file).toString("base64")}")`;
  const inline = (file: string): string =>
    read(file)
      .replace(/@import "(\.[^"]+)";/g, (_, path) => inline(join(dirname(file), path)))
      .replace(/url\("(\.[^"]+\.svg)"\)/g, (_, path) => uri(join(dirname(file), path), "image/svg+xml"));
  lookCss = [
    `@font-face { font-family: Newsreader; src: ${uri(join(web, "fonts/newsreader/Newsreader-latin.woff2"), "font/woff2")}; font-weight: 200 800 }
     :root { --font-newsreader: Newsreader; --font-ibm-mono: monospace }`,
    made.css.replace(/url\("?\.\.\/(fonts\/source-sans-3\/[^")]+)"?\)/g, (_: string, path: string) => uri(join(web, path), "font/woff2")),
    read(join(web, "../../packages/ui/src/theme/tempo-flow-tokens.css")),
    inline(join(flow, "flow.css")),
  ].join("\n");
  browser = await launchChrome({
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

async function open(width = 1280, theme = "light", script = js) {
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
  await fixtureScript(page, script);
  await page.locator(".content button").first().waitFor();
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
    expect(renderToStaticMarkup(h(Empty)).match(/[.!?](?=\s|<)/g)).toHaveLength(1);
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
  // Two keys that come right after each other: no wait between them, as when the machine is behind.
  for (const [where, key] of [["Level", "Enter"], ["Level", "Space"], ["Pick", "Enter"]] as const)
    test(`${where}, ${key}: the next key finds the focus on the list's button, not nowhere`, async () => {
      const t = await open();
      if (where === "Pick") await t.page.getByRole("button", { name: "Open sheet" }).press("Enter");
      const list = t.page.locator("label", { hasText: where }).locator("[data-slot=select-trigger]");
      await list.press("Enter");
      await seen(option(t.page, "None")).toBeFocused();
      await t.page.keyboard.press("ArrowDown");
      await seen(option(t.page, "Low")).toBeFocused();
      await t.page.evaluate(() => {
        const keys: string[] = [];
        Object.assign(window, { keys });
        const say = (e: KeyboardEvent) => keys.push(`${e.key} on ${(e.target as HTMLElement).dataset.slot}`);
        document.addEventListener("keydown", say, true);
      });
      const keyboard = await t.page.context().newCDPSession(t.page);
      const send = (type: "keyDown" | "keyUp", name: string, code: number, text?: string) =>
        keyboard.send("Input.dispatchKeyEvent", { type, key: name === "Space" ? " " : name, code: name, windowsVirtualKeyCode: code, ...(type === "keyDown" && text ? { text } : {}) });
      const [code, text] = key === "Enter" ? [13, "\r"] : [32, " "];
      await Promise.all([send("keyDown", key, code, text), send("keyUp", key, code), send("keyDown", "Tab", 9), send("keyUp", "Tab", 9)]);
      await seen(list).toHaveText("Low");
      expect(await t.page.evaluate(() => (window as unknown as { keys: string[] }).keys)).toEqual([
        `${key === "Enter" ? "Enter" : " "} on select-item`,
        "Tab on select-trigger",
      ]);
      await seen(t.page.getByRole("listbox")).toHaveCount(0);
      if (where === "Level") await seen(t.list("Size")).toBeFocused();
      // It is the last control of the sheet, and the sheet keeps the focus.
      else await seen(t.page.getByRole("dialog").locator(":focus")).toHaveCount(1);
      await t.close();
    }, 60000);
  test("the late focus of the list never takes it away from where someone is now", async () => {
    const t = await open(1280, "light", slowJs);
    await t.page.locator(".row").getByRole("button", { name: "Second", exact: true }).press("Enter");
    const sheet = t.page.getByRole("dialog", { name: "Task details" });
    await sheet.getByRole("combobox", { name: "Status", exact: true }).press("Enter");
    await seen(option(t.page, "To do")).toBeFocused();
    // Hold every "a moment later" of the page, so that moment comes between the focus on Save and the key.
    await t.page.evaluate(() => {
      const real = window.setTimeout;
      const held: (() => void)[] = [];
      window.setTimeout = ((run: () => void, ms = 0, ...rest: unknown[]) => (ms ? real(run, ms, ...rest) : held.push(run))) as typeof window.setTimeout;
      Object.assign(window, { later: () => { window.setTimeout = real; for (const run of held) run(); return held.length; } });
    });
    await option(t.page, "Done").press("Enter");
    const save = sheet.getByRole("button", { name: "Save", exact: true });
    await save.focus();
    expect(await t.page.evaluate(() => (window as unknown as { later: () => number }).later())).toBeGreaterThan(0);
    await seen(save).toBeFocused();
    await t.page.keyboard.press("Enter");
    await seen(sheet).toHaveCount(0);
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

describe("the focus after a sheet, with a save that takes its time", () => {
  type Slow = { hold: boolean; broken: boolean; waiting: () => number; let: () => void };
  const saveSlowly = async (page: Page, press: () => Promise<unknown>) => {
    await page.evaluate(() => Object.assign(window, { hold: true }));
    await press();
    const waits = () => page.waitForFunction(() => (window as unknown as Slow).waiting() > 0);
    await waits();
    await page.evaluate(() => (window as unknown as Slow).let());
    await page.getByRole("dialog").waitFor({ state: "detached" });
    await waits();
    // The list still loads: what opened the sheet is off, so this is the moment that went wrong.
    expect(await page.locator(".content > fieldset").getAttribute("aria-busy")).toBe("true");
  };
  const finish = (page: Page, broken = false) =>
    page.evaluate((broken) => {
      Object.assign(window, { hold: false, broken });
      (window as unknown as Slow).let();
    }, broken);
  for (const width of [390, 1280])
    for (const by of ["keyboard", "thumb"] as const) {
      const start = async () => {
        const t = await open(width, "light", slowJs);
        const row = (name: string) => t.page.locator(".row").getByRole("button", { name, exact: true });
        const sheet = t.page.getByRole("dialog", { name: "Task details" });
        const press = async (what: ReturnType<Page["locator"]>) => {
          if (by === "thumb") return width === 390 ? what.tap() : what.click();
          await what.focus();
          await t.page.keyboard.press("Enter");
        };
        const show = async (name: string) => {
          await press(row(name));
          await sheet.waitFor();
        };
        const choose = async (list: string, name: string) => {
          await press(sheet.getByRole("combobox", { name: list, exact: true }));
          await press(option(t.page, name));
          await option(t.page, name).waitFor({ state: "detached" });
        };
        const save = () => saveSlowly(t.page, () => press(sheet.getByRole("button", { name: "Save", exact: true })));
        const rested = () => t.page.locator(".content > fieldset[aria-busy=false]").waitFor();
        return { ...t, row, sheet, press, show, choose, save, rested };
      };
      test(`${width}, ${by}: back on the task after a save, Escape and Close`, async () => {
        const t = await start();
        await t.show("Second");
        await t.choose("Priority", "Low");
        await t.save();
        await finish(t.page);
        await seen(t.row("Second")).toBeFocused();
        await t.show("Second");
        await t.page.keyboard.press("Escape");
        await seen(t.row("Second")).toBeFocused();
        await t.show("Second");
        await t.press(t.sheet.getByRole("button", { name: "Close", exact: true }));
        await seen(t.row("Second")).toBeFocused();
        await t.close();
      }, 60000);
      test(`${width}, ${by}: a task marked done gives the focus to the next one, and the last to the heading`, async () => {
        const t = await start();
        for (const [name, next] of [["Second", "Third"], ["Third", ""], ["First", ""]]) {
          await t.show(name);
          await t.choose("Status", "Done");
          await t.save();
          await finish(t.page);
          await seen(next ? t.row(next) : t.page.getByRole("heading", { name: /^Open ·/ })).toBeFocused();
        }
        await t.close();
      }, 60000);
      test(`${width}, ${by}: who went somewhere else stays there`, async () => {
        const t = await start();
        await t.show("First");
        await t.save();
        const skip = t.page.getByRole("link", { name: "Skip to content" });
        await skip.focus();
        await finish(t.page);
        await t.rested();
        await t.page.waitForTimeout(200);
        await seen(skip).toBeFocused();
        await t.close();
      }, 60000);
    }
  test("a list that could not load again gives the focus to the page, not to nothing", async () => {
    const t = await open(1280, "light", slowJs);
    await t.page.getByRole("button", { name: "First", exact: true }).press("Enter");
    await saveSlowly(t.page, () => t.page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).press("Enter"));
    await finish(t.page, true);
    await t.page.getByRole("alert").waitFor();
    await seen(t.page.locator("#flow-content")).toBeFocused();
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

/** What a form would send, in order. */
const entries = (page: Page, form: string) =>
  page.locator(`form#${form}`).evaluate((el) => [...new FormData(el as HTMLFormElement)].map(([key, value]) => `${key}=${value}`));
const sends = (page: Page, form: string, wanted: string[]) => seen.poll(() => entries(page, form)).toEqual(wanted);
const reset = (page: Page, form: string) => page.locator(`form#${form}`).evaluate((el) => (el as HTMLFormElement).reset());

describe("a value is drawn, said and sent the same", () => {
  for (const width of [390, 1280])
    test(`progress at ${width}: the bar is as long as the value says, and no value looks like waiting`, async () => {
      const t = await open(width, "light", valuesJs);
      const bar = async (name: string) => {
        const el = t.page.getByRole("progressbar", { name, exact: true });
        return el.evaluate((root) => {
          const [all, part] = [root, root.firstElementChild!].map((e) => e.getBoundingClientRect());
          const shown = Math.max(0, Math.min(all.right, part.right) - Math.max(all.left, part.left));
          return [Math.round((shown / all.width) * 100), root.getAttribute("aria-valuenow"), root.getAttribute("aria-valuemax"), root.getAttribute("data-state")];
        });
      };
      await t.page.waitForFunction(() => document.getAnimations().every((a) => a.playState === "finished" || a.effect?.getTiming().iterations === Infinity));
      expect(await bar("Some")).toEqual([50, "2", "4", "loading"]);
      expect(await bar("Percent")).toEqual([30, "30", "100", "loading"]);
      expect(await bar("Under")).toEqual([0, "0", "4", "loading"]);
      expect(await bar("Zero")).toEqual([0, "0", "4", "loading"]);
      expect(await bar("Over")).toEqual([100, "4", "4", "complete"]);
      // "0 of 0 tasks" is an empty bar, not an error.
      expect(await bar("No tasks")).toEqual([0, "0", "100", "loading"]);
      for (const name of ["Waiting", "Null"]) {
        const [shown, now, , state] = await bar(name);
        expect([now, state]).toEqual([null, "indeterminate"]);
        expect(shown).toBeGreaterThan(5);
        expect(await t.page.getByRole("progressbar", { name, exact: true }).locator("*").evaluate((el) => getComputedStyle(el).animationName)).not.toBe("none");
      }
      expect(await t.page.getByRole("progressbar", { name: "Some" }).getAttribute("aria-valuetext")).toBe("2 of 4");
      expect(await t.page.getByRole("progressbar", { name: "Percent" }).getAttribute("aria-valuetext")).toBe("30%");
      await t.close();
    }, 60000);

  test("each part sends one entry, the one a person sees, and nothing when it is off", async () => {
    const t = await open(1280, "light", valuesJs);
    const start: Record<string, string[]> = {
      range: ["range=5"], set: ["set=7"], held: ["held=4"], plain: ["plain=0"], pair: ["pair[]=20", "pair[]=60"],
      list: ["list=b"], select: ["select=b"], ticked: ["ticked=yes"], empty: [], on: ["on=on"], off: [],
      radio: ["radio=b"], unset: [], town: ["town=haifa"], day: ["day=2026-12-24"], none: [],
    };
    const wrong: string[] = [];
    for (const [form, wanted] of Object.entries(start))
      for (const [id, want] of [[form, wanted], [`${form}-off`, []], [`${form}-shut`, []]] as const) {
        if (form === "none" && id !== form) continue;
        const got = await entries(t.page, id);
        if (String(got) !== String(want)) wrong.push(`${id}: ${got}`);
      }
    expect(wrong).toEqual([]);
    await t.close();
  }, 60000);

  test("a range field with no value starts where the browser's own does, and keeps what the screen gave it", async () => {
    const t = await open(1280, "light", valuesJs);
    const native = await t.page.evaluate(() =>
      [[2, 8, 1], [0, 5, 2]].map(([min, max, step]) => {
        const box = document.createElement("div");
        box.innerHTML = `<input type="range" min="${min}" max="${max}" step="${step}">`;
        return box.querySelector("input")!.value;
      })
    );
    const odd = t.page.getByRole("slider", { name: "Odd" });
    expect([(await entries(t.page, "range"))[0], await odd.getAttribute("aria-valuenow")]).toEqual([`range=${native[0]}`, native[1]]);
    expect(await odd.getAttribute("aria-describedby")).toBe("why");
    const root = t.page.locator("#odd");
    expect(await root.getAttribute("dir")).toBe("rtl");
    await seen(root).toHaveClass(/\bmine\b/);
    await t.close();
  }, 60000);

  for (const width of [390, 1280])
    test(`a slider at ${width}: by key, by thumb and after a reset, one entry for each handle`, async () => {
      const t = await open(width, "light", valuesJs);
      const handles = (form: string) => t.page.locator(`form#${form} [role=slider]:visible`);
      const said = (form: string) => handles(form).evaluateAll((all) => all.map((el) => el.getAttribute("aria-valuenow")));
      const both = async (form: string, name: string, wanted: string[]) => {
        await sends(t.page, form, wanted.map((v) => `${name}=${v}`));
        await seen.poll(() => said(form)).toEqual(wanted);
      };
      for (const [form, first, next, last] of [["range", "5", "6", "8"], ["set", "7", "8", "10"], ["plain", "0", "1", "100"]]) {
        expect(await t.page.locator(`form#${form} [role=slider]`).count()).toBe(1);
        await handles(form).focus();
        await t.page.keyboard.press("ArrowRight");
        await both(form, form, [next]);
        const track = (await t.page.locator(`form#${form} [data-slot=slider]`).boundingBox())!;
        const y = track.y + track.height / 2;
        await t.page.mouse.move(track.x + 12, y);
        await t.page.mouse.down();
        await t.page.mouse.move(track.x + track.width - 1, y, { steps: 4 });
        await t.page.mouse.up();
        await both(form, form, [last]);
        await reset(t.page, form);
        await both(form, form, [first]);
      }
      await handles("pair").first().focus();
      await t.page.keyboard.press("ArrowRight");
      await both("pair", "pair[]", ["21", "60"]);
      await handles("pair").last().focus();
      await t.page.keyboard.press("End");
      await both("pair", "pair[]", ["21", "100"]);
      await reset(t.page, "pair");
      await both("pair", "pair[]", ["20", "60"]);
      await handles("held").focus();
      await t.page.keyboard.press("ArrowRight");
      await both("held", "held", ["5"]);
      await t.close();
    }, 60000);

  test("a finger beside a small box still reaches it", async () => {
    const t = await open(390, "light", valuesJs);
    const reach = (what: ReturnType<Page["locator"]>, up: number) =>
      what.evaluate((el, up) => {
        // By itself, as in a row 44 high: the forms of this page stand closer than that.
        for (const form of document.querySelectorAll("form")) form.style.margin = form.contains(el) ? "60px 20px" : "0";
        el.scrollIntoView({ block: "center" });
        const box = el.getBoundingClientRect();
        return [-up, up].every((by) => document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2 + by) === el);
      }, up);
    expect(await reach(t.page.locator("form#ticked button"), 21)).toBe(true);
    expect(await reach(t.page.locator("form#on button"), 21)).toBe(true);
    // Two in a column share the room between them, so neither takes the other's press.
    expect(await reach(t.page.locator("form#radio").getByRole("radio", { name: "Ann" }), 15)).toBe(true);
    expect(await reach(t.page.locator("form#radio").getByRole("radio", { name: "Ben" }), 15)).toBe(true);
    await t.close();
  }, 60000);

  test("the other parts: changed, said and put back", async () => {
    const t = await open(1280, "light", valuesJs);
    const at = (form: string) => t.page.locator(`form#${form}`);
    for (const [form, value] of [["ticked", "yes"], ["on", "on"], ["empty", "on"], ["off", "on"]]) {
      const control = at(form).locator("button");
      const starts = form === "ticked" || form === "on";
      const is = async (on: boolean) => {
        await seen(control).toHaveAttribute("aria-checked", String(on));
        await sends(t.page, form, on ? [`${form}=${value}`] : []);
      };
      await is(starts);
      await control.press("Space");
      await is(!starts);
      await reset(t.page, form);
      await is(starts);
    }
    for (const [form, starts] of [["radio", ["radio=b"]], ["unset", []]] as const) {
      await at(form).getByRole("radio", { name: "Ann" }).click();
      await seen(at(form).getByRole("radio", { name: "Ann" })).toHaveAttribute("aria-checked", "true");
      await seen(at(form).getByRole("radio", { name: "Ben" })).toHaveAttribute("aria-checked", "false");
      await sends(t.page, form, [`${form}=a`]);
      await reset(t.page, form);
      await seen(at(form).getByRole("radio", { name: "Ben" })).toHaveAttribute("aria-checked", String(form === "radio"));
      await sends(t.page, form, [...starts]);
    }
    for (const form of ["list", "select"]) {
      const list = at(form).locator("[data-slot=select-trigger]");
      await seen(list).toHaveText("Ben");
      await list.click();
      await seen(option(t.page, "Ben")).toHaveAttribute("aria-selected", "true");
      await option(t.page, "Ann").click();
      await seen(list).toHaveText("Ann");
      await sends(t.page, form, [`${form}=a`]);
      await reset(t.page, form);
      await seen(list).toHaveText("Ben");
      await sends(t.page, form, [`${form}=b`]);
    }
    // The screen holds these two, so clearing the form leaves them, and what is seen is still what is sent.
    await at("town").getByRole("combobox", { name: "Town: Haifa" }).click();
    await option(t.page, "Eilat").click();
    await sends(t.page, "town", ["town=eilat"]);
    await reset(t.page, "town");
    await at("town").getByRole("combobox", { name: "Town: Eilat" }).waitFor();
    await sends(t.page, "town", ["town=eilat"]);
    await at("day").getByRole("button").click();
    await t.page.locator("[data-slot=calendar] td[data-day='2026-12-25'] button").click();
    await at("day").getByRole("button", { name: /^Day: Fri/ }).waitFor();
    await sends(t.page, "day", ["day=2026-12-25"]);
    await reset(t.page, "day");
    await sends(t.page, "day", ["day=2026-12-25"]);

    const tab = (name: string) => t.page.getByRole("tab", { name });
    await seen(tab("Ben")).toHaveAttribute("aria-selected", "true");
    await tab("Ben").focus();
    await t.page.keyboard.press("ArrowRight");
    await seen(tab("Ann")).toHaveAttribute("aria-selected", "true");
    await seen(tab("Ben")).toHaveAttribute("aria-selected", "false");
    await seen(t.page.getByRole("tabpanel", { name: "Ann" })).toHaveText("About Ann");
    expect(await tab("Cat").isDisabled()).toBe(true);
    await t.page.getByRole("radio", { name: "One" }).click();
    await seen(t.page.getByRole("radio", { name: "One" })).toHaveAttribute("aria-checked", "true");
    await seen(t.page.getByRole("radio", { name: "Two" })).toHaveAttribute("aria-checked", "false");
    await sends(t.page, "none", []);
    await t.close();
  }, 60000);
});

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

/* ---- The page with every shared part (components/flow/parts.fixture.tsx) ----------------------- */

const floats = ["menu", "dialog", "ask", "sheet", "popover", "tooltip", "list", "toast"] as const;
const floating =
  "[role=dialog], [role=alertdialog], [role=menu], [role=listbox], [data-slot=popover-content], [data-slot=tooltip-content], [data-sonner-toast]";
type Theme = "light" | "dark";
async function openPage(width: number, theme: Theme, clock = false) {
  const page = await browser.newPage({ viewport: { width, height: 844 }, hasTouch: width === 390 });
  page.setDefaultTimeout(15000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  if (clock) await page.clock.install();
  await page.route("**/*", (route) =>
    route.fulfill({ contentType: "text/html", body: '<!doctype html><html><body style="margin:0"></body></html>' })
  );
  await page.goto("http://127.0.0.1/");
  const layerStyle = await page.addStyleTag({ content: lookCss });
  await fixtureScript(page, pageJs);
  await page.locator("[data-parts]").waitFor();
  await page.evaluate((theme) => window.partsFixture.setTheme(theme), theme);
  await page.locator(`.tf[data-zen-theme=${theme}]`).waitFor();
  await page.evaluate(async () => void (await document.fonts.ready));
  const settle = () =>
    page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running" || a.effect?.getTiming().iterations === Infinity));
  return {
    page,
    settle,
    layerStyle,
    show: async (name?: (typeof floats)[number]) => {
      await page.evaluate((name) => window.partsFixture.show(name), name);
      if (name === "list") await page.keyboard.press("Enter");
      if (name) await page.locator(floating).first().waitFor();
      else await seen(page.locator(floating)).toHaveCount(0);
      await settle();
    },
    /** Closes what is open, the way that thing closes. */
    hide: async (name: (typeof floats)[number]) => {
      if (name === "list") await page.keyboard.press("Escape");
      await page.evaluate(() => window.partsFixture.show());
      await seen(page.locator(floating)).toHaveCount(0);
      await settle();
    },
    close: async () => {
      expect(errors).toEqual([]);
      await page.close();
    },
  };
}
/** Pixels of a picture of the window, read back in the page itself. */
const picture = async (page: Page) => (await page.screenshot({ animations: "disabled", scale: "css" })).toString("base64");

/** What still looks like a plain web page, of what can be counted. Section 3 of the build plan names the marks. */
function plain() {
  const root = document.querySelector(".tf")!;
  const drawn = (el: Element) => el.checkVisibility() && el.getClientRects().length > 0;
  const all = [...root.querySelectorAll<HTMLElement>("*")].filter((el) => drawn(el) && !el.closest("[aria-hidden=true]"));
  const name = (el: Element) => `${el.tagName.toLowerCase()} ${el.getAttribute("data-slot") ?? el.className} ${el.textContent?.trim().slice(0, 30)}`;
  const sides = (el: Element) => {
    const s = getComputedStyle(el);
    return (["Top", "Right", "Bottom", "Left"] as const).map((side) =>
      Number.parseFloat(s[`border${side}Width`]) > 0 && s[`border${side}Style`] !== "none" && !/, 0\)$/.test(s[`border${side}Color`]) ? s[`border${side}Color`] : ""
    );
  };
  const control = "button, input, textarea, a, [role=combobox], [role=slider], [role=switch], [role=checkbox], [data-slot=badge], [data-slot=switch-thumb]";
  // The sheet is what everything stands on. Its own edge is no box round a box.
  const boxes = all.filter((el) => !el.matches(".content") && !el.matches(control) && !el.closest(control) && sides(el).every(Boolean));
  const mono = (el: Element) => /^(var|monospace|ui-monospace|"?IBM Plex Mono)/i.test(getComputedStyle(el).fontFamily);
  const words = (el: Element) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim());
  // The filled ones: the accent or the seal behind the words. The bar at the foot of a phone is the shell's.
  const probe = root.appendChild(document.createElement("i"));
  const tone = (value: string) => { probe.style.backgroundColor = value; return getComputedStyle(probe).backgroundColor; };
  const fills = [tone("var(--tp-accent)"), tone("var(--tp-seal)")];
  probe.remove();
  const filled = [...root.querySelectorAll<HTMLButtonElement>(".content button[data-slot=button], .content button[data-slot^=alert-dialog]")].filter(
    (el) => drawn(el) && !el.disabled && fills.includes(getComputedStyle(el).backgroundColor)
  );
  const layer = (el: Element) => el.closest("[role=dialog], [role=alertdialog]");
  const perLayer = new Map<Element | null, string[]>();
  for (const el of filled) perLayer.set(layer(el), [...(perLayer.get(layer(el)) ?? []), name(el)]);
  return {
    "a plain browser control": all
      .filter((el) => el.matches("select, progress, details, dialog, input[type=date], input[type=time], :is(button, input, textarea):not([data-slot]):not([data-button])"))
      .map(name),
    "a box in a box": boxes.filter((el) => boxes.some((other) => other !== el && other.contains(el))).map(name),
    "the same outline all round": boxes.filter((el) => new Set(sides(el)).size === 1).map(name),
    "small text in a code font": all.filter((el) => words(el) && mono(el) && !el.closest("kbd, pre, code")).map(name),
    "a date for machines": all.filter((el) => words(el) && /\d{4}-\d\d-\d\d/.test(el.innerText)).map(name),
    "an empty place with no next step": all.filter((el) => el.dataset.slot === "empty" && el.dataset.state !== "loading" && !el.querySelector("button")).map(name),
    "two filled buttons": [...perLayer.values()].filter((names) => names.length > 1).flat(),
    "a menu of words without icons": all.filter((el) => el.matches("[role=menuitem], .rail nav button") && !el.querySelector("svg")).map(name),
  };
}

for (const width of [390, 1280] as const)
  for (const theme of ["light", "dark"] as const) {
    test(`every shared part at ${width}, ${theme}: nothing looks like a plain web page, nothing scrolls sideways, nothing repeats`, async () => {
      const t = await openPage(width, theme);
      const parts = await t.page.locator("[data-part]").evaluateAll((all) => all.map((el) => (el as HTMLElement).dataset.part));
      expect(parts).toEqual(["buttons", "fields", "tabs", "list", "group", "card", "floating", "message", "proposal", "empty", "loading", "error"]);
      const none = Object.fromEntries(Object.keys(await t.page.evaluate(plain)).map((mark) => [mark, []]));
      const check = async (where: string) => {
        expect({ where, ...(await t.page.evaluate(plain)) }).toEqual({ where, ...none });
        const wide = await t.page.evaluate(() => [document.documentElement, document.querySelector(".content")!].some((el) => el.scrollWidth > el.clientWidth));
        expect({ where, wide }).toEqual({ where, wide: false });
        const moving = await t.page.evaluate(() => document.getAnimations().filter((a) => a.effect?.getTiming().iterations === Infinity).length);
        expect({ where, moving }).toEqual({ where, moving: 0 });
      };
      await check("page");
      expect(await t.page.locator(".content .primary").first().evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe("rgba(0, 0, 0, 0)");
      for (const name of floats) {
        await t.show(name);
        await check(name);
        const box = (await t.page.locator(floating).first().boundingBox())!;
        expect({ name, inside: box.x >= 0 && box.x + box.width <= width && box.y >= 0 && box.y + box.height <= 844 }).toEqual({ name, inside: true });
        await t.hide(name);
      }
      await t.close();
    }, 60000);

    test(`shared interactions at ${width}, ${theme}: visible controls, target size and reduced motion`, async () => {
      const t = await openPage(width, theme);
      const { page } = t;
      const issues: string[] = [];
      // A modal turns off pointer events on the dock. Include it in hit testing to check paint order.
      const checkDock = async (target: ReturnType<Page["locator"]>, name: string) => {
        const covered = await target.evaluate((el) => {
          const dock = document.querySelector<HTMLElement>(".dock")!;
          const { left, right, bottom } = el.getBoundingClientRect();
          const previous = dock.style.pointerEvents;
          dock.style.pointerEvents = "auto";
          const top = document.elementFromPoint((left + right) / 2, bottom - 5);
          dock.style.pointerEvents = previous;
          return !top || dock.contains(top);
        });
        if (covered) issues.push(name + " behind dock");
      };
      await t.show("dialog");
      const save = page.getByRole("button", { name: "Save", exact: true });
      for (let i = 0; i < 5 && !(await save.evaluate((el) => el === document.activeElement)); i++)
        await page.keyboard.press("Tab");
      await seen(save).toBeFocused();
      await checkDock(save, "Save");
      await t.hide("dialog");
      await t.show("sheet");
      await checkDock(page.locator("[data-slot=sheet-content]"), "Sheet");
      await t.hide("sheet");
      await t.show("list");
      await checkDock(option(page, "High"), "High");
      await t.hide("list");

      const day = page.locator("[data-slot=date-picker-trigger]").first();
      await day.press("Enter");
      const calendar = page.locator("[data-slot=calendar]");
      await calendar.waitFor();
      await t.settle();
      const arrows = calendar.locator("nav button");
      await seen(arrows).toHaveCount(2);
      const overlap = await arrows.evaluateAll((buttons) => {
        const [prev, next] = buttons.map((el) => el.getBoundingClientRect());
        const month = document.querySelector(".rdp-caption_label")!.getBoundingClientRect();
        const grid = document.querySelector(".rdp-weekday")!.getBoundingClientRect();
        return prev.right > month.left || next.left < month.right || Math.max(prev.bottom, next.bottom) > grid.top;
      });
      if (overlap) issues.push("calendar arrows overlap month or grid");
      await arrows.last().press("Enter");
      await seen(calendar.locator(".rdp-caption_label")).toHaveText("January 2027");
      await arrows.first().press("Enter");
      await seen(calendar.locator(".rdp-caption_label")).toHaveText("December 2026");
      await page.keyboard.press("Escape");
      await seen(day).toBeFocused();

      const tabs = page.getByRole("tab");
      await seen(tabs).toHaveCount(3);
      if (width === 390 && await tabs.evaluateAll((all) => all.some((tab) => tab.getBoundingClientRect().height < 44)))
        issues.push("short phone tab");

      await page.evaluate(() => window.partsFixture.setStill(true));
      await page.locator(".tf[data-still=true]").waitFor();
      const box = page.getByRole("checkbox", { name: "Send Maya the invoice" });
      const title = page.locator("[data-slot=item-title]").filter({ hasText: "Send Maya the invoice" }).first();
      await box.focus();
      for (const checked of [true, false]) {
        await page.keyboard.press("Space");
        await seen(box).toHaveAttribute("aria-checked", String(checked));
        await seen(box).toBeFocused();
        const duration = await title.evaluate((el) => getComputedStyle(el, "::after").transitionDuration);
        if (duration !== "0s") issues.push(`checked=${checked} moved for ${duration}`);
      }
      await t.close();
      expect(issues).toEqual([]);
    }, 60000);

    test(`every shared part at ${width}, ${theme}: words are 4.5 to 1 on the paper as it is drawn`, async () => {
      const t = await openPage(width, theme);
      // One picture without the words, then each word against the darkest and the lightest point really behind it.
      const measure = async (where: string) => {
        const texts = await t.page.evaluate((floating) => {
          const over = [...document.querySelectorAll(floating)].filter((el) => el.checkVisibility());
          const modal = document.querySelector("[data-slot$=overlay]");
          const found: { words: string; color: string; x: number; y: number; w: number; h: number }[] = [];
          const walker = document.createTreeWalker(document.querySelector(".tf")!, NodeFilter.SHOW_TEXT);
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            const el = node.parentElement!;
            const on = over.find((layer) => layer.contains(el));
            // Under an open dialog the page is behind a shade, and not there to be read.
            if (!node.textContent?.trim() || (modal && !on) || el.closest(":disabled, [aria-hidden=true], .skip") || !el.checkVisibility()) continue;
            const range = document.createRange();
            range.selectNodeContents(node);
            for (const { x, y, width: w, height: h } of range.getClientRects()) {
              if (w < 4 || y < 0 || x < 0 || y + h > innerHeight || x + w > innerWidth) continue;
              const top = document.elementFromPoint(x + w / 2, y + h / 2);
              if (!top || !(el === top || el.contains(top) || top.contains(el))) continue;
              if (!on && over.some((layer) => layer.contains(top))) continue;
              found.push({ words: node.textContent!.trim().slice(0, 40), color: getComputedStyle(el).color, x, y, w, h });
            }
          }
          return found;
        }, floating);
        if (where === "focused Delete") expect(texts.some((text) => text.words === "Delete")).toBe(true);
        const off = await t.page.addStyleTag({
          content: "*, *::before, *::after { color: transparent !important; caret-color: transparent !important; transition: none !important } *::placeholder { color: transparent !important }" +
            // The ink stroke through what is done lies over the words, not behind them.
            "[data-slot=item-title]::after { visibility: hidden }",
        });
        const image = await picture(t.page);
        await off.evaluate((el) => (el as Element).remove());
        return t.page.evaluate(async ({ image, texts, where }) => {
          const img = new Image();
          img.src = `data:image/png;base64,${image}`;
          await img.decode();
          const canvas = new OffscreenCanvas(img.width, img.height).getContext("2d", { willReadFrequently: true })!;
          const light = ([r, g, b]: ArrayLike<number>) => {
            const [x, y, z] = [r, g, b].map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
            return 0.2126 * x + 0.7152 * y + 0.0722 * z;
          };
          const low: string[] = [];
          let least = 99;
          for (const text of texts) {
            canvas.fillStyle = text.color;
            canvas.fillRect(0, 0, 1, 1);
            const ink = light(canvas.getImageData(0, 0, 1, 1).data);
            canvas.drawImage(img, 0, 0);
            const { data } = canvas.getImageData(Math.floor(text.x), Math.floor(text.y), Math.max(1, Math.floor(text.w)), Math.max(1, Math.floor(text.h)));
            // The middle tone of the worst tenth: one grain is no background, a tenth of the letters is.
            const tones: number[] = [];
            for (let i = 0; i < data.length; i += 4) tones.push(light(data.subarray(i, i + 3)));
            const ratios = tones.map((v) => (Math.max(v, ink) + 0.05) / (Math.min(v, ink) + 0.05)).sort((a, b) => a - b);
            const ratio = ratios[Math.floor(ratios.length / 10)];
            least = Math.min(least, ratio);
            if (ratio < 4.5) low.push(`${where}: ${text.words} ${ratio.toFixed(2)}`);
          }
          return { count: texts.length, least, low };
        }, { image, texts, where });
      };
      const low: string[] = [];
      let count = 0;
      let least = 99;
      const add = (got: Awaited<ReturnType<typeof measure>>) => {
        low.push(...got.low);
        count += got.count;
        least = Math.min(least, got.least);
      };
      const content = t.page.locator(".content");
      const high = await content.evaluate((el) => el.scrollHeight);
      // The whole sheet in one window, then the layers above it.
      await t.page.setViewportSize({ width, height: high + 200 });
      add(await measure("page"));
      await t.page.setViewportSize({ width, height: 844 });
      for (const name of floats) {
        await t.show(name);
        const got = await measure(name);
        expect({ name, some: got.count > 0 }).toEqual({ name, some: true });
        add(got);
        if (name === "menu") {
          await t.page.keyboard.press("End");
          const remove = t.page.getByRole("menuitem", { name: "Delete" });
          await seen(remove).toBeFocused();
          await t.settle();
          const focused = await measure("focused Delete");
          expect(focused.count).toBeGreaterThan(0);
          add(focused);
        }
        await t.hide(name);
      }
      console.log(`contrast ${width} ${theme}: ${count} texts, lowest ${least.toFixed(2)}`);
      expect(low).toEqual([]);
      expect(count).toBeGreaterThan(70);
      await t.close();
    }, 60000);
  }

for (const theme of ["light", "dark"] as const)
  test(`four layers, ${theme}: each can be told from the one below it`, async () => {
    const t = await openPage(1280, theme);
    const at = async (selector: string) => {
      const el = t.page.locator(selector).first();
      await el.scrollIntoViewIfNeeded();
      const image = await picture(t.page);
      const box = (await el.boundingBox())!;
      // The same pixels without this shadow isolate its contribution from the surface below.
      const original = await el.evaluate((node) => {
        const before = node.getAttribute("style");
        node.style.setProperty("box-shadow", "none", "important");
        return before;
      });
      const bare = await picture(t.page);
      await el.evaluate((node, before) => {
        if (before === null) node.removeAttribute("style");
        else node.setAttribute("style", before);
      }, original);
      return { image, box, bare };
    };
    /** Lightness (L*, 0 to 100) inside a layer, on the one below it, and the darkest line at its foot. */
    const measure = ({ image, box, bare = "" }: Omit<Awaited<ReturnType<typeof at>>, "bare"> & { bare?: string }) =>
      t.page.evaluate(async ({ image, box, bare }) => {
        const img = new Image();
        img.src = `data:image/png;base64,${image}`;
        await img.decode();
        const canvas = new OffscreenCanvas(img.width, img.height).getContext("2d")!;
        canvas.drawImage(img, 0, 0);
        const tone = (x: number, y: number, w: number, h: number) => {
          const { data } = canvas.getImageData(Math.round(x), Math.round(y), w, h);
          let sum = 0;
          for (let i = 0; i < data.length; i += 4) {
            const [r, g, b] = [0, 1, 2].map((k) => { const s = data[i + k] / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
            const y1 = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            sum += y1 > 0.008856 ? 116 * Math.cbrt(y1) - 16 : 903.3 * y1;
          }
          return sum / (data.length / 4);
        };
        const middle = box.x + box.width / 2 - 20;
        const foot = box.y + box.height;
        const lines = Array.from({ length: 8 }, (_, i) => tone(middle, foot - 3 + i, 40, 1));
        const inside = tone(middle, foot - 9, 40, 3);
        // Use the most frequent actual pixel so sparse paper grain cannot tint the sample.
        const pixels = canvas.getImageData(Math.round(middle), Math.round(foot - 9), 40, 3).data;
        const counts = new Map<string, number>();
        for (let i = 0; i < pixels.length; i += 4) {
          const key = pixels.slice(i, i + 3).join(",");
          counts.set(key, (counts.get(key) ?? 0) + 1);
        }
        const rgb = [...counts].sort((a, b) => b[1] - a[1])[0][0].split(",").map(Number);
        // Below the border, ink darkens day paper and lights the night ground.
        const below = () => tone(middle, foot + 4, 40, 6);
        const footPixel = [...canvas.getImageData(Math.round(middle), Math.round(foot) - 1, 1, 1).data].slice(0, 3);
        const painted = below();
        if (bare) {
          img.src = `data:image/png;base64,${bare}`;
          await img.decode();
          canvas.drawImage(img, 0, 0);
        }
        return { inside, foot: Math.min(...lines), rgb, footPixel, shadow: Math.abs(painted - below()) };
      }, { image, box, bare });
    await t.page.setViewportSize({ width: 1280, height: 900 });
    // The sheet reaches the foot of the window with 18 px of desk under it: read the desk in the menu.
    const desk = await measure({ image: await picture(t.page), box: { x: 60, y: 560, width: 100, height: 40 } });
    const main = (await t.page.locator(".content").boundingBox())!;
    const sheet = await measure({ image: await picture(t.page), box: { ...main, x: main.x + main.width - 34, width: 24, height: main.height } });
    if (theme === "dark") {
      const border = () => t.page.locator(".content").evaluate((el) => {
        const style = getComputedStyle(el);
        const canvas = new OffscreenCanvas(1, 1).getContext("2d")!;
        canvas.fillStyle = style.borderBottomColor;
        canvas.fillRect(0, 0, 1, 1);
        return { color: style.borderBottomColor, rgb: [...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3) };
      });
      const modern = await border();
      expect(modern.color).toMatch(/^oklch\(/);
      // Simulate an unknown relative colour function in the feature query and its declaration.
      const style = t.layerStyle;
      const original = lookCss;
      const unsupported = original.replace(/oklch\(from\s+(?=currentcolor|var\(--tp-night-sunken\))/gi, "unsupported(from ");
      expect(unsupported).not.toBe(original);
      await style.evaluate((el, css) => { el.textContent = css; }, unsupported);
      const fallback = await border();
      const sample = await measure({ image: await picture(t.page), box: { ...main, x: main.x + main.width - 34, width: 24, height: main.height } });
      await style.evaluate((el, css) => { el.textContent = css; }, original);
      const margin = Math.min(sample.inside, desk.inside) - sample.foot;
      console.log("night sheet border", { modern, fallback, margin });
      expect(margin).toBeGreaterThan(2);
      expect(fallback.color).toMatch(/^rgb\(/);
      expect(fallback.rgb).toEqual(modern.rgb);
      expect(sample.footPixel).toEqual(sheet.footPixel);
      expect(sample.footPixel).toEqual(fallback.rgb);
    }
    const card = await measure(await at("[data-part=card] [data-slot=card]"));
    await t.page.locator(".content").evaluate((el) => el.scrollTo(0, 0));
    await t.show("menu");
    const menu = await measure(await at("[role=menu]"));
    const tones = { desk: desk.inside, sheet: sheet.inside, card: card.inside, floating: menu.inside };
    console.log(`layers ${theme}: ${JSON.stringify({ ...tones, sheetFoot: sheet.foot, cardFoot: card.foot, floatingFoot: menu.foot }, (_, v) => (typeof v === "number" ? Math.round(v * 10) / 10 : v))}`);
    console.log("layer pixels", theme, JSON.stringify({ desk, sheet, card, menu }));
    const palette = theme === "dark" ? tempoWaveColorsDark : tempoWaveColors;
    const channels = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
    const matches = (rgb: number[], start: string, end = start) => {
      const from = channels(start);
      const to = channels(end);
      // A soft step must lie on the segment between its two named colours.
      const steps = Math.max(1, ...from.map((v, i) => Math.abs(to[i] - v)));
      const errors = Array.from({ length: steps + 1 }, (_, step) =>
        Math.max(...rgb.map((v, i) => Math.abs(v - Math.round(from[i] + (to[i] - from[i]) * step / steps)))));
      expect(Math.min(...errors)).toBeLessThanOrEqual(1);
    };
    matches(desk.rgb, palette.sunken, palette.ground);
    matches(sheet.rgb, palette.ground);
    matches(card.rgb, palette.paper);
    matches(menu.rgb, palette.paper);
    expect(tones.sheet).toBeGreaterThan(tones.desk);
    expect(tones.card).toBeGreaterThan(tones.sheet);
    if (theme === "light") {
      expect(tones.card - tones.sheet).toBeGreaterThan(0.8);
      expect(tones.floating).toBeGreaterThanOrEqual(tones.card - 0.1);
    }
    // The foot must stand out against the darker surface too (13.6 L* below the day desk, 2.63 below the night desk).
    expect(Math.min(sheet.inside, tones.desk) - sheet.foot).toBeGreaterThan(theme === "dark" ? 2 : 6);
    // Keep the drop from the sheet itself as a separate check.
    expect(tones.sheet - sheet.foot).toBeGreaterThan(theme === "dark" ? 3 : 17);
    // Approved card and floating feet measure 19.9 and 33.4 L* by day, both 3.6 at night.
    for (const [name, layer] of [["card", card], ["floating", menu]] as const) {
      expect({ name, edge: Math.min(layer.inside, tones.sheet) - layer.foot > (theme === "dark" ? 3 : 19) }).toEqual({ name, edge: true });
    }
    expect(menu.shadow).toBeGreaterThan(card.shadow);
    await t.close();
  }, 60000);

for (const theme of ["light", "dark"] as const)
  test(`the focus is seen on every part and every layer, ${theme}`, async () => {
    const t = await openPage(1280, theme);
    const now = () =>
      t.page.evaluate(() => {
        const el = document.activeElement as HTMLElement;
        const s = getComputedStyle(el);
        return { slot: el.dataset.slot ?? el.tagName.toLowerCase(), ring: s.outlineStyle !== "none" && Number.parseFloat(s.outlineWidth) >= 2 };
      });
    const slots = new Set<string>();
    await t.page.locator(".content").focus();
    for (let i = 0; i < 60; i++) {
      await t.page.keyboard.press("Tab");
      const at = await now();
      if (at.slot === "body") break;
      slots.add(at.slot);
      expect(at).toMatchObject({ ring: true });
    }
    for (const slot of ["button", "input", "textarea", "select-trigger", "date-picker-trigger", "checkbox", "switch", "slider-thumb", "tabs-trigger"])
      expect([...slots]).toContain(slot);
    for (const [name, slot] of [["menu", "dropdown-menu-item"], ["dialog", "button"], ["ask", "alert-dialog-cancel"], ["sheet", "sheet-close"], ["list", "select-item"]] as const) {
      await t.show(name);
      if (name === "menu") await t.page.keyboard.press("ArrowDown");
      await seen.poll(now).toEqual({ slot, ring: true });
      await t.hide(name);
    }
    await t.close();
  }, 60000);

test("movements are short, and there are none when a person asked for none", async () => {
  const t = await openPage(1280, "light");
  const moves = () => t.page.evaluate(() => document.getAnimations().map((a) => Number(a.effect?.getTiming().duration)));
  await t.page.evaluate(() => window.partsFixture.show("dialog"));
  await t.page.getByRole("dialog").waitFor();
  expect((await moves()).every((ms) => ms <= 300)).toBe(true);
  await t.hide("dialog");
  const box = t.page.getByRole("checkbox", { name: "Send Maya the invoice" });
  await box.click();
  expect((await moves()).every((ms) => ms <= 300)).toBe(true);
  await t.page.evaluate(() => window.partsFixture.setStill(true));
  await t.page.locator(".tf[data-still=true]").waitFor();
  await box.click();
  await t.page.evaluate(() => window.partsFixture.show("menu"));
  await t.page.getByRole("menu").waitFor();
  expect(await moves()).toEqual([]);
  await t.close();
}, 60000);

test("loading, empty and error have one form, and each has one next step", async () => {
  const draw = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);
  const action = { label: "Try again", onClick: () => {} };
  expect(draw(h(Problem, { action }))).toContain('role="alert"');
  expect(draw(h(Problem, { action }, "Your pages did not load."))).toContain("Your pages did not load.");
  expect(draw(h(Loading))).toContain('role="status"');
  for (const [html, state] of [[draw(h(Loading)), "loading"], [draw(h(Problem, { action })), "error"], [draw(h(Empty, { action })), ""]]) {
    expect(html).toContain('data-slot="empty"');
    if (state) expect(html).toContain(`data-state="${state}"`);
  }
  for (const html of [draw(h(Problem, { action })), draw(h(Empty, { action }))]) expect(html.match(/<button/g)).toHaveLength(1);
  const t = await openPage(390, "light", true);
  const loading = t.page.locator("[data-part=loading]");
  expect(await loading.getByRole("button").count()).toBe(0);
  await t.page.clock.fastForward(8100);
  await seen(loading.getByRole("status")).toContainText("This takes longer than usual.");
  await seen(loading.getByRole("button", { name: "Try again" })).toBeVisible();
  await t.close();
}, 60000);

test("no page or part of the app opens the page of parts", () => {
  const files = [...new Bun.Glob("{app,components,lib}/**/*.{ts,tsx}").scanSync({ cwd: web })];
  expect(files.length).toBeGreaterThan(300);
  expect(files.filter((file) => !file.endsWith("parts.fixture.tsx") && read(join(web, file)).includes("parts.fixture"))).toEqual([]);
});
