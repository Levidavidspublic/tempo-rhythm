import { expect, test } from "bun:test";
import { createElement as h } from "../../apps/web/node_modules/react";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";
import { betaScreens, destination, routes, screens } from "../../apps/web/components/flow/routes";
import { places } from "../../apps/web/components/flow/shell/places";

test("More and Find preserve every fixed member destination and the original rail names", () => {
  const keys = places(false, false);
  expect(keys).toEqual(
    screens.filter((k) => betaScreens.has(k) && k !== "onboarding" && !routes[k].path.includes(":"))
  );
  const names = keys.map((k) => routes[k].en);
  for (const name of [
    "Today",
    "Plan my day",
    "Tasks",
    "Coach",
    "Chat",
    "Jobs",
    "Rooms",
    "Who is doing what",
    "Guide",
    "Brain dump",
    "Notes",
    "Calendar",
    "Projects",
    "Habits",
    "Focus & time",
    "Search",
    "All destinations",
    "Settings",
    "Needs you",
  ]) {
    expect(names).toContain(name);
  }
  expect(places(false, true)).toContain("approvals");
  expect(places(true, false)).toContain("billing");
  expect(destination("/week/2026-W12")).toBe("/week/2026-W12");
  const saved = "/p/00000000-0000-4000-8000-000000000001";
  expect(destination(saved)).toBe(saved);
});

import { calendar } from "../../apps/web/lib/insforge/flow/dates";
import { dateWords } from "../../apps/web/components/flow/shell/dateWords";
import { MessageBox } from "../../apps/web/components/flow/shell/MessageBox";
import { entries, label } from "../../apps/web/components/flow/shell/Directory";

test("the directory includes the merged destinations and preserves the admin boundary", () => {
  const names = entries(false, false).map(label);
  expect(names).toContain("Rooms");
  expect(names).toContain("Updates");
  expect(names).toContain("Private mailbox");
  expect(names).not.toContain("Approvals");
});

test("date words use the account day even across UTC midnight", () => {
  const cal = calendar("Asia/Tokyo");
  const now = Date.parse("2026-12-23T16:00:00Z");
  expect(dateWords(cal, Date.parse("2026-12-24T02:55:00Z"), now)).toBe("today 11:55");
  expect(dateWords(cal, "2026-12-25", now, "by")).toBe("by Friday");
  expect(dateWords(cal, "2027-01-01", now)).toBe("1 January 2027");
});

test("the message box names every action and explains unavailable tools before use", () => {
  const html = renderToStaticMarkup(h(MessageBox, { onSend: () => {} }));
  for (const name of ["Message", "Add", "Thinking effort", "Microphone", "Send"]) {
    expect(html).toContain(`aria-label="${name}"`);
  }
  expect(html).toContain("Not on yet");
  expect(html).toContain("Write a message first");
  const connected = renderToStaticMarkup(
    h(MessageBox, { onSend: () => {}, onAdd: () => {}, onMic: () => {} })
  );
  expect(connected).not.toContain("Not on yet");
});

import { chromium } from "@playwright/test";
import { createRequire } from "node:module";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("message box fits at 1366 and sends by keyboard, with Shift+Enter for another line", async () => {
  const web = join(import.meta.dir, "../../apps/web");
  const load = createRequire(join(web, "package.json"));
  const from = join(web, "app/globals.css");
  const css = await load("postcss")([load("@tailwindcss/postcss")({ base: web })]).process(
    readFileSync(from, "utf8"),
    { from }
  );
  const entry = join(mkdtempSync(join(tmpdir(), "tempo-message-")), "box.ts");
  writeFileSync(
    entry,
    `
    import {createElement} from "${web}/node_modules/react";
    import {createRoot} from "${web}/node_modules/react-dom/client";
    import {MessageBox} from "${web}/components/flow/shell/MessageBox";
    createRoot(document.querySelector("main")).render(createElement(MessageBox, {
      onSend: (text, effort) => document.title = effort + ":" + text.replaceAll("\\n", "|")
    }));
  `
  );
  const built = Bun.spawnSync([
    process.execPath,
    "build",
    entry,
    "--target",
    "browser",
    "--minify",
    "--define",
    'process.env={"NODE_ENV":"production"}',
  ]);
  if (!built.success) throw Error(built.stderr.toString());
  const browser = await chromium.launch({
    executablePath: chromium.executablePath(),
    args: ["--no-sandbox"],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    await page.route("**/*", (route) => route.abort());
    await page.setContent(
      '<main class="tf" data-tempo-flow style="display:block;width: min(460px,100%);min-height:0"></main>'
    );
    await page.addStyleTag({
      content:
        css.css +
        readFileSync(join(web, "../../packages/ui/src/theme/tempo-flow-tokens.css"), "utf8") +
        readFileSync(join(web, "components/flow/flow.css"), "utf8").replaceAll(/@import .*;/g, ""),
    });
    await page.addScriptTag({ type: "module", content: built.stdout.toString() });
    const text = page.getByRole("textbox", { name: "Message" });
    await text.waitFor();
    const box = await page.locator("form").boundingBox();
    console.log("Message box height", box?.height);
    expect(box!.height).toBeLessThanOrEqual(150);
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.locator("form").evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
      true
    );
    await text.fill("One");
    await text.press("Shift+Enter");
    await text.pressSequentially("Two");
    await text.press("Enter");
    await page.waitForFunction(() => document.title === "Quick:One|Two");
    expect(await text.inputValue()).toBe("");
  } finally {
    await browser.close();
  }
}, 90000);
