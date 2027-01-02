// What a new person sees at once: one sheet, a calendar that fills it, hours that can be read and are written one way,
// no evening words in the morning, and a coach that asks for words only after Send. The whole Workspace, real Chrome.
// TEMPO_FIRST_LOOK_PICTURES=<folder outside the repo> also saves Today, Calendar and Coach at 390 and 1280, light and dark.
import { fixtureScript } from "./fixture-script";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Browser, chromium, expect as browserExpect, type Page } from "@playwright/test";
import { spawnSync } from "bun";
import { calendar, shift } from "../../apps/web/lib/insforge/flow/dates";
import { words } from "../../apps/web/lib/time/words";
import { launchChrome } from "./launch-chrome";

const web = join(import.meta.dir, "../../apps/web");
const flow = join(web, "components/flow");
const read = (path: string) => readFileSync(path, "utf8");
const seen = browserExpect.configure({ timeout: 15000 });
const folder = process.env.TEMPO_FIRST_LOOK_PICTURES;

const fixture = `
  /** @jsxRuntime classic */
  /** @jsx React.createElement */
  import React from "${web}/node_modules/react";
  import { createRoot } from "${web}/node_modules/react-dom/client";
  import { LocaleProvider } from "${web}/components/providers/LocaleProvider";
  import { ThemeProvider } from "${web}/components/providers/ThemeProvider";
  import { uuid } from "${web}/lib/insforge/flow/contract";
  import { calendar } from "${web}/lib/insforge/flow/dates";
  import { practice } from "${web}/lib/insforge/flow/practice";
  import { Workspace } from "${flow}/App";
  const zone = "Asia/Jerusalem";
  window.start = async ({ path, theme = "light", mock = false, reach = [], tasks = ["Invoice", "\\u05dc\\u05e7\\u05e0\\u05d5\\u05ea \\u05d7\\u05dc\\u05d1"], block, card, eveningAt = "20:30" }) => {
    const { client: c, account, signOut } = practice();
    const uid = account.user.id, cal = calendar(zone), day = cal.date(), at = (t) => cal.at(day, t);
    account.profile = await c.updateProfile(uid, { onboardedAt: 1, name: "Dana" });
    await c.create(uid, "user_preferences", { timeZone: zone, theme });
    for (const title of tasks) await c.create(uid, "tasks", { id: uuid(), title, status: "todo", priority: "medium", dueAt: at("00:00") });
    if (block) await c.writeTimeBlock(uid, { action: "create", id: uuid(), localDate: day, title: "Read", startMinute: 540, durationMinutes: 60, startsAtMs: at("09:00"), endsAtMs: at("10:00"), kind: "focus" });
    const cards = card ? [{ id: "c1", kind: "block", title: "Tape", confidence: .75, why: null, from: { area: "coach", id: "today:" + day }, status: "pending", createdAt: 1, undoUntil: null,
      payload: { title: "Tape", localDate: day, startMinute: 1290, durationMinutes: 15, startsAtMs: at("21:30"), endsAtMs: at("21:45") } }] : [];
    window.asked = 0;
    window.fetch = async (url, init) => {
      const u = String(url), b = init?.body ? JSON.parse(init.body) : {}, J = (x) => Response.json(x);
      if (u.endsWith("/today") && b.op === "open_day")
        return J({ plan: { date: b.date, timezone: zone, doneKeys: [], mood: null, mode: "normal", undoUntil: null }, blocks: [], tasks: [], load: { minutes: 0, limit: 240 } });
      if (u.endsWith("/today") && b.op === "range")
        return J({ blocks: (await c.list(uid, "time_blocks")).map((r) => ({ ...r, id: r._id, version: r.updatedAt })), events: [] });
      if (b.op === "proposals.list") return J({ proposals: cards });
      if (u.endsWith("/habits")) return J({ day, items: [], removed: [], keep: null, seen: null, mood: null, blocks: [] });
      if (u.endsWith("/reach")) return J(b.op === "inbox" ? { items: reach } : { settings: { timezone: zone, pausedUntil: null, eveningAt }, here: false });
      if (b.op === "ask") window.asked++;
      return J({ chats: [], proposals: [] });
    };
    const root = createRoot(document.body);
    window.go = (path) => root.render(<LocaleProvider><ThemeProvider><Workspace session={{ status: "approved", client: c, account }} mock={mock} path={path} exit={signOut} invalidate={signOut} /></ThemeProvider></LocaleProvider>);
    window.go(path);
  };
`;

