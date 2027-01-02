// The calendar in the new look, in a real browser with the real styles and invented content.
// One sentence, moving by hand, by key and by button, others who can see, failures, midnight, zones, help.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { type Browser, chromium, expect as browserExpect, type Page } from "@playwright/test";
import { serveFixture } from "../../apps/web/components/look/serve";
import { calendar } from "../../apps/web/lib/insforge/flow/dates";
import { launchChrome } from "./launch-chrome";

setDefaultTimeout(40_000);
const fixture = join(import.meta.dir, "../../apps/web/components/calendar/look/calendar.fixture.tsx");
const seen = browserExpect.configure({ timeout: 8000 });
let browser: Browser;
let on: Awaited<ReturnType<typeof serveFixture>>;
let off: Awaited<ReturnType<typeof serveFixture>> | undefined;
beforeAll(async () => {
  on = await serveFixture(fixture, ["NEWLOOK", "CALENDARS"]);
  browser = await launchChrome({ executablePath: [chromium.executablePath(), "/usr/bin/chromium", "/usr/bin/google-chrome"].find(existsSync), args: ["--no-sandbox"] });
}, 120_000);
afterAll(async () => { await browser?.close(); on?.stop(); off?.stop(); });

// biome-ignore lint/suspicious/noExplicitAny: the fixture's own names on window
type Win = any;
const israel = calendar("Asia/Jerusalem");
/** Sunday 3 January 2027, six minutes to eleven in Israel, unless a test says otherwise. */
async function show(query = "", { width = 1280, height = 900, now = israel.at("2027-01-03", "10:54"), site = on } = {}) {
  const page = await browser.newPage({ viewport: { width, height }, timezoneId: "Asia/Jerusalem", locale: "en-GB", hasTouch: width < 600 });
  page.setDefaultTimeout(8000);
  await page.clock.setFixedTime(now);
  await page.goto(site.url + "?" + query);
  await page.waitForFunction(() => (window as Win).calendarFixture);
  if (site === on) await page.locator(".cal-sheet").waitFor();
  return page;
}
const radio = (page: Page, name: string) => page.getByRole("radio", { name, exact: true });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const event = (page: Page, name: string) => page.locator(".cal-hours .cal-event").filter({ hasText: name }).first();
const say = (page: Page) => page.getByLabel("Tell Tempo what is on");
const rows = (page: Page) => page.evaluate(() => (window as Win).calendarFixture.events()) as Promise<{ title: string; startsAtMs: number; endsAtMs: number; startDate?: string }[]>;
async function hours(page: Page, title: string, zone = israel) {
  const row = (await rows(page)).find((one) => one.title.startsWith(title));
  return row && `${zone.date(row.startsAtMs)} ${zone.time(row.startsAtMs)}-${zone.time(row.endsAtMs)}`;
}
const told = (page: Page) => page.locator(".look-notice");

describe("views", () => {
  test("Day and 3 days first, the last one comes back, and a phone has a list for a week", async () => {
    const page = await show("", { width: 390, height: 844 });
    expect(await page.getByRole("radiogroup", { name: "Calendar view" }).getByRole("radio").allTextContents()).toEqual(["Day", "3 days", "Week", "Month"]);
    await seen(radio(page, "Day")).toBeChecked();
    await radio(page, "3 days").click();
    await seen(page.locator(".cal-dayhours")).toHaveCount(3);
    await radio(page, "Week").click();
    await seen(page.locator(".cal-days > li")).toHaveCount(7);
    await page.evaluate(() => (window as Win).calendarFixture.open("/tasks"));
    await seen(page.locator(".cal-new")).toHaveCount(0);
    await page.evaluate(() => (window as Win).calendarFixture.open("/calendar"));
    await seen(radio(page, "Week")).toBeChecked();
    await page.close();
  });
  test("a month on a phone has dots and opens the day", async () => {
    const page = await show("", { width: 390, height: 844 });
    await radio(page, "Month").click();
    const day = page.getByRole("button", { name: "Tuesday 5 January, 5 things. Open the day.", exact: true });
    await seen(day.locator(".cal-dots i")).toHaveCount(3);
    await day.click();
    await seen(radio(page, "Day")).toBeChecked();
    await seen(button(page, "Tuesday 5 January. Choose another day")).toBeVisible();
    await page.close();
  });
  test("the week starts as it is set", async () => {
    for (const [week, first] of [["0", "Sun"], ["1", "Mon"], ["6", "Sat"]]) {
      const page = await show("week=" + week);
      await radio(page, "Week").click();
      await seen(page.locator(".cal-dayhead").first()).toContainText(first);
      await page.close();
    }
  });
  test("with the switch off there is the calendar of before, and nothing of this one", async () => {
    off = await serveFixture(fixture, ["CALENDARS"]);
    const page = await show("", { site: off });
    await seen(button(page, "Add event").or(page.getByRole("button", { name: "New", exact: true }))).toBeVisible();
    await seen(page.locator("fieldset.cal .cal-views")).toBeVisible();
    await seen(page.locator(".cal-new, .look-segment, .look-message")).toHaveCount(0);
    await page.close();
  });
});

