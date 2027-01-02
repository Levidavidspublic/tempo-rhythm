import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "bun:test";
import { type Browser, type Page, expect as check } from "@playwright/test";
import type { ReturnCueProps } from "../../apps/web/components/flow/shell/ReturnCue";
import { launchChrome } from "./launch-chrome";

type Props = Pick<ReturnCueProps, "accountId" | "last" | "enabled">;
declare global {
  interface Window {
    renderCue: (props: Props) => void;
    advance: (ms: number, event: string) => void;
    calls: unknown[];
    writes: number;
  }
}

const tenMinutes = 600_000;
const place = { screen: "project", id: "project-7" } as const;
const words = "  check <draft>  &  fix\nשלב 2?  ";
const last = { accountId: "a", words, place };
let browser: Browser;
let page: Page;
let script: string;
let css: string;
let requests: number;

beforeAll(async () => {
  // Keep Bun.build out of the shared unit process (see scripts/test-suites.ts).
  // Substitute a browser entry for this test in memory, without writing a fixture.
  const build = Bun.spawnSync(
    [
      process.execPath,
      "-e",
      `
    const contents = await Bun.stdin.text();
    const bundle = await Bun.build({
      entrypoints: [process.argv[1]], target: "browser", minify: true,
      define: { "process.env.NODE_ENV": '"production"' },
      plugins: [{ name: "cue", setup(builder) {
        builder.onLoad({ filter: /jan-return[.]test[.]tsx$/ }, () => ({ loader: "tsx", contents }));
      }}],
    });
    await Bun.write(Bun.stdout, bundle.outputs[0]);
  `,
      import.meta.path,
    ],
    {
      stdin: Buffer.from(`
      import { createElement } from "../../apps/web/node_modules/react";
      import { createRoot } from "../../apps/web/node_modules/react-dom/client";
      import { flushSync } from "../../apps/web/node_modules/react-dom";
      import { ReturnCue } from "../../apps/web/components/flow/shell/ReturnCue";
      let now = 1_000_000;
      Date.now = () => now;
      let hidden = false;
      Object.defineProperty(document, "hidden", { get: () => hidden });
      window.calls = [];
      window.writes = 0;
      Storage.prototype.setItem = () => window.writes++;
      const root = createRoot(document.querySelector("#cue"));
      window.renderCue = props => flushSync(() => root.render(createElement(ReturnCue, {
        ...props,
        onContinue: place => window.calls.push(place),
        onEnabledChange: enabled => window.calls.push(enabled),
      })));
      window.advance = (ms, event) => flushSync(() => {
        now += ms;
        if (event === "hide" || event === "show") {
          hidden = event === "hide";
          document.dispatchEvent(new Event("visibilitychange"));
        } else {
          window.dispatchEvent(new Event(event));
        }
      });
    `),
    },
  );
  if (!build.success) throw Error(build.stderr.toString());
  script = build.stdout.toString();
  const styles = Bun.spawnSync([process.execPath, "build", "apps/web/components/flow/flow.css"]);
  if (!styles.success) throw Error(styles.stderr.toString());
  css = styles.stdout.toString();
  browser = await launchChrome({ args: ["--no-sandbox"] });
}, 30_000);
afterAll(async () => {
  await browser?.close();
});

const render = (props: Partial<Props> = {}) =>
  page.evaluate((value) => window.renderCue(value), {
    accountId: "a",
    last,
    enabled: true,
    ...props,
  });
const advance = (ms: number, event: string) =>
  page.evaluate(([time, name]) => window.advance(time, name), [ms, event] as const);
async function away(ms = tenMinutes) {
  await advance(0, "hide");
  await advance(ms, "show");
}
const empty = async () => expect(await page.locator("main").textContent()).toBe("");
const button = (name: string) => page.getByRole("button", { name, exact: true });

