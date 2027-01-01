import { expect, type Locator, type Page } from "@playwright/test";
import type { AreaStep } from "../tempo-walk";

/** Glass puts Sign out in the profile menu only on small screens. */
export async function signOutButton(root: Page | Locator) {
  const header = root.locator(".topbar");
  const avatar = header.locator(".avatar");
  const out = header.getByRole("button", { name: "Sign out", exact: true });
  // On the welcome page there is no profile menu yet. Its own Sign out stands in the open.
  await expect.poll(async () => await avatar.isVisible() || await out.isVisible(), { timeout: 15000 }).toBe(true);
  if (await out.isVisible()) return out;
  if (await avatar.getAttribute("aria-expanded") === "false") await avatar.click();
  return out;
}

/** With the new look the rest of the top bar lies in the menu behind the person. Without it there is nothing to open. */
export async function openPersonMenu(root: Page | Locator) {
  // In the old look some views have no profile button, so only the new look is waited for.
  if (process.env.NEXT_PUBLIC_TEMPO_PART_NEWLOOK === "1") await root.locator(".look-person-button").waitFor();
  const person = root.locator(".look-person-button");
  if (await person.count() && await person.getAttribute("aria-expanded") === "false") await person.click();
}

export async function closePersonMenu(root: Page | Locator) {
  const person = root.locator(".look-person-button[aria-expanded=true]");
  if (await person.count()) await person.click();
}

