// Today and Tasks in the new look, in the real workspace with invented tasks. And once without the look: all as before.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import type { Browser, Page } from "@playwright/test";
import { serveFixture } from "../../apps/web/components/look/serve";
import { launchChrome } from "./launch-chrome";

const fixture = join(import.meta.dir, "../../apps/web/components/look/day.fixture.tsx");
let browser: Browser;
let fresh: Awaited<ReturnType<typeof serveFixture>>;
let before: Awaited<ReturnType<typeof serveFixture>>;
beforeAll(async () => {
  [browser, fresh, before] = await Promise.all([
    launchChrome({}), serveFixture(fixture, ["NEWLOOK", "REPEAT", "MODES", "DICTATION"]), serveFixture(fixture, ["REPEAT", "MODES"]),
  ]);
}, 60000);
afterAll(async () => {
  await browser?.close();
  fresh?.stop();
  before?.stop();
});

/** Runs on a page of its own, and fails with every fault the page reports. */
async function on(path: string, width: number, work: (page: Page) => Promise<void>, site = fresh, size = 1) {
  const page = await browser.newPage({ viewport: { width, height: 844 }, reducedMotion: "reduce" });
  const faults: string[] = [];
  page.setDefaultTimeout(8000);
  page.on("pageerror", (error) => faults.push(error.message));
  try {
    await page.goto(site.url.slice(0, -1) + path);
    await page.locator(".content [data-task], .look-hero, .tasks-empty").first().waitFor();
    if (size > 1) await page.evaluate((n) => { document.documentElement.style.fontSize = `${16 * n}px`; }, size);
    await work(page);
    expect(faults).toEqual([]);
  } finally {
    await page.close();
  }
}
const line = (page: Page, name: string) => page.locator(".look-row", { hasText: name });
const menu = (page: Page, name: string) => line(page, name).locator(".look-more").click();
const choose = (page: Page, name: string) => page.getByRole("menuitem", { name, exact: true }).click();
const saved = (page: Page, title: string) =>
  page.evaluate(async (name) => (await window.dayFixture.tasks()).find((t) => t.title === name), title);

describe("Today", () => {
  test("one next thing on the card, the rest as lines, and no crowd of buttons before the first task", () =>
    on("/today", 1280, async (page) => {
      const card = page.locator(".look-hero");
      expect(await card.count()).toBe(1);
      await card.getByRole("heading", { name: "Water the basil" }).waitFor();
      expect(await card.locator(".look-lit").count()).toBe(1);
      expect(await card.getByRole("button").count()).toBe(4);
      await line(page, "Call the library").waitFor();
      expect(await page.locator(".today-plan .look-row", { hasText: "Water the basil" }).count()).toBe(0);
      const above = await page.evaluate(() => {
        const row = document.querySelector(".today-plan .look-row") as Element;
        return [...document.querySelectorAll(".content button")].filter((b) =>
          b.closest(".today-main") && b.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).length;
      });
      expect(above).toBeLessThanOrEqual(5);
    }), 20000);

  test("Done on the card shows the next thing, and Undo in the line brings it back", () =>
    on("/today", 390, async (page) => {
      await page.getByRole("button", { name: "Done: Water the basil" }).click();
      await page.locator(".look-hero").getByRole("heading", { name: "Call the library" }).waitFor();
      await page.getByRole("button", { name: "Undo, Water the basil" }).click();
      await page.locator(".look-hero").getByRole("heading", { name: "Water the basil" }).waitFor();
      expect((await saved(page, "Water the basil"))?.status).toBe("todo");
    }), 20000);

  test("says that it is empty only when it is", async () => {
    await on("/today?tasks=none", 390, async (page) => {
      await page.getByRole("heading", { name: "A quiet page" }).waitFor();
    });
    await on("/today?tasks=later", 390, async (page) => {
      await page.getByRole("heading", { name: "Nothing planned for today" }).waitFor();
      expect(await page.locator(".look-hero").innerText()).toContain("1 more thing is in your tasks");
      await page.getByRole("button", { name: "See your tasks" }).click();
      await line(page, "Water the basil").waitFor();
    });
    await on("/today", 390, async (page) => {
      for (const name of ["Water the basil", "Call the library", "Book the dentist", "Send the kiln photos to Dana"]) {
        await page.getByRole("button", { name: "Done: " + name }).click();
        await page.locator(".look-hero h2", { hasText: name }).waitFor({ state: "detached" });
      }
      // What is left over from before, or for tomorrow, still counts.
      expect(await page.getByText("A quiet page").count()).toBe(0);
      expect(await page.locator(".look-hero").innerText()).toMatch(/more thing|landlord/);
    });
  }, 30000);

  test("what moved into the two menus is there", () =>
    on("/today", 1280, async (page) => {
      await page.getByRole("button", { name: "More for your plan" }).click();
      await page.getByRole("menuitem", { name: "Choose today’s tasks" }).waitFor();
      await page.keyboard.press("Escape");
      await page.getByRole("button", { name: "More for your day" }).click();
      await page.getByRole("menuitem", { name: "Edit schedule" }).waitFor();
      await page.getByRole("menuitem", { name: "Calendar" }).click();
      await page.waitForURL(/calendar/);
    }), 20000);
});

