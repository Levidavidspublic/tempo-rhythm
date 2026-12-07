import { expect, test } from "@playwright/test";

test.use({ hasTouch: true, reducedMotion: "reduce" });

for (const width of [320, 390]) {
  test(`the closing waitlist link accepts a tap at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.goto("/coming-soon");

    const closingLink = page.getByRole("link", { name: "Join the waitlist", exact: true });
    await closingLink.tap();
    await expect(page).toHaveURL(/\/coming-soon#top$/);
  });
}

test("keyboard users can go from the closing waitlist link to the email field", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await page.goto("/coming-soon");

  const closingLink = page.getByRole("link", { name: "Join the waitlist", exact: true });
  for (let tab = 0; tab < 12; tab++) {
    await page.keyboard.press("Tab");
    if (await closingLink.evaluate((link) => document.activeElement === link)) break;
  }
  await expect(closingLink).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/coming-soon#top$/);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("textbox", { name: "Your email" })).toBeFocused();
});
