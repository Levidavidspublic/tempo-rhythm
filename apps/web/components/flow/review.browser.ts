import { spawnSync } from "bun";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { chromium, type Browser, type Page } from "@playwright/test";
import { existsSync } from "node:fs";

let browser: Browser;
let bundle: string;
function fixtureBundle(domains?: "on") {
  const result = spawnSync([
    process.execPath,
    "build",
    import.meta.dir + "/review.fixture.tsx",
    "--target",
    "browser",
    "--define",
    `process.env=${JSON.stringify({ NODE_ENV: "production", NEXT_PUBLIC_DOMAINS: domains })}`,
    "--loader",
    ".css:text",
  ]);
  if (!result.success) throw new Error(result.stderr.toString());
  return result.stdout.toString();
}
beforeAll(async () => {
  bundle = fixtureBundle();
  const executablePath = [
    chromium.executablePath(),
    "/usr/bin/chromium",
    "/usr/bin/google-chrome",
  ].find(existsSync);
  browser = await chromium.launch({ executablePath, args: ["--no-sandbox"] });
}, 60000);
afterAll(async () => {
  await browser?.close();
});

test("focus opens with domains enabled while the clock is paused", async () => {
  const page = await browser.newPage();
  try {
    await page.route("http://localhost/", (route) =>
      route.fulfill({ contentType: "text/html", body: "<body></body>" })
    );
    const now = Date.now();
    await page.clock.install({ time: now });
    await page.goto("http://localhost/");
    await page.addScriptTag({ content: fixtureBundle("on") });
    await page.waitForFunction(() => window.reviewFixture);
    await page.clock.pauseAt(now + 600000);
    await page.evaluate(() => window.reviewFixture.open("/tracking"));
    await page.getByRole("button", { name: "Start focus", exact: true }).waitFor({ timeout: 5000 });
  } finally {
    await page.close();
  }
}, 30000);

