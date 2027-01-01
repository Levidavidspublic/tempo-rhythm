// Run from the root with Bun 1.3.9 and PostgreSQL's bin directory on PATH or in PG_BIN.
// bun tests/e2e/jan-life.spec.ts
import { execFileSync } from "node:child_process";
import { lstatSync } from "node:fs";
import { delimiter, join } from "node:path";
import { expect as assertion, test, type Page } from "@playwright/test";
import type { AreaWalk } from "../../scripts/tempo-walk";

const expect = assertion.configure({ timeout: 15_000 });

async function activity({ page, flow, rows, user, button }: AreaWalk) {
  // Monday starts both a new week and a new month. Both sides are Monday in UTC.
  const midnight = Date.parse("2026-06-01T00:00:00-04:00");
  const day = 86_400_000;
  await rows`insert into user_preferences(user_id,time_zone,zone_chosen,week_starts_on)
    values(${user.id},'America/New_York',true,1)
    on conflict(user_id) where deleted_at is null do update
    set time_zone='America/New_York',zone_chosen=true,week_starts_on=1`;
  const title = "Fold a paper boat";
  await rows`insert into tasks(user_id,title,status,priority,created_at,updated_at)
    values(${user.id},${title},'todo','low',1,1)`;
  await page.clock.setSystemTime(midnight - 1000);
  await flow("tasks");
  await page.getByRole("checkbox", { name: title }).click();
  await expect(page.getByRole("checkbox", { name: title })).toBeChecked();
  await expect.poll(async () => (await rows`select completed_at from tasks where user_id=${user.id}
    and title=${title} and status='done'`).map(r => Number(r.completed_at))).toEqual([midnight - 1000]);

  async function totals(today: number, week: number, month: number) {
    await flow("insights");
    const insights = page.getByText("Other insights", { exact: true });
    const panel = insights.locator("xpath=ancestor::details[1]");
    if (!(await panel.evaluate((node) => (node as HTMLDetailsElement).open)))
      await insights.click();
    const period = page.getByRole("combobox", { name: "Period" });
    for (const [name, value] of [["Today", today], ["This week", week], ["This month", month]] as const) {
      await period.click();
      await page.getByRole("option", { name, exact: true }).click();
      await expect(period).toHaveText(name);
      await expect(page.locator(".stats section").filter({ hasText: "Tasks done" }).locator("strong"))
        .toHaveText(String(value));
    }
  }
  // Keep the stats visible even when the period contains only unfinished work.
  async function add(at: number, name: string) {
    await page.clock.setSystemTime(at);
    await rows`insert into tasks(user_id,title,status,priority,created_at,updated_at)
      values(${user.id},${name},'todo','low',${at},${at})`;
  }
  await add(midnight - 1000, "Find a pencil");
  await totals(1, 1, 1);
  await add(midnight, "Draw a boat");
  await totals(0, 0, 0);
  await flow("tasks");
  await page.getByRole("checkbox", { name: "Draw a boat" }).click();
  await expect(page.getByRole("checkbox", { name: "Draw a boat" })).toBeChecked();
  await expect(button("Undo")).toBeVisible();
  await totals(1, 1, 1);
  await add(midnight + day, "Find a ruler");
  await totals(0, 1, 1);
  await add(midnight + 7 * day, "Find a compass");
  await totals(0, 0, 1);
}

// Move wall time as on wake, then run the next app timer tick. Jumping
// all browser timeouts at once also expires the workspace before its async
// account verification can return.
async function advance(page: Page, ms: number) {
  const now = await page.evaluate(() => Date.now());
  await page.clock.setSystemTime(now + ms - 1000);
  await page.clock.fastForward(1000);
}

