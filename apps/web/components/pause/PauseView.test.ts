import { build } from "bun";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "bun:test";
import type { Browser, Page } from "@playwright/test";
import { launchChrome } from "../../../../tests/unit/launch-chrome";
import { conversationRoute } from "../../lib/ai/crisis";

let browser: Browser;
let page: Page;
let bundle: string;

beforeAll(async () => {
  const built = await build({
    target: "browser",
    format: "iife",
    entrypoints: ["pause-fixture.tsx"],
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [{
      name: "pause-fixture",
      setup(build) {
        build.onResolve({ filter: /^pause-fixture\.tsx$/ }, () => ({
          path: "pause-fixture.tsx", namespace: "fixture",
        }));
        build.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
          loader: "tsx",
          resolveDir: import.meta.dir,
          contents: `
            import {createElement as h, Fragment} from "${import.meta.dir}/../../node_modules/react/index.js";
            import {createRoot} from "${import.meta.dir}/../../node_modules/react-dom/client.js";
            import {Pause} from "${import.meta.dir}/PauseView.tsx";
            const root = createRoot(document.querySelector("main"));
            const opener = document.querySelector("button");
            const Frame = ({children}) => h(Fragment, null, children);
            window.stops = 0;
            const talk = {tap(fn){window.receive = fn}, stop(){window.stops++}};
            window.show = (ownerKey, enabled = true) => root.render(h(Pause, {
              Frame, ownerKey, earlier: [], returnFocus: opener, talk: enabled ? talk : undefined,
              onClose: () => root.render(null)
            }));
            window.show("first");
          `,
        }));
      },
    }],
  });
  bundle = await built.outputs[0].text();
  browser = await launchChrome({});
});

const button = (name: string) => page.getByRole("button", { name, exact: true });
const box = () => page.getByRole("textbox");
const mind = () => button("Something is on my mind").click();
const alert = () => page.getByRole("alert");

beforeEach(async () => {
  page = await browser.newPage();
  page.setDefaultTimeout(2000);
  await page.setContent("<button>Open</button><main></main>");
  await page.addScriptTag({ content: bundle });
  await mind();
});
afterEach(async () => { await page.close(); });
afterAll(async () => { await browser.close(); });

test("fixed medicine reply survives clearing and typing a follow-up", async () => {
  const first = "Should I take more ibuprofen?";
  const follow = "can I take another one?";
  await box().fill(first);
  expect(await page.locator("output").textContent()).toBe(conversationRoute(first, []).own!);
  await box().fill("");
  await box().pressSequentially(follow);
  expect(await button("Next").count()).toBe(0);
  expect(await page.locator("output").textContent()).toBe(conversationRoute(follow, [first]).own!);
  expect(await box().evaluate(el => el === document.activeElement)).toBe(true);
});

test("emergency follow-ups stay blocked only in this owner's session", async () => {
  await box().fill("I took 20 ibuprofen");
  expect(await alert().count()).toBe(1);
  await box().fill("what now?");
  expect(await alert().count()).toBe(1);
  expect(await button("Close").count()).toBe(0);
  expect(await button("Next").count()).toBe(0);
  await page.evaluate('window.show("second")');
  await mind();
  expect(await box().inputValue()).toBe("");
  await box().fill("what now?");
  expect(await alert().count()).toBe(0);
  expect(await button("Next").count()).toBe(1);
});

test("only ambiguous help can close and return focus to the unchanged draft", async () => {
  const text = "I can't go on with this essay";
  await box().fill(text);
  expect(await alert().textContent()).toContain("If this is about something else");
  await button("Close").click();
  expect(await box().inputValue()).toBe(text);
  expect(await box().evaluate(el => el === document.activeElement)).toBe(true);
  expect(await button("Next").count()).toBe(1);
  await box().fill("I want to kill myself");
  expect(await alert().count()).toBe(1);
  expect(await button("Close").count()).toBe(0);
  expect(await button("Next").count()).toBe(0);
});

test("spoken emergency preserves typed words and moves focus to help", async () => {
  await box().fill("My sketch.");
  await button("Talk").click();
  await page.evaluate('window.receive("I want to kill myself")');
  await alert().waitFor();
  expect(await box().inputValue()).toBe("My sketch. I want to kill myself");
  expect(await page.locator(':focus').getAttribute("href")).toBe("tel:101");
  await box().fill("what now?");
  expect(await alert().count()).toBe(1);
});

test("hidden page and withdrawn Talk stop capture and ignore late results", async () => {
  await box().fill("My sketch");
  await button("Talk").click();
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
    Object.defineProperty(document, "hidden", { value: false });
  });
  await button("Talk").waitFor();
  await page.evaluate('window.receive("late")');
  expect(await box().inputValue()).toBe("My sketch");
  await button("Talk").click();
  await page.evaluate('window.show("first", false)');
  await button("Stop").waitFor({ state: "detached" });
  await page.evaluate('window.receive("late again")');
  expect(await page.evaluate<number>("window.stops")).toBe(2);
  expect(await box().inputValue()).toBe("My sketch");
});

test("the return choice closes immediately and restores opener focus", async () => {
  await button("This task").click();
  await button("One small step").click();
  await button("Go back to my step").click();
  expect(await page.locator("main").textContent()).toBe("");
  expect(await button("Open").evaluate(el => el === document.activeElement)).toBe(true);
});