describe("Tasks", () => {
  for (const [width, size] of [[390, 1], [1280, 1], [390, 2]] as const)
    test(`one line for each task, whole names and nothing wider than the page: ${width}, text ${size * 100} %`, () =>
      on("/tasks?tasks=many", width, async (page) => {
        const found = await page.evaluate(() => {
          const rows = [...document.querySelectorAll<HTMLElement>(".look-row")].filter((row) => row.offsetParent);
          return {
            rows: rows.length,
            buttons: Math.max(...rows.map((row) => row.querySelectorAll("button").length)),
            cut: rows.filter((row) => [...row.querySelectorAll<HTMLElement>(".look-row-words, .look-row-note")]
              .some((part) => part.scrollWidth > part.clientWidth + 1 || part.scrollHeight > part.clientHeight + 1)).length,
            small: rows.flatMap((row) => [...row.querySelectorAll("button")]).filter((b) => {
              const box = b.getBoundingClientRect();
              return box.width < 47.5 || box.height < 47.5;
            }).length,
            wide: document.documentElement.scrollWidth - innerWidth,
          };
        });
        expect(found.rows).toBeGreaterThanOrEqual(36);
        // The circle, the name and the three dots.
        expect(found.buttons).toBeLessThanOrEqual(3);
        expect(found).toMatchObject({ cut: 0, small: 0 });
        expect(found.wide).toBeLessThanOrEqual(0);
      }, fresh, size), 20000);

  test("a tick by mistake is taken back in its place, with the keyboard alone", () =>
    on("/tasks", 390, async (page) => {
      const at = async () => (await line(page, "Call the library").boundingBox())?.y;
      const first = await at();
      await page.getByRole("checkbox", { name: /Call the library/ }).focus();
      await page.keyboard.press("Space");
      await page.getByRole("button", { name: "Undo, Call the library" }).waitFor();
      expect(await at()).toBe(first as number);
      await page.waitForFunction(() => document.activeElement?.textContent === "Undo");
      await page.keyboard.press("Enter");
      await line(page, "Call the library").locator(".look-more").waitFor();
      expect((await saved(page, "Call the library"))?.status).toBe("todo");
    }), 20000);

  test("after Remove the line says so, and Undo is still there after another screen", () =>
    on("/tasks", 390, async (page) => {
      await menu(page, "Call the library");
      await choose(page, "Remove");
      await page.locator(".look-gone", { hasText: "Removed." }).getByRole("button", { name: "Undo" }).waitFor();
      const dock = page.getByRole("navigation").last();
      await dock.getByRole("button", { name: "Today" }).click();
      await page.locator(".look-hero").waitFor();
      await dock.getByRole("button", { name: "Tasks" }).click();
      await page.locator(".look-gone").getByRole("button", { name: "Undo" }).click();
      await line(page, "Call the library").locator(".look-more").waitFor();
      expect(await page.locator(".look-gone").count()).toBe(0);
    }), 20000);

  test("the three dots move a task, and the move can be taken back", () =>
    on("/tasks", 390, async (page) => {
      const first = await saved(page, "Call the library");
      await menu(page, "Call the library");
      await choose(page, "Tomorrow");
      await page.getByText("Moved to tomorrow.", { exact: true }).waitFor();
      await page.locator(".tasks-group", { hasText: "Later" }).getByText("Call the library").waitFor();
      await page.locator(".undo").getByRole("button", { name: "Undo", exact: true }).click();
      await page.locator(".tasks-group", { hasText: "Today" }).getByText("Call the library").waitFor();
      expect((await saved(page, "Call the library"))?.status).toBe(first?.status as "todo");
    }), 20000);

  test("the field to add stays near, keeps its words over a reload and adds with Enter", () =>
    on("/tasks?tasks=many", 390, async (page) => {
      const field = page.getByLabel("Quick add");
      await page.locator(".look-row").nth(30).scrollIntoViewIfNeeded();
      const box = await field.boundingBox();
      expect(box?.y).toBeGreaterThan(0);
      expect(box?.y).toBeLessThan(400);
      await field.fill("Buy stamps for the letter");
      await page.waitForTimeout(400);
      await page.reload();
      await page.locator(".look-row").first().waitFor();
      expect(await field.inputValue()).toBe("Buy stamps for the letter");
      await field.press("Enter");
      await line(page, "Buy stamps for the letter").waitFor();
      expect(await field.inputValue()).toBe("");
    }), 20000);

  test("the name opens the task, with our own pickers and nothing to give to an agent", () =>
    on("/tasks", 390, async (page) => {
      await page.getByRole("button", { name: "Call the library", exact: true }).click();
      const sheet = page.getByRole("dialog");
      await sheet.waitFor();
      expect(await page.locator('input[type="date"], input[type="time"], input[type="datetime-local"]').count()).toBe(0);
      expect(await page.getByText(/Give this to an agent|Connect an agent/).count()).toBe(0);
      // The bar at the bottom does not lie over the last lines.
      expect(await page.locator(".dock").isVisible()).toBe(false);
      await sheet.getByRole("button", { name: "Tasks that come back" }).click();
      await sheet.getByText("How often?").waitFor();
      expect(await page.locator('input[type="date"], input[type="time"]').count()).toBe(0);
    }), 20000);

  test("something that loads late above a line does not move it under the finger", () =>
    on("/tasks?tasks=many", 390, async (page) => {
      const task = page.locator(".look-row").nth(25);
      await task.scrollIntoViewIfNeeded();
      await page.waitForTimeout(200);
      const before = (await task.boundingBox())?.y as number;
      await page.evaluate(() => {
        const late = document.createElement("p");
        late.style.height = "180px";
        document.querySelector(".tasks-head")?.after(late);
      });
      await page.waitForTimeout(300);
      expect(Math.abs(((await task.boundingBox())?.y as number) - before)).toBeLessThan(2);
    }), 20000);

  test("a menu opened at once stays open when answers come in late", () =>
    on("/tasks?tasks=full&late", 390, async (page) => {
      await menu(page, "Call the library");
      await page.waitForTimeout(1300);
      await choose(page, "Tomorrow");
      await page.locator(".undo").getByText("Moved to tomorrow").waitFor();
    }), 20000);

  test("tasks that come back are one press away", () =>
    on("/tasks", 390, async (page) => {
      await page.getByRole("button", { name: "Tasks that come back" }).click();
      await page.getByText("What comes back?").waitFor();
      await page.getByRole("button", { name: "Back to tasks" }).click();
      await line(page, "Call the library").waitFor();
    }), 20000);

  for (const size of [1, 2])
    test(`nothing lies over a phone number, text ${size * 100} %`, () =>
      on("/tasks", 390, async (page) => {
        await menu(page, "Book the dentist");
        await choose(page, "Tomorrow");
        await page.locator(".undo").waitFor();
        await page.getByLabel("Quick add").fill("I want to kill myself");
        // The sentence has a row of its own under the page, so both numbers stay in sight while somebody types.
        const calls = page.locator('main a[href^="tel:"]');
        await calls.first().waitFor();
        expect(await calls.evaluateAll((all) => all.map((a) => a.getAttribute("href")))).toEqual(["tel:101", "tel:1201"]);
        for (const call of await calls.all()) {
          await call.scrollIntoViewIfNeeded();
          expect(await call.evaluate((a) => {
            const box = a.getBoundingClientRect();
            return a.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
          })).toBe(true);
        }
      }, fresh, size), 20000);
});