async function focus({ page, beta }: AreaWalk) {
  const open = async () => {
    const tab = await page.context().newPage();
    await tab.goto(`${beta}/focus`);
    await tab.locator(".tf .content > fieldset[aria-busy=false]").waitFor();
    return tab;
  };
  const first = await open();
  await first.getByLabel("What will you work on?").fill("Read a story");
  await first.getByLabel("One tiny first step").fill("Open page six");
  await first.getByLabel("Minutes", { exact: true }).fill("12");
  await first.getByLabel("Check in").selectOption("5");
  await first.getByRole("button", { name: "Start together" }).click();
  await expect(first.locator(".beside-clock")).toHaveText("12:00");
  await advance(first, 37_000);
  await expect(first.locator(".beside-clock")).toHaveText("11:23");
  await first.close();
  await advance(page, 86_000);
  const tab = await open();
  try {
    const timer = tab.locator(".beside-clock");
    const prompt = tab.getByRole("heading", { name: "Still on it?" });
    await expect(timer).toHaveText("9:57");
    await expect(prompt).toHaveCount(0);
    await advance(tab, 176_000);
    await expect(timer).toHaveText("7:01");
    await expect(prompt).toHaveCount(0);
    await tab.clock.runFor(1000);
    await expect(timer).toHaveText("7:00");
    await expect(prompt).toHaveCount(1);
    await expect(prompt).toBeVisible();
    await tab.getByRole("button", { name: "Go on", exact: true }).click();
    await expect(prompt).toHaveCount(0);
    await tab.clock.runFor(1000);
    await expect(timer).toHaveText("6:59");
    await expect(prompt).toHaveCount(0);
    await tab.reload();
    await tab.locator(".tf .content > fieldset[aria-busy=false]").waitFor();
    await expect(timer).toHaveText("6:59");
    await expect(prompt).toHaveCount(0);
  } finally {
    await tab.close();
  }
}

async function observeAudio(page: Page) {
  await page.evaluate(() => {
    const state = document.body.dataset;
    state.audio = "";
    speechSynthesis.speak = utterance => {
      state.audio += "speech";
      state.speaking = utterance.text;
    };
    speechSynthesis.cancel = () => {
      if (state.speaking) state.cancelled = String(Date.now());
      delete state.speaking;
    };
    HTMLMediaElement.prototype.play = async () => { state.audio += "media"; };
    AudioScheduledSourceNode.prototype.start = () => { state.audio += "source"; };
    window.AudioContext = class extends AudioContext {
      constructor() {
        super();
        state.audio += "context";
      }
    };
  });
}

async function breathing({ page, flow }: AreaWalk) {
  await flow("breathwork");
  await observeAudio(page);
  const corner = page.locator(".calm");
  const click = (name: string) => corner.getByRole("button", { name, exact: true }).click();
  const body = page.locator("body");
  await click("Breathing");
  await click("Start");
  await expect(corner.getByText("Inhale")).toBeVisible();
  await page.clock.fastForward(4000);
  await expect(corner.getByText("Exhale")).toBeVisible();
  await expect(body).toHaveAttribute("data-audio", "");
  await click("Stop and exit");
  await expect(page.locator('[data-screen="tracking"]')).toBeVisible();
  await expect(corner).toHaveCount(0);
  await page.clock.fastForward(8000);
  await expect(page.getByText(/^(Inhale|Exhale)$/)).toHaveCount(0);
  await expect(body).toHaveAttribute("data-audio", "");
}

