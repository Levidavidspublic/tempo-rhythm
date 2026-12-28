import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 } });

test("invalid email has a visible description until corrected", async ({ page }) => {
  await page.goto("/sign-in");
  const email = page.getByRole("textbox", { name: "Email" });
  await email.fill("invalid");
  await email.press("Enter");
  const hint = page.locator("form").filter({ has: email }).getByRole("alert");
  await expect(hint).toBeVisible();
  await expect(hint).toContainText("email address");
  await expect(email).toHaveAccessibleDescription(await hint.innerText());
  await expect(email).toHaveAttribute("aria-invalid", "true");
  await expect(email).toHaveValue("invalid");
  await email.fill("local-check@example.invalid");
  await expect(hint).toBeHidden();
});

for (const path of ["/", "/sign-in", "/coming-soon", "/pricing", "/tasks/energy"]) {
  test("readable phone type and no sideways scroll at " + path, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator("body")).not.toBeEmpty();
    const result = await page.evaluate(() => {
      const small = [...document.querySelectorAll<HTMLElement>("body *")].filter((el) => {
        if (el.closest("svg, script, style, [hidden], [aria-hidden=true], .sr-only, option")) {
          return false;
        }
        const rect = el.getBoundingClientRect();
        return (
          rect.width > 1 && rect.height > 1 && el.checkVisibility() &&
          parseFloat(getComputedStyle(el).fontSize) < 16 &&
          [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim())
        );
      });
      return {
        small: small.map((el) => el.tagName + "." + el.className),
        overflow: document.documentElement.scrollWidth > innerWidth,
      };
    });
    expect(result).toEqual({ small: [], overflow: false });
  });
}