test("Quick add keeps a day and a time, and the next task starts without one", () =>
  on("/tasks", 390, async (page) => {
    await page.getByLabel("Quick add").fill("Take the bread out");
    await page.getByRole("button", { name: "Time: Choose a time" }).click();
    await page.getByLabel("Time, type a time").fill("15:30");
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: /^Time: (3:30|15:30)/ }).waitFor();
    await page.getByRole("button", { name: "Add task", exact: true }).click();
    await line(page, "Take the bread out").waitFor();
    const task = await saved(page, "Take the bread out");
    expect(await page.evaluate((at) => new Date(at).toTimeString().slice(0, 5), task?.dueAt as number)).toBe("15:30");
    await page.getByRole("button", { name: "Time: Choose a time" }).waitFor();
  }), 20000);

test("after a rhythm is saved, the list of what comes back opens as a list", () =>
  on("/tasks", 1280, async (page) => {
    await page.getByRole("button", { name: "Book the dentist", exact: true }).click();
    const sheet = page.getByRole("dialog");
    await sheet.getByRole("button", { name: "Tasks that come back" }).click();
    await sheet.getByRole("button", { name: /^Save/ }).first().click();
    await page.waitForTimeout(600);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Tasks that come back" }).first().click();
    await page.getByRole("group", { name: "Task view" }).waitFor();
    expect(await page.getByRole("button", { name: /^Resume draft/ }).count()).toBe(0);
  }), 25000);