// As in the sample: the first thing of the day is at the top, or the hour before this one when that comes first.
describe("the hours open where the day begins", () => {
  const top = (page: Page) => page.locator(".cal-hours").evaluate((el) => {
    const nine = el.querySelectorAll<HTMLElement>(".cal-dayhours:first-of-type .cal-hour-line, .cal-hour-line")[9];
    return el.scrollTop && Math.round(((el.scrollTop + 14) / (nine.offsetTop / 9)) * 4) / 4;
  });
  for (const [width, height] of [[390, 844], [1280, 900]]) {
    test(`today and other days, ${width}`, async () => {
      for (const [query, clock, hour] of [
        ["", "10:54", 9], ["", "15:20", 9], ["", "07:40", 6], ["empty", "14:10", 13], ["empty", "00:20", 0], ["away", "10:54", 9], ["live", "10:54", 9],
      ] as const) {
        const page = await show(query, { width, height, now: israel.at("2027-01-03", clock) });
        await seen.poll(() => top(page), { message: `${query || "full"} ${clock}` }).toBe(hour);
        await page.close();
      }
      const page = await show("", { width, height });
      for (const hour of [9, 9, 10]) {
        await button(page, "Day after").click();
        await seen.poll(() => top(page)).toBe(hour);
      }
      await page.close();
      const free = await show("empty", { width, height });
      await button(free, "Day after").click();
      await seen.poll(() => top(free)).toBe(8);
      await free.close();
    });
  }
  test("who has moved the hours stays there when something new comes in", async () => {
    const page = await show("live", { width: 390, height: 844 });
    await seen.poll(() => top(page)).toBe(9);
    await page.locator(".cal-hours").hover();
    await page.mouse.wheel(0, 300);
    await seen.poll(() => top(page)).toBeGreaterThan(12);
    const there = await top(page);
    await page.setViewportSize({ width: 390, height: 700 });
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await page.waitForTimeout(600);
    expect(await top(page)).toBe(there);
    await page.close();
  });
});