beforeEach(async () => {
  page = await browser.newPage({
    hasTouch: true,
    reducedMotion: "reduce",
    viewport: { width: 320, height: 640 },
  });
  await page.route("**/*", (route) =>
    route.request().isNavigationRequest()
      ? route.fulfill({
          contentType: "text/html",
          body: '<body class="tf" data-tempo-flow><textarea></textarea><main><div id="cue"></div></main></body>',
        })
      : route.abort(),
  );
  await page.goto("https://cue.invalid/");
  await page.addStyleTag({ content: css });
  requests = 0;
  page.on("request", () => requests++);
  await page.addScriptTag({ content: script });
  await render();
});
afterEach(async () => {
  await page.close();
});

test("only supplied words, including whitespace and punctuation, after a full ten minutes", async () => {
  await empty();
  await away(599_000);
  await empty();
  await advance(0, "blur");
  await advance(1_000, "hide");
  await advance(599_000, "focus");
  await empty();
  await advance(0, "show");
  expect(await page.locator("bdi").textContent()).toBe(words);
  expect(await page.locator("p").textContent()).toBe(`You wrote “${words}”.`);
  expect(await page.locator("main draft").count()).toBe(0);
  expect(requests).toBe(0);
});

test("absent or blank words never offer a destination", async () => {
  for (const value of [null, { ...last, words: " \n " }]) {
    await render({ last: value });
    await away();
    await empty();
  }
});

test("visible sleep counts on wake, ordinary activity and a backwards clock do not", async () => {
  await advance(599_999, "keydown");
  await advance(599_999, "pointerdown");
  await empty();
  await away(-2 * tenMinutes);
  await empty();
  await advance(599_999, "focus");
  await empty();
  await advance(tenMinutes, "keydown");
  expect(await page.locator("bdi").textContent()).toBe(words);
});

test("the polite inline cue leaves typing alone and Go on returns the exact place by keyboard", async () => {
  const input = page.getByRole("textbox");
  await input.fill("still typing");
  await away();
  await check(input).toBeFocused();
  await check(input).toHaveValue("still typing");
  await check(page.locator('[aria-live="polite"]')).toBeVisible();
  expect(await page.locator('[role="alert"], [role="dialog"]').count()).toBe(0);
  expect(await page.getByRole("button").count()).toBe(3);
  expect(
    await page.locator("main *").evaluateAll((nodes) =>
      nodes.every((node) => {
        const style = getComputedStyle(node);
        return (
          !["fixed", "absolute", "sticky"].includes(style.position) &&
          style.animationName === "none" &&
          style.transitionDuration === "0s"
        );
      }),
    ),
  ).toBe(true);
  await page.keyboard.press("Tab");
  await check(button("Go on")).toBeFocused();
  await page.keyboard.press("Enter");
  await empty();
  expect(await page.evaluate(() => window.calls)).toEqual([place]);
});

test("Leave it consumes one break, even with repeated wake events", async () => {
  await away();
  await button("Leave it").click();
  await advance(0, "focus");
  await advance(0, "pageshow");
  await empty();
  expect(await page.evaluate(() => window.calls)).toEqual([]);
  await advance(0, "pagehide");
  await advance(tenMinutes, "pageshow");
  await check(button("Go on")).toBeVisible();
});

test("off is immediate and the parent can restore the saved setting or switch it back on", async () => {
  await away();
  await button("Turn off return cues").click();
  expect(await page.evaluate(() => window.calls)).toEqual([false]);
  await away();
  await empty();
  await render({ enabled: false });
  await away();
  await empty();
  await render({ enabled: true });
  await empty();
  await away();
  await check(button("Go on")).toBeVisible();
});

test("time spent away on one account cannot trigger the next account’s cue", async () => {
  await advance(0, "hide");
  await advance(599_999, "pagehide");
  const next = { accountId: "b", words: "New draft", place: { screen: "daily" } } as const;
  await render({ accountId: "b", last: next });
  await advance(1, "show");
  await empty();
  await away();
  await button("Go on").click();
  expect(await page.evaluate(() => window.calls)).toEqual([next.place]);
  expect(requests).toBe(0);
});