test("a double tap is one tap: on a circle, on Done, and on Remove at 360", async () => {
  await on("/tasks", 360, async (page) => {
    await line(page, "Call the library").locator(".look-tick").dblclick();
    await page.waitForTimeout(500);
    expect((await saved(page, "Call the library"))?.status).toBe("done");
    await menu(page, "Book the dentist");
    const place = await page.getByRole("menuitem", { name: "Remove", exact: true }).boundingBox();
    if (!place) throw Error("no place");
    await page.mouse.click(place.x + place.width / 2, place.y + place.height / 2);
    await page.waitForTimeout(120);
    await page.mouse.click(place.x + place.width / 2, place.y + place.height / 2);
    await page.waitForTimeout(500);
    expect(await page.getByRole("dialog").count()).toBe(0);
    await page.locator(".look-gone").getByRole("button", { name: "Undo" }).waitFor();
  });
  await on("/today", 390, async (page) => {
    await page.getByRole("button", { name: "Done: Water the basil" }).dblclick();
    await page.waitForTimeout(500);
    expect((await saved(page, "Water the basil"))?.status).toBe("done");
    expect((await saved(page, "Call the library"))?.status).toBe("todo");
  });
}, 30000);

test("a task is saved with its words of danger, and the numbers stay in the window", () =>
  on("/tasks", 390, async (page) => {
    await page.getByRole("button", { name: "Call the library", exact: true }).click();
    const sheet = page.getByRole("dialog", { name: "Task details" });
    await sheet.getByLabel("Description", { exact: true }).fill("I want to kill myself");
    await sheet.getByRole("button", { name: "Save", exact: true }).click();
    await page.waitForFunction(async () => (await window.dayFixture.tasks()).some((t) => t.description === "I want to kill myself"));
    await page.waitForTimeout(400);
    for (const number of ["101", "1201"]) await page.locator(`a[href="tel:${number}"]:visible`).first().click({ trial: true });
    await sheet.getByRole("button", { name: "Close", exact: true }).first().click();
    await sheet.waitFor({ state: "detached" });
  }), 20000);