let browser: Browser;
let js = "";
let css = "";
beforeAll(async () => {
  const made = mkdtempSync(join(tmpdir(), "wave-first-look-"));
  try {
    writeFileSync(join(made, "fixture.tsx"), fixture);
    const bundle = spawnSync([
      process.execPath, "build", join(made, "fixture.tsx"), "--target", "browser", "--minify", "--loader", ".css:text",
      "--define", 'process.env={"NODE_ENV":"production"}', "--tsconfig-override", join(web, "tsconfig.json"),
    ], { cwd: web });
    if (!bundle.success) throw new Error(bundle.stderr.toString());
    js = bundle.stdout.toString();
  } finally {
    rmSync(made, { recursive: true });
  }
  const load = createRequire(join(web, "package.json"));
  const from = join(web, "app/globals.css");
  const inline = (file: string): string => read(file).replace(/@import "(\..*?)";/g, (_, p) => inline(join(file, "..", p)));
  const tailwind = await load("postcss")([load("@tailwindcss/postcss")({ base: web })]).process(read(from), { from });
  css = [tailwind.css, read(join(web, "../../packages/ui/src/theme/tempo-flow-tokens.css")), inline(join(flow, "flow.css")),
    // Calendar's sheet loads this one first. Without it the month is a list.
    read(load.resolve("@fullcalendar/react/skeleton.css")),
    // The screens bring these themselves.
    ...["projects", "habits", "calendar", "rooms", "updates", "keys", "guide", "access"].map((area) => read(join(flow, "areas", area + ".css")).replace(/@import .*;/g, ""))].join("\n");
  browser = await launchChrome({
    executablePath: [chromium.executablePath(), "/usr/bin/chromium", "/usr/bin/google-chrome", Bun.which("chromium") ?? ""].find(existsSync),
    args: ["--no-sandbox"],
  });
}, 90000);
afterAll(async () => {
  await browser?.close();
});

