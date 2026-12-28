import { expect, test } from "@playwright/test";

for (const suffix of ["", "?checkout_id=untrusted", "?checkout_id=one&checkout_id=two"]) {
  test("a public checkout return cannot prove payment " + suffix, async ({ page }) => {
    await page.goto("/success" + suffix);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Payment unverified");
    await expect(page.getByText(/payment received|checkout id|untrusted/i)).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Get help with a payment" })).toHaveAttribute(
      "href",
      "/contact"
    );
    await page.getByRole("link", { name: "Back to Tempo" }).click();
    await expect(page).toHaveURL("/");
  });
}
