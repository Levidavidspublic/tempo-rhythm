import { expect, test } from "@playwright/test";

const plannerCopy = {
  en: "Tempo Flow is a planner in private beta. See today's tasks and time blocks together, and note your energy and what matters today.",
  he: "Tempo Flow הוא כלי לתכנון היום בבטא פרטית. אפשר לראות את המשימות ואת משבצות הזמן להיום במקום אחד, ולרשום כמה אנרגיה יש ומה חשוב היום.",
};

/**
 * Coming-soon page (design export: public-coming-soon.html), opened at /coming-soon in the app
 * surface. The join form's network call is stubbed here: the route's own rules are unit tested in
 * apps/web/lib, and the real Firestore write is checked on a Vercel preview, not in this suite.
 */
test.describe("coming-soon page", () => {
  test("shows the export's hero and a labelled join form, with no sign-in or app links", async ({
    page,
  }) => {
    await page.goto("/coming-soon");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Find your rhythm.");
    await expect(page.locator("#top").getByText(plannerCopy.en, { exact: true })).toBeVisible();
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", plannerCopy.en);
    await expect(page.getByLabel("Your email")).toBeVisible();
    await expect(page.getByRole("button", { name: "Join the waitlist" })).toBeVisible();
    await expect(page.getByText("No spam, ever.")).toBeVisible();
    await expect(page.getByRole("link", { name: /sign in/i })).toHaveCount(0);
    await expect(page.getByRole("link", { name: /trial/i })).toHaveCount(0);
    const hrefs = await page
      .locator(".tf-page a")
      .evaluateAll((links) => links.map((a) => a.getAttribute("href")));
    expect(hrefs.every((href) => href?.startsWith("#"))).toBe(true);
  });

  test("fits a phone screen without sideways scroll", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/coming-soon");
    await expect(page.locator("#top").getByText(plannerCopy.en, { exact: true })).toBeVisible();
    await expect(page.locator("#top").getByRole("button", { name: "Join the waitlist" })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow).toBe(0);
  });

  test("joining shows the confirmation line", async ({ page }) => {
    let posted: unknown;
    await page.route("**/api/waitlist", async (route) => {
      posted = route.request().postDataJSON();
      await route.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' });
    });
    await page.goto("/coming-soon");
    await page.getByLabel("Your email").fill("dana@example.com");
    await page.getByRole("button", { name: "Join the waitlist" }).click();
    await expect(
      page.getByText("You're on the list. We'll send one email when your spot opens.")
    ).toBeVisible();
    expect(posted).toMatchObject({ email: "dana@example.com" });
  });

  test("when the save does not go through, it says so without blame", async ({ page }) => {
    await page.route("**/api/waitlist", (route) =>
      route.fulfill({ status: 502, contentType: "application/json", body: '{"ok":false}' })
    );
    await page.goto("/coming-soon");
    await page.getByLabel("Your email").fill("dana@example.com");
    await page.getByRole("button", { name: "Join the waitlist" }).click();
    await expect(page.locator(".tf-page").getByRole("alert")).toContainText("That didn't go through.");
    await expect(page.getByText("You're on the list.")).toBeHidden();
  });

  test("the demo tabs switch the panel", async ({ page }) => {
    await page.goto("/coming-soon");
    const second = page.getByRole("tab", { name: /Tempo finds the beat/ });
    await second.click();
    await expect(second).toHaveAttribute("aria-selected", "true");
    await expect(page.locator('[data-step="2"]')).toBeVisible();
    await expect(page.locator('[data-step="1"]')).toBeHidden();
  });
});

test.describe("private beta planner landing", () => {
  const locales = [
    { language: "en", direction: "ltr", join: "Join the free beta" },
    { language: "he", direction: "rtl", join: "הצטרפות לבטא" },
  ] as const;

  for (const { language, direction, join } of locales) {
    for (const width of [390, 1280]) {
      test(`${language} at ${width}px describes the planner beta`, async ({ page }) => {
        await page.setViewportSize({ width, height: 844 });
        const response = await page.goto(`/?lang=${language}`);
        expect(response?.status()).toBe(200);

        const hero = page.locator(`[lang="${language}"][dir="${direction}"] main > header`);
        await expect(hero.getByText(plannerCopy[language], { exact: true })).toBeVisible();
        await expect(page.locator('meta[name="description"]')).toHaveAttribute(
          "content",
          plannerCopy[language],
        );
        const joinLink = hero.getByRole("link", { name: join, exact: true });
        await expect(joinLink).toBeVisible();
        await expect(joinLink).toHaveAttribute("href", "/sign-up");
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
      });
    }
  }
});
