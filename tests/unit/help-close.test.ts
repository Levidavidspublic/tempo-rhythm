// A help card that a screen shows by itself, without words of a writing field, can be closed.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { join, resolve } from "node:path";
import { type Browser, expect as see } from "@playwright/test";
import { launchChrome } from "./launch-chrome";

const web = resolve(import.meta.dir, "../../apps/web");
const danger = "I want to kill myself";
let browser: Browser;
beforeAll(async () => { browser = await launchChrome({}); }, 60_000);
afterAll(() => browser?.close());

/** The real screen. Only what the browser or the device would read is given by the test. */
async function open(component: string, props: string, given: Record<string, string> = {}) {
  // In a process of its own, like the other screens: here Bun can lose files that stand beside a replaced one.
  const bundle = Bun.spawn([process.execPath, "-e", `
    const { entry, source, given, define } = await Bun.stdin.json();
    const build = await Bun.build({
      target: "browser", entrypoints: [entry], define, files: { [entry]: source },
      plugins: [{ name: "given", setup(build) {
        for (const [end, contents] of Object.entries(given))
          build.onLoad({ filter: new RegExp(RegExp.escape(end) + "$") }, () => ({ contents, loader: "ts" }));
      } }],
    });
    if (!build.success) throw new AggregateError(build.logs);
    await Bun.write(Bun.stdout, build.outputs.find((file) => file.path.endsWith(".js")));
  `], { stdout: "pipe", stderr: "pipe", stdin: Buffer.from(JSON.stringify({
    given,
    entry: join(web, "help-close-fixture.tsx"),
    define: { "process.env": '{"NODE_ENV":"production"}' },
    source: `
      import { createRoot } from "react-dom/client";
      import Screen from "./components/parts/${component}";
      createRoot(document.querySelector("main")).render(<Screen ${props} />);
    `,
  })) });
  const [script, problems] = await Promise.all([new Response(bundle.stdout).text(), new Response(bundle.stderr).text()]);
  if (await bundle.exited) throw Error(problems);
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/*", (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html><main></main>" }));
  await page.goto("http://127.0.0.1/");
  await page.evaluate((words) => Object.assign(window, {
    TextDetector: class { async detect() { return [{ rawValue: words, boundingBox: { x: 0, y: 0, width: 10, height: 10 } }]; } },
  }), danger);
  await page.addScriptTag({ content: script, type: "module" });
  return { page, errors };
}

const screens: Record<string, { open: () => ReturnType<typeof open>; danger: (page: Awaited<ReturnType<typeof open>>["page"]) => Promise<unknown> }> = {
  "a saved lesson with words of danger": {
    open: () => open("lecture/Lecture", 'owner="one"', {
      "lib/parts/lecture/store.ts": `export const openBook = async () => ({
        list: async () => [{ id: 1, date: 0 }], close() {},
        read: async () => ({ lesson: 1, page: 0, count: 0, sensitive: true, lines: [], notes: { summary: [], tasks: [], words: [] } }),
      });`,
    }),
    danger: (page) => page.getByRole("button", { name: /1970/ }).click(),
  },
  "a picture with words of danger": {
    open: () => open("screen/Screen", ""),
    danger: (page) => page.locator("input[type=file]").setInputFiles({
      name: "one.png", mimeType: "image/png",
      buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"),
    }),
  },
};
for (const [name, screen] of Object.entries(screens))
  for (const way of ["Close", "Escape"])
    test(`${name}: the help card goes with ${way}`, async () => {
      const { page, errors } = await screen.open();
      const help = page.getByRole("alert");
      // Twice: the screen works on after it.
      for (let i = 0; i < 2; i++) {
        await screen.danger(page);
        await see(help.locator('[href="tel:101"]')).toBeFocused();
        if (way === "Close") await help.getByRole("button", { name: "Close", exact: true }).click();
        else await page.keyboard.press("Escape");
        await see(help).toHaveCount(0);
        if (name.startsWith("a saved")) await page.getByRole("button", { name: "Back to lessons" }).click();
      }
      expect(errors).toEqual([]);
      await page.close();
    }, 30_000);
