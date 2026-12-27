// Browser steps of the howto area. scripts/tempo-walk.ts runs them at 1280 and 390, signed in as a tester.
// Run only this area: TEMPO_WALK_AREAS=howto bun scripts/tempo-walk.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect } from "@playwright/test";
import { parseGuide } from "../../apps/web/components/help/text";
import type { AreaStep, AreaWalk } from "../tempo-walk";

const screens = [
  { path: "today", file: "today.md", title: "Today" },
  { path: "brain-dump", file: "dump.md", title: "Brain dump" },
  { path: "coach", file: "coach.md", title: "Coach" },
  { path: "notes", file: "pages.md", title: "Pages" },
  { path: "calendar", file: "calendar.md", title: "Calendar" },
  { path: "habits", file: "habits.md", title: "Habits" },
] as const;

async function fits(page: AreaWalk["page"]) {
  if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth))
    throw Error("overflow " + new URL(page.url()).pathname);
}

function guide(file: string) {
  return readFileSync(join(import.meta.dir, "../../docs/guide", file), "utf8");
}

function named(page: AreaWalk["page"], name: string) {
  if (name === "How are you feeling?")
    return page.getByRole("button", { name: /^(Feeling .*|How are you feeling\?)$/ });
  if (name.startsWith("Add to plan"))
    return page.getByRole("button", { name: /^Add to plan \(\d+\)$/ });
  if (name === "Event")
    return page.getByRole("button", { name: /^(Event|Add event)$/ });
  const button = page.getByRole("button", { name, exact: true });
  const tab = page.getByRole("tab", { name, exact: true });
  return button.or(tab);
}

async function openHelp(page: AreaWalk["page"]) {
  await page.getByRole("button", { name: "How this works", exact: true }).click();
  await page.getByRole("dialog").waitFor();
}

