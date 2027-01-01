// Browser steps of the howto area. scripts/tempo-walk.ts runs them at 1280 and 390, signed in as a tester.
// Run only this area: TEMPO_WALK_AREAS=howto bun scripts/tempo-walk.ts
import { openPersonMenu } from "./part-looks";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect } from "@playwright/test";
import { parseGuide, spokenGuide } from "../../apps/web/components/help/text";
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

/** After the first visit of a screen the new look keeps the link in the menu behind the person. */
async function showHowLink(page: AreaWalk["page"]) {
  const link = page.getByRole("button", { name: "How this works", exact: true });
  await page.locator(".tf .content > fieldset[aria-busy=false]").waitFor();
  if (!await link.isVisible()) await openPersonMenu(page);
}

async function openHelp(page: AreaWalk["page"]) {
  await showHowLink(page);
  await page.getByRole("button", { name: "How this works", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.waitFor();
  await expect(dialog.locator(":focus")).toHaveCount(1);
  assert(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth));
}

async function closeHelp(page: AreaWalk["page"]) {
  await page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

export const steps: AreaStep[] = [
  {
    name: "day and night guide pictures",
    async run({ page, rows, user, flow, width }) {
      const folder = process.env.TEMPO_HELP_PICTURES;
      const [old] = await rows`select theme from user_preferences where user_id=${user.id} and deleted_at is null`;
      if (!old) await rows`insert into user_preferences(user_id) values(${user.id})`;
      try {
        for (const theme of ["light", "dark"]) {
          await rows`update user_preferences set theme=${theme} where user_id=${user.id}`;
          await flow("today");
          await expect(page.locator(".tf")).toHaveAttribute("data-zen-theme", theme);
          await openHelp(page);
          await fits(page);
          if (folder) await page.screenshot({path: folder + "/" + width + "-" + theme + ".png", animations: "disabled"});
          await closeHelp(page);
        }
      } finally {
        await rows`update user_preferences set theme=${old?.theme ?? "system"} where user_id=${user.id}`;
      }
    },
  },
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
        await expect(named(page, "How this works")).toBeFocused();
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
      await expect(page.locator('[data-guide=start-here] [data-component=ReadAloudButton]')).toBeVisible();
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
      await page.evaluate(() => {
        const synth = window.speechSynthesis;
        const speak = synth.speak.bind(synth);
        synth.speak = utterance => {
          document.documentElement.dataset.guideSpeech = utterance.text;
          speak(utterance);
        };
      });
      await speak.click();
      await expect(page.locator("html")).toHaveAttribute("data-guide-speech", spokenGuide("today"));
      await speak.click();
      await fits(page);
      await closeHelp(page);
    },
  },
  {
    name: "named buttons are on each screen",
    async run({ page, flow }) {
      // Controls that appear after a press are checked in sequence below.
      const labels = [
        ["How are you feeling?", "Add task"],
        ["Sort it for me", "Accept", "Reject"],
        ["Send"],
        ["New page", "Start blank", "Preview", "Save page"],
        ["3 days", "Day", "Today"],
        ["New habit", "Habit", "Amount", "Unit", "Glasses", "Add habit", "+ 1", "Week", "Progress", "Today"],
      ];
      for (const [index, screen] of screens.entries()) {
        await flow(screen.path);
        const parsed = parseGuide(guide(screen.file));
        const quoted = parsed.parts[1].steps.flatMap(step => [...step.matchAll(/"([^"]+)"/g)].map(m => m[1]));
        assert.deepEqual(quoted, labels[index]);
        if (screen.path === "habits") {
          const alternatives = parsed.parts[3].items.flatMap(item => [...item.matchAll(/"([^"]+)"/g)].map(m => m[1]));
          assert.deepEqual(alternatives, ["+ New", "Did it", "Undo"]);
        }
        const first = named(page, quoted[0]);
        await expect(screen.path === "habits" ? first.or(named(page, "+ New")) : first).toBeVisible();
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
      await expect(named(page, "Feeling good")).toBeVisible();
      const plan = page.getByRole("button", { name: "Plan my day with me", exact: true });
      if (await plan.count()) {
        await plan.click();
        await page.getByRole("button", { name: "Make a plan", exact: true }).click();
        await expect(page.getByRole("button", { name: /^(Make a plan|Accept)$/ }).first()).toBeVisible();
        const accept = page.getByRole("button", { name: "Accept", exact: true });
        if (await accept.count()) await accept.first().click();
      }
      const add = page.getByRole("button", { name: "Add task", exact: true });
      await page.getByLabel("Quick add").fill("Walk howto task " + width);
      await add.click();
      await expect(page.getByLabel("Quick add")).toHaveValue("");

      await fits(page);
    },
  },
  {
    name: "press the steps on brain-dump",
    async run({ page, flow, width }) {
      await flow("brain-dump");
      const clearBox = page.getByRole("button", { name: "Clear the box", exact: true });
      if (await clearBox.count()) await clearBox.click();
      const dump = page.getByLabel("What’s on your mind?");
      await dump.fill("Buy oat milk\nCall the dentist");
      await page.getByRole("button", { name: "Review tasks", exact: true }).click();
      const drop = page.getByRole("button", { name: "Drop", exact: true });
      await drop.first().waitFor();
      await drop.first().click();
      const keep = page.getByRole("button", { name: /^Add to plan \(\d+\)$/ });
      await expect(keep.first()).toBeVisible();
      await page.getByRole("button", { name: "Add to plan (1)", exact: true }).click();
      await expect(page).toHaveURL(/\/tasks$/);
      await flow("brain-dump");
      await dump.fill("Buy fresh pears\nCall the library");

      const sort = page.getByRole("button", { name: "Sort it for me", exact: true });
      await expect(sort).toBeEnabled();
      await sort.click();
      const acceptCard = page.getByRole("button", { name: "Accept", exact: true });
      await acceptCard.first().waitFor();
      const paper = page.locator("#flow-content");
      await showHowLink(page);
      const link = named(page, "How this works");
      const card = page.locator('[data-component=ProposalCard]').first();
      await expect(card).toBeVisible();
      const position = await paper.evaluate(el => {
        el.scrollTop = 64;
        return el.scrollTop;
      });
      if (width === 390) assert(position > 0);
      await link.evaluate(el => (el as HTMLElement).focus({preventScroll: true}));
      await page.keyboard.press("Enter");
      await page.getByRole("dialog").waitFor();
      await closeHelp(page);
      await expect(link).toBeFocused();
      await expect(card).toBeVisible();
      await expect(dump).toHaveValue("Buy fresh pears\nCall the library");
      assert.equal(await paper.evaluate(el => el.scrollTop), position);
      await acceptCard.first().click();
      const rejectCard = page.getByRole("button", { name: "Reject", exact: true });
      await rejectCard.first().click();
      await expect(page.locator('[data-status="accepted"]').first()).toBeVisible();
      await expect(page.locator('[data-status="rejected"]').first()).toBeVisible();
      await fits(page);
    },
  },
  {
    name: "press the steps on coach",
    async run({ page, flow }) {
      await flow("coach");
      const composer = page.locator("[data-component=Composer] textarea");
      await composer.fill("What can I do in ten minutes?");
      await page.getByRole("button", { name: "Send", exact: true }).click();
      await page.locator('.tp-msg[data-role="assistant"] .tp-msg__text').last().waitFor();
      await page.locator('[data-component="ReadAloudButton"]').first().waitFor();
      const accept = page.getByRole("button", { name: "Accept", exact: true });
      const reject = page.getByRole("button", { name: "Reject", exact: true });
      if (await accept.count()) await expect(accept.first()).toBeVisible();
      if (await reject.count()) await expect(reject.first()).toBeVisible();

      await fits(page);
    },
  },
  {
    name: "press the steps on notes",
    async run({ page, flow, width }) {
      await flow("notes");
      await page.getByRole("button", { name: "New page", exact: true }).click();
      await page.locator("input[name=title]").fill("Walk howto page " + width);
      await page.getByRole("button", { name: "Start blank", exact: true }).click();
      await page.getByRole("button", { name: "Preview", exact: true }).click();
      await page.getByRole("button", { name: "Save page", exact: true }).click();

      await fits(page);
    },
  },
  {
    name: "press the steps on calendar",
    async run({ page, flow }) {
      await flow("calendar");
      await named(page, "3 days").click();
      await page.getByRole("button", { name: "Day", exact: true }).click();
      await page.locator(".cal-tools").getByRole("button", { name: "Today", exact: true }).click();
      await expect(named(page, "Day")).toHaveAttribute("aria-pressed", "true");
      await page.getByRole("button", { name: "New", exact: true }).click();
      await expect(page.getByRole("button", { name: "Block", exact: true })).toBeVisible();
      await named(page, "Event").first().click();
      await page.keyboard.press("Escape");
      await page.locator(".cal-tools").getByRole("button", { name: "Today", exact: true }).click();

      await fits(page);
    },
  },
  {
    name: "press the steps on habits",
    async run({ page, flow, width }) {
      await flow("habits");
      const fresh = page.getByRole("button", { name: "New habit", exact: true });
      const more = page.getByRole("button", { name: "+ New", exact: true });
      await fresh.or(more).click();
      const water = "Drink water " + width;
      const sheet = page.getByRole("dialog");
      await sheet.getByLabel("Habit", { exact: true }).fill(water);
      await sheet.getByLabel("Amount", { exact: true }).fill("4");
      await sheet.locator('[data-name="unit"]').click();
      await page.getByRole("option", { name: "Glasses", exact: true }).click();
      await named(page, "Add habit").click();
      const add = named(page, water + " + 1");
      const row = page.locator(".habit-row").filter({ hasText: water });
      await add.click();
      await expect(row).toContainText("1 of 4 glasses");
      await add.click();
      await expect(row).toContainText("2 of 4 glasses");
      await page.reload();
      await expect(row).toContainText("2 of 4 glasses");

      await fresh.or(more).click();
      await page.getByRole("dialog").locator("input[name=name]").fill("Walk howto habit " + width);
      await page.getByRole("button", { name: "Add habit", exact: true }).click();
      await page.getByRole("button", { name: "Walk howto habit " + width + " Did it", exact: true }).click();
      await expect(named(page, "Walk howto habit " + width + " Undo")).toBeVisible();
      await page.getByRole("tab", { name: "Week", exact: true }).click();
      await page.getByRole("tab", { name: "Progress", exact: true }).click();
      await page.getByRole("tab", { name: "Today", exact: true }).click();
      await fits(page);
    },
  },
];
