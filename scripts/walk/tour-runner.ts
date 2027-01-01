// Presses a tour of the guide as a person would. For walks and for film scripts: the steps come from
// apps/web/lib/parts/guide/tours.ts and are written nowhere else.
import type { Locator, Page } from "@playwright/test";
import type { Step, Target, Tour } from "../../apps/web/lib/parts/guide/tours";

export function place(page: Page, { role, name, last }: Target): Locator {
  const found = page.locator("body").getByRole(role, { name, ...(typeof name === "string" && { exact: true }) })
    .and(page.locator(":not([data-guide] *)")).filter({ visible: true });
  return last ? found.last() : found.first();
}
async function first(page: Page, targets: readonly Target[]) {
  for (let tries = 0; tries < 150; tries++) {
    for (const target of targets) {
      const spot = place(page, target);
      if (await spot.count() && await spot.isVisible()) return spot;
    }
    await page.waitForTimeout(200);
  }
  throw Error("tour: nothing to press for " + targets.map((t) => String(t.name)).join(" or "));
}

type Options = {
  lang?: "en" | "he";
  /** Letter by letter, so that a film shows the writing. */
  slow?: number;
  /** Before a step is pressed, for a picture or a pause. */
  before?: (step: Step, index: number, spot: Locator) => Promise<void>;
};
export async function runTour(page: Page, tour: Tour, { lang = "en", slow = 0, before }: Options = {}) {
  for (const [index, step] of tour.steps.entries()) {
    let spot = await first(page, step.at);
    await before?.(step, index, spot);
    if (step.sample) {
      await spot.click();
      await spot.pressSequentially(step.sample[lang], { delay: slow });
      if (step.after) {
        spot = await first(page, [step.after]);
        await page.waitForTimeout(slow * 12);
      }
    }
    // On a phone the way to a screen can have two taps: first More, then its name.
    const more = spot;
    const name = await more.getAttribute("aria-label") ?? await more.textContent();
    await more.click();
    if (name?.trim() === "More" && step.at.length > 1) {
      const wanted = await first(page, [step.at[0]]);
      await page.waitForTimeout(slow * 12);
      await wanted.click();
    }
    if (step.done.when === "page") await page.waitForURL((url) => url.pathname === (step.done as { path: string }).path, { timeout: 45_000 });
    if (step.done.when === "appears") await place(page, step.done.what).waitFor({ timeout: 45_000 });
  }
}
