import * as Bun from "bun";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { launchChrome } from "../../../../tests/unit/launch-chrome";

test("the writing column reflows without separating handles from their blocks", async () => {
  const flow = import.meta.dir;
  const web = join(flow, "../..");
  const bundle = await Bun.build({
    entrypoints: ["pages-layout-fixture"],
    target: "browser",
    minify: true,
    define: { "process.env": '{"NODE_ENV":"production"}' },
    plugins: [{
      name: "pages-layout",
      setup(build) {
        // The virtual entry has no tsconfig of its own. Resolve web imports from the app.
        build.onResolve({ filter: /^@\// }, ({ path }) => ({
          path: Bun.resolveSync(join(web, path.slice(2)), web),
        }));
        build.onResolve({ filter: /^pages-layout-fixture$/ }, () => ({ path: "pages-layout-fixture", namespace: "fixture" }));
        build.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
          loader: "js",
          contents: `
            import {createElement as h} from "${web}/node_modules/react";
            import {createRoot} from "${web}/node_modules/react-dom/client";
            import {Context} from "${flow}/ui";
            import {Pages} from "${flow}/Pages";
            const note = {_id:"a", title:"River walk", body:"First paragraph\\n\\n- [ ] Pack a pencil\\n\\n" + "word".repeat(55)};
            const root = createRoot(document.querySelector("fieldset"));
            function render(screen) {
              document.querySelector(".tf").dataset.screen = screen;
              const view = {mock:true, screen, id:screen==="run"?"daily":"a", day:"2026-12-28",
                rows:{notes:[note],tasks:[],flow_items:[],templates:[]}};
              root.render(h(Context.Provider,{value:view},h(Pages,{key:screen})));
            }
            window.addEventListener("fixture-screen", event => render(event.detail));
            render("page");
          `,
        }));
      },
    }],
  });
  if (!bundle.success) throw new Error(bundle.logs.join("\n"));
  const css = (name: string) => readFileSync(join(flow, name), "utf8");
  const browser = await launchChrome({ executablePath: Bun.which("chromium") ?? undefined, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage({ reducedMotion: "reduce" });
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/*", route => route.fulfill({ contentType: "text/html", body: '<div class="tf" data-tempo-flow data-screen="page" style="display:block"><fieldset></fieldset></div>' }));
    await page.goto("http://localhost:3205/");
    await page.addStyleTag({ content: [
      "*{box-sizing:border-box}body{margin:0}",
      css("areas/pages.css"),
      css("flow.css").replaceAll(/@import .*;/g, ""),
    ].join("\n") });
    await page.addScriptTag({ content: await bundle.outputs[0].text() });
    const checkbox = page.locator(".milkdown-task-checkbox");
    await checkbox.waitFor();
    expect(await checkbox.count()).toBe(1);
    const grip = page.locator(".page-grip").first();
    await grip.waitFor();
    for (const width of [1280, 390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await page.locator(".tf").evaluate((root, large) => { root.dataset.large = String(large); }, width === 320);
      await page.waitForFunction(() => {
        const blocks = document.querySelectorAll(".ProseMirror > p, .ProseMirror li");
        const handles = document.querySelectorAll(".page-grip");
        return handles.length === 3 && Array.from(handles).every((handle, i) =>
          Math.abs(handle.getBoundingClientRect().top - blocks[i].getBoundingClientRect().top) < 1);
      }, undefined, { timeout: 5000 });
      const help = page.locator(".page-sheet > small");
      expect(await help.evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(17);
      const paragraph = page.locator(".ProseMirror > p").first();
      const type = await paragraph.evaluate(el => [getComputedStyle(el).fontSize, getComputedStyle(el).lineHeight]);
      if (width === 320) expect(parseFloat(type[0])).toBeGreaterThan(19);
      else expect(type).toEqual(["19px", "30px"]);
      expect(await page.locator(".page-sheet").evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      for (const target of await page.locator(".page-grip, .milkdown-task-checkbox, .page-source summary").all()) {
        const box = await target.boundingBox();
        expect(box?.width).toBeGreaterThanOrEqual(48);
        expect(box?.height).toBeGreaterThanOrEqual(48);
      }
    }
    await grip.focus();
    await page.keyboard.press("ArrowDown");
    expect(await page.locator(".page-sheet > output").textContent()).toContain("position 2");
    expect(await page.locator(".page-grip").nth(1).evaluate(el => el === document.activeElement)).toBe(true);
    const separated = await page.locator(".page-sheet").evaluate(sheet => {
      const help = sheet.querySelector("small")!.getBoundingClientRect();
      const status = sheet.querySelector("output")!.getBoundingClientRect();
      return status.top >= help.bottom;
    });
    expect(separated).toBe(true);
    await page.locator(".page-source summary").focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    const source = page.locator(".page-source textarea");
    expect(await source.evaluate(el => el === document.activeElement)).toBe(true);
    const space = await page.locator(".page-source").evaluate(details =>
      details.querySelector("small")!.getBoundingClientRect().top -
      details.querySelector("textarea")!.getBoundingClientRect().bottom);
    expect(space).toBeGreaterThanOrEqual(8);
    const openScreen = (screen: string) => page.evaluate(detail => {
      window.dispatchEvent(new CustomEvent("fixture-screen", { detail }));
    }, screen);
    const checkPreview = async (container: string) => {
      const row = page.locator(container).locator("li.task-list-item").first();
      await row.waitFor();
      const geometry = await row.evaluate(item => {
        const box = item.querySelector("input")!.getBoundingClientRect();
        const text = document.createTreeWalker(item, NodeFilter.SHOW_TEXT);
        let node = text.nextNode();
        while (node && !node.textContent?.trim()) node = text.nextNode();
        const range = document.createRange();
        range.selectNodeContents(node!);
        const first = range.getClientRects()[0];
        return {
          marker: getComputedStyle(item).listStyleType,
          beside: box.right <= first.left,
          aligned: box.top < first.bottom && box.bottom > first.top,
          fits: item.scrollWidth <= item.clientWidth,
        };
      });
      expect(geometry).toEqual({ marker: "none", beside: true, aligned: true, fits: true });
    };
    await page.getByRole("button", { name: "Preview", exact: true }).press("Enter");
    await checkPreview(".editor-head ~ .stack");
    await openScreen("notes");
    const peek = page.getByRole("button", { name: "Preview River walk" });
    await peek.press("Enter");
    await checkPreview(".page-preview");
    await page.keyboard.press("Escape");
    await page.locator(".page-preview").waitFor({ state: "hidden" });
    expect(await peek.evaluate(el => document.activeElement === el)).toBe(true);
    await openScreen("run");
    const run = page.locator('[data-screen="run"] .prose');
    await run.locator("p").waitFor();
    for (const large of [false, true]) {
      for (const reading of [false, true, false]) {
        await page.locator(".tf").evaluate((root, flags) => Object.assign(root.dataset, flags),
          { large: String(large), reading: String(reading) });
        const rhythm = await run.evaluate(prose => [prose, prose.querySelector("p")!].map(el => {
          const style = getComputedStyle(el);
          return parseFloat(style.lineHeight) / parseFloat(style.fontSize);
        }));
        for (const ratio of rhythm) expect(ratio).toBeCloseTo(reading ? 1.9 : 30 / 19, 5);
      }
    }
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
}, 30000);