test("an account switch drops the cue and timing, including late or missing words", async () => {
  await away();
  await check(button("Go on")).toBeVisible();
  const next = { accountId: "b", words: "Start here", place: { screen: "today" } } as const;
  await render({ accountId: "b", last: next });
  await empty();
  await away(599_999);
  await empty();
  await render({ accountId: "b", last });
  await away();
  await empty();
  await render({ accountId: "b", last: next });
  await away();
  expect(await page.locator("bdi").textContent()).toBe(next.words);
  await render({ accountId: "a", last: null });
  await empty();
  expect(
    await page.evaluate(() => [window.writes, localStorage.length, sessionStorage.length]),
  ).toEqual([0, 0, 0]);
});

const pressCases = ["touch", "mouse", "mouse with focus"].map((gesture) => ({
  gesture,
  width: 390,
  presses: 1,
  gap: 0,
}));
for (const gesture of ["touch", "mouse"]) {
  pressCases.push({ gesture, width: 390, presses: 2, gap: 100 });
  for (const width of [390, 820, 1280]) {
    for (const gap of [330, 400, 450]) pressCases.push({ gesture, width, presses: 2, gap });
    pressCases.push({ gesture, width, presses: 3, gap: 400 });
  }
}

for (const { gesture, width, presses, gap } of pressCases) {
  test(`Save receives ${presses} ${gesture} presses with a ${gap} ms gap at ${width}px`, async () => {
    await page.setViewportSize({ width, height: 740 });
    const session = await page.context().newCDPSession(page);
    const { x, y } = await page.evaluate((refocus) => {
      const main = document.querySelector("main");
      const input = document.querySelector("textarea");
      const cue = document.querySelector("#cue");
      if (!main || !input || !cue) throw Error("Missing test fixture");
      input.hidden = true;
      document.body.style.margin = "0";
      if (innerWidth > 920) main.before(document.createElement("aside"));
      const header = document.createElement("div");
      header.className = "topbar";
      const content = document.createElement("div");
      content.className = "content";
      main.append(header, content);
      const save = document.createElement("button");
      save.textContent = "Save";
      let hits = 0;
      save.onclick = () => {
        save.dataset.hits = String(++hits);
        save.textContent = "Saved";
      };
      content.append(cue, save);
      if (refocus) {
        // Focus leaves this window while the page stays visible. Chromium sends
        // the window focus event during the return press, before mouseup.
        const frame = document.createElement("iframe");
        content.append(frame);
        frame.contentWindow?.focus();
        window.addEventListener(
          "focus",
          () => {
            main.dataset.focused = "yes";
          },
          { once: true },
        );
      }
      const rect = save.getBoundingClientRect();
      return { x: rect.left + 20, y: rect.top + rect.height / 2 };
    }, gesture === "mouse with focus");
    await advance(tenMinutes, "clock");
    await check(button("Save")).toBeVisible();
    for (let clickCount = 1; clickCount <= presses; clickCount++) {
      if (clickCount > 1) await page.waitForTimeout(gap);
      const mouse = { x, y, button: "left" as const, clickCount };
      if (gesture === "touch") {
        await session.send("Input.dispatchTouchEvent", {
          type: "touchStart",
          touchPoints: [{ x, y }],
        });
      } else {
        // No mousemove before this press.
        await session.send("Input.dispatchMouseEvent", {
          ...mouse,
          type: "mousePressed",
          buttons: 1,
        });
      }
      await page.waitForTimeout(presses > 1 ? 60 : 100);
      if (gesture === "mouse with focus") {
        expect(await page.locator("main").getAttribute("data-focused")).toBe("yes");
      }
      if (gesture === "touch") {
        await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      } else {
        await session.send("Input.dispatchMouseEvent", {
          ...mouse,
          type: "mouseReleased",
          buttons: 0,
        });
      }
    }
    expect(
      await page.evaluate(() => ({
        saved: document.querySelector(".content > button")?.textContent,
        hits: document.querySelector(".content > button")?.getAttribute("data-hits"),
        calls: window.calls,
      })),
    ).toEqual({ saved: "Saved", hits: String(presses), calls: [] });
    await check(button("Go on")).toBeVisible();
  });
}

