import { fixtureScript } from "./fixture-script";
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
  expect(names).toContain("Agent rooms");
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
import { launchChrome } from "./launch-chrome";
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
  const browser = await launchChrome({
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
    await fixtureScript(page, built.stdout.toString());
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

import { beforeAll, afterAll } from "bun:test";
import type { Page, Browser } from "@playwright/test";

let browser: Browser;
let bundle: string;
const web = join(import.meta.dir, "../../apps/web");
// Include the fixed colour bindings used by the shared stylesheet, without other app rules.
const globals = readFileSync(join(web, "app/globals.css"), "utf8");
const palette = globals.slice(globals.indexOf("/* Generated fixed theme"));
const css = palette + ["../../packages/ui/src/theme/tempo-flow-tokens.css", "components/flow/areas/coach.css", "components/flow/flow.css"]
  .map((file) => readFileSync(join(web, file), "utf8").replaceAll(/@import .*;/g, ""))
  .join("\n");
beforeAll(async () => {
  const built = Bun.spawnSync([process.execPath, "build", join(web, "components/flow/review.fixture.tsx"),
    "--target", "browser", "--define", 'process.env={"NODE_ENV":"production"}', "--loader", ".css:text"]);
  if (!built.success) throw Error(built.stderr.toString());
  bundle = built.stdout.toString();
  browser = await launchChrome({ args: ["--no-sandbox"] });
}, 60000);
afterAll(async () => browser?.close());

function scenario(name: string, width: number, check: (page: Page) => Promise<void>) {
  test(name + " " + width, async () => {
    const page = await browser.newPage({ viewport: { width, height: 844 } });
    try {
      page.setDefaultTimeout(4000);
      await page.route("**/*", (route) => route.fulfill({ contentType: "text/html", body: "<body></body>" }));
      await page.goto("http://localhost/today");
      await page.addStyleTag({ content: css });
      await fixtureScript(page, bundle, "text/javascript");
      await page.waitForFunction(() => window.reviewFixture);
      await page.evaluate(() => {
        history.pushState(null, "", "/tasks");
        window.reviewFixture.open("/tasks");
      });
      await page.locator(".content fieldset").first().waitFor();
      await check(page);
    } finally {
      await page.close();
    }
  }, 30000);
}

for (const width of [390, 1280]) {
  scenario("coach shows a single failure, a successful retry and working Undo", width, async (page) => {
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    await button("Coach panel").click();
    await page.getByRole("textbox", { name: "Message", exact: true }).fill("Pack lunch");
    await button("Draft an action").click();
    await button("Plan tasks").click();
    await button("Accept and save").click();
    const alert = page.locator("#flow-error");
    expect(await alert.isVisible()).toBe(true);
    expect(await alert.textContent()).toContain("Please wait before trying again");
    await button("Accept and save").click();
    expect(await page.locator(".saved").isVisible()).toBe(true);
    await button("Close coach").click();
    const task = page.getByRole("checkbox", { name: "One", exact: true });
    await task.check();
    await button("Coach panel").click();
    await button("Undo").click();
    await button("Close coach").click();
    expect(await task.isChecked()).toBe(false);
  });

  scenario("unfocused coach textarea has an edge and fill in both themes", width, async (page) => {
    await page.getByRole("button", { name: "Coach panel" }).click();
    const field = page.getByRole("textbox", { name: "Message", exact: true });
    await field.waitFor();
    for (const colorScheme of ["dark", "light"] as const) {
      await page.emulateMedia({ colorScheme });
      expect(await field.evaluate((el) => {
        const s = getComputedStyle(el);
        return parseFloat(s.borderWidth) > 0 && s.backgroundColor !== "rgba(0, 0, 0, 0)";
      })).toBe(true);
    }
  });

  for (const name of ["Coach panel", "Find", "More"]) {
    if (name === "Coach panel" && width === 1280) continue;
    scenario(name + " consumes one Back and repeated closes leave no entries", width, async (page) => {
      const open = page.getByRole("button", { name, exact: true });
      const layer = name === "Coach panel" ? page.locator(".side-coach") : page.getByRole("dialog");
      await open.click();
      await layer.waitFor();
      if (name === "Coach panel") await page.getByRole("textbox", { name: "Message", exact: true }).fill("Keep this");
      await page.goBack();
      expect(new URL(page.url()).pathname).toBe("/tasks");
      await layer.waitFor({ state: "hidden" });
      for (let i = 0; i < 5; i++) {
        await open.click();
        await layer.waitFor();
        if (name === "Coach panel") expect(await page.getByRole("textbox", { name: "Message", exact: true }).inputValue()).toBe("Keep this");
        await page.keyboard.press("Escape");
        await layer.waitFor({ state: "hidden" });
      }
      await page.goBack();
      expect(new URL(page.url()).pathname).toBe("/today");
    });
  }
}

for (const width of [390, 1280]) {
  scenario("first Back after reloading More leaves the page", width, async (page) => {
    await page.getByRole("button", { name: "More", exact: true }).click();
    await page.getByRole("dialog").waitFor();
    await page.reload();
    await page.addStyleTag({ content: css });
    await fixtureScript(page, bundle, "text/javascript");
    await page.waitForFunction(() => window.reviewFixture);
    await page.evaluate(() => window.reviewFixture.open("/tasks"));
    await page.getByLabel("Quick add").waitFor();
    await page.goBack();
    await page.waitForURL("**/today");
  });
}

scenario("a double tap on Close coach cannot reach Sign out", 390, async (page) => {
  await page.getByRole("button", { name: "Coach panel" }).click();
  const close = page.getByRole("button", { name: "Close coach" });
  await close.waitFor();
  const rect = (await close.boundingBox())!;
  const exit = (await page.locator(".topbar .exit").boundingBox())!;
  const x = (Math.max(rect.x, exit.x) + Math.min(rect.x + rect.width, exit.x + exit.width)) / 2;
  const y = rect.y + rect.height / 2;
  await page.evaluate(() => {
    document.querySelector(".topbar")?.addEventListener("click", () => {
      document.body.dataset.hitBehind = "true";
    });
  });
  await page.mouse.click(x, y);
  await close.waitFor({ state: "hidden" });
  await page.waitForTimeout(180);
  await page.mouse.click(x, y);
  expect(await page.locator("body").getAttribute("data-hit-behind")).toBeNull();
});

for (const width of [390, 1280]) test("Coach never carries a draft across accounts or sign-out " + width, async () => {
  const entry = join(mkdtempSync(join(tmpdir(), "tempo-coach-owner-")), "owners.tsx");
  writeFileSync(entry, `
    /** @jsxRuntime classic */
    /** @jsx React.createElement */
    import React from "${web}/node_modules/react";
    import {createRoot} from "${web}/node_modules/react-dom/client";
    import {LocaleProvider} from "${web}/components/providers/LocaleProvider";
    import {ThemeProvider} from "${web}/components/providers/ThemeProvider";
    import {Workspace} from "${web}/components/flow/App";
    import {practice} from "${web}/lib/insforge/flow/practice";
    import {discardAll} from "${web}/lib/self/discard";
    const root = createRoot(document.body);
    const accounts = [practice(), practice()];
    const list = accounts[0].client.list;
    accounts[0].client.list = (owner, key) => key === "notifications"
      ? Promise.resolve([{ readAt: null }, { readAt: 123 }]) : list(owner, key);
    // The live shell clears what was typed, as soon as the server has confirmed the sign-out. This stands in for it.
    let shown;
    const leave = () => { root.render(null); discardAll(shown); };
    window.showAccount = (index) => {
      const {client, account} = accounts[index];
      shown = account.user.id;
      account.profile.onboardedAt = 1;
      root.render(<LocaleProvider><ThemeProvider>
        <Workspace session={{client, account, status:"approved"}} mock={false}
          path="/coach" exit={leave} invalidate={leave}/>
      </ThemeProvider></LocaleProvider>);
    };
    window.showAccount(0);
  `);
  const built = Bun.spawnSync([process.execPath, "build", entry, "--target", "browser",
    "--define", 'process.env={"NODE_ENV":"production"}', "--loader", ".css:text"]);
  if (!built.success) throw Error(built.stderr.toString());
  const page = await browser.newPage({ viewport: { width, height: 844 } });
  try {
    await page.route("**/*", (route) => route.request().isNavigationRequest()
      ? route.fulfill({ contentType: "text/html", body: "<body></body>" })
      : route.fulfill({ json: { items: [], chats: [], models: [] } }));
    await page.goto("http://localhost/coach");
    await page.addStyleTag({ content: css });
    await fixtureScript(page, built.stdout.toString(), "text/javascript");
    const text = page.getByRole("textbox", { name: "Message", exact: true });
    const switchTo = async (index: number) => {
      const old = await text.elementHandle();
      await page.evaluate((i) => (window as Window & { showAccount(n: number): void }).showAccount(i), index);
      await page.waitForFunction((node) => !node.isConnected, old, { timeout: 5000 });
      expect(await text.inputValue()).toBe("");
    };
    const more = width === 390 ? page.getByRole("button", { name: "More", exact: true })
      : page.locator(".topbar button").filter({ hasText: "More" });
    if (width === 390) await more.locator(".waiting-dot").waitFor();
    else await more.locator(".waiting-dot").waitFor({ state: "attached" });
    expect(await more.getAttribute("aria-description")).toContain("waiting");
    await text.fill("Account A only");
    await page.getByRole("button", { name: "Draft an action" }).click();
    await page.getByRole("button", { name: "Plan tasks" }).click();
    await switchTo(1);
    expect(await more.locator(".waiting-dot").count()).toBe(0);
    expect(await more.getAttribute("aria-description")).toBeNull();
    expect(await page.getByText("Account A only").count()).toBe(0);
    let release!: () => void;
    const pending = new Promise<void>((resolve) => { release = resolve; });
    await page.route("**/api/chat", async (route) => {
      if (route.request().postDataJSON().op !== "ask") return route.fallback();
      await pending;
      await route.fulfill({ json: { text: "Private reply", meta: { intensity: "fast" } } });
    });
    const sending = page.waitForRequest((req) => req.url().endsWith("/api/chat") && req.postDataJSON().op === "ask");
    await text.fill("Account B only");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    const sent = await sending;
    const aborted = page.waitForEvent("requestfailed", (request) => request === sent);
    await switchTo(0);
    await aborted;
    release();
    expect(await page.getByText("Private reply").count()).toBe(0);
    expect(await page.getByText("Account B only").count()).toBe(0);
    await text.fill("Discard this on sign-out");
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Sign out" }).click();
    await text.waitFor({ state: "detached" });
    await page.evaluate(() => (window as Window & { showAccount(n: number): void }).showAccount(0));
    expect(await text.inputValue()).toBe("");
  } finally {
    await page.close();
  }
}, 60000);

scenario("a deliberate Close after reopening still works inside the tap guard", 390, async (page) => {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const task = page.getByRole("checkbox", { name: "One", exact: true });
  await button("Coach panel").click();
  // Keep the second Close inside the guard even on a busy test machine.
  await page.evaluate(() => { performance.now = () => 100; });
  await button("Close coach").click();
  await task.check();
  await button("Coach panel").click();
  await button("Undo").click();
  await button("Close coach").click();
  await page.locator(".side-coach").waitFor({ state: "hidden" });
  expect(new URL(page.url()).pathname).toBe("/tasks");
  expect(await task.isChecked()).toBe(false);
});

scenario("Back dismisses a desktop panel after narrowing", 1280, async (page) => {
  await page.getByRole("button", { name: "Coach panel" }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('[data-covered=true]').waitFor();
  await page.goBack();
  expect(new URL(page.url()).pathname).toBe("/tasks");
  await page.getByLabel("Quick add").waitFor();
});

scenario("two simultaneous Close presses traverse only one entry", 390, async (page) => {
  await page.getByRole("button", { name: "Coach panel" }).click();
  const calls = await page.locator("#coach-close").evaluate((el) => {
    let count = 0;
    const back = history.back.bind(history);
    history.back = () => { count++; back(); };
    (el as HTMLElement).click();
    (el as HTMLElement).click();
    return count;
  });
  expect(calls).toBe(1);
  await page.getByLabel("Quick add").waitFor();
  expect(new URL(page.url()).pathname).toBe("/tasks");
});

scenario("a queued tap keeps its original time after Close", 390, async (page) => {
  await page.getByRole("button", { name: "Coach panel" }).click();
  await page.locator("#coach-close").evaluate((el) => {
    const { x, y } = el.getBoundingClientRect();
    const tap = () => new MouseEvent("click", { bubbles: true, detail: 1, clientX: x + 5, clientY: y + 5 });
    el.dispatchEvent(tap());
    const queued = tap();
    document.querySelector(".topbar")?.addEventListener("click", () => { document.title = "hit"; });
    setTimeout(() => {
      document.querySelector(".topbar")?.dispatchEvent(queued);
      if (document.title !== "hit") document.title = "guarded";
    }, 500);
  });
  await page.waitForFunction(() => ["hit", "guarded"].includes(document.title));
  expect(await page.title()).toBe("guarded");
});

scenario("a destination selected after closing Find supersedes it in Forward history", 390, async page => {
  await page.getByRole("button", { name: "Coach panel", exact: true }).click();
  const coach = page.locator(".side-coach");
  await coach.waitFor();
  await page.keyboard.press("Control+k");
  const find = page.getByRole("dialog");
  await find.waitFor();
  await page.goBack();
  await find.waitFor({ state: "hidden" });
  await coach.getByRole("button", { name: "Coach intensity" }).click();
  await coach.getByRole("button", { name: "Focus & time" }).click();
  await page.waitForURL("**/tracking");
  await page.goForward();
  expect(new URL(page.url()).pathname).toBe("/tracking");
  expect(await find.isVisible()).toBe(false);
  expect(await coach.isVisible()).toBe(false);
  await page.goBack();
  expect(new URL(page.url()).pathname).toBe("/tasks");
  await page.goBack();
  expect(new URL(page.url()).pathname).toBe("/today");
});
