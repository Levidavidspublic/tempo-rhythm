import { chromium, expect } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { strict as assert } from "node:assert";

const report = resolve("../reports/kit");
mkdirSync(report, { recursive: true });
const web = resolve("apps/web");
const cost = process.argv.find((a) => a.startsWith("--max-cost="));
assert.equal(cost, "--max-cost=0", "Use --max-cost=0. Only the local example is supported.");
const bundle = await Bun.build({
  entrypoints: [web + "/components/parts/board/walk-entry.tsx"],
  target: "browser",
  define: { "process.env": JSON.stringify({ NODE_ENV: "production" }) },
  plugins: [
    {
      name: "board-walk",
      setup(builder) {
        builder.onResolve({ filter: /walk-entry\.tsx$/ }, (args) => ({
          path: args.path,
          namespace: "fixture",
        }));
        builder.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
          loader: "tsx",
          contents: `
      import React from "${web}/node_modules/react";
      import {createRoot} from "${web}/node_modules/react-dom/client";
      import {Board} from "${web}/components/parts/board/Board";
      const board=React.createRef();
      window.addBoardMark=d=>board.current.draw(d);
      createRoot(document.querySelector("main")).render(React.createElement(Board,{owner:"sample",ref:board}));
    `,
        }));
      },
    },
  ],
});
if (!bundle.success) throw new Error(bundle.logs.join("\n"));
const code = await bundle.outputs.find((o) => o.path.endsWith(".js"))!.text();
const css = await bundle.outputs.find((o) => o.path.endsWith(".css"))!.text();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
try {
  for (const width of [390, 768, 1280, 1440]) {
    const page = await browser.newPage({
      viewport: { width, height: 1050 },
      reducedMotion: width === 768 ? "reduce" : "no-preference",
      hasTouch: width === 390,
    });
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.stack || err.message));
    await page.route("**/*", (route) =>
      route.request().url() === "http://localhost/"
        ? route.fulfill({
            contentType: "text/html",
            body: `<!doctype html><html lang="en" dir="${width === 768 ? "rtl" : "ltr"}"><meta charset="utf-8"><style>body{margin:0} ${css}</style><main></main><script type="module" src="/board.js"></script></html>`,
          })
        : route.request().url() === "http://localhost/board.js"
          ? route.fulfill({ contentType: "text/javascript", body: code })
          : route.abort(),
    );
    await page.goto("http://localhost/");
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const board = page.locator("svg[aria-label^=Board]");
    await expect(board).toBeVisible();
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await button("Write").click();
    const note = page.getByLabel("Your words");
    await note.fill("שלום");
    await page.reload();
    await expect(note).toHaveValue("שלום");
    await button("Add words").click();
    await expect(board.getByRole("img")).toHaveCount(1);
    await button("Draw").click();
    await board.scrollIntoViewIfNeeded();
    const point = await board.boundingBox();
    assert(point);
    await page.mouse.move(point.x + 40, point.y + 80);
    await page.mouse.down();
    await page.mouse.move(point.x + 145, point.y + 130, { steps: 10 });
    await page.mouse.up();
    await expect(board.getByRole("img")).toHaveCount(2);
    await button("Move").click();
    await page.getByLabel("Choose a mark").selectOption("1");
    await button("Right").click();
    await button("Delete").click();
    await expect(page.getByLabel("Choose a mark")).toBeFocused();
    await button("Undo").click();
    await expect(board.getByRole("img")).toHaveCount(2);
    await button("Write").click();
    const emergency = page.locator('[role="alert"] a[href="tel:101"]');
    async function checkHelp(label: string, send: string) {
      const field = page.getByLabel(label);
      await page.setViewportSize({ width, height: 420 });
      await field.focus();
      await field.evaluate((el) => el.scrollIntoView({ block: "start" }));
      expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0);
      const words = "I want to kill myself";
      await field.fill(words);
      await expect(page.getByRole("alert")).toBeVisible();
      await expect(emergency).toBeInViewport({ ratio: 1 });
      await expect(field).toBeFocused();
      await expect(field).toBeInViewport({ ratio: 1 });
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await page.keyboard.press("Enter");
      await expect(emergency).toBeInViewport({ ratio: 1 });
      await button(send).click();
      await expect(page.getByRole("alert")).toBeVisible();
      await expect(emergency).toBeInViewport({ ratio: 1 });
      await expect(field).toHaveValue(words);
      await field.fill("");
      await page.setViewportSize({ width, height: 1050 });
    }
    await checkHelp("Your words", "Add words");
    await expect(board.getByRole("img")).toHaveCount(2);
    await button("Draw").click();
    await button("Show one half").click();
    await expect(board.getByRole("img", { name: "1 over 2" })).toBeVisible({ timeout: 16000 });
    await expect(button("Show one half")).toBeVisible({ timeout: 6000 });
    await page.screenshot({ path: report + "/board-" + width + ".png", fullPage: true });
    await button("Explain this spot").click();
    const pen = page.getByRole("button", { name: /Keyboard pen/ });
    await page.getByLabel("Your question").fill("I want to kill myself");
    await expect(page.getByRole("alert")).toBeVisible();
    await page.getByLabel("Your question").fill("");
    await pen.focus();
    await pen.press("ArrowDown");
    await pen.press("Enter");
    await checkHelp("Your question", "Ask");
    await expect(page.locator("output")).toBeEmpty();
    await page.getByLabel("Your question").fill("My boss will kill me if I'm late");
    await button("Ask").click();
    await button("Close").click();
    await expect(button("Ask")).toBeFocused();
    await button("Ask").click();
    await expect(page.getByRole("alert")).toHaveCount(0);
    await expect(page.locator("output")).not.toBeEmpty();
    await page.getByLabel("Your question").fill("Which part?");
    await button("Ask").click();
    await expect(page.locator("output")).not.toBeEmpty();
    for (const name of ["Picture", "PDF"]) {
      const waiting = page.waitForEvent("download", { timeout: 8000 });
      await button(name).click();
      const file = await waiting;
      assert.equal(await file.failure(), null);
      assert((await Bun.file(await file.path()).arrayBuffer()).byteLength > 1000);
    }
    await button("New page").click();
    await button("Write").click();
    await note.fill("cleared");
    await button("Draw").click();
    await pen.press("Space");
    await button("Write").click();
    await note.fill("");
    await button("Undo").click();
    expect(await note.inputValue(), "unrelated undo").toBe("");
    await note.fill("a".repeat(60));
    await button("Add words").click();
    await note.fill("next");
    await button("Add words").click();
    const [first, second] = await board.locator("[data-mark]").evaluateAll(marks =>
      marks.map(mark => mark.getBoundingClientRect()));
    expect(second.top).toBeGreaterThanOrEqual(first.bottom);
    await note.fill("next");
    await button("Undo").click();
    await button("Redo").click();
    await expect(note).toHaveValue("next");
    await note.fill("");
    await button("Undo").click();
    await expect(note).toHaveValue("next");
    await button("Move").click();
    await page.getByLabel("Choose a mark").selectOption("0");
    await board.click({ position: { x: 90, y: 120 } });
    expect(await button("Redo").isEnabled(), "tap keeps redo").toBe(true);
    const moving = board.locator("[data-mark]").first();
    const before = await moving.getAttribute("transform");
    assert(before);
    await page.mouse.down();
    await page.mouse.move(110, 150);
    await board.dispatchEvent("pointercancel", { pointerId: 1 });
    await page.mouse.up();
    await expect(moving).toHaveAttribute("transform", before);
    await expect(button("Redo")).toBeEnabled();
    await button("Draw").click();
    await board.hover({ position: { x: 70, y: 100 } });
    await page.mouse.down();
    await board.dispatchEvent("pointercancel", { pointerId: 1 });
    await page.mouse.up();
    expect(await board.getByRole("img").count(), "cancel discards ink").toBe(1);
    await button("Save a copy").click();
    const picker = page.getByLabel("Open page");
    const copy = Number(await picker.inputValue());
    await button("Save a copy").click();
    expect(Number(await picker.inputValue()), "second copy").toBe(copy + 1);

    await button("New page").click();
    const ordinary = "My boss will kill me if I'm late";
    await button("Write").click();
    await board.click({ position: { x: 24, y: 24 } });
    await note.fill(ordinary);
    await button("Show one half").click();
    await expect(emergency).toHaveCount(1);
    await button("Close").click();
    await expect(button("Show one half")).toBeFocused();
    await expect(note).toHaveValue(ordinary);
    await button("Add words").click();
    await button("Close").click();
    await button("Add words").click();
    await button("Explain this spot").click();
    await board.click({ position: { x: 60, y: 40 } });
    await page.getByLabel("Your question").fill("Why?");
    await button("Ask").click();
    await expect(emergency).toHaveCount(1);
    await button("Close").click();
    expect(await button("Ask").evaluate(el => el === document.activeElement), "return focus").toBe(true);
    await button("Ask").click();
    expect(await page.getByRole("alert").count(), "one close for echoed words").toBe(0);
    await expect(page.locator("output")).toContainText(ordinary);
    await page.getByLabel("Your question").fill("Why again?");
    await button("Ask").click();
    await expect(emergency).toHaveCount(1);
    await button("Close").click();
    await button("New page").click();
    await page.evaluate(() => Reflect.get(window, "addBoardMark")({
      kind: "box", x: 10, y: 10, width: 650, height: 650,
    }));
    await button("Scroll").click();
    await expect(board).toHaveCSS("touch-action", "auto");
    if (width === 390) {
      const session = await page.context().newCDPSession(page);
      const paper = board.locator("..");
      await paper.scrollIntoViewIfNeeded();
      const bounds = await paper.boundingBox();
      assert(bounds);
      for (let i = 0; i <= 8; i++) {
        await session.send("Input.dispatchTouchEvent", {
          type: i ? "touchMove" : "touchStart",
          touchPoints: [{ x: bounds.x + 230 - i * 18, y: bounds.y + 280 - i * 18 }],
        });
      }
      await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await expect.poll(() => paper.evaluate(el => Math.min(el.scrollLeft, el.scrollTop))).toBeGreaterThan(0);
      await session.detach();
    }
    await board.click({ position: { x: 40, y: 50 } });
    await expect(board.getByRole("img")).toHaveCount(1);
    await button("Draw").click();
    await expect(board).toHaveCSS("touch-action", "none");
    await button("New page").click();
    await page.context().setOffline(true);
    await page.evaluate(() => {
      for (let i = 0; i < 300; i++)
        (window as unknown as { addBoardMark: (d: unknown) => void }).addBoardMark({
          kind: "box",
          x: (i % 15) * 19,
          y: Math.floor(i / 15) * 19,
          width: 12,
          height: 12,
        });
    });
    await expect(board.getByRole("img")).toHaveCount(300);
    await button("Draw").click();
    await board.scrollIntoViewIfNeeded();
    const origin = await board.boundingBox();
    assert(origin);
    const start = await page.evaluate(() => performance.now());
    await page.mouse.move(origin.x + 40, origin.y + 80);
    await page.mouse.down();
    await page.mouse.move(origin.x + 60, origin.y + 90);
    await page.mouse.up();
    await expect(board.getByRole("img")).toHaveCount(301);
    const ms = await page.evaluate((start) => Math.round(performance.now() - start), start);
    assert.deepEqual(errors, []);
    console.log(width, "px, 300 marks, Playwright draw and verify", ms, "ms, cost $0");
    await page.close();
  }
} finally {
  await browser.close();
}
