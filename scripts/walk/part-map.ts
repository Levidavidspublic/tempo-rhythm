import { expect } from "@playwright/test";
import type { AreaStep } from "../tempo-walk";

// NEXT_PUBLIC_TEMPO_PART_MAP=1 TEMPO_WALK_AREAS=part-map bun scripts/tempo-walk.ts
export const steps: AreaStep[] = [
  {
    name: "capture, sort, map, save and return",
    async run({ page, navigate, button, rows, user, other, width }) {
      const kit = page.locator(".mm-kit");
      const click = async (name: string) =>
        kit.getByRole("button", { name, exact: true }).first().click();
      const saved = async () => expect(kit.locator("output").first()).toHaveText("Saved");
      const picture = async (label: string) => {
        await expect
          .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
          .toBe(true);
        if (process.env.TEMPO_WALK_PICTURES) {
          const viewport = page.viewportSize();
          if (viewport) await page.setViewportSize({ ...viewport, height: 1660 });
          await kit.scrollIntoViewIfNeeded();
          await kit.screenshot({ path: process.env.TEMPO_WALK_PICTURES + "/map-" + label + ".png" });
          if (viewport) await page.setViewportSize(viewport);
        }
      };
      await navigate("dump");
      const raw = "Idea for a garden\nCall Jo\nWorried about rain\nMeeting at 11:00";
      await page.getByLabel("What’s on your mind?").fill(raw);
      await button("Mind map and tools").click();
      await click("Sort it for me");
      await expect(kit.locator("article")).toHaveCount(3);
      await picture(width + "-sort");
      await click("Yes, add to map");
      await click("Later");
      await click("Change");
      await kit.getByLabel("Your words").fill("Worried about frost");
      await click("Keep change");
      await click("Throw away");
      await saved();
      await click("Undo");
      await expect(kit.getByText("Worried about frost")).toBeVisible();
      await click("Mind map");
      const bubble = kit.locator("[data-bubble]");
      await bubble.first().click();
      await kit.getByLabel(/New branch under/).fill("פרחים");
      await click("Add branch");
      await expect(bubble).toHaveCount(2);
      await click("Suggest branches");
      await kit
        .getByText("First step", { exact: true })
        .locator("..")
        .getByRole("button", { name: "Add branch" })
        .click();
      await expect(bubble).toHaveCount(3);
      await click("Fold branch");
      await expect(bubble).toHaveCount(1);
      await click("Unfold branch");
      await expect(bubble).toHaveCount(3);
      await bubble.first().press("ArrowDown");
      await expect(bubble.first()).toHaveCSS("top", "40px");
      await bubble.first().press("+");
      await expect(kit.getByRole("button", { name: "Reset zoom" })).toHaveText("120%");
      await click("Reset zoom");
      await click("Zoom in");
      await click("Reset zoom");
      await kit.getByText("Turn into a task, page or goal").click();
      await click("Create task");
      await expect(kit.getByText("Open task")).toBeVisible();
      await click("List view");
      await expect(kit.getByText("פרחים")).toBeVisible();
      await click("Show map");
      await kit.getByText("Save a copy").click();
      for (const name of ["Picture (SVG)", "Text (all branches)"]) {
        const file = page.waitForEvent("download");
        await click(name);
        expect(await (await file).failure()).toBeNull();
      }
      await page.reload();
      await button("Mind map and tools").click();
      await click("Mind map");
      await expect(bubble).toHaveCount(3);
      await expect
        .poll(() =>
          kit
            .locator(".mm-canvas")
            .evaluate((el) =>
              Array.from(el.querySelectorAll("[data-bubble]")).every(
                (n) => n.getBoundingClientRect().right <= el.getBoundingClientRect().right + 1,
              ),
            ),
        )
        .toBe(true);
      await picture(String(width));
      await bubble.first().click();
      await kit.getByText("Change words, group or colour").click();
      await kit.getByRole("combobox", { name: "Colour", exact: true }).selectOption("Moss");
      await click("Save changes");
      await expect(bubble.first()).toHaveAttribute("data-colour", "Moss");
      await bubble.first().scrollIntoViewIfNeeded();
      const rect = await bubble.first().boundingBox();
      if (!rect) throw Error("missing bubble");
      await page.mouse.move(rect.x + 60, rect.y + 42);
      await page.mouse.down();
      await page.mouse.move(rect.x + 60, rect.y + 72, { steps: 8 });
      await page.mouse.up();
      await expect(bubble.first()).toHaveCSS("top", "70px");
      await click("Undo");
      await expect(bubble.first()).toHaveCSS("top", "40px");
      await click("Start another group");
      if (width === 1280) {
        for (const size of [768, 1440]) {
          await page.setViewportSize({ width: size, height: 990 });
          if (size === 768) await kit.evaluate((el) => (el.dir = "rtl"));
          await picture(String(size));
          await kit.evaluate((el) => (el.dir = "ltr"));
        }
        await page.setViewportSize({ width, height: 900 });
      }
      await click("Tools");
      await kit.getByText("I can’t start").click();
      await expect(kit.getByRole("button", { name: "Coach", exact: true })).toBeVisible();
      await click("Brain dump");
      await kit.getByText(/Original words/).click();
      await expect(kit.locator("details p").first()).toHaveText(raw);
      await kit.getByLabel("What’s on your mind?").fill("I want to kill myself");
      await expect(kit.getByRole("alert")).toBeVisible();
      await expect(kit.getByRole("button", { name: "Sort it for me" })).toHaveCount(0);
      const [item] =
        await rows`select m.originals->>0 as raw,t.user_id::text as owner from public.mind_maps m
      join public.tasks t on t.id=(m.board->'nodes'->0->'link'->>'id')::uuid where m.user_id=${user.id}`;
      expect(item.raw).toBe(raw);
      expect(item.owner).toBe(user.id);
      expect(item.owner).not.toBe(other.id);
    },
  },
];