// biome-ignore lint/suspicious/noExplicitAny: the fixture's own names on window
type Win = any;
const zone = "Asia/Jerusalem";
const cal = calendar(zone);
const sizes = [[390, 844], [1280, 900]] as const;
type Options = { now?: string; locale?: string } & Record<string, unknown>;
/** The Workspace on a path, at 06:15 in the morning when nothing else is said. */
async function show(path: string, [width, height]: readonly [number, number], { now = "06:15", locale = "en-US", ...options }: Options = {}) {
  const page = await browser.newPage({ viewport: { width, height }, timezoneId: zone, locale, hasTouch: width === 390 });
  page.setDefaultTimeout(15000);
  await page.clock.install({ time: cal.at("2026-12-27", now) });
  await page.route("**/*", (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html><html><body style='margin:0'></body></html>" }));
  await page.route("**/fonts/**", (route) => route.fulfill({ contentType: "font/woff2", body: readFileSync(join(web, new URL(route.request().url()).pathname)) }));
  await page.route("**/art/*.svg", (route) => route.fulfill({ contentType: "image/svg+xml", body: read(join(flow, new URL(route.request().url()).pathname)) }));
  await page.goto("http://127.0.0.1/");
  await page.addStyleTag({ content: css + "@font-face{font-family:Newsreader;src:url(/fonts/newsreader/Newsreader-latin.woff2);font-weight:400 700}html{--font-newsreader:Newsreader}" });
  await fixtureScript(page, js);
  await page.waitForFunction(() => (window as Win).start);
  await page.evaluate((o) => (window as Win).start(o), { path, ...options });
  await page.locator(".content > fieldset[aria-busy=false]").waitFor({ state: "attached" });
  if (path === "/calendar") await page.locator(".cal-column").first().waitFor();
  if (path === "/coach") await page.locator("[data-component=Composer]").waitFor();
  return page;
}
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const evening = (day: string, state = "sent") => ({
  id: "e", kind: "evening", body: "That’s the day. Whatever it held, you can put it down now.",
  dueAt: cal.at(day, "20:30"), sentAt: cal.at(day, "20:30"), state, targetId: null,
});

/** How far each edge of the screen's own card lies from the sheet that the page draws under it. */
const edges = (page: Page) => page.evaluate(() => {
  const main = document.querySelector("main") as HTMLElement;
  const box = main.getBoundingClientRect();
  const sheet = getComputedStyle(main, "::before");
  const card = (document.querySelector(".content") as HTMLElement).getBoundingClientRect();
  return [
    card.top - box.top - Number.parseFloat(sheet.top), box.bottom - Number.parseFloat(sheet.bottom) - card.bottom,
    card.left - box.left - Number.parseFloat(sheet.left), box.right - Number.parseFloat(sheet.right) - card.right,
  ].map(Math.round);
});

describe("F1 one sheet", () => {
  for (const size of [...sizes, [1920, 1080]] as const)
    test(`Calendar and Coach are the sheet itself, as Projects is, at ${size[0]}`, async () => {
      for (const path of ["/projects", "/calendar", "/coach", "/chat"]) {
        const page = await show(path, size);
        expect([path, await edges(page)]).toEqual([path, [0, 0, 0, 0]]);
        expect([path, await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)]).toEqual([path, false]);
        await page.close();
      }
    }, 60000);
});

describe("F2 the hours fill the sheet", () => {
  for (const size of sizes)
    test(`down to its end, and scroll inside, at ${size[0]}`, async () => {
      const page = await show("/calendar", size, { tasks: Array.from({ length: 30 }, (_, i) => "Task " + i) });
      for (const view of size[0] === 390 ? ["Day", "3 days"] : ["Day", "3 days", "Week"]) {
        await button(page, view).click();
        await seen(page.locator(".cal")).toHaveAttribute("data-view", view);
        // The hours of the new view are drawn anew. A quick machine asked before they stood there.
        await page.locator(".cal-scroll").waitFor();
        const at = await page.evaluate(() => {
          const grid = document.querySelector(".cal-scroll") as HTMLElement;
          const sheet = (document.querySelector(".content") as HTMLElement).getBoundingClientRect();
          return { left: sheet.bottom - grid.getBoundingClientRect().bottom, scrolls: grid.scrollHeight > grid.clientHeight + 200 };
        });
        expect([view, at.scrolls]).toEqual([view, true]);
        expect(at.left).toBeGreaterThanOrEqual(0);
        expect(at.left).toBeLessThanOrEqual(26);
      }
      await page.close();
    }, 60000);
  test("in a low window the hours keep their height and the page scrolls", async () => {
    const page = await show("/calendar", [1280, 420]);
    expect(await page.locator(".cal-scroll").evaluate((el) => el.clientHeight)).toBeGreaterThanOrEqual(330);
    expect(await page.locator(".content").evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    await page.close();
  }, 30000);
});

/** Which painted numbers touch "Now". What is painted comes from the text and its real clipping, not from any flag. */
const touching = (page: Page) => page.evaluate(() => {
  const now = (document.querySelector(".cal-now span") as HTMLElement).getBoundingClientRect();
  const painted = [...document.querySelectorAll<HTMLElement>(".cal-hour span")].flatMap((el) => {
    const text = document.createRange();
    text.selectNodeContents(el);
    const [t, b, css] = [text.getBoundingClientRect(), el.getBoundingClientRect(), getComputedStyle(el)];
    let [left, top, right, bottom] = [t.left, t.top, t.right, t.bottom];
    const clip = (x: number, y: number) => {
      left = Math.max(left, b.left + x);
      top = Math.max(top, b.top + y);
      right = Math.min(right, b.right - x);
      bottom = Math.min(bottom, b.bottom - y);
    };
    if (css.overflow !== "visible") clip(0, 0);
    const inset = /^inset\(([\d.]+)%\)$/.exec(css.clipPath);
    if (inset) clip((b.width * Number(inset[1])) / 100, (b.height * Number(inset[1])) / 100);
    return right - left <= 1 || bottom - top <= 1 ? [] : [{ name: el.textContent, left, top, right, bottom }];
  });
  return {
    touch: painted.filter((b) => b.bottom > now.top && b.top < now.bottom && b.right > now.left && b.left < now.right).map((b) => b.name),
    count: painted.length,
  };
});

describe("F3 Now and the numbers of the hours", () => {
  test("the check sees a number that is painted under Now, whatever its flag says", async () => {
    const page = await show("/calendar", sizes[0], { now: "06:00" });
    expect((await touching(page)).touch).toEqual([]);
    await page.addStyleTag({ content: ".tf .cal .cal-hour span[data-covered=true]{width:max-content;height:auto;overflow:visible;clip-path:none}" });
    expect((await touching(page)).touch).toEqual(["6 AM"]);
    await page.close();
  }, 30000);
  for (const [size, theme] of sizes.flatMap((s) => [[s, "light"], [s, "dark"]] as const))
    test(`never touch, and no other number goes, at ${size[0]} in ${theme}`, async () => {
      for (const locale of ["en-US", "en-GB"])
        for (const now of ["06:00", "06:08", "06:15", "06:22", "06:26", "06:40", "06:52", "06:58"]) {
          const page = await show("/calendar", size, { now, locale, theme });
          const found = await touching(page);
          expect([locale, now, found.touch]).toEqual([locale, now, []]);
          expect(found.count).toBeGreaterThanOrEqual(23);
          await page.close();
        }
    }, 120000);
});

describe("F3 the edges of the day", () => {
  for (const size of [[320, 640], ...sizes] as const)
    test(`Now is whole at midnight and at the end, and no hour is lost to a screen reader, at ${size[0]}`, async () => {
      for (const now of ["00:00", "00:05", "06:15", "23:50", "23:59"]) {
        const page = await show("/calendar", size, { now });
        const found = await page.evaluate((now) => {
          const grid = document.querySelector(".cal-scroll") as HTMLElement;
          // The very top, the very end, or the line in the middle.
          grid.scrollTop = now > "12:00" ? grid.scrollHeight : now < "01:00" ? 0 : (document.querySelector(".cal-now") as HTMLElement).offsetTop - 100;
          const box = grid.getBoundingClientRect();
          const badge = (document.querySelector(".cal-now span") as HTMLElement).getBoundingClientRect();
          return { above: Math.min(0, Math.round(badge.top - box.top)) || 0, below: Math.min(0, Math.round(box.bottom - badge.bottom)) || 0 };
        }, now);
        expect([now, found]).toEqual([now, { above: 0, below: 0 }]);
        const text = await page.locator(".cal-column").first().ariaSnapshot();
        expect(text).toContain("12 AM 1 AM 2 AM");
        expect(text).toContain("5 AM 6 AM 7 AM");
        expect(text).toContain("10 PM 11 PM");
        await page.close();
      }
    }, 60000);
});

describe("the narrowest phones", () => {
  test("the arrow of the date opens the picker, and Previous has its own place", async () => {
    for (const width of [320, 330, 331, 345, 360, 370, 371, 390])
      for (const view of ["Day", "Month"]) {
        const page = await show("/calendar", [width, 640]);
        await button(page, view).click();
        const heading = page.locator(".cal-heading");
        const before = await heading.innerText();
        const [date, back] = [(await heading.boundingBox())!, (await button(page, "Previous").boundingBox())!];
        expect([width, view, date.x + date.width <= back.x + 0.5]).toEqual([width, view, true]);
        for (const name of ["Previous", "Next", "Today", "New"]) {
          const box = (await button(page, name).first().boundingBox())!;
          expect([width, name, Math.round(box.width) >= 44, Math.round(box.height) >= 44]).toEqual([width, name, true, true]);
        }
        const arrow = (await heading.locator("svg").boundingBox())!;
        await page.mouse.click(arrow.x + arrow.width / 2, arrow.y + arrow.height / 2);
        await seen(page.locator("[data-slot=calendar]")).toBeVisible();
        expect(await heading.innerText()).toBe(before);
        await page.close();
      }
  }, 90000);
  test("Month is whole and does not scroll sideways", async () => {
    for (const width of [320, 345, 370, 390]) {
      const page = await show("/calendar", [width, 640]);
      await button(page, "Month").click();
      await seen(page.locator(".cal-date")).toHaveCount(42);
      const found = await page.evaluate(() => {
        const sheet = document.querySelector(".content") as HTMLElement;
        const box = sheet.getBoundingClientRect();
        const out = [...document.querySelectorAll(".cal-month th, .cal-date")].filter((el) => {
          const b = el.getBoundingClientRect();
          return b.left < box.left + 1 || b.right > box.right - 1;
        }).length;
        const [monday, sunday] = [0, 6].map((i) => document.querySelectorAll(".cal-date")[i].getBoundingClientRect());
        return { row: Math.round(monday.top - sunday.top), out, scrolls: sheet.scrollWidth > sheet.clientWidth };
      });
      expect([width, found]).toEqual([width, { row: 0, out: 0, scrolls: false }]);
      await page.close();
    }
  }, 60000);
});

describe("F4 the evening wrap-up", () => {
  for (const size of sizes)
    test(`stands on Today in its own evening only, at ${size[0]}`, async () => {
      for (const [now, day, there] of [
        ["06:15", "2026-12-26", false], ["06:15", "2026-12-27", false], ["20:29", "2026-12-27", false],
        ["20:31", "2026-12-27", true], ["23:50", "2026-12-27", true], ["00:10", "2026-12-26", false],
      ] as const) {
        const page = await show("/today", size, { now, reach: [evening(day)] });
        await page.locator(".reach[data-loaded]").waitFor({ state: "attached" });
        expect([now, day, await page.getByText("That’s the day.").count()]).toEqual([now, day, there ? 1 : 0]);
        await page.close();
      }
    }, 60000);
  test("the sentence is not on Today at 09:30, whatever day the message is from", async () => {
    for (const size of sizes)
      for (const days of [-7, -2, -1, 0, 1, 2])
        for (const time of ["08:00", "20:30", "23:55"]) {
          const sentAt = cal.at(shift("2026-12-27", days), time);
          const page = await show("/today", size, { now: "09:30", reach: [{ ...evening("2026-12-27"), sentAt, dueAt: sentAt }] });
          await page.locator(".reach[data-loaded]").waitFor({ state: "attached" });
          expect([days, time, await page.locator("body").innerText()]).toEqual([days, time, expect.not.stringContaining("That’s the day.")]);
          await page.close();
        }
  }, 90000);
  test("a later evening, set after the message came, hides it until then", async () => {
    for (const [now, there] of [["20:31", 0], ["21:29", 0], ["21:30", 1], ["21:31", 1]] as const) {
      const page = await show("/today", sizes[0], { now, eveningAt: "21:30", reach: [evening("2026-12-27")] });
      await page.locator(".reach[data-loaded]").waitFor({ state: "attached" });
      expect([now, await page.getByText("That’s the day.").count()]).toEqual([now, there]);
      await page.close();
    }
    const page = await show("/notifications", sizes[0], { now: "21:29", eveningAt: "21:30", reach: [evening("2026-12-27")] });
    await seen(page.locator(".reach-list")).toContainText("That’s the day.");
    await page.close();
  }, 60000);
  test("last night's stays in the Inbox", async () => {
    const page = await show("/notifications", sizes[0], { reach: [evening("2026-12-26")] });
    await seen(page.locator(".reach-list")).toContainText("That’s the day.");
    expect(await page.locator(".reach-card").count()).toBe(0);
    await page.close();
  }, 30000);
});

describe("F5 one way to write an hour", () => {
  test("words has the time, the hour of a ruler and the time of a form", () => {
    const at = cal.at("2026-12-27", "06:00");
    const say = (locale: string) => { const w = words(zone, at, locale); return [w.time(at), w.hour(at), w.wall("16:05"), w.wall("Timed")]; };
    expect(say("en-US")).toEqual(["6:00 AM", "6 AM", "4:05 PM", "Timed"]);
    expect(say("en-GB")).toEqual(["6:00", "6:00", "16:05", "Timed"]);
  });
  for (const [locale, hour, start, card, sent] of [
    ["en-US", "8 AM", "9:00 AM", "9:30 PM", "8:30 PM"], ["en-GB", "8:00", "9:00", "21:30", "20:30"],
  ] as const)
    test(`Today, Calendar, Plan and the cards follow the browser: ${locale}`, async () => {
      const wrong = locale === "en-US" ? /\b\d\d?:\d\d\b(?! ?[AP]M)/ : /[AP]M\b/;
      const page = await show("/calendar", sizes[1], { locale, block: true });
      await seen(page.locator(".cal-hour span").filter({ hasText: new RegExp("^" + hour + "$") })).toHaveCount(1);
      await seen(page.locator(".cal-item")).toContainText(start + " to ");
      expect(await page.locator(".cal").innerText()).not.toMatch(wrong);
      const box = (await page.locator(".cal-move").boundingBox())!;
      await page.mouse.move(box.x + 40, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + 40, box.y + box.height / 2 + 48, { steps: 4 });
      await seen(page.locator(".cal-preview")).toContainText(start.replace("00", "30"));
      await page.mouse.up();
      await page.close();
      for (const path of ["/today", "/plan"]) {
        const page = await show(path, sizes[1], { locale, now: "20:40", block: true, card: true, reach: [evening("2026-12-27")] });
        await seen(page.locator(".proposal-card").first()).toContainText(card);
        if (path === "/today") await seen(page.locator(".reach-card time")).toHaveText(sent);
        expect([path, await page.locator(".content").innerText()]).toEqual([path, expect.not.stringMatching(wrong)]);
        await page.close();
      }
    }, 60000);
});

describe("F5 one clock on one card", () => {
  test("the heading of a morning or a start has no hour beside the sentence that was sent", async () => {
    for (const [kind, body] of [["morning", "For today: Read at 14:00. Shall we start there?"], ["start", "It’s 08:30. Read can start now."]]) {
      const page = await show("/today", sizes[0], { now: "08:40", reach: [{ ...evening("2026-12-27"), kind, body, sentAt: cal.at("2026-12-27", "08:30") }] });
      const card = page.locator(".reach-card");
      await seen(card).toContainText(body);
      expect((await card.innerText()).match(/\d{1,2}:\d\d( [AP]M)?/g)).toHaveLength(1);
      expect(await card.locator("time").innerText()).toBe("");
      await page.close();
    }
  }, 30000);
});

describe("F6 the coach asks for words only after Send", () => {
  for (const size of sizes)
    test(`says it once Send was pressed, and the first letter takes it away, at ${size[0]}`, async () => {
      const page = await show("/coach", size);
      const hint = page.getByText("Write a message first.");
      const field = page.getByRole("textbox", { name: "Message", exact: true });
      const send = button(page, "Send");
      await seen(send).toBeVisible();
      expect(await hint.count()).toBe(0);
      const place = async () => {
        const box = (await send.boundingBox())!;
        const row = (await page.locator(".coach-row").boundingBox())!;
        expect(Math.abs(row.x + row.width - box.x - box.width)).toBeLessThanOrEqual(1);
        expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
      };
      await place();
      await send.click();
      await seen(page.getByRole("alert").filter({ hasText: "Write a message first." })).toBeVisible();
      await place();
      expect(await page.evaluate(() => (window as Win).asked)).toBe(0);
      await field.pressSequentially("א");
      await seen(hint).toHaveCount(0);
      await field.press("Backspace");
      await seen(field).toHaveValue("");
      expect(await hint.count()).toBe(0);
      await page.close();
    }, 30000);
});

if (folder)
  test("pictures", async () => {
    for (const size of sizes)
      for (const theme of ["light", "dark"])
        for (const [path, more] of [["/today", {}], ["/calendar", {}], ["/coach", {}]] as const) {
          const page = await show(path, size, { theme, reach: [evening("2026-12-26")], ...more });
          await page.waitForTimeout(400);
          await page.screenshot({ path: join(folder, `${size[0]}-${path.slice(1)}-${theme}.png`) });
          await page.close();
        }
  }, 90000);