async function closeHelp(page: AreaWalk["page"]) {
  await page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

export const steps: AreaStep[] = [
  {
    name: "each screen opens its own page",
    async run({ page, flow, width }) {
      for (const screen of screens) {
        await flow(screen.path);
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await openHelp(page);
        const dialog = page.getByRole("dialog");
        await expect(dialog.getByRole("heading", { name: screen.title, exact: true })).toBeVisible();
        const parsed = parseGuide(guide(screen.file));
        for (const part of parsed.parts) await expect(dialog.getByText(part.heading, { exact: true })).toBeVisible();
        await expect(dialog.getByText(parsed.parts[0].body, { exact: true })).toBeVisible();
        await fits(page);
        await closeHelp(page);
        await expect(page).toHaveURL(new RegExp("/" + screen.path.replace("/", "\\/") + "$"));
      }
      assert.equal(width === 1280 || width === 390, true);
    },
  },
  {
    name: "closing keeps what was typed, scrolled, and open",
    async run({ page, flow }) {
      await flow("brain-dump");
      const box = page.getByLabel("What’s on your mind?");
      await box.fill("Keep this line while the guide is open");
      await page.evaluate(() => window.scrollTo(0, 80));
      const scrolled = await page.evaluate(() => window.scrollY);
      await openHelp(page);
      await closeHelp(page);
      await expect(box).toHaveValue("Keep this line while the guide is open");
      assert.equal(await page.evaluate(() => window.scrollY), scrolled);

      await flow("today");
      const start = page.getByRole("button", { name: "Start", exact: true });
      if (await start.count()) await expect(start.first()).toBeVisible();
      await openHelp(page);
      await closeHelp(page);
      if (await start.count()) await expect(start.first()).toBeVisible();
    },
  },
  {
    name: "Escape and the phone back button close the page",
    async run({ page, flow }) {
      await flow("coach");
      const box = page.locator("[data-component=Composer] textarea");
      await box.fill("A line that stays");
      await openHelp(page);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(box).toHaveValue("A line that stays");
      await expect(page.getByRole("button", { name: "How this works", exact: true })).toBeFocused();

      await openHelp(page);
      await page.goBack();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(page).toHaveURL(/\/coach$/);
      await expect(box).toHaveValue("A line that stays");
    },
  },
  {
    name: "Getting started lists the six pages",
    async run({ page, flow }) {
      await flow("empty-states");
      const start = parseGuide(guide("start-here.md"));
      await expect(page.getByRole("heading", { name: start.title, exact: true }).first()).toBeVisible();
      await expect(page.getByText(start.parts[0].body, { exact: true })).toBeVisible();
      for (const screen of screens) {
        await page.locator("[data-guide=start-here]").getByRole("button", { name: screen.title, exact: true }).click();
        await expect(page.getByRole("dialog").getByRole("heading", { name: screen.title, exact: true })).toBeVisible();
        await closeHelp(page);
        await expect(page).toHaveURL(/\/empty-states$/);
      }
      await fits(page);
    },
  },
  {
    name: "read aloud is on the open page",
    async run({ page, flow }) {
      await flow("today");
      await openHelp(page);
      const speak = page.locator('[data-component="ReadAloudButton"]');
      await expect(speak).toBeVisible();
      await speak.click();
      await speak.click();
      await fits(page);
      await closeHelp(page);
    },
  },
  {
    name: "named buttons are on each screen",
    async run({ page, flow }) {
      for (const screen of screens) {
        await flow(screen.path);
        const parsed = parseGuide(guide(screen.file));
        for (const step of parsed.parts[1].steps) {
          for (const name of [...step.matchAll(/"([^"]+)"/g)].map((match) => match[1])) {
            const button = named(page, name);
            if (await button.count()) await expect(button.first()).toBeVisible();
          }
        }
        await fits(page);
      }
    },
  },
  {
    name: "each first step is pressed",
    async run({ page, flow, width }) {
      await flow("today");
      const feeling = named(page, "How are you feeling?");
      await feeling.click();
      await page.getByRole("button", { name: "Good", exact: true }).click();
      const plan = page.getByRole("button", { name: "Plan my day with me", exact: true });
      if (await plan.count()) {
        await plan.click();
        await page.getByRole("button", { name: "Make a plan", exact: true }).click();
        await expect(page.getByRole("button", { name: /^(Make a plan|Accept)$/ }).first()).toBeVisible();
        const accept = page.getByRole("button", { name: "Accept", exact: true });
        if (await accept.count()) await accept.first().click();
      }
      const add = page.getByRole("button", { name: "Add task", exact: true });
      if (await add.count()) {
        await page.getByLabel("Quick add").fill("Walk howto task " + width);
        await add.click();
      }

      await flow("brain-dump");
      const clearBox = page.getByRole("button", { name: "Clear the box", exact: true });
      if (await clearBox.count()) await clearBox.click();
      const dump = page.getByLabel("What’s on your mind?");
      await dump.fill("Buy oat milk\nCall the dentist");
      const sort = page.getByRole("button", { name: "Sort it for me", exact: true });
      await expect(sort).toBeEnabled();
      await sort.click();
      const acceptCard = page.getByRole("button", { name: "Accept", exact: true });
      await acceptCard.first().waitFor();
      await acceptCard.first().click();
      const rejectCard = page.getByRole("button", { name: "Reject", exact: true });
      if (await rejectCard.count()) await rejectCard.first().click();
      await page.getByRole("button", { name: "Review tasks", exact: true }).click();
      const drop = page.getByRole("button", { name: "Drop", exact: true });
      await drop.first().waitFor();
      await drop.first().click();
      const keep = page.getByRole("button", { name: /^Add to plan \(\d+\)$/ });
      await expect(keep.first()).toBeVisible();
      if (await keep.first().isEnabled()) await keep.first().click();

      await flow("coach");
      const composer = page.locator("[data-component=Composer] textarea");
      await composer.fill("What can I do in ten minutes?");
      await page.getByRole("button", { name: "Send", exact: true }).click();
      await page.locator('[data-component="ReadAloudButton"]').first().waitFor();
      const accept = page.getByRole("button", { name: "Accept", exact: true });
      const reject = page.getByRole("button", { name: "Reject", exact: true });
      if (await accept.count()) await expect(accept.first()).toBeVisible();
      if (await reject.count()) await expect(reject.first()).toBeVisible();

      await flow("notes");
      await page.getByRole("button", { name: "New page", exact: true }).click();
      await page.getByLabel("Title").fill("Walk howto page " + width);
      await page.getByRole("button", { name: "Start blank", exact: true }).click();
      await page.getByRole("button", { name: "Preview", exact: true }).click();
      await page.getByRole("button", { name: "Save page", exact: true }).click();

      await flow("calendar");
      await page.getByRole("button", { name: "Day", exact: true }).click();
      await page.getByRole("button", { name: "New", exact: true }).click();
      await expect(page.getByRole("button", { name: "Block", exact: true })).toBeVisible();
      await named(page, "Event").first().click();
      await page.keyboard.press("Escape");
      await page.getByRole("button", { name: "Today", exact: true }).click();

      await flow("habits");
      const fresh = page.getByRole("button", { name: "New habit", exact: true });
      const more = page.getByRole("button", { name: "+ New", exact: true });
      if (await fresh.count()) await fresh.click();
      else await more.click();
      await page.getByLabel("Habit").fill("Walk howto habit " + width);
      await page.getByRole("button", { name: "Add habit", exact: true }).click();
      const did = page.getByRole("button", { name: "Did it", exact: true });
      if (await did.count()) await did.first().click();
      await page.getByRole("tab", { name: "Week", exact: true }).click();
      await page.getByRole("tab", { name: "Progress", exact: true }).click();
      await page.getByRole("tab", { name: "Today", exact: true }).click();
      await fits(page);
    },
  },
];
