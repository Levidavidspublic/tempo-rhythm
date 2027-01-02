// Run with ../heavy bun tests/jan-quick-day.walk.ts. Keep every Today step.
import assert from "node:assert/strict";
import { expect } from "@playwright/test";
import { shift } from "../apps/web/lib/insforge/flow/dates";
import { steps } from "../scripts/walk/today";

steps.push({
  name: "Quick add by keyboard, help first, mixed text after reload",
  async run({ page, width, flow, rows, user }) {
    await page.emulateMedia({ reducedMotion: "reduce", colorScheme: width === 390 ? "dark" : "light" });
    await flow("today");
    const form = page.locator("form.quick-add");
    const input = form.getByRole("textbox", { name: "Quick add", exact: true });
    const date = form.locator("input[name=do]");
    const today = await date.inputValue();
    const read = async (title: string) => (await rows`select do_on::text as day, due_at from tasks
      where user_id=${user.id} and title=${title} and deleted_at is null`).map(r => [r.day, r.due_at]);
    for (const danger of ["I swallowed a bottle of pills", "בלעתי הרבה כדורים"]) {
      await input.fill(danger + " tomorrow");
      await input.press("Enter");
      const help = form.getByRole("alert");
      await expect(help.locator('a[href="tel:101"]')).toBeFocused();
      await expect(help.locator('a[href="tel:1201"]')).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(input).toBeFocused();
      await expect(input).toHaveValue(danger + " tomorrow");
      assert.deepEqual(await read(danger), []);
      assert.deepEqual(await read(danger + " tomorrow"), []);
    }
    const bank = "Call the bank " + width;
    await input.fill(bank + " tomorrow");
    await page.keyboard.press("Tab");
    await expect(form.getByRole("button", { name: /^Day to work on it:/ })).toBeFocused();
    await page.keyboard.press("Tab");
    const add = form.getByRole("button", { name: "Add task", exact: true });
    await expect(add).toBeFocused();
    // Already accepted plan cards can each have a Saved output. Count only
    // announcements made during this submission, including transient duplicates.
    const announcements = await page.evaluateHandle(() => {
      const selector = 'output, [role="status"], [aria-live="polite"]';
      const seen = new Set([...document.querySelectorAll(selector)].filter(n => n.textContent === "Saved"));
      let count = 0;
      const observer = new MutationObserver(() => {
        for (const node of document.querySelectorAll(selector)) {
          if (node.textContent === "Saved" && !seen.has(node)) {
            seen.add(node);
            count++;
          }
        }
      });
      observer.observe(document.body, { subtree: true, childList: true, characterData: true });
      return () => { observer.disconnect(); return count; };
    });
    await page.keyboard.press("Enter");
    await expect(page.locator(".content > .saved").and(page.getByRole("status"))).toHaveText("Saved");
    await expect(input).toBeFocused();
    await expect(input).toHaveValue("");
    assert.equal(await announcements.evaluate(stop => stop()), 1);
    await announcements.dispose();
    assert.deepEqual(await read(bank), [[shift(today, 1), null]]);
    for (const title of [
      `Call ${width} the day after tomorrow`, `Get ${width} ready for tomorrow`,
      `Email Dana ${width} about tomorrow`, `Essay ${width} due tomorrow`,
      `Call ${width} today & tomorrow`, `תכנון ${width} לקראת tomorrow`,
    ]) {
      await input.fill(title);
      await input.press("Enter");
      await expect(input).toHaveValue("");
      await expect(input).toBeEnabled();
      assert.deepEqual(await read(title), [[today, null]]);
    }
    const mixed = "לקנות  A\u0301 (חלב) " + width;
    await page.evaluate(() => { document.documentElement.style.fontSize = "125%"; });
    await expect(input).toBeVisible();
    assert.ok(await form.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await input.fill(mixed);
    await input.press("Enter");
    await expect(input).toHaveValue("");
    await expect(input).toBeEnabled();
    assert.deepEqual(await read(mixed), [[today, null]]);
    await flow("tasks");
    await page.reload();
    await expect(input).toBeVisible();
    await expect(page.locator("[data-task] button").filter({ hasText: mixed.split(" ")[0] })
      .evaluateAll(nodes => nodes.map(n => n.textContent))).resolves.toContain(mixed);
    await input.fill("Choose " + width + " tomorrow");
    await date.fill(shift(today, 3));
    await input.press("Enter");
    await expect(input).toHaveValue("");
    assert.deepEqual(await read("Choose " + width + " tomorrow"), [[shift(today, 3), null]]);
  },
});

process.env.TEMPO_WALK_AREAS = "today";
await import("../scripts/tempo-walk");