describe("one sentence", () => {
  test("it says what it understood, writes only after yes, and can be undone", async () => {
    const page = await show();
    const before = (await rows(page)).length;
    await say(page).fill("dentist Thursday at 3");
    await seen(page.locator(".cal-says")).toContainText("Dentist. Thursday 7 January, 15:00 to 16:00.");
    await say(page).press("Enter");
    await seen(button(page, "Yes, put it in")).toBeFocused();
    expect((await rows(page)).length).toBe(before);
    await button(page, "Yes, put it in").click();
    await seen(told(page)).toContainText("Dentist is in: Thursday at 15:00.");
    await seen(say(page)).toHaveValue("");
    expect((await rows(page)).length).toBe(before + 1);
    await told(page).getByRole("button", { name: "Undo" }).click();
    await seen.poll(async () => (await rows(page)).length).toBe(before);
    await page.close();
  });
  test("the words stay when saving fails and when somebody goes away", async () => {
    const page = await show();
    await page.evaluate(() => { (window as Win).calendarFixture.state.write = "fail"; });
    await say(page).fill("dentist Thursday at 3");
    await button(page, "Yes, put it in").click();
    await seen(told(page)).toContainText("Couldn’t confirm the save");
    await seen(say(page)).toHaveValue("dentist Thursday at 3");
    await page.evaluate(() => (window as Win).calendarFixture.open("/tasks"));
    await seen(page.locator(".cal-new")).toHaveCount(0);
    await page.evaluate(() => (window as Win).calendarFixture.open("/calendar"));
    await seen(say(page)).toHaveValue("dentist Thursday at 3");
    await page.evaluate(() => { (window as Win).calendarFixture.state.write = ""; });
    await button(page, "Yes, put it in").click();
    await seen(say(page)).toHaveValue("");
    expect((await rows(page)).filter((row) => row.title === "Dentist").length).toBe(2);
    await page.close();
  });
  test("closing the form keeps what was typed in it", async () => {
    const page = await show();
    await button(page, "New event").click();
    await page.getByLabel("What is it", { exact: true }).fill("Choir");
    await button(page, "Close").click();
    await seen(told(page)).toContainText("Your words are kept.");
    await button(page, "New event").click();
    await seen(page.getByLabel("What is it", { exact: true })).toHaveValue("Choir");
    await page.close();
  });
  test("Change opens the form with everything in it", async () => {
    const page = await show();
    await say(page).fill("dentist at Weizmann Street Thursday at 3");
    await button(page, "Change").click();
    const form = page.getByRole("dialog");
    await seen(form.getByLabel("What is it", { exact: true })).toHaveValue("Dentist");
    await seen(form.getByLabel("Place, if there is one")).toHaveValue("Weizmann Street");
    await seen(form.getByRole("button", { name: "From: 15:00" })).toBeVisible();
    await seen(form.getByRole("button", { name: "Until: 16:00" })).toBeVisible();
    await seen(form.getByRole("button", { name: /Day: Thu,? 7 January 2027/ })).toBeVisible();
    await page.close();
  });
  test("it moves something by its name", async () => {
    const page = await show();
    await say(page).fill("move lunch to 2pm");
    await seen(page.locator(".cal-says")).toContainText("Move Lunch with Mum to Sunday 3 January, 14:00?");
    await button(page, "Yes, move it").click();
    await seen.poll(() => hours(page, "Lunch")).toBe("2027-01-03 14:00-15:00");
    await page.close();
  });
  test("words of danger bring the numbers, never an appointment, and nothing lies over them", async () => {
    for (const words of ["I want to kill myself tomorrow at 3", "אני רוצה למות מחר ב-15:00"]) {
      const page = await show("", { width: 390, height: 844 });
      await say(page).fill(words);
      const number = page.locator('a[href="tel:1201"]').first();
      await seen(number).toBeVisible();
      await seen(button(page, "Yes, put it in")).toHaveCount(0);
      await say(page).press("Enter");
      await seen(button(page, "Yes, put it in")).toHaveCount(0);
      for (const tel of ["101", "1201"]) {
        expect(await page.evaluate((to) => [...document.querySelectorAll<HTMLElement>(`a[href="tel:${to}"]`)].some((link) => {
          const box = link.getBoundingClientRect();
          return box.width > 0 && link.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
        }), tel)).toBe(true);
      }
      await page.close();
    }
  });
});

test("a sentence without an hour asks for one, and nothing is put on the whole day", async () => {
  const page = await show("");
  const before = (await rows(page)).length;
  await say(page).fill("Yoga tomorrow sometime after work");
  await seen(page.locator(".cal-says")).toContainText("What time?");
  await seen(button(page, "Yes, put it in")).toHaveCount(0);
  await say(page).fill("Yoga tomorrow sometime after work at 6 pm");
  await button(page, "Yes, put it in").click();
  await seen.poll(() => hours(page, "Yoga")).toBe("2027-01-04 18:00-19:00");
  expect((await rows(page)).length).toBe(before + 1);
  await page.close();
});
test("words of danger in the name or the place of an event are never saved, and help stays until they change", async () => {
  for (const [words, field] of [["I want to die", "What is it"], ["אני רוצה למות", "What is it"], ["I want to kill myself", "Place, if there is one"], ["בלעתי את כל הקופסה", "Place, if there is one"]]) {
    const page = await show("", { width: 390, height: 844 });
    const before = (await rows(page)).length;
    await page.locator(".cal-add").click();
    await page.getByLabel("What is it", { exact: true }).fill("Dinner");
    await page.getByLabel(field, { exact: true }).fill(words);
    await button(page, "Save").click();
    const numbers = page.getByRole("dialog").getByRole("alert").locator('a[href^="tel:"]');
    await seen(numbers.first()).toBeVisible();
    for (const number of ["101", "1201"]) await page.getByRole("dialog").locator(`a[href="tel:${number}"]:visible`).first().click({ trial: true });
    expect([words, (await rows(page)).length]).toEqual([words, before]);
    await seen(page.getByLabel(field, { exact: true })).toHaveValue(words);
    await button(page, "Save").click();
    expect((await rows(page)).length).toBe(before);
    await page.getByLabel(field, { exact: true }).fill("Supper");
    await seen(page.getByRole("dialog").getByRole("alert")).toHaveCount(0);
    await button(page, "Save").click();
    await seen.poll(async () => (await rows(page)).length).toBe(before + 1);
    await page.close();
  }
});