test("each showing keeps its original words and place until the next break", async () => {
  const draft = { ...last, words: "Second draft", place: { screen: "daily" } } as const;
  await advance(0, "hide");
  await advance(tenMinutes - 1, "clock");
  await render({ last: draft });
  await advance(1, "show");
  await render();
  expect(await page.locator("bdi").textContent()).toBe(draft.words);
  await button("Go on").click();
  expect(await page.evaluate(() => window.calls)).toEqual([draft.place]);
  await away();
  expect(await page.locator("bdi").textContent()).toBe(words);
});

test("long words stay whole, scroll by keyboard and leave the choices visible", async () => {
  const long = `${"word ".repeat(400)}end`;
  await render({ last: { ...last, words: long } });
  await away();
  expect(await page.locator("bdi").textContent()).toBe(long);
  await check(button("Turn off return cues")).toBeInViewport();
  const text = page.locator("p");
  await check(text).toHaveAttribute("tabindex", "0");
  expect(
    await text.evaluate(
      (p) => p.clientHeight <= innerHeight / 4 && p.scrollHeight > p.clientHeight,
    ),
  ).toBe(true);
  await page.getByRole("textbox").focus();
  await page.keyboard.press("Tab");
  await check(text).toBeFocused();
  await page.keyboard.press("End");
  await check
    .poll(() => text.evaluate((p) => p.scrollHeight - p.scrollTop - p.clientHeight))
    .toBeLessThan(2);
});

test("short focus changes stay separate, and a drag cannot summon the cue", async () => {
  await advance(0, "blur");
  await advance(tenMinutes - 1, "focus");
  await advance(0, "blur");
  await advance(tenMinutes - 1, "focus");
  await advance(1, "click");
  await empty();
  await advance(tenMinutes, "clock");
  for (const pointerType of ["touch", "mouse"]) {
    await page.evaluate(
      (kind) =>
        window.dispatchEvent(
          new PointerEvent("pointermove", {
            pointerType: kind,
            buttons: 1,
          }),
        ),
      pointerType,
    );
    await empty();
  }
  await page.mouse.move(10, 10);
  await check(button("Go on")).toBeVisible();
});

for (const method of ["tap", "click", "Enter", "Space", "virtual click"] as const) {
  test(`visible cue actions respond immediately via ${method}`, async () => {
    for (const name of ["Leave it", "Go on", "Turn off return cues"]) {
      await away();
      const action = button(name);
      await check(action).toBeVisible();
      if (method === "Enter" || method === "Space") await action.press(method);
      else if (method === "virtual click") await action.evaluate((el: HTMLElement) => el.click());
      else await action[method]();
      await empty();
    }
    expect(await page.evaluate(() => window.calls)).toEqual([place, false]);
  });
}

test("a held second touch restarts the full 500 ms wait on release", async () => {
  const session = await page.context().newCDPSession(page);
  const down = () =>
    session.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: 30, y: 20 }],
    });
  const up = () => session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.clock.install({ time: new Date(1_000_000) });
  await page.clock.pauseAt(new Date(1_000_000 + tenMinutes));
  await down();
  await up();
  await page.clock.runFor(450);
  await empty();
  await down();
  await page.clock.runFor(800);
  await empty();
  await up();
  await page.clock.runFor(499);
  await empty();
  await page.clock.runFor(1);
  await check(button("Go on")).toBeVisible();
});

test("switching account cancels a pending click reveal", async () => {
  await advance(tenMinutes, "clock");
  await page.mouse.down();
  await page.mouse.up();
  const next = { accountId: "b", words: "Other draft", place: { screen: "daily" } } as const;
  await render({ accountId: "b", last: next });
  await empty();
  await page.waitForTimeout(600);
  await empty();
  await away();
  expect(await page.locator("bdi").textContent()).toBe(next.words);
});