export const steps: AreaStep[] = [{
  name: "saved reading choices, Coach, device override and undo",
  async run({ page, width, flow, signedInTab, user, rows, beta }) {
    await flow("settings/preferences");
    const panel = page.locator(".looks");
    const shell = page.locator(".tf[data-looks]");
    const button = (name: string) => panel.getByRole("button", { name, exact: true });
    const check = (name: string) => panel.getByRole("checkbox", { name });
    const saved = async () => {
      await expect(panel.locator("output")).toHaveText(/Saved|undone|Using account/);
    };
    const picture = async (label: string) => {
      const folder = process.env.TEMPO_LOOKS_PICTURES;
      const viewport = page.viewportSize()!;
      if (folder && width === 390) await page.setViewportSize({ width, height: 1500 });
      await panel.scrollIntoViewIfNeeded();
      await expect(panel).toBeVisible();
      expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      if (folder) await panel.screenshot({ path: folder + "/" + label + ".png" });
      if (folder && width === 390) await page.setViewportSize(viewport);
    };
    const original = page.viewportSize()!;
    await check("Larger text").focus();
    await page.keyboard.press("Space");
    await saved();
    await expect(shell).toHaveAttribute("data-large", "true");
    await button("Undo").click();
    await expect(panel.locator("output")).toHaveText("Change undone.");
    await expect(shell).toHaveAttribute("data-large", "false");
    for (const name of ["Reading font", "More space", "Less movement"]) {
      await check(name).check();
      await saved();
    }
    await picture(String(width));
    if (width === 1280) {
      for (const w of [768,1440]) {
        await page.setViewportSize({ width: w, height: 1000 });
        await picture(String(w));
      }
      await shell.evaluate(el => el.setAttribute("dir", "rtl"));
      await panel.locator("aside p").evaluate(el => { el.textContent = "אפשר להתחיל בצעד קטן אחד."; });
      await picture("rtl");
      await page.setViewportSize(original);
      await flow("settings/preferences");
    }
    await button("Sound").click();
    await panel.getByLabel("Read aloud speed").selectOption("0.75");
    await saved();
    await button("Coach").click();
    await panel.getByLabel("Tone").selectOption("8");
    await saved();
    await panel.getByLabel("Reply length").selectOption("long");
    await saved();
    await panel.getByLabel("Questions per reply").selectOption("0");
    await saved();
    await expect(panel.locator("aside p")).not.toContainText("?");
    await picture(width + "-coach");
    await button("Colours").click();
    await panel.getByLabel("Theme").selectOption("dark");
    await saved();
    await check("Warm colours").check();
    await saved();
    await check("More contrast").check();
    await saved();
    await picture(width + "-dark");
    await check("separate on this device").check();
    await saved();
    await panel.getByLabel("Theme").selectOption("light");
    await saved();
    await flow("today");
    await expect(shell).toHaveAttribute("data-zen-theme", "light");
    const otherDevice = await signedInTab();
    try {
      await otherDevice.goto(beta + "/settings/preferences");
      const other = otherDevice.locator(".tf[data-looks]");
      await expect(other).toHaveAttribute("data-zen-theme", "dark");
      await expect(other).toHaveAttribute("data-speech-rate", "0.75");
      for (const key of ["still", "reading", "spaced", "warm", "contrast"])
        await expect(other).toHaveAttribute("data-" + key, "true");
    } finally {
      await otherDevice.context().close();
    }
    await (await signOutButton(shell)).click();
    await page.locator("input[type=email]").waitFor();
    await signedInTab(page);
    await flow("settings/preferences");
    await expect(shell).toHaveAttribute("data-zen-theme", "light");
    await check("separate on this device").uncheck();
    await saved();
    await expect(shell).toHaveAttribute("data-zen-theme", "dark");
    const [row] = await rows`select theme, reply_length, question_limit, dial
      from user_preferences join coach_settings using(user_id)
      where user_id=${user.id} and user_preferences.deleted_at is null and coach_settings.deleted_at is null`;
    expect(row).toMatchObject({ theme: "dark", reply_length: "long", question_limit: 0, dial: 8 });

    await check("Larger text").check();
    await saved();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const exit = await (await signOutButton(shell)).evaluate(el => {
      const { left, right, top, bottom } = el.getBoundingClientRect();
      const hit = el.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2));
      return { left, right, hit };
    });

    // Sample painted loading surfaces, including admission, before the workspace replaces them.
    function sampleLoading() {
      const frames = new Set<string>();
      Object.assign(window, { framesSeen: frames });
      function sample() {
        if (document.querySelector(".tf[data-looks]")) return;
        const el = document.querySelector("[data-entry-frame], .tf.auth");
        if (el) {
          const red = Number(getComputedStyle(el).backgroundColor.match(/\d+/)?.[0]);
          frames.add((el.hasAttribute("data-entry-frame") ? "opening" : "notice") +
            (red < 128 ? "-dark" : "-light"));
        }
        requestAnimationFrame(sample);
      }
      requestAnimationFrame(sample);
    }
    await page.addInitScript(sampleLoading);
    await page.route(beta + "/api/flow/coach", async route => {
      await new Promise(resolve => setTimeout(resolve, 100));
      await route.fallback();
    });
    const loads = [];
    const oppositeDevice = [];
    for (const theme of ["light", "dark"] as const) {
      await button("Colours").click();
      await panel.getByLabel("Theme").selectOption(theme);
      await saved();
      // A fresh tab shares browser storage but has no session storage from Settings.
      const tab = await page.context().newPage();
      try {
        await tab.emulateMedia({ colorScheme: theme === "dark" ? "light" : "dark" });
        await tab.addInitScript(sampleLoading);
        const network = await tab.context().newCDPSession(tab);
        await network.send("Network.enable");
        await network.send("Network.emulateNetworkConditions", {
          offline: false, latency: 80, downloadThroughput: 2e6, uploadThroughput: 1e6,
        });
        for (const visit of ["new tab", "reload"]) {
          if (visit === "new tab") await tab.goto(beta + "/today");
          else await tab.reload();
          await expect(tab.locator(".tf[data-looks]")).toHaveAttribute("data-zen-theme", theme);
          oppositeDevice.push(await tab.evaluate(() => Array.from(Reflect.get(window, "framesSeen")).sort()));
        }
      } finally {
        await tab.close();
      }
      await page.emulateMedia({ colorScheme: theme });
      await flow("settings/preferences");
      await expect(shell).toHaveAttribute("data-zen-theme", theme);
      loads.push(await page.evaluate(() => Array.from(Reflect.get(window, "framesSeen")).sort()));
    }
    await page.unroute(beta + "/api/flow/coach");

    await page.evaluate(() => sessionStorage.setItem("looks-walk", "speech"));
    await page.addInitScript(() => {
      if (sessionStorage.getItem("looks-walk") !== "speech") return;
      sessionStorage.removeItem("looks-walk");
      const rates: number[] = [];
      Object.assign(window, { rates });
      Object.defineProperty(window, "SpeechSynthesisUtterance", { value: class { rate = 1; } });
      Object.defineProperty(window, "speechSynthesis", { value: {
        speak: (utterance: SpeechSynthesisUtterance) => rates.push(utterance.rate),
        cancel() {}, getVoices: () => [],
      } });
      localStorage.setItem("tempo-read-aloud", "on");
    });
    await flow("coach");
    await page.locator("[data-component=Composer] textarea").fill("Good morning");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await page.waitForFunction(() => Reflect.get(window, "rates").length > 0);
    const rates = await page.evaluate(() => Reflect.get(window, "rates"));
    await page.evaluate(() => localStorage.removeItem("tempo-read-aloud"));
    console.log("Looks", width, { exit, loads, oppositeDevice, rates });
    expect(loads).toEqual([["notice-light", "opening-light"], ["notice-dark", "opening-dark"]]);
    expect(oppositeDevice).toEqual([loads[0], loads[0], loads[1], loads[1]]);
    expect(rates).toEqual([0.75]);
    expect(exit.hit).toBe(true);
    expect(exit.left).toBeGreaterThanOrEqual(0);
    expect(exit.right).toBeLessThanOrEqual(width);
  },
}];