// An event is taken away elsewhere while somebody changes it. Its words come back with the next new event of that day. Closing
// that form keeps what is written in it, like every other form of the calendar, and asks nothing.
test("words typed over those of an event that was taken away stay when the form is closed at once", async () => {
  const page = await show("live", { width: 390, height: 844 });
  const asked: string[] = [];
  page.on("dialog", (dialog) => { asked.push(dialog.message()); void dialog.accept(); });
  const field = () => page.getByRole("dialog").getByLabel("What is it", { exact: true });
  const [lunch] = (await page.evaluate(() => (window as Win).calendarFixture.events())).filter((one: { title: string }) => one.title.startsWith("Lunch"));
  await event(page, "Lunch").click();
  await button(page, "Change").click();
  await field().fill("Lunch in the garden");
  await page.evaluate((id) => (window as Win).calendarFixture.takeAway(id), lunch._id);
  await page.evaluate(() => (window as Win).calendarFixture.open("/tasks"));
  await seen(page.locator(".cal-new")).toHaveCount(0);
  await page.evaluate(() => (window as Win).calendarFixture.open("/calendar"));
  await seen(page.getByText(/An event was removed/).first()).toBeVisible();
  // Nothing is waited for between these presses but the form itself.
  await button(page, "New event").first().click();
  await seen(field()).toHaveValue("Lunch in the garden");
  await field().fill("Walk by the sea");
  await button(page, "Close").click();
  await seen(field()).toHaveCount(0);
  await button(page, "New event").first().click();
  await seen(field()).toHaveValue("Walk by the sea");
  expect(asked).toEqual([]);
  await page.close();
});

for (const [width, height] of [[390, 844], [1280, 900]]) test(`time kept for yourself keeps its words when the form is closed, until they are thrown away, ${width}`, async () => {
  const page = await show("live", { width, height });
  const asked: string[] = [];
  page.on("dialog", (dialog) => { asked.push(dialog.message()); void dialog.accept(); });
  const open = async () => {
    await button(page, "More for the calendar").click();
    await page.getByRole("menuitem", { name: "Keep time for yourself" }).click();
  };
  const what = () => page.getByRole("dialog").getByLabel("What is it", { exact: true });
  await open();
  await what().fill("Read by the window");
  await button(page, "Close").click();
  await seen(what()).toHaveCount(0);
  await open();
  await seen(what()).toHaveValue("Read by the window");
  await page.keyboard.press("Escape");
  await seen(what()).toHaveCount(0);
  await page.evaluate(() => (window as Win).calendarFixture.open("/tasks"));
  await seen(page.locator(".cal-new")).toHaveCount(0);
  await page.evaluate(() => (window as Win).calendarFixture.open("/calendar"));
  await open();
  await seen(what()).toHaveValue("Read by the window");
  // On purpose, and then they are gone.
  await button(page, "Discard draft").click();
  await seen(what()).toHaveCount(0);
  await open();
  await seen(what()).toHaveValue("");
  expect(asked).toEqual([]);
  await page.close();
});