steps.push({
  name: "recover edits, stop speech and keep keyboard focus",
  needs: ["capture, sort, map, save and return"],
  async run({ page, navigate, button }) {
    const kit = page.locator(".mm-kit");
    const action = (name: string) => kit.getByRole("button", { name, exact: true }).first();
    const enter = async () => {
      await button("Mind map and tools").click();
      await expect(kit.locator("fieldset").first()).toBeEnabled();
      await kit.locator("textarea").first().waitFor({ state: "attached" });
    };
    const failures: string[] = [];
    const check = (ok: boolean, name: string) => {
      if (!ok) failures.push(name);
    };
    await kit.getByLabel("What’s on your mind?").fill("");
    await page.addInitScript(() => {
      Object.defineProperty(window, "SpeechRecognition", {
        value: class {
          start() {
            document.body.dataset.listening = "yes";
          }
          abort() {
            document.body.dataset.listening = "no";
          }
        },
      });
    });
    await page.reload();
    await enter();
    await action("Mind map").click();
    await action("Speak").click();
    await expect(page.locator("body")).toHaveAttribute("data-listening", "yes");
    await navigate("today");
    check((await page.locator("body").getAttribute("data-listening")) === "no", "mic left on");
    await navigate("dump");
    await enter();
    await action("Mind map").click();
    const bubble = kit.locator("[data-bubble]").first();
    await bubble.focus();
    await page.keyboard.press("ArrowDown");
    await expect(bubble).toHaveCSS("top", "60px");
    check(await bubble.evaluate((el) => el === document.activeElement), "first arrow focus");
    await page.keyboard.press("ArrowDown");
    await expect(kit.locator("output").first()).toHaveText("Saved");
    check((await bubble.evaluate((el) => el.style.top)) === "80px", "second arrow move");
    check(await bubble.evaluate((el) => el === document.activeElement), "second arrow focus");
    const thought = kit.locator("textarea").first();
    await thought.fill("Water plants");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await expect(thought).toHaveValue("");
    check(await thought.evaluate((el) => el === document.activeElement), "add focus");

    for (const path of ["menu", "reload", "shelf"]) {
      for (const field of ["New thought", "Bubble words", "Your words"]) {
        const card = field === "Your words";
        await action(card ? "Brain dump" : "Mind map").click();
        if (card) await action("Change").click();
        if (field === "Bubble words") {
          await bubble.click();
          await kit.getByText("Change words, group or colour").click();
        }
        const box = field === "New thought" ? thought : kit.getByLabel(field);
        const words = field + " via " + path;
        await box.fill(words);
        if (path === "reload") await page.reload();
        else {
          if (path === "menu") await navigate("today");
          else {
            if (!(await action("Tools").isVisible())) {
              failures.push(field + " Tools unavailable");
              await action("Cancel").click();
              continue;
            }
            await action("Tools").click();
            await kit.getByText("Too much in my head").click();
            await action("Journal").click();
            await page.locator('.tf[data-screen="journal"]').waitFor();
          }
          await navigate("dump");
        }
        await enter();
        check((await box.isVisible()) && (await box.inputValue()) === words, words);
        if (await action("Cancel").isVisible()) await action("Cancel").click();
        if (field === "New thought") await thought.fill("");
        if (await action("Start another group").isVisible()) await action("Start another group").click();
      }
    }
    await action("Brain dump").click();
    const dump = kit.getByLabel("What’s on your mind?");
    await dump.fill("How did Cleopatra die?");
    await expect(kit.getByRole("alert")).toHaveCount(1);
    await action("Close").click();
    await action("Sort it for me").click();
    await expect(kit.locator("output").first()).not.toHaveText("Saving…");
    check((await dump.inputValue()) === "How did Cleopatra die?", "sort after one close");
    if (failures.length) console.error("Map regressions", failures);
    expect(failures).toEqual([]);
  },
});