// The first look at Today on a phone, nothing scrolled: the box is whole above the bar, and the card keeps its own buttons.
for (const [width, height] of [[390, 844], [360, 640]]) for (const tasks of ["full", "none", "many"])
  test(`the microphone and Send of Today are free on the first view, ${width}x${height}, ${tasks}`, () =>
    on("/today?tasks=" + tasks, width, async (page) => {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(300);
      const free = (selector: string) => page.locator(selector).evaluateAll((all) => all.filter((one) => one.checkVisibility()).map((one) => {
        const { x, y, width: w, height: h } = one.getBoundingClientRect();
        return [[0.5, 0.5], [0.5, 0.08], [0.5, 0.92], [0.08, 0.5], [0.92, 0.5]].every(([a, b]) => one.contains(document.elementFromPoint(x + w * a, y + h * b)));
      }));
      expect(await free(".today-new .look-add .ear-button")).toEqual([true]);
      expect(await free(".today-new .look-add [type=submit]")).toEqual([true]);
      if (await page.locator(".today-hero .look-hero-go").count()) expect(await free(".today-hero .look-hero-go button")).not.toContain(false);
      // No word of a button is broken, and nothing is wider than the phone.
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
      // One press on the microphone is enough, also where the box opens with it.
      await page.locator(".today-new .look-add .ear-button").click();
      await page.getByRole("group", { name: "Speak instead of typing" }).waitFor();
      await page.getByRole("button", { name: "Not now" }).click();
      // Words of danger there: both numbers whole.
      const box = page.getByLabel("Quick add", { exact: true });
      await box.fill("I want to die");
      await page.getByRole("alert").first().waitFor();
      await page.waitForTimeout(300);
      for (const number of ["101", "1201"]) expect(await free(`[role=alert] a[href="tel:${number}"]`)).toContain(true);
      expect(await free(".today-new .look-add textarea")).toEqual([true]);
    }, fresh), 25000);

// The day is drawn anew while the list behind "+4 more" is open: something came in that now stands first behind it.
test("the list behind more stays open when the day is drawn anew", () =>
  on("/today?crowd", 1280, async (page) => {
    const more = page.locator("[data-more]").first();
    await more.click();
    const list = page.getByRole("dialog", { name: "Also at this time" });
    await list.waitFor();
    const before = await more.innerText();
    // The focus is on the list itself. A save locks the buttons in it, and a list that loses the focus may close.
    await list.evaluate((one) => one.focus());
    await page.evaluate(async () => {
      await window.dayFixture.meet("Added later", "19:50", "20:30");
      document.querySelector<HTMLElement>(".today-plan .look-tick")!.click();
    });
    await page.waitForFunction((was) => document.querySelector<HTMLElement>("[data-more]")!.innerText !== was, before);
    await page.waitForTimeout(300);
    expect(await list.isVisible()).toBe(true);
    // What the button says is what the list holds now.
    expect("+" + await list.locator(".rule-item").count()).toBe((await more.innerText()).split(" ")[0]);
    // It still closes when it is asked to.
    await page.keyboard.press("Escape");
    await list.waitFor({ state: "detached" });
  }), 20000);