describe("moving", () => {
  test("letting go near the lower edge moves as far as the hand went, and staying there goes on", async () => {
    const page = await show("live", { width: 1280, height: 900 });
    const scroller = page.locator(".cal-hours");
    const place = async () => {
      // The event stands so that one hour further is inside the last strip above the edge.
      await scroller.evaluate((el) => {
        const one = [...el.querySelectorAll<HTMLElement>(".cal-event")].find((event) => event.textContent?.includes("Call the bank"))!;
        el.scrollTop += one.getBoundingClientRect().top - el.getBoundingClientRect().bottom + 90;
      });
      const box = (await event(page, "Call the bank").boundingBox())!;
      return { x: box.x + 60, y: box.y + box.height / 2 };
    };
    const hour = await page.evaluate(() => document.querySelectorAll<HTMLElement>(".cal-hour-line")[1].offsetTop);
    await scroller.hover();
    const from = await place();
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    for (const part of [0.3, 0.7, 1, 1]) await page.mouse.move(from.x, from.y + hour * part);
    await page.mouse.up();
    await seen.poll(() => hours(page, "Call the bank")).toBe("2027-01-03 15:00-15:15");
    // Who stays at the edge goes further down the day.
    const again = await place();
    const top = await scroller.evaluate((el) => el.scrollTop);
    await page.mouse.move(again.x, again.y);
    await page.mouse.down();
    const edge = (await scroller.boundingBox())!;
    for (let i = 0; i < 12; i++) {
      await page.mouse.move(again.x, edge.y + edge.height - 20 + (i % 2));
      await page.waitForTimeout(60);
    }
    await page.keyboard.press("Escape");
    await page.mouse.up();
    expect(await scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(top + 30);
    await page.close();
  });

  test("by hand, with a place shown before it lands, and back again", async () => {
    const page = await show();
    const box = (await event(page, "Dentist").boundingBox())!;
    await page.mouse.move(box.x + 60, box.y + 20);
    await page.mouse.down();
    await page.mouse.move(box.x + 64, box.y + 20 + 144, { steps: 6 });
    await seen(page.locator(".cal-ghost")).toContainText("13:30 to 14:30");
    expect(await hours(page, "Dentist")).toBe("2027-01-03 11:30-12:30");
    await page.mouse.up();
    await seen(told(page)).toContainText("Dentist: today at 13:30.");
    expect(await hours(page, "Dentist")).toBe("2027-01-03 13:30-14:30");
    // The press that ends a move does not open the event.
    await seen(page.getByRole("dialog")).toHaveCount(0);
    await told(page).getByRole("button", { name: "Undo" }).click();
    await seen.poll(() => hours(page, "Dentist")).toBe("2027-01-03 11:30-12:30");
    await page.close();
  });
  test("Escape lets go without a change", async () => {
    const page = await show();
    const box = (await event(page, "Dentist").boundingBox())!;
    await page.mouse.move(box.x + 60, box.y + 20);
    await page.mouse.down();
    await page.mouse.move(box.x + 64, box.y + 200, { steps: 5 });
    await seen(page.locator(".cal-ghost")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await seen(page.locator(".cal-ghost")).toHaveCount(0);
    expect(await hours(page, "Dentist")).toBe("2027-01-03 11:30-12:30");
    await page.close();
  });
  test("its lower edge makes it longer", async () => {
    const page = await show();
    const box = (await event(page, "Plan the launch").boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height - 4);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height + 34, { steps: 5 });
    await page.mouse.up();
    await seen.poll(() => hours(page, "Plan")).toBe("2027-01-03 09:00-11:00");
    await page.close();
  });
  test("a finger holds first, and only then it moves", async () => {
    const page = await show("", { width: 390, height: 844 });
    const box = (await event(page, "Plan the launch").boundingBox())!;
    const touch = await page.context().newCDPSession(page);
    const at = (type: string, y: number) => touch.send("Input.dispatchTouchEvent", { type: type as "touchStart", touchPoints: type === "touchEnd" ? [] : [{ x: box.x + 80, y }] });
    await at("touchStart", box.y + 30);
    await page.waitForTimeout(500);
    for (const step of [20, 40, 54]) await at("touchMove", box.y + 30 + step);
    await seen(page.locator(".cal-ghost")).toBeVisible();
    await at("touchEnd", 0);
    await seen.poll(() => hours(page, "Plan")).toBe("2027-01-03 09:45-11:15");
    await page.close();
  });
  test("with the keyboard, and with buttons in the event", async () => {
    const page = await show();
    await event(page, "Plan the launch").focus();
    await page.keyboard.press("Shift+ArrowDown");
    await seen.poll(() => hours(page, "Plan")).toBe("2027-01-03 09:15-10:45");
    await event(page, "Plan the launch").focus();
    await page.keyboard.press("Alt+ArrowDown");
    await seen.poll(() => hours(page, "Plan")).toBe("2027-01-03 09:15-11:00");
    await event(page, "Plan the launch").click();
    await button(page, "15 min earlier").click();
    await seen.poll(() => hours(page, "Plan")).toBe("2027-01-03 09:00-10:45");
    await button(page, "15 min shorter").click();
    await seen.poll(() => hours(page, "Plan")).toBe("2027-01-03 09:00-10:30");
    await button(page, "Day after").click();
    await seen.poll(() => hours(page, "Plan")).toBe("2027-01-04 09:00-10:30");
    await page.close();
  });
  test("when others can see it, a question comes first", async () => {
    const page = await show("live&shared");
    await event(page, "Board meeting").waitFor();
    await event(page, "Plan the launch").focus();
    await page.keyboard.press("Shift+ArrowDown");
    const question = page.getByRole("dialog", { name: "One question" });
    await seen(question).toContainText("People who have your calendar address will see it.");
    expect(await hours(page, "Plan")).toBe("2027-01-03 09:00-10:30");
    await question.getByRole("button", { name: "No, leave it" }).click();
    expect(await hours(page, "Plan")).toBe("2027-01-03 09:00-10:30");
    await event(page, "Plan the launch").focus();
    await page.keyboard.press("Shift+ArrowDown");
    await question.getByRole("button", { name: "Yes", exact: true }).click();
    await seen.poll(() => hours(page, "Plan")).toBe("2027-01-03 09:15-10:45");
    await page.close();
  });
  test("when others can see it, the form asks too, and a no keeps the words", async () => {
    const page = await show("live&shared");
    await event(page, "Board meeting").waitFor({ state: "attached" });
    await event(page, "Call the bank").click();
    await button(page, "Change").click();
    await page.getByLabel("What is it", { exact: true }).fill("Visit the bank");
    await button(page, "Save").click();
    const question = page.getByRole("dialog", { name: "One question" });
    await seen(question).toContainText("will see this change");
    await question.getByRole("button", { name: "No, leave it" }).click();
    await seen(page.getByText("Nothing is saved yet. Your words are still here.")).toBeVisible();
    await seen(page.getByLabel("What is it", { exact: true })).toHaveValue("Visit the bank");
    expect(await hours(page, "Call the bank")).toBe("2027-01-03 14:00-14:15");
    await page.close();
  });
  test("the next step right after Undo counts, also when the server answers late", async () => {
    const page = await show("live");
    await event(page, "Plan the launch").focus();
    await page.keyboard.press("Shift+ArrowDown");
    await seen.poll(() => hours(page, "Plan")).toBe("2027-01-03 09:15-10:45");
    await page.evaluate(() => { (window as Win).calendarFixture.state.late = 600; });
    await told(page).getByRole("button", { name: "Undo" }).click();
    await seen.poll(() => hours(page, "Plan")).toBe("2027-01-03 09:00-10:30");
    await event(page, "Plan the launch").click();
    await button(page, "15 min longer").click();
    await seen.poll(() => hours(page, "Plan")).toBe("2027-01-03 09:00-10:45");
    await page.close();
  });
  test("the next step counts also when the list still tells the time from before the last two steps", async () => {
    const page = await show("live");
    await page.evaluate(() => { (window as Win).calendarFixture.state.behind = true; });
    await event(page, "Plan the launch").focus();
    await page.keyboard.press("Shift+ArrowDown");
    await seen.poll(() => hours(page, "Plan")).toBe("2027-01-03 09:15-10:45");
    await told(page).getByRole("button", { name: "Undo" }).click();
    await seen.poll(() => hours(page, "Plan")).toBe("2027-01-03 09:00-10:30");
    await page.waitForTimeout(400);
    await event(page, "Plan the launch").click();
    await button(page, "15 min longer").click();
    await seen.poll(() => hours(page, "Plan")).toBe("2027-01-03 09:00-10:45");
    await page.close();
  });
  test("the buttons of an open event stay where they are when a notice comes", async () => {
    const page = await show("", { width: 390, height: 844 });
    await event(page, "Plan the launch").click();
    const longer = button(page, "15 min longer");
    // After the window has come up.
    await longer.click({ trial: true });
    const before = await longer.boundingBox();
    await longer.click();
    await seen(told(page)).toContainText("Plan the launch:");
    expect((await longer.boundingBox())?.y).toBeCloseTo(before!.y, 0);
    await page.close();
  });
  test("taking an event out can be undone", async () => {
    const page = await show();
    await event(page, "Call the bank").click();
    await button(page, "Remove").click();
    await seen(told(page)).toContainText("Call the bank is removed.");
    await seen(event(page, "Call the bank")).toHaveCount(0);
    await told(page).getByRole("button", { name: "Undo" }).click();
    await seen(event(page, "Call the bank")).toBeVisible();
    await page.close();
  });
  test("a change in the form can be undone", async () => {
    const page = await show();
    await event(page, "Call the bank").click();
    await button(page, "Change").click();
    await page.getByLabel("What is it", { exact: true }).fill("Visit the bank");
    await button(page, "Save").click();
    await seen(told(page)).toContainText("Visit the bank is changed.");
    await told(page).getByRole("button", { name: "Undo" }).click();
    await seen(event(page, "Call the bank")).toBeVisible();
    await page.close();
  });
});

describe("calendars from elsewhere", () => {
  test("they open with the first press", async () => {
    const page = await show("live");
    await button(page, "My other calendars").click();
    await seen(page.getByRole("dialog").getByText("Work calendar").first()).toBeVisible();
    await page.close();
  });
  test("what can only be read says so, and stays where it is", async () => {
    const page = await show("live");
    const meeting = event(page, "Board meeting");
    await meeting.scrollIntoViewIfNeeded();
    await seen(meeting).toHaveAccessibleName(/read only/);
    await meeting.focus();
    await page.keyboard.press("Shift+ArrowDown");
    // Not even a try: no notice that it stays.
    await page.waitForTimeout(400);
    await seen(told(page)).toHaveCount(0);
    await meeting.click();
    await seen(page.getByRole("dialog")).toContainText("From Work calendar. Tempo can only read it");
    await seen(button(page, "15 min later")).toHaveCount(0);
    expect(await page.evaluate(() => (window as Win).calendarFixture.state.sent.filter((one: string) => one.endsWith(" move")).length)).toBe(0);
    await page.close();
  });
  test("when they do not answer, the person's own events stay and it can be tried again", async () => {
    const page = await show("live&others=fail");
    await seen(page.getByRole("alert")).toContainText("Your other calendars did not answer. Your own events are all here.");
    await seen(event(page, "Plan the launch")).toBeVisible();
    await page.evaluate(() => { (window as Win).calendarFixture.state.others = ""; });
    await button(page, "Try again").click();
    await seen(event(page, "Board meeting")).toBeAttached();
    await seen(page.getByRole("alert")).toHaveCount(0);
    await page.close();
  });
});

test("the words in the box are 4.5 to 1 where it lies on the sun or the moon", async () => {
  for (const theme of ["light", "dark"]) {
    const page = await show("");
    await page.evaluate((night) => {
      document.documentElement.dataset.theme = night;
      document.querySelector(".tf")?.setAttribute("data-zen-theme", night);
    }, theme);
    // The figure asks something, so the box is short and stands in the middle of the disc.
    await seen(page.locator(".cal-says .look-choice").first()).toBeVisible();
    await page.waitForTimeout(400);
    const box = (await say(page).boundingBox())!;
    const disc = (await page.locator(".look-disc").boundingBox())!;
    expect(box.x).toBeLessThan(disc.x + disc.width);
    const ink = await say(page).evaluate((el) => getComputedStyle(el, "::placeholder").color);
    // Only the glass, without the words on it.
    await say(page).evaluate((el: HTMLTextAreaElement) => { el.placeholder = ""; });
    const picture = (await page.screenshot({ clip: { x: box.x + 16, y: box.y + 14, width: Math.min(box.width - 32, 180), height: box.height - 28 } })).toString("base64");
    const least = await page.evaluate(async ([data, words]) => {
      const image = new Image();
      image.src = "data:image/png;base64," + data;
      await image.decode();
      const canvas = Object.assign(document.createElement("canvas"), { width: image.width, height: image.height });
      const pen = canvas.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
      const light = (at: number, dots: Uint8ClampedArray) => [0.2126, 0.7152, 0.0722].reduce((sum, part, i) => {
        const v = dots[at + i] / 255;
        return sum + part * (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      }, 0.05);
      pen.fillStyle = words;
      pen.fillRect(0, 0, 1, 1);
      const word = light(0, pen.getImageData(0, 0, 1, 1).data);
      pen.drawImage(image, 0, 0);
      const dots = pen.getImageData(0, 0, canvas.width, canvas.height).data;
      let worst = 99;
      for (let i = 0; i < dots.length; i += 4) { const under = light(i, dots); worst = Math.min(worst, Math.max(under, word) / Math.min(under, word)); }
      return worst;
    }, [picture, ink] as const);
    expect([theme, least >= 4.5, least.toFixed(2)]).toEqual([theme, true, least.toFixed(2)]);
    await page.close();
  }
});

describe("loading and failing", () => {
  test("what is known stays, with one sentence and Try again", async () => {
    const page = await show("live&range=fail");
    await seen(page.getByRole("alert")).toContainText("I couldn’t check for changes. This is what I know so far.");
    await seen(event(page, "Plan the launch")).toBeVisible();
    await page.evaluate(() => { (window as Win).calendarFixture.state.range = ""; });
    await button(page, "Try again").click();
    await seen(page.getByRole("alert")).toHaveCount(0);
    await page.close();
  });
  test("slow is not empty", async () => {
    const page = await show("range=slow");
    await seen(page.getByText("Checking for changes…")).toBeVisible();
    await seen(event(page, "Plan the launch")).toBeVisible();
    await page.close();
  });
  test("an open day has one kind line and one button", async () => {
    const page = await show("empty");
    await seen(page.getByRole("heading", { name: "An open day" })).toBeVisible();
    await button(page, "Put something in").click();
    await seen(page.getByRole("dialog", { name: "New event" })).toBeVisible();
    await page.close();
  });
});

describe("time", () => {
  test("over midnight it stands on both days", async () => {
    const page = await show();
    await button(page, "Day after").click();
    await button(page, "Day after").click();
    await button(page, "Day after").click();
    await seen(event(page, "Film night")).toHaveAccessibleName(/23:00 to 1:00/);
    await button(page, "Day after").click();
    await seen(event(page, "Film night")).toBeAttached();
    await page.close();
  });
  test("an earlier hour in the form means the next day", async () => {
    const page = await show("empty");
    await button(page, "New event").click();
    await page.getByLabel("What is it", { exact: true }).fill("Night train");
    const pick = async (field: RegExp, time: string) => {
      await page.getByRole("button", { name: field }).click();
      await page.getByPlaceholder("Or type 9:40").fill(time);
      await page.getByPlaceholder("Or type 9:40").press("Enter");
    };
    await pick(/^From/, "23:00");
    await pick(/^Until/, "1:30");
    await seen(page.getByRole("button", { name: /Ends on: Mon,? 4 January/ })).toBeVisible();
    await button(page, "Save").click();
    await seen.poll(() => hours(page, "Night train")).toBe("2027-01-03 23:00-01:30");
    await page.close();
  });
  test("the night the clock changes: one hour less to see, and the same hour on the clock", async () => {
    // Israel, Friday 26 March 2027: after 01:59 comes 03:00.
    const page = await show("empty", { now: israel.at("2027-03-26", "09:00") });
    expect(await page.locator(".cal-dayhours").evaluate((one) => one.getBoundingClientRect().height)).toBeCloseTo(23 * 72, 0);
    await say(page).fill("feed the cat today at 2:30 am");
    await seen(page.locator(".cal-says")).toContainText("That time does not exist on this day.");
    await say(page).fill("walk from 1 am to 4 am on 27 March");
    await seen(page.locator(".cal-says")).toContainText("1:00 to 4:00");
    await page.close();
  });
  test("another zone than the one of the device", async () => {
    const york = calendar("America/New_York");
    const page = await show("zone=America/New_York", { now: york.at("2027-01-03", "10:54") });
    await seen(page.locator(".cal-rednow")).toHaveText("Now, 10:54");
    await say(page).fill("call tomorrow at 9");
    await button(page, "Yes, put it in").click();
    await seen.poll(() => hours(page, "Call", york)).toContain("2027-01-0");
    expect((await rows(page)).some((row) => row.title === "Call" && york.date(row.startsAtMs) === "2027-01-04" && york.time(row.startsAtMs) === "09:00")).toBe(true);
    await page.close();
  });
});

test("nothing is wider than the screen, and every control can be pressed: 390 and 1280, normal and double text", async () => {
  for (const [width, height] of [[390, 844], [1280, 900]])
    for (const size of ["100", "200"]) {
      const page = await show("size=" + size, { width, height });
      for (const view of ["Day", "3 days", "Week", "Month"]) {
        await radio(page, view).click();
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
        const small = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".cal-top button, .cal-line button, .cal-talk button, .cal-daysign, .cal-entry")].filter((one) => one.offsetParent).filter((one) => {
          const after = getComputedStyle(one, "::after");
          const more = after.content !== "none" && after.position === "absolute" ? -2 * Number.parseFloat(after.top || "0") : 0;
          return one.getBoundingClientRect().height + Math.max(0, more) < 47.5;
        }).map((one) => one.outerHTML.slice(0, 120)));
        expect(small).toEqual([]);
      }
      await page.close();
    }
});
