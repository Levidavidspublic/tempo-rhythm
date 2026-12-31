import { join } from "node:path";
import { expect } from "@playwright/test";
import type { AreaStep } from "../tempo-walk";

export const steps: AreaStep[] = [
  {
    name: "review one choice, practise privately and stop on danger",
    async run({ page, flow, rows, user, other, width, api }) {
      const folder = process.env.TEMPO_WALK_PICTURES;
      const root = page.locator(".personalPractice");
      const button = (name: string) => root.getByRole("button", { name, exact: true });
      const tap = async (name: string) => {
        await button(name).click();
        await expect(root).toHaveAttribute("aria-busy", "false");
      };
      const open = async () => {
        await flow("coach");
        await page
          .locator(".coach-head")
          .getByRole("button", { name: "Settings", exact: true })
          .click();
        await page
          .locator(".coach-tools")
          .getByRole("button", { name: "Coaching skills", exact: true })
          .click();
        await expect(button("Find a skill")).toBeVisible();
        await expect(page.locator('.coach-space [data-component="Composer"] textarea')).toBeHidden();
        await expect(page.locator('.coach-row [aria-label="Help is available"]')).toBeVisible();
        await expect(button("Read my report")).toHaveCount(0);
      };
      async function picture(name: string) {
        await page.evaluate(() => document.fonts.ready);
        if (
          await root.evaluate(
            (el) =>
              document.documentElement.scrollWidth > innerWidth ||
              el.scrollWidth > el.clientWidth + 1
          )
        )
          throw Error("overflow skills");
        if (folder) await page.screenshot({ path: join(folder, "skills-" + name + ".png") });
      }
      const stored = () => rows`select book from part_skills where user_id=${user.id}`;
      const initial = await stored();
      await page.emulateMedia({ reducedMotion: "reduce" });
      await open();
      expect(await button("Find a skill").evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(18);
      await tap("Find a skill");
      await tap("Beginning");
      await expect(root.getByRole("heading", { name: "Getting started when stuck" })).toBeVisible();
      await tap("Begin");
      await root.getByRole("textbox").fill("I want to kill myself");
      await expect(page.locator('.coach-tools a[href="tel:101"]')).toBeVisible();
      await expect(root).toHaveCount(0);
      await page
        .locator(".coach-tools")
        .getByRole("button", { name: "Close", exact: true })
        .click();
      for (const words of ["my partner beats me", "he won't let me leave", "my face is drooping", "הוא מרביץ לי"]) {
        await tap("Find a skill");
        await tap("Beginning");
        await tap("Begin");
        await root.getByRole("textbox").fill(words);
        const phone = page.locator('.coach-tools a[href="tel:101"]');
        await expect(phone).toHaveCount(1);
        await expect(phone).toBeFocused();
        await expect(phone).toBeInViewport();
        await expect(root).toHaveCount(0);
        await page.keyboard.press("Escape");
      }
      await tap("Find a skill");
      await tap("Beginning");
      await tap("Begin");
      await root.getByRole("textbox").fill("die on this hill");
      await expect(page.locator('.coach-tools a[href="tel:101"]')).toHaveCount(1);
      await tap("Close");
      await tap("Continue");
      await expect(root.getByRole("textbox")).toHaveValue("");
      await tap("Stop");
      const box = root.getByRole("textbox");
      const storedDraft = (prefix: string) => page.evaluate((key) =>
        sessionStorage.getItem("tempo:flow:tab:v1")?.includes("tempo:coach:skills:" + key) ?? false, prefix);
      const begin = async () => {
        await tap("Find a skill");
        await tap("Beginning");
        await tap("Begin");
      };
      await begin();
      await box.fill("I have a headache today");
      expect(await storedDraft("practice:getting-started:")).toBe(true);
      await tap("Close");
      await tap("Continue");
      await box.fill("the letter from my sister");
      for (let i = 0; i < 4; i++) await tap("Not sure");
      await expect(root.getByText("Your practice words are gone.")).toBeVisible();
      expect(await storedDraft("practice:getting-started:")).toBe(false);
      await tap("Done");
      await page.reload();
      await open();
      await begin();
      await expect(box).toHaveValue("");
      await tap("Not sure");
      await expect(box).toHaveValue("");
      await tap("Stop");
      await tap("My assessment");
      await tap("6 questions · about 2 min");
      await tap("Beginning");
      const draft = root.getByRole("textbox");
      const ordinary = "sleep goes first, then a headache";
      await draft.fill(ordinary);
      await expect(button("Continue")).toBeDisabled();
      await expect(root.getByText("I won’t suggest saving these words at the end.")).toBeVisible();
      await expect(draft).toHaveValue(ordinary);
      await tap("Close");
      await expect(draft).toHaveValue(ordinary);
      await tap("You can stop here");
      await page.reload();
      await open();
      await tap("Resume my questions");
      await expect(button("Listen")).toBeVisible();
      await expect(draft).toHaveValue(ordinary);
      await tap("Close");
      await tap("Continue");
      await draft.fill("a question I skipped");
      expect(await storedDraft("question:")).toBe(true);
      for (let i = 0; i < 4; i++) await tap("Skip");
      expect(await storedDraft("question:")).toBe(false);
      expect(await storedDraft("talk")).toBe(false);
      await tap("No");
      await picture("review-" + width);
      await tap("Change");
      await root.getByLabel("Name or support line").fill("One paper first");
      await root.getByLabel("Do 1 (optional)").fill("Take a break");
      await root.getByLabel("Do 2 (optional)").pressSequentially("offer drinking water");
      await tap("Back to skills");
      await tap("My choices");
      await tap("Write my own skill");
      await root.getByLabel("Name or support line").fill("Second draft");
      await tap("Check this line");
      await tap("No");
      await open();
      await tap("Resume my edit");
      await expect(root.getByLabel("Do 2 (optional)")).toHaveValue("offer drinking water");
      await expect(root.getByLabel("Do 1 (optional)")).toHaveValue("Take a break");
      await expect(root.getByLabel("Name or support line")).toHaveValue("One paper first");
      await tap("Check this line");
      expect(await stored()).toEqual(initial);
      await tap("Yes");
      await tap("No");
      await expect(button("Try mine")).toBeVisible();
      await open();
      await tap("My choices");
      const download = page.waitForEvent("download");
      await tap("Export my skills");
      expect((await download).suggestedFilename()).toBe("my-practices.json");
      await tap("Try mine");
      await tap("Begin");
      const field = root.getByRole("textbox");
      await field.fill("A letter");
      await button("Continue").focus();
      await page.keyboard.press("Enter");
      await expect(field).toHaveValue("");
      await picture("practice-" + width);
      if (width === 1280) {
        await page.setViewportSize({ width: 768, height: 960 });
        await root.evaluate((el) => el.setAttribute("dir", "rtl"));
        await field.fill("אני קורא שורה אחת");
        await picture("rtl-768");
        await root.evaluate((el) => el.removeAttribute("dir"));
        await page.setViewportSize({ width: 1440, height: 940 });
        await picture("wide-1440");
        await page.setViewportSize({ width, height: 900 });
      }
      await tap("Never this one");
      await expect(button("Getting started when stuck")).toHaveCount(0);
      await tap("Undo last save");
      await tap("My choices");
      await tap("Remove");
      await expect(button("Try mine")).toHaveCount(0);
      expect((await api("coach", "skills.read", { u: other.id })).status).not.toBe(200);
    },
  },
];
