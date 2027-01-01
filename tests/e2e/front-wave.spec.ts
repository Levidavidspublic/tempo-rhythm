import { expect, test } from "@playwright/test";

for (const colorScheme of ["light", "dark"] as const) {
  for (const width of [320, 390, 1280, 1440]) {
    test(`front invitation and account link at ${width} in ${colorScheme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: width < 600 ? 844 : 900 });
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      await page.goto("/");
      await page.evaluate(() => document.fonts.ready);

      const hero = page.locator(".front-hero");
      await expect(hero.getByRole("heading", { name: "Less to hold in your head." })).toBeInViewport({ ratio: 1 });
      await expect(hero.getByText(/Tempo Flow is a planner and coach/)).toBeInViewport({ ratio: 1 });
      await expect(hero.locator(".front-print")).toBeInViewport();
      const join = hero.getByRole("link", { name: "Join the free beta" });
      await expect(join).toBeInViewport({ ratio: 1 });
      expect((await join.boundingBox())?.height).toBeGreaterThanOrEqual(60);
      const small = await page.locator("a:visible, button:visible").evaluateAll((controls) =>
        controls.flatMap((el) => {
          // Playwright also sees the development toolbar inside Next's own shadow root.
          const root = el.getRootNode();
          if (root instanceof ShadowRoot && root.host.localName === "nextjs-portal") return [];
          const box = el.getBoundingClientRect();
          return box.height < 48 || box.width < 48 ? [el.outerHTML.slice(0, 80)] : [];
        })
      );
      expect(small).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
      await join.click();
      await expect(page).toHaveURL(/\/sign-up(?:\?|$)/);
      await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
    });
  }
}
