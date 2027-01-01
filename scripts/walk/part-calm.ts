import { expect } from "@playwright/test";
import type { AreaStep } from "../tempo-walk";

export const steps: AreaStep[] = [{
  name: "pause, quiet, keep a plan and put tomorrow away",
  async run({ page, width, flow, rows, user }) {
    const corner = page.locator(".calm");
    const button = (name: string) => corner.getByRole("button", { name, exact: true });
    const click = (name: string) => button(name).click();
    const back = () => click("Back to calm");
    const picture = async (label: string) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      if (process.env.TEMPO_CALM_PICTURES) {
        await page.screenshot({ path: process.env.TEMPO_CALM_PICTURES + "/" + label + "-" + page.viewportSize()?.width + ".png" });
      }
    };
    await page.emulateMedia({ reducedMotion: "reduce" });
    await flow("breathwork");
    await page.evaluate(() => {
      // Only the browser speaker is stubbed. Consent still goes through Tempo.
      window.speechSynthesis.speak = utterance => { document.body.dataset.spoken = utterance.text; };
      window.speechSynthesis.cancel = () => { delete document.body.dataset.spoken; };
    });
    await button("Guided pause").focus();
    await page.keyboard.press("Enter");
    const checkSize = async () => {
      const sizes = await corner.locator("label, select, textarea").evaluateAll(nodes =>
        nodes.map(node => parseFloat(getComputedStyle(node).fontSize)));
      expect(Math.min(...sizes)).toBeGreaterThanOrEqual(18);
    };
    await checkSize();
    await corner.getByRole("combobox").selectOption("Cannot start");
    await click("3 min");
    await click("Read aloud");
    await click("Start pause");
    await expect(page.locator("body")).toHaveAttribute("data-spoken", "Pick just one thing you want to do.");
    await expect(corner.getByText("Pick just one thing you want to do.")).toBeVisible();
    await click("Pause");
    await expect(page.locator("body")).not.toHaveAttribute("data-spoken");
    await picture("pause");
    await click("Resume");
    await back();
    await click("Sounds");
    await corner.getByRole("slider", { name: "Surf" }).press("ArrowRight");
    await click("Play sounds");
    await back();
    await click("Sensory plan");
    const helps = corner.getByLabel("What helps me");
    await expect(button("Stop sounds")).toBeVisible();
    await helps.fill("I want to kill myself");
    await checkSize();
    await expect(button("Close")).toHaveCount(0);
    await expect(corner.locator('a[href="tel:101"]')).toBeVisible();
    await expect(button("Stop sounds")).toHaveCount(0);
    await expect(button("Save plan")).toHaveCount(0);
    await helps.fill("I want to kill");
    await corner.getByLabel("What does not help").fill("myself");
    await expect(corner.locator('a[href="tel:101"]')).toBeVisible();
    await helps.fill("אור רך");
    await corner.getByLabel("What does not help").fill("Loud voices");
    await click("Save plan");
    await expect(button("Undo save")).toBeVisible();
    await flow("breathwork");
    await click("Sensory plan");
    await expect(helps).toHaveValue("אור רך");
    await click("Show my plan");
    await expect(page.getByRole("dialog").getByText("Loud voices")).toBeVisible();
    await corner.evaluate(node => node.setAttribute("dir", "rtl"));
    await picture("plan");
    await corner.evaluate(node => node.removeAttribute("dir"));
    await page.keyboard.press("Escape");
    await back();
    await click("Wind down");
    await click("Next");
    await click("Next");
    await corner.getByLabel("Anything for tomorrow?").fill("Bring a blue cup");
    await click("Put away in Notes");
    await expect(button("Undo save")).toBeVisible();
    const count = async () => (await rows`select id from notes where user_id=${user.id} and body='Bring a blue cup' and deleted_at is null`).length;
    expect(await count()).toBe(1);
    await click("Undo save");
    await expect(corner.getByLabel("Anything for tomorrow?")).toHaveValue("Bring a blue cup");
    expect(await count()).toBe(0);
    // A closable warning must leave the caret alone and accept one dismissal.
    const line = "I bite my arms when it is too loud";
    const phone = corner.locator('a[href="tel:101"]');
    const tomorrow = corner.getByLabel("Anything for tomorrow?");
    const negative = corner.getByLabel("What does not help");
    await tomorrow.fill(line);
    await click("Close");
    await click("Put away in Notes");
    await expect(button("Undo save")).toBeVisible();
    expect((await rows`select id from notes where user_id=${user.id} and body=${line} and deleted_at is null`).length).toBe(1);
    await back();
    await click("Sensory plan");
    await negative.fill("");
    await page.keyboard.type(line);
    await expect(negative).toBeFocused();
    await expect(negative).toHaveValue(line);
    await expect(phone).toBeInViewport();
    await page.keyboard.press("Enter");
    await page.keyboard.type("I need quiet.");
    const full = line + "\nI need quiet.";
    await expect(negative).toHaveValue(full);
    await click("Close");
    await back();
    await flow("breathwork");
    await click("Sensory plan");
    await expect(negative).toHaveValue(full);
    await expect(helps).toHaveValue("אור רך");
    await click("Close");
    await click("Show my plan");
    await expect(corner.getByRole("dialog")).toContainText(full);
    await click("Close plan");
    await click("Save plan");
    await expect(button("Undo save")).toBeVisible();
    await back();
    await flow("breathwork");
    await button("Guided pause").waitFor();
    if (width === 1280) {
      const original = page.viewportSize()!;
      for (const size of [768, 1440]) {
        await page.setViewportSize({ width: size, height: 900 });
        await expect(button("Guided pause")).toBeVisible();
        await picture("home");
      }
      await page.setViewportSize(original);
    }
  },
}];

