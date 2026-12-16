// Run against the local web server used by playwright.config.ts.
// node apps/web/components/flow/practice.browser.ts
import { chromium, expect } from "@playwright/test";

const browser = await chromium.launch();
try {
  for (const lang of ["en", "he"]) {
    const he = lang === "he";
    const page = await browser.newPage({
      viewport: he ? { width: 375, height: 812 } : { width: 1366, height: 912 },
      timezoneId: "Asia/Jerusalem",
      reducedMotion: "reduce",
    });
    page.setDefaultTimeout(10000);
    const t = (en: string, iw: string) => (he ? iw : en);
    const errors: string[] = [],
      requests: string[] = [];
    page.on("pageerror", (err) => errors.push(err.name));
    await page.goto(`http://localhost:3000/sign-in?lang=${lang}`, {
      waitUntil: "domcontentloaded",
      timeout: 90000,
    });
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true }).filter({ visible: true }).first();
    await page.locator(".tf-entry button").click();
    await page.locator(".tf.auth").waitFor();
    await expect(page.locator(".tf")).toHaveAttribute("dir", he ? "rtl" : "ltr");
    page.on("request", (r) => {
      if (["xhr", "fetch"].includes(r.resourceType()) && !r.url().includes("/_next/"))
        requests.push(new URL(r.url()).pathname);
    });
    await page.locator("input[name=name]").fill("Demo");
    await page.locator("select[name=locale]").selectOption(lang);
    await page.locator("form button[type=submit]").click();
    await expect(page.locator(".tf h1")).toHaveText(t("Today", "היום"));
    await button(t("Brain dump", "כל מה שבראש")).click();
    await page.locator("textarea").fill("One אחד\nDrop\nשלוש Three");
    await button(t("Review tasks", "בדיקת משימות")).click();
    await page.locator("fieldset input").first().fill("First ראשון");
    await page.locator("fieldset .row button").nth(1).click();
    await button(t("Add to plan (2)", "הוספה לתוכנית (2)")).click();
    const tasks = page.locator("[data-task]");
    await expect(tasks).toHaveCount(2);
    const ids = () => tasks.evaluateAll((nodes) => nodes.map((n) => n.dataset.task));
    const initial = await ids();
    await expect(tasks.first()).toContainText("First ראשון");
    const firstTask = page.locator(`[data-task="${initial[0]}"]`);
    await firstTask.getByRole("checkbox").click();
    await expect(firstTask.getByRole("checkbox")).toBeChecked();
    await expect(tasks.last()).toContainText("First ראשון");
    await button(t("Undo", "ביטול")).click();
    await expect(firstTask.getByRole("checkbox")).not.toBeChecked();
    expect(await ids()).toEqual(initial);
    await tasks.first().locator(".remove").click();
    await expect(tasks).toHaveCount(1);
    await button(t("Undo", "ביטול")).click();
    await expect(tasks).toHaveCount(2);
    expect(await ids()).toEqual(initial);
    await page.keyboard.press("Control+k");
    await page.locator("fieldset input[type=search]").waitFor();
    const destinations = await page.locator("fieldset .tiles button").allTextContents();
    expect(destinations.length).toBeGreaterThan(35);
    for (const title of destinations) {
      await page
        .locator("fieldset .tiles")
        .getByRole("button", { name: title, exact: true })
        .click();
      await expect(page.locator(".tf h1")).toHaveText(title);
      await page.locator(".content>fieldset").waitFor();
      await expect(page.locator(".tf [role=alert]")).toHaveCount(0);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );
      expect(overflow, title).toBeLessThanOrEqual(0);
      await page.keyboard.press("Control+k");
      await page.locator("fieldset input[type=search]").waitFor();
    }
    const visit = async (title: string) => {
      await page.keyboard.press("Control+k");
      await page
        .locator("fieldset .tiles")
        .getByRole("button", { name: title, exact: true })
        .click();
      await expect(page.locator(".tf h1")).toHaveText(title);
    };
    const submit = () => page.locator("fieldset form button[type=submit]").first().click();
    const field = (name: string) => page.locator(`[name="${name}"]`).first();
    await visit(t("Search", "חיפוש"));
    await page.locator("fieldset input").fill("First");
    await page.locator("fieldset button").filter({ hasText: "First" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(field("title")).toHaveValue("First ראשון");
    await field("energy").selectOption("low");
    await page.locator("dialog button[type=submit]").click();
    await visit(t("Projects", "פרויקטים"));
    await field("title").fill("Test project");
    await submit();
    await field("task").fill("Linked task");
    await button(t("Add task", "הוספת משימה")).click();
    await expect(page.locator("[data-task]")).toHaveCount(1);
    await button(t("Project board", "לוח הפרויקט")).click();
    await page.locator("fieldset select").selectOption("done");
    await expect(page.locator("fieldset select")).toHaveValue("done");
    await visit(t("New page", "דף חדש"));
    await field("title").fill("Bilingual page");
    await submit();
    await page.locator("textarea").first().fill("**Hi** שלום");
    await page.getByLabel(t("Inline task", "משימה בדף")).fill("Page only");
    await button(t("Insert", "הוספה")).click();
    await page.getByRole("checkbox", { name: "Page only" }).click();
    await expect(page.getByRole("checkbox", { name: "Page only" })).toBeChecked();
    await button(t("Preview", "תצוגה מקדימה")).click();
    await expect(page.locator(".prose strong")).toHaveText("Hi");
    await expect(page.locator(".content")).not.toContainText("json tempo");
    await visit(t("Tasks", "משימות"));
    await expect(page.locator("[data-task]")).toHaveCount(3);
    await visit(t("Calendar", "לוח שנה"));
    await button(t("Add event", "הוספת אירוע")).click();
    await field("title").fill("Walk");
    await field("endTime").fill("08:00");
    await submit();
    await expect(page.locator("dialog [role=alert]")).toBeVisible();
    await expect(field("title")).toHaveValue("Walk");
    await field("endTime").fill("10:00");
    await submit();
    await expect(page.locator("dialog")).toHaveCount(0);
    await expect(page.locator("fieldset")).toContainText("Walk");
    await visit(t("Plan my day", "תכנון היום"));
    await button(t("Schedule block", "תזמון מקטע")).click();
    await field("title").fill("Focus block");
    await page.locator("dialog button[type=submit]").click();
    await page.locator("fieldset button").filter({ hasText: "Focus block" }).click();
    await button(t("Finish", "סיום")).click();
    await expect(page.locator("fieldset button").filter({ hasText: "Focus block" })).toContainText(
      t("Done", "הושלם")
    );
    await visit(t("Habits", "הרגלים"));
    await field("name").fill("Read");
    await submit();
    await button("Read").click();
    await expect(page.locator(".grid7 button")).toHaveCount(42);
    await page.locator(".grid7 button").last().click();
    await expect(page.locator(".grid7 button").last()).toHaveAttribute("aria-pressed", "true");
    await visit(t("Study", "למידה"));
    await field("title").fill("Private card");
    await field("body").fill("Answer");
    await submit();
    await button(t("Reveal", "הצגת תשובה")).click();
    await expect(page.locator("fieldset")).toContainText("Answer");
    await visit(t("Search", "חיפוש"));
    await expect(page.locator("fieldset")).not.toContainText("Private card");
    await visit(t("Import memory", "ייבוא זיכרונות"));
    await field("sourceText").fill("Sample\n sample \nAnother");
    await submit();
    await expect(page.locator("fieldset input:disabled")).toHaveCount(1);
    await button(t("Keep selected", "שמירת הבחירה")).click();
    await expect(page.locator("fieldset output")).toContainText("2 / 2");
    await visit(t("Coach", "אימון"));
    await page.locator("textarea").fill(t("I want to die", "אני רוצה למות"));
    await expect(page.locator("fieldset [role=alert]")).toContainText("1201");
    await expect(page.locator("fieldset button")).toHaveCount(1);
    expect(errors).toEqual([]);
    expect(requests).toEqual([]);
    await button(t("Exit practice", "סיום התנסות")).click();
    await page.locator(".tf-entry button").waitFor();
    await page.reload();
    await expect(page.locator("[data-task]")).toHaveCount(0);
    process.stdout.write(
      `${lang} ${destinations.length} destinations, task lifecycle and practice isolation passed\n`
    );
    await page.close();
  }
} finally {
  await browser.close();
}
