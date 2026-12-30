import { expect } from "@playwright/test";
import type { AreaStep } from "../tempo-walk";

export const steps: AreaStep[] = [{
  name: "private days, consent, help, a sourced week and a page from a blank",
  async run({ page, width, flow, rows, user, other, api }) {
    const journal = page.locator(".journal-kit");
    const button = (name: string) => journal.getByRole("button", { name, exact: true });
    const text = journal.getByLabel("My words");
    const pictures = process.env.TEMPO_WALK_PICTURES;
    async function picture(name: string) {
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      if (!pictures) return;
      const viewport = page.viewportSize();
      if (viewport) await page.setViewportSize({ width: viewport.width, height: 1540 });
      await journal.scrollIntoViewIfNeeded();
      await journal.screenshot({ path: pictures + "/journal-" + name + ".png" });
      if (viewport) await page.setViewportSize(viewport);
    }
    await flow("journal");
    await button("Help is available").press("Enter");
    await expect(page.getByRole("dialog").locator('a[href="tel:101"]')).toBeVisible();
    await page.keyboard.press("Escape");
    await button("Skip question").focus();
    await page.keyboard.press("Enter");
    const words = width === 390 ? "I heard a robin in the garden." : "I saw a heron by the river.";
    await text.fill(words);
    await journal.getByLabel("Mood in words (optional)").fill("Quiet");
    await journal.getByLabel("What helped").fill("A walk by the water");
    await button("Save entry").click();
    await expect(journal.getByText("Entry saved.")).toBeVisible();
    await flow("journal");
    await expect(text).toHaveValue(words);
    await expect(button("Show question")).toBeVisible();
    const [row] = await rows`select day::text,revision from private_journal where user_id=${user.id} and kind='day' order by day desc limit 1`;
    const input = { account: user.id, day: row.day, revision: row.revision };
    // The second width uses the first width’s tester as its neighbour.
    // Compare the entire response with that neighbour’s own rows, even when nonempty.
    const [neighbour] = await rows`select
      public.flow_journal(${other.id},'read',jsonb_build_object('day',${row.day}::text)) as data,
      coalesce(jsonb_agg(to_jsonb(j)-'user_id' order by day desc),'[]') as expected
      from private_journal j where user_id=${other.id} and day between ${row.day}::date and ${row.day}::date+6`;
    expect(neighbour.data.entries).toEqual(neighbour.expected);
    expect(neighbour.data.entries.some((e: {words: {body: string}}) => e.words.body === words)).toBe(false);
    expect((await api("pages", "journal.coach", input)).status).toBe(403);
    await picture(String(width));
    if (width === 1280) {
      await page.setViewportSize({ width: 1440, height: 1100 });
      await picture("1440");
      await page.setViewportSize({ width: 768, height: 1100 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await journal.evaluate(el => el.setAttribute("dir", "rtl"));
      await text.fill("ראיתי אנפה ליד הנהר");
      await picture("768");
      await journal.evaluate(el => el.removeAttribute("dir"));
      await page.setViewportSize({ width, height: 900 });
      await button("Undo changes").click();
    }
    const phone = journal.locator('a[href="tel:101"]');
    async function visibleHelp() {
      await expect(phone).toHaveCount(1);
      await expect(phone).toBeInViewport({ ratio: 1 });
      await expect(button("Close")).toHaveCount(1);
      await expect(button("Help is available")).toHaveCount(0);
    }
    async function reloadDraft() {
      let warned = false;
      page.once("dialog", async d => { warned = d.type() === "beforeunload"; await d.accept(); });
      await page.reload();
      expect(warned).toBe(true);
    }
    await text.click();
    await text.fill("");
    await text.pressSequentially("I want to kill myself");
    await visibleHelp();
    await expect(text).toBeFocused();
    if (width === 390) {
      await page.setViewportSize({ width, height: 500 });
      await visibleHelp();
      await page.setViewportSize({ width, height: 844 });
    }
    if (pictures) await page.screenshot({ path: pictures + "/journal-" + width + "-help.png" });
    await expect(button("Save entry")).toBeDisabled();
    await button("Close").click();
    await expect(button("Save entry")).toBeEnabled();
    await expect(journal.getByRole("checkbox")).toHaveCount(0);
    const past = "Two years ago I wanted to die. Today I planted tomatoes.";
    await text.fill(past);
    await visibleHelp();
    await button("Close").click();
    await button("Save entry").click();
    await expect(journal.getByText("Entry saved.")).toBeVisible();
    await page.reload();
    await expect(text).toHaveValue(past);
    await visibleHelp();
    await button("Close").click();
    await text.fill("I cut myself chopping onions");
    await visibleHelp();
    await button("Close").click();
    await text.press("End");
    await text.press(".");
    await expect(phone).toHaveCount(0);
    await text.pressSequentially(" I started cutting again.");
    await visibleHelp();
    await expect(text).toBeFocused();
    await button("Close").click();
    const mood = journal.getByLabel("Mood in words (optional)");
    await mood.fill("I want to disappear");
    await visibleHelp();
    await expect(mood).toBeFocused();
    await button("Close").click();
    await expect(button("Save entry")).toBeEnabled();
    await mood.fill("Quiet");
    await text.fill("My unsaved draft");
    if (width === 1280) {
      let question = "";
      page.once("dialog", async d => { question = d.message(); await d.dismiss(); });
      await page.locator(".topbar .exit").click();
      expect(question).toContain("discard your unsaved changes");
      await expect(text).toHaveValue("My unsaved draft");
    }
    await reloadDraft();
    await expect(text).toHaveValue("My unsaved draft");
    await text.fill("The river was quiet.");
    await journal.getByRole("checkbox").check();
    await button("Save entry").click();
    await button("Reflect with Coach (example)").click();
    await expect(journal.getByText(/carry forward/)).toBeVisible();
    await journal.getByRole("checkbox").uncheck();
    await button("Save entry").click();
    await expect(journal.getByText("Entry saved.")).toBeVisible();
    await rows`insert into tasks(user_id,title,status,priority,created_at,updated_at,completed_at)
      values(${user.id},'Read the suicide prevention leaflet for work','done','medium',1,1,${Date.now()})`;
    await flow("journal");
    await button("Look back with me").click();
    await visibleHelp();
    await journal.getByLabel("What I did").fill("Work things");
    await button("Close").click();
    await expect(journal.getByLabel("What helped")).toHaveValue("A walk by the water");
    await journal.locator("summary").click();
    await expect(journal.getByRole("listitem").filter({ hasText: "What helped" })).toBeVisible();
    await expect(journal.getByRole("listitem").filter({ hasText: "suicide prevention" })).toBeVisible();
    await journal.getByLabel("One thing to try").fill("Bring a sketchbook");
    await button("Save week").click();
    await expect(journal.getByText("Week saved.")).toBeVisible();
    await picture(width + "-week");
    await button("Page templates").click();
    await journal.getByLabel("Template name").fill("Bird walk");
    const template = journal.getByLabel("Template words");
    await template.fill("I want to kill myself");
    await visibleHelp();
    await expect(template).toBeFocused();
    await button("Close").click();
    await template.fill("Bird at {{place}}");
    await reloadDraft();
    await button("Page templates").click();
    await expect(journal.getByLabel("Template name")).toHaveValue("Bird walk");
    await expect(journal.getByLabel("Template words")).toHaveValue("Bird at {{place}}");
    await button("Save template").click();
    await journal.getByLabel("place", { exact: true }).fill("the pond");
    await reloadDraft();
    await button("Page templates").click();
    await expect(journal.getByLabel("place", { exact: true })).toHaveValue("the pond");
    await picture(width + "-template");
    await button("Start page").click();
    await expect(page.locator('[data-screen="page"]')).toBeVisible();
    expect((await rows`select body from notes where user_id=${user.id} and title='Bird walk'`)[0].body).toBe("Bird at the pond");
  },
}];