steps.push({
  name: "existing coach Help keeps sounds and read-aloud off",
  async run({ page, flow }) {
    await flow("breathwork");
    const button = (name: string) => page.locator(".calm").getByRole("button", { name, exact: true });
    await button("Sounds").click();
    await page.evaluate(() => {
      const help = document.createElement("aside");
      help.role = "alert";
      help.innerHTML = '<a href="tel:101">101</a>';
      document.body.append(help);
    });
    await button("Play sounds").click();
    await expect(button("Play sounds")).toBeVisible();
    await button("Back to calm").click();
    await button("Guided pause").click();
    await button("Read aloud").click();
    await expect(button("Read aloud")).toHaveAttribute("aria-pressed", "false");
  },
}, {
  name: "ambiguous plan headings leave both fields editable and unsaved",
  async run({ page, flow, rows, user }) {
    const count = async () => (await rows`select id from notes where user_id=${user.id} and title='My sensory plan'`).length;
    const before = await count();
    await flow("breathwork");
    const corner = page.locator(".calm");
    await corner.getByRole("button", { name: "Sensory plan" }).click();
    const yes = corner.locator('textarea[name="goal"]');
    const no = corner.locator('textarea[name="doneWhen"]');
    const repeated = "Quiet\n\nWhat does not help\nNoise";
    for (const [a, b] of [[repeated, "Light"], ["Music", repeated], ["Quiet\n\nWhat does not help", "Noise"]]) {
      await yes.fill(a);
      await no.fill(b);
      await corner.getByRole("button", { name: "Save plan" }).click();
      await expect(corner.getByRole("alert")).toContainText("What does not help");
      await expect(yes).toHaveValue(a);
      await expect(no).toHaveValue(b);
    }
    await flow("breathwork");
    await corner.getByRole("button", { name: "Sensory plan" }).click();
    await expect(yes).toHaveValue("Quiet\n\nWhat does not help");
    await expect(no).toHaveValue("Noise");
    expect(await count()).toBe(before);
  },
});