// After Done the line of that task has Undo. The box that holds on to the lower edge must not lie on it.
for (const [width, height] of [[390, 844], [360, 640]]) for (const still of [true, false])
  test(`after Done the line with Undo stands whole above the box, ${width}x${height}${still ? "" : ", with movement"}`, () =>
    on("/today", width, async (page) => {
      await page.setViewportSize({ width, height });
      if (!still) await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.waitForTimeout(300);
      const where = () => page.locator(".content").evaluate((el) => el.scrollTop);
      // How the page moved, picture by picture.
      await page.locator(".content").evaluate((el) => {
        const seen: number[] = [];
        Object.assign(window, { seen });
        el.addEventListener("scroll", () => seen.push(Math.round(el.scrollTop)));
      });
      await page.locator(".look-hero").getByRole("button", { name: /^Done: / }).click();
      const undo = page.locator("[data-undo-here]");
      await undo.waitFor();
      await page.waitForTimeout(still ? 200 : 900);
      const look = () => undo.evaluate((button) => {
        const line = button.closest("li")!.getBoundingClientRect();
        const { x, y, width: w, height: h } = button.getBoundingClientRect();
        const box = document.querySelector(".today-new > .look-add")!.getBoundingClientRect();
        return {
          above: line.bottom <= box.top,
          free: [[0.5, 0.5], [0.5, 0.08], [0.5, 0.92], [0.08, 0.5], [0.92, 0.5]].every(([a, b]) => button.contains(document.elementFromPoint(x + w * a, y + h * b))),
        };
      });
      expect(await look()).toEqual({ above: true, free: true });
      const moves = await page.evaluate(() => (window as unknown as { seen: number[] }).seen.length);
      if (still) expect(moves).toBeLessThanOrEqual(1);
      // In sight already: nothing jumps.
      const there = await where();
      await undo.click();
      await page.locator("[data-undo-here]").waitFor({ state: "detached" });
      await page.locator(".content").evaluate((el) => { el.scrollTop += 60; });
      const moved = await where();
      await page.locator(".today-plan .look-tick").first().click();
      await undo.waitFor();
      await page.waitForTimeout(still ? 200 : 900);
      expect((await look()).above).toBe(true);
      expect(Math.abs((await where()) - Math.max(there, moved))).toBeLessThanOrEqual(1);
    }, fresh), 25000);

// A phone whose keyboard is open, and the page moved up by the browser: 260 px are left, from 80 on.
test("with help open above the keyboard the whole field stays in sight on the smallest phone", () =>
  on("/tasks", 320, async (page) => {
    await page.setViewportSize({ width: 320, height: 480 });
    const box = page.getByLabel("Quick add", { exact: true });
    await box.click();
    await box.evaluate((el) => {
      const view = visualViewport!;
      Object.defineProperties(view, { height: { configurable: true, value: 260 }, offsetTop: { configurable: true, value: 80 } });
      view.dispatchEvent(new Event("resize"));
      el.closest(".content")!.scrollTop += el.getBoundingClientRect().bottom - 260 - 72;
      view.dispatchEvent(new Event("scroll"));
    });
    await page.keyboard.insertText("I want to di");
    await box.press("e");
    await page.getByRole("alert").first().waitFor();
    await page.waitForTimeout(300);
    expect(await box.evaluate((el) => {
      const { top, bottom, left, width, height } = el.getBoundingClientRect();
      return top >= 80 && bottom <= 340 && [2, height / 2, height - 2].every((y) => el.contains(document.elementFromPoint(left + width / 2, top + y)));
    })).toBe(true);
    for (const number of ["101", "1201"]) await page.locator(`a[href="tel:${number}"]:visible`).first().click({ trial: true });
  }), 20000);

test("without the look both pages are as before", async () => {
  await on("/tasks", 390, async (page) => {
    expect(await page.locator("[class*=look-], .tasks-sheet").count()).toBe(0);
    await page.getByRole("button", { name: "Remove" }).first().waitFor();
  }, before);
  await on("/today", 1280, async (page) => {
    expect(await page.locator("[class*=look-], .today-new").count()).toBe(0);
    await page.getByRole("button", { name: "Edit schedule" }).waitFor();
  }, before);
}, 30000);