function scenario(name: string, path: string, check: (page: Page) => Promise<void>) {
  test(name, async () => {
    const page = await browser.newPage();
    try {
      page.setDefaultTimeout(5000);
      page.on("pageerror", (e) => console.error(e.message));
      await page.route("http://localhost/", (route) =>
        route.fulfill({ contentType: "text/html", body: "<body></body>" })
      );
      await page.goto("http://localhost/");
      await page.addScriptTag({ content: bundle });
      await page.waitForFunction(() => window.reviewFixture);
      await page.evaluate((path) => window.reviewFixture.open(path), path);
      await page.locator("fieldset").first().waitFor();
      await check(page);
    } finally {
      await page.close();
    }
  }, 30000);
}
scenario("inline save preserves newer Markdown", "/note", async (page) => {
  await page.getByLabel("Toggle").click();
  const field = page.locator("textarea").first();
  // Deliver an input already queued when the workspace disabled its fieldset.
  await field.evaluate((el) => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(
      el,
      "Newer\n"
    );
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(await field.inputValue()).toContain("Newer");
  await page.evaluate(() => window.reviewFixture.release());
  await page.locator("fieldset:not([disabled])").first().waitFor();
  expect(await field.inputValue()).toContain("Newer");
  await page.getByText("Unsaved changes").waitFor();
});
scenario("running and stopped focus survive navigation", "/tracking", async (page) => {
  const back = async () => {
    await page.evaluate(() => window.reviewFixture.open("/calendar"));
    await page.getByRole("button", { name: "New", exact: true }).click();
    await page.getByRole("button", { name: "Add event", exact: true }).waitFor();
    await page.evaluate(() => window.reviewFixture.open("/tracking"));
    await page.locator("[data-screen=tracking] fieldset").waitFor();
  };
  await page.getByText("Start focus").click();
  await back();
  expect(await page.getByText("Pause", { exact: true }).count()).toBe(1);
  await page.getByText("Stop", { exact: true }).click();
  await back();
  await page.getByText("Save elapsed time").click();
  await page.getByText("Start focus").waitFor();
});
scenario(
  "Start over writes a distinct original after a failed capture",
  "/brain-dump",
  async (page) => {
    await page.getByLabel("Also keep the original as a note").check();
    for (const text of ["First", "Second"]) {
      await page.locator("textarea").fill(text);
      await page.getByRole("button", { name: "Review tasks", exact: true }).click();
      await page.getByText("Add to plan (1)").click();
      if (text === "First") {
        await page.getByRole("alert").waitFor();
        await page.getByText("Start over").click();
      }
    }
    await page.locator("fieldset:not([disabled])").first().waitFor();
    const notes = await page.evaluate(() => window.reviewFixture.notes());
    expect(notes.filter((n) => n.pageType === "brain-dump").map((n) => n.body)).toEqual([
      "First",
      "Second",
    ]);
  }
);
scenario(
  "partial memory import retries only unfinished IDs",
  "/settings/memory/import",
  async (page) => {
    await page.locator("textarea").fill("First\nSecond\nThird");
    await page.getByText("Review", { exact: true }).click();
    await page.getByText("Keep selected").click();
    await page.getByRole("alert").waitFor();
    expect(await page.locator("fieldset bdi").allTextContents()).toEqual(["Second", "Third"]);
    await page.getByText("Keep selected").click();
    await page.locator("textarea").waitFor();
    const ids = await page.evaluate(() => window.reviewFixture.attempts);
    expect(ids).toHaveLength(4);
    expect(ids[2]).toBe(ids[1]);
  }
);
scenario("a deleted top task frees a Plan slot and is omitted on save", "/plan", async (page) => {
  const third = page.getByLabel("Three", { exact: true });
  expect(await third.isEnabled()).toBe(true);
  await third.check();
  await page.getByText("Commit plan").click();
  await page.locator(".saved").waitFor();
  expect((await page.evaluate(() => window.reviewFixture.plans()))[0].topTaskIds).toHaveLength(3);
});
scenario("the block editor uses the plan zone after a preference change", "/plan", async (page) => {
  await page.getByText("Schedule block").click();
  await page.getByText("Start (UTC)").waitFor();
  await page.locator("input[name=title]").fill("Block");
  await page.getByText("Save", { exact: true }).click();
  await page.locator(".saved").waitFor();
  const [block] = await page.evaluate(() => window.reviewFixture.blocks());
  expect(block.startsAtMs).toBe(Date.parse(block.localDate + "T09:00Z"));
});

scenario(
  "a committed memory with a lost reply is reconciled before retry",
  "/settings/memory/import",
  async (page) => {
    await page.evaluate(() => window.reviewFixture.loseReply());
    await page.locator("textarea").fill("First\nSecond\nThird");
    await page.getByText("Review", { exact: true }).click();
    await page.getByText("Keep selected").click();
    await page.getByText("Reload", { exact: true }).click();
    await page.locator("fieldset:not([disabled])").first().waitFor();
    await page.getByText("Keep selected").click();
    await page.locator("textarea").waitFor();
    const ids = await page.evaluate(() => window.reviewFixture.attempts);
    expect(ids).toHaveLength(3);
    expect(new Set(ids).size).toBe(3);
  }
);

scenario("a deleted task cannot strand a stopped session", "/tracking", async (page) => {
  const started = Date.now();
  await page.clock.setFixedTime(started);
  await page.getByLabel("Link task").click();
  await page.getByRole("option", { name: "One", exact: true }).click();
  await page.getByLabel("Focus on").fill("Reading");
  await page.getByText("Start focus").click();
  await page.clock.setFixedTime(started + 75432);
  await page.getByText("Stop", { exact: true }).click();
  await page.evaluate(() => window.reviewFixture.deleteOne());
  await page.getByText("Save elapsed time").click();
  await page.getByRole("alert").waitFor();
  await page.getByText("Reload", { exact: true }).click();
  const detached = page.getByText("Save without the task", { exact: true });
  await detached.waitFor();
  await page.evaluate(() => window.reviewFixture.rejectNextFocus());
  await detached.click();
  await page.getByRole("alert").waitFor();
  await page.clock.setFixedTime(started + 140000);
  expect(await page.locator(".hero .feature").innerText()).toBe("1:15");
  expect(await page.evaluate(() => window.reviewFixture.sessions())).toHaveLength(0);
  await detached.click();
  await page.getByText("Start focus").waitFor();
  const sessions = await page.evaluate(() => window.reviewFixture.sessions());
  expect(sessions).toHaveLength(1);
  expect(sessions[0]).toMatchObject({
    startedAtMs: started,
    durationMs: 75432,
    label: "Reading",
    taskId: null,
  });
});

scenario("title edits are dirty until Save page or an inline toggle succeeds", "/note", async (page) => {
  const title = page.getByLabel("Title", { exact: true });
  const dirty = page.getByText("Unsaved changes");
  await title.fill("First edit");
  await dirty.waitFor();
  await page.getByText("Save page").click();
  expect(await dirty.isVisible()).toBe(true);
  await page.evaluate(() => window.reviewFixture.release());
  await dirty.waitFor({ state: "hidden" });
  expect((await page.evaluate(() => window.reviewFixture.notes()))[0].title).toBe("First edit");
  await title.fill("Second edit");
  await dirty.waitFor();
  await page.getByLabel("Toggle").click();
  await dirty.waitFor({ state: "hidden" });
  expect((await page.evaluate(() => window.reviewFixture.notes()))[0].title).toBe("Second edit");
});

scenario("Santiago's skipped midnight keeps the month and block counts usable", "/settings/preferences", async (page) => {
  const zone = page.locator("[name=zone]");
  await zone.fill("America/Santiago");
  await zone.blur();
  await page.locator("[data-setting]").filter({ has: zone }).getByText("Saved", { exact: true }).waitFor();
  await page.locator('.content > fieldset[aria-busy="false"]').waitFor();
  expect(await zone.inputValue()).toBe("America/Santiago");
  const date = page.locator('input[type="date"]');
  const month = async () => {
    await page.evaluate(() => window.reviewFixture.open("/calendar"));
    await page.locator(".cal-heading").click();
    const picker = page.locator("[data-slot=calendar]");
    const selected = await picker.locator('td[aria-selected="true"]').getAttribute("data-day");
    const [year, month] = selected!.split("-").map(Number);
    const offset = (2026 - year) * 12 + 9 - month;
    const arrow = picker.getByRole("button", { name: offset < 0 ? /previous month/i : /next month/i });
    for (let i = 0; i < Math.abs(offset); i++) await arrow.click();
    await picker.locator('td[data-day="2026-09-01"] button').click();
    await page.getByRole("button", { name: "Month", exact: true }).click();
    await page.locator(".grid7 button").first().waitFor();
    expect(await page.locator(".grid7 button").count()).toBe(42);
  };
  await month();
  await page.getByRole("button", { name: /Sunday, 6 September 2026 · 0$/ }).click();
  await page.getByText("No plans yet.").waitFor();

  // The clock jumps from 23:59 to 01:00. Schedule at the first instant of the new day.
  await page.evaluate(() => window.reviewFixture.open("/plan"));
  await page.getByText("Schedule block").waitFor();
  await date.fill("2026-09-06");
  await page.getByText("Schedule block").click();
  await page.getByLabel("Title", { exact: true }).fill("First hour");
  await page.getByLabel("Start (America/Santiago)").fill("01:00");
  await page.getByRole("dialog").getByText("Save", { exact: true }).click();
  await page.getByText("First hour", { exact: true }).waitFor();
  await month();
  await page.getByRole("button", { name: /Saturday, 5 September 2026 · 0$/ }).click();
  await page.getByText("No plans yet.").waitFor();
  await page.getByRole("button", { name: /Sunday, 6 September 2026 · 1$/ }).click();
  await page.getByText("First hour", { exact: true }).waitFor();
});

for (const width of [390, 1280]) {
  scenario("keyboard task entry and Undo at " + width, "/tasks", async page => {
    await page.setViewportSize({ width, height: 850 });
    const field = page.getByLabel("Quick add", { exact: true });
    await field.focus();
    for (let i = 1; i <= 20; i++) {
      await page.keyboard.type("Mint " + i);
      await page.keyboard.press("Enter");
      await page.getByRole("checkbox", { name: "Mint " + i, exact: true }).waitFor();
      await page.waitForFunction(() => document.activeElement?.matches("input[name=task]:enabled"));
    }
    const tick = page.getByRole("checkbox", { name: "Mint 1", exact: true });
    await tick.check();
    await page.getByText("Task completed", { exact: true }).waitFor();
    await page.locator(".undo button:enabled").first().waitFor();
    await page.keyboard.press("Control+z");
    await page.locator(".undo").waitFor({ state: "hidden" });
    expect(await tick.isChecked()).toBe(false);
  });
}

for (const path of ["/notes", "/tasks"]) {
  scenario("one slow removal keeps its place on " + path, path, async page => {
    await page.setViewportSize({ width: 390, height: 844 });
    if (path === "/notes") {
      await page.evaluate(async () => {
        await window.reviewFixture.addNote();
        window.reviewFixture.open("/command");
      });
      await page.locator('[data-screen="command"]').waitFor();
      await page.evaluate(() => window.reviewFixture.open("/notes"));
    }
    const rows = page.locator(path === "/notes" ? ".note-row" : "[data-task]");
    await rows.nth(1).waitFor();
    const next = await rows.nth(1).innerText();
    const remove = rows.first().getByRole("button", { name: "Remove", exact: true });
    const point = await remove.boundingBox();
    if (!point) throw Error("Missing Remove");
    const tap = () => page.mouse.click(point.x + 5, point.y + 5);
    await tap();
    await tap();
    expect(await rows.first().innerText()).toContain("Removing");
    expect(await remove.count()).toBe(0);
    await page.evaluate(() => window.reviewFixture.release());
    const undo = rows.first().getByRole("button", { name: /Undo/ });
    await undo.waitFor();
    await tap();
    await page.keyboard.down("Enter");
    await page.keyboard.down("Enter");
    await page.keyboard.up("Enter");
    expect(await rows.nth(1).innerText()).toBe(next);
    expect(await page.evaluate(() => window.reviewFixture.removals.length)).toBe(1);
    await undo.click();
    await rows.nth(1).getByRole("button", { name: "Remove", exact: true }).waitFor();
    expect(await rows.count()).toBe(path === "/notes" ? 2 : 3);
    expect(await rows.getByText("Removed.", { exact: true }).count()).toBe(0);
  });
}

scenario("a refused removal returns the row and explains it", "/notes", async page => {
  await page.evaluate(() => window.reviewFixture.refuseRemoval());
  const row = page.locator(".note-row");
  await row.getByText("Remove", { exact: true }).click();
  await page.locator("#flow-error").waitFor();
  expect(await row.innerText()).toContain("Couldn’t remove");
  expect(await row.getByText("Remove", { exact: true }).isEnabled()).toBe(true);
});

scenario("a removed page can be restored after leaving Pages", "/notes", async page => {
  await page.locator(".note-row").getByText("Remove", { exact: true }).click();
  await page.evaluate(() => window.reviewFixture.release());
  await page.waitForFunction(async () => !(await window.reviewFixture.notes()).length);
  await page.evaluate(() => window.reviewFixture.open("/command"));
  await page.locator('[data-screen="command"]').waitFor();
  await page.evaluate(() => window.reviewFixture.open("/notes"));
  await page.getByText("Recently removed", { exact: true }).click();
  await page.getByRole("button", { name: "Restore Inline" }).click();
  await page.locator(".note-row").getByText("Inline").waitFor();
  expect((await page.evaluate(() => window.reviewFixture.notes()))[0].body).toContain("Before");
});

scenario("a search is not an unsaved page on Today", "/search", async page => {
  const clean = () => page.evaluate(() => EventTarget.prototype.dispatchEvent.call(window, new Event("beforeunload", { cancelable: true })));
  await page.getByPlaceholder("Find a task or page").fill("Inline");
  await page.evaluate(() => window.reviewFixture.open("/today"));
  await page.locator('[data-screen="today"]').waitFor();
  expect(await clean()).toBe(true);
  await page.evaluate(() => window.reviewFixture.open("/note"));
  await page.getByLabel("Title", { exact: true }).fill("Changed");
  expect(await clean()).toBe(false);
  await page.evaluate(() => window.reviewFixture.release());
  await page.getByText("Save page", { exact: true }).click();
  await page.locator("output.saved").waitFor();
  expect(await clean()).toBe(true);
});

scenario("a held Enter removes one task and Undo still works after 31 seconds", "/tasks", async page => {
  await page.clock.install();
  const first = page.locator("[data-task]").first();
  await first.getByText("Remove", { exact: true }).focus();
  await page.keyboard.down("Enter");
  await page.evaluate(() => window.reviewFixture.release());
  await page.waitForFunction(() => !!document.activeElement?.id.startsWith("restore-"));
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await page.clock.fastForward(31000);
  expect(await page.evaluate(() => window.reviewFixture.removals.length)).toBe(1);
  expect(await first.innerText()).toContain("Removed.");
  await page.keyboard.press("Enter");
  await first.getByText("Remove", { exact: true }).waitFor();
  expect(await page.locator("[data-task] input[type=checkbox]").count()).toBe(3);
});

scenario("a late removal reply cannot repeat on the next page after remount", "/notes", async page => {
  await page.evaluate(async () => {
    await window.reviewFixture.addNote();
    window.reviewFixture.open("/command");
  });
  const reopen = async () => {
    await page.locator('[data-screen="command"]').waitFor();
    await page.evaluate(() => window.reviewFixture.open("/notes"));
    await page.locator(".note-row").first().waitFor();
  };
  await reopen();
  const remove = page.locator(".note-row").first().getByText("Remove", { exact: true });
  const press = () => remove.evaluate(node => node.dispatchEvent(new MouseEvent("click", {
    bubbles: true, detail: 1, clientX: 310, clientY: 400,
  })));
  await press();
  await page.evaluate(() => window.reviewFixture.open("/command"));
  await page.locator('[data-screen="command"]').waitFor();
  await page.evaluate(() => window.reviewFixture.release());
  await page.waitForFunction(async () => (await window.reviewFixture.notes()).length === 1);
  await reopen();
  await press();
  expect(await page.evaluate(() => window.reviewFixture.removals.length)).toBe(1);
  expect((await page.evaluate(() => window.reviewFixture.notes()))[0].title).toBe("Inline");
});