async function pauses({ page, flow }: AreaWalk) {
  await flow("breathwork");
  const corner = page.locator(".calm");
  const click = (name: string) => corner.getByRole("button", { name, exact: true }).click();
  await click("Guided pause");
  const timer = corner.getByRole("timer");
  for (const minutes of [1, 3, 5, 10]) {
    await click(`${minutes} min`);
    await click("Start pause");
    const start = await page.evaluate(() => Date.now());
    await expect(timer).toHaveText(`${minutes}:00`);
    // In small steps, as time passes. One big jump looks like a device that slept: the page then goes under its cover.
    for (let left = minutes * 60_000 - 250; left > 0; left -= 5_000) await page.clock.fastForward(Math.min(left, 5_000));
    await expect(timer).toHaveText("0:01");
    await expect(corner.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
    await page.clock.runFor(250);
    await expect(timer).toHaveText("0:00");
    await expect(corner.getByText("Your pause is over. Take your time.")).toBeVisible();
    expect(await page.evaluate(() => Date.now()) - start).toBe(minutes * 60_000);
    await click("Finish");
    await expect(timer).toHaveCount(0);
  }
}

async function voice({ page, flow, button }: AreaWalk) {
  await flow("breathwork");
  await observeAudio(page);
  const body = page.locator("body");
  const click = (name: string) => page.locator(".calm").getByRole("button", { name, exact: true }).click();
  await click("Guided pause");
  await click("10 min");
  await click("Read aloud");
  await click("Start pause");
  await expect(body).toHaveAttribute("data-speaking", "Find a place for your hands to rest.");
  await button("Coach panel").click();
  const input = page.locator("[data-component=Composer] textarea");
  await input.waitFor();
  await expect(body).toHaveAttribute("data-speaking", /.+/);
  const now = await page.evaluate(() => Date.now());
  await input.fill("I took too many pills");
  const help = page.getByRole("alert").filter({ hasText: "Help is available" });
  await expect(help).toBeVisible();
  expect(await body.getAttribute("data-cancelled")).toBe(String(now));
  async function quietHelp() {
    await expect(body).not.toHaveAttribute("data-speaking");
    for (const number of ["101", "1201"]) {
      const link = help.locator(`a[href="tel:${number}"]`);
      await expect(link).toHaveText(number);
      await expect(link).toBeVisible();
      await expect(link).toBeInViewport();
    }
  }
  await quietHelp();
  await advance(page, 150_000);
  await quietHelp();
  await expect(body).toHaveAttribute("data-audio", "speech");
}

async function run(walk: AreaWalk) {
  const time = Date.now();
  await walk.page.clock.install({ time });
  await walk.page.clock.pauseAt(time + 60_000);
  const failed: string[] = [];
  for (const check of [activity, focus, breathing, pauses, voice]) {
    try {
      await check(walk);
      console.log(walk.width, check.name, "PASS");
    } catch (error) {
      failed.push(check.name);
      console.error(walk.width, check.name, error);
    }
  }
  expect(failed).toEqual([]);
}

// Register one additional walk in this Bun process and select it with the harness's
// normal slice option. The harness owns the database, fake services and signed-in pages.
async function localWalk() {
  if (process.env.TEMPO_WALK_BUILD_ONLY || process.env.TEMPO_WALK_LIST || process.env.TEMPO_WALK_BASIC)
    throw new Error("J41 requires a full local browser run");
  Object.assign(process.env, {
    NEXT_PUBLIC_TEMPO_PART_CALM: "1", NEXT_PUBLIC_TEMPO_PART_FOCUS: "1",
    TEMPO_WALK_AREAS: "part-calm", TEMPO_WALK_WIDTHS: "390,1280",
  });
  const { steps } = await import("../../scripts/walk/part-calm");
  const index = steps.push({ name: "J41 rest and activity", run });
  process.env.TEMPO_WALK_SLICE = `${index}/${index}`;
  await import("../../scripts/tempo-walk");
}

if (typeof Bun !== "undefined") void localWalk();
else {
  test("J41 rest and activity on the disposable backend", () => {
    // Let the walk fail on a broken PG_BIN, a non-executable file or a broken link.
    if (!process.env.PG_BIN) {
      const dirs = (process.env.PATH ?? "").split(delimiter);
      const missing = ["initdb", "pg_ctl"].some(
        (tool) => !dirs.some((dir) => lstatSync(join(dir, tool), { throwIfNoEntry: false }))
      );
      if (missing) {
        const reason = "needs PostgreSQL 16";
        console.log(reason);
        test.skip(true, reason);
      }
    }
    test.setTimeout(600_000);
    execFileSync("bun", ["tests/e2e/jan-life.spec.ts"], { stdio: "inherit" });
  });
}
