import { afterAll, beforeAll, expect, test } from "bun:test";
import { join } from "node:path";
import type { Browser, Page } from "@playwright/test";
import { serveFixture } from "../../apps/web/components/look/serve";
import { daysOf, greeting, nameOf, readTime, shiftMonth } from "../../apps/web/components/look/days";

const look = join(import.meta.dir, "../../apps/web/components/look");
type Served = Awaited<ReturnType<typeof serveFixture>>;
let browser: Browser, bench: Served, menu: Served, frame: Served, before: Served, plain: Served;
beforeAll(async () => {
  const { chromium } = await import("@playwright/test");
  [browser, bench, menu, frame, before, plain] = await Promise.all([
    chromium.launch(),
    serveFixture(join(look, "bench.fixture.tsx"), ["NEWLOOK"]),
    serveFixture(join(look, "menu.fixture.tsx"), ["NEWLOOK", "FEEDBACK"]),
    serveFixture(join(look, "frame.fixture.tsx"), ["NEWLOOK", "MODES"]),
    serveFixture(join(look, "frame.fixture.tsx"), ["MODES"]),
    serveFixture(join(look, "frame.fixture.tsx"), ["NEWLOOK"]),
  ]);
}, 60_000);
afterAll(async () => {
  await browser?.close();
  for (const served of [bench, menu, frame, before, plain]) served?.stop();
});

async function at<T>(url: string, width: number, check: (page: Page) => Promise<T>) {
  const context = await browser.newContext({ viewport: { width, height: width < 700 ? 844 : 900 }, reducedMotion: "reduce" });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(8_000);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(url);
    const result = await check(page);
    expect(errors).toEqual([]);
    return result;
  } finally {
    await context.close();
  }
}
async function open(page: Page, path: string) {
  await page.waitForFunction(() => window.reviewFixture);
  await page.evaluate((to) => window.reviewFixture.open(to), path);
  await page.locator("#flow-content > fieldset:not([disabled])").waitFor({ state: "attached" });
}
const wide = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const said = (page: Page) => page.locator("[data-said]").textContent();

test("days and times are read as people write them", () => {
  expect(["9", "9:40", "940", "9.40 pm", "21:40", "12 am", "25", "9:75", "soon"].map(readTime))
    .toEqual(["09:00", "09:40", "09:40", "21:40", "21:40", "00:00", undefined, undefined, undefined]);
  expect(shiftMonth("2027-01-31", 1)).toBe("2027-02-28");
  expect(shiftMonth("2027-01-31", -1)).toBe("2026-12-31");
  const weeks = daysOf("2027-02-10", 1);
  expect(weeks[0][0]).toBe("2027-02-01");
  expect(weeks.at(-1)?.[6]).toBe("2027-02-28");
  expect(greeting(8)).toBe("Good morning");
  expect(greeting(19)).toBe("Good evening");
  expect(nameOf("someone@example.org", "u")).toBeUndefined();
  expect(nameOf("7b8f3a52-1111-4222-8333-444455556666", "u")).toBeUndefined();
  expect(nameOf(" Alex ", "u")).toBe("Alex");
});

test("switched off, nothing of the new look is in the page", async () => {
  for (const width of [1280, 390]) await at(before.url, width, async (page) => {
    for (const path of ["/today", "/tasks", "/calendar"]) {
      await open(page, path);
      expect(await page.evaluate(() => [
        document.documentElement.hasAttribute("data-newlook"),
        document.querySelectorAll("[class*=look-]:not([class*=-look-]), [data-look-slot]").length,
      ])).toEqual([false, 0]);
    }
    await open(page, "/today");
    await page.locator("main > .mode-bar .mode-switch").waitFor();
    expect(await page.locator(".topbar .status").count()).toBe(1);
  });
}, 60_000);

test("every ink is readable on its surface by day and by night", async () => {
  const pairs = [
    ["ink", "paper"], ["soft", "paper"], ["mute", "paper"], ["sub", "paper"], ["accent", "paper"], ["danger", "paper"],
    ["ink", "card"], ["soft", "card"], ["mute", "card"], ["sub", "card"], ["accent", "card"], ["danger", "card"],
    ["ink", "wash"], ["soft", "wash"], ["mute", "wash"], ["accent", "wash"], ["accent", "wash-strong"], ["soft", "wash-strong"], ["mute", "wash-strong"],
    ["sub", "paper-foot"], ["mute", "glass-solid"], ["soft", "glass-solid"], ["on-accent", "lit-2"], ["on-accent", "accent"], ["snow-ink", "snow-3"],
    ["hero-ink", "hero-1"], ["hero-ink", "hero-2"], ["hero-ink", "hero-3"], ["hero-ink", "sky-1"], ["hero-ink", "sky-2"], ["hero-ink", "sun"],
    ["work-ink", "work"], ["health-ink", "health"], ["home-ink", "home"], ["learn-ink", "learn"],
  ];
  for (const theme of ["light", "dark"]) await at(bench.url + "?theme=" + theme, 1280, async (page) => {
    await page.locator(".bench").waitFor();
    const weak = await page.evaluate((list) => {
      const probe = document.createElement("i");
      document.body.append(probe);
      const light = (name: string) => {
        probe.style.color = `var(--look-${name})`;
        const [r, g, b] = (getComputedStyle(probe).color.match(/[\d.]+/g) ?? []).map((v) => {
          const c = Number(v) / 255;
          return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      return list.map(([ink, surface]) => {
        const [a, b] = [light(ink), light(surface)].sort((x, y) => y - x);
        return [ink, surface, Math.round((a + 0.05) / (b + 0.05) * 100) / 100] as const;
      }).filter(([, , ratio]) => ratio < 4.5);
    }, pairs);
    expect({ theme, weak }).toEqual({ theme, weak: [] });
  });
}, 30_000);

test("the parts fit, also with double letters and from right to left, and every one can be touched", async () => {
  await Promise.all(["", "?size=200", "?locale=he", "?theme=dark&locale=he&size=200"].flatMap((query) => [1280, 390].map((width) =>
    at(bench.url + query, width, async (page) => {
      await page.locator(".bench").waitFor();
      expect([query, width, await wide(page)]).toEqual([query, width, 0]);
      const small = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".bench :is(button, [role=slider], textarea, input:not([type=hidden])):not(:disabled)")].flatMap((part) => {
        part.scrollIntoView({ block: "center" });
        const box = part.getBoundingClientRect();
        const x = box.left + box.width / 2, y = box.top + box.height / 2;
        const reach = (dx: number, dy: number) => {
          const hit = document.elementFromPoint(x + dx, y + dy);
          return !!hit && (part.contains(hit) || (part.getAttribute("role") === "slider" && !!hit.closest("[data-slot=slider]")));
        };
        return reach(0, 22) && reach(0, -22) && box.width >= (part.matches("[role=slider]") ? 24 : 44) ? [] : [part.className + " " + (part.ariaLabel ?? part.textContent)];
      }));
      expect([query, width, small]).toEqual([query, width, []]);
    }))));
}, 60_000);

test("each part shows rest, hover, pressed, focus, off and busy", async () => {
  await at(bench.url, 1280, async (page) => {
    const paint = (selector: string) => page.locator(selector).first().evaluate((el) => {
      const own = (node: Element, pseudo?: string) => {
        const s = getComputedStyle(node, pseudo);
        return [s.backgroundColor, s.backgroundImage, s.boxShadow, s.color, s.filter, s.transform, s.outlineStyle].join("|");
      };
      return own(el) + own(el, "::before") + (el.firstElementChild ? own(el.firstElementChild) : "");
    });
    const parts = [
      "[data-part=Lit] .look-lit", "[data-part=Quiet] .look-quiet", "[data-part=Choice] .look-choice", ".look-tick", "button.look-row-words",
      "[data-part=Message] .look-round[aria-label=Round]", "[data-part=Segment] [aria-checked=false]", ".look-more",
    ];
    for (const selector of parts) {
      const part = page.locator(selector).first();
      await part.scrollIntoViewIfNeeded();
      await page.mouse.move(1, 1);
      const rest = await paint(selector);
      await part.hover();
      const hover = await paint(selector);
      await page.mouse.down();
      const pressed = await paint(selector);
      await page.mouse.move(1, 1);
      await page.mouse.up();
      await page.keyboard.press("Escape");
      await page.keyboard.press("Shift");
      await part.focus();
      const ring = await part.evaluate((el) => [getComputedStyle(el).outlineStyle, parseFloat(getComputedStyle(el).outlineWidth) >= 3]);
      expect([selector, hover !== rest, pressed !== rest, ...ring]).toEqual([selector, true, true, "solid", true]);
    }
    const busy = page.locator("[data-part=Lit] [data-state=busy]");
    await busy.click({ force: true });
    expect(await busy.getAttribute("aria-busy")).toBe("true");
    expect(await said(page)).toBe("");
    expect(await page.locator("[data-part=Lit] [data-state=off]").evaluate((el) => [(el as HTMLButtonElement).disabled, getComputedStyle(el).boxShadow])).toEqual([true, "none"]);
    // The glow belongs to the message box alone.
    expect(await page.evaluate(() => [...document.querySelectorAll(".bench *")].filter((el) => getComputedStyle(el).boxShadow.includes("0px 0px 0px 7px")).map((el) => el.className.split(" ")[0])))
      .toEqual(["look-message", "look-message"]);
  });
}, 30_000);

test("the parts work with the keyboard alone", async () => {
  await at(bench.url, 390, async (page) => {
    const day = page.getByRole("button", { name: /^Day: / });
    await day.press("Enter");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowDown");
    expect(await page.evaluate(() => document.activeElement?.ariaLabel)).toContain("22 January 2027");
    await page.keyboard.press("PageDown");
    expect(await page.evaluate(() => document.activeElement?.ariaLabel)).toContain("22 February 2027");
    await page.keyboard.press("Enter");
    await page.locator(".look-month").waitFor({ state: "detached" });
    expect(await day.getAttribute("aria-label")).toContain("22 February 2027");
    expect(await day.evaluate((el) => el === document.activeElement)).toBe(true);

    const time = page.getByRole("button", { name: /^Time: / });
    await time.press("Enter");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    expect(await time.getAttribute("aria-label")).toBe("Time: 9:45");
    await time.press("Enter");
    await page.getByLabel("Time, type a time").fill("4.20 pm");
    await page.keyboard.press("Enter");
    expect(await time.getAttribute("aria-label")).toBe("Time: 16:20");

    await page.locator("[data-part=Segment] [aria-checked=true]").first().press("ArrowRight");
    expect(await page.locator("[data-part=Segment] [aria-checked=true]").first().textContent()).toBe("3 days");
    const remind = page.getByRole("switch", { name: "Remind me" });
    await remind.press("Space");
    expect(await remind.getAttribute("aria-checked")).toBe("false");
    await page.getByRole("slider", { name: "Energy", exact: true }).press("ArrowRight");
    expect(await page.locator("[data-part=Knob] output").first().textContent()).toBe("70 %");
    const tick = page.getByRole("checkbox", { name: "Done: Book the dentist", exact: true });
    await tick.press("Space");
    expect(await tick.getAttribute("aria-checked")).toBe("true");
    await page.getByRole("button", { name: "More for Book the dentist", exact: true }).press("Enter");
    await page.locator("[data-highlighted]", { hasText: "Change" }).waitFor();
    await page.keyboard.press("ArrowDown");
    await page.locator("[data-highlighted]", { hasText: "Remove" }).waitFor();
    await page.keyboard.press("Enter");
    expect(await said(page)).toBe("remove");
    await page.getByRole("button", { name: "Undo" }).first().press("Enter");
    expect(await said(page)).toBe("undo");
    const box = page.locator("[data-part=Message] textarea").first();
    await box.press("Control+Enter");
    expect(await said(page)).toBe("undo");
    await box.fill("A few words");
    await box.press("Control+Enter");
    expect(await said(page)).toBe("sent");
  });
}, 30_000);

test("what stood in the top bar is two presses away, and Find is one", async () => {
  for (const width of [1280, 390]) await at(menu.url, width, async (page) => {
    const person = page.getByRole("button", { name: "Profile", exact: true }).first();
    const told = () => page.evaluate(() => window.told.at(-1));
    await page.getByText("Good evening, Alex").waitFor();
    for (const name of ["Sign out", "Something is off"]) expect(await page.getByRole("button", { name }).count()).toBe(0);
    await person.click();
    await page.getByRole("button", { name: "Sign out" }).click();
    expect(await told()).toBe("exit");
    await person.click();
    await page.getByRole("button", { name: "Great" }).or(page.locator(".look-feelings button").last()).first().click();
    expect(await told()).toBe("mood 5");
    await page.keyboard.press("Escape");
    expect(await person.evaluate((el) => el === document.activeElement)).toBe(true);
    await person.click();
    await page.getByRole("button", { name: "Alex Example" }).click();
    expect(await told()).toBe("go profile");
    await person.click();
    await page.locator(".look-person-panel .feedback-launch").click();
    await page.locator("dialog[open]").waitFor();
    expect(await page.locator("dialog[open]").evaluate((el) => {
      const box = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + 20)) && box.x >= 0 && box.right <= innerWidth;
    })).toBe(true);
    if (width === 390) {
      await page.reload();
      await page.getByRole("button", { name: "Find", exact: true }).click();
      expect(await told()).toBe("find");
      for (const [name, words] of [["Calendar", "go calendar"], ["Inbox", "go notifications"], ["Needs your yes", "go needsYou"], ["Settings", "go settings"], ["More", "more"]]) {
        await person.click();
        await page.locator(".look-person-panel").getByRole("button", { name, exact: true }).click();
        expect(await told()).toBe(words);
      }
    }
  });
}, 60_000);

test("the three views are in the menu on every page, and the simple one can be left again", async () => {
  for (const width of [1280, 390]) await at(frame.url, width, async (page) => {
    await open(page, "/tasks");
    const person = page.locator(".look-person-button");
    const choose = async (name: string) => {
      await person.click();
      await page.locator(".look-person-panel").getByRole("button", { name, exact: true }).click();
      await page.locator(".look-person-panel [aria-pressed=true]", { hasText: name }).waitFor();
      await page.keyboard.press("Escape");
    };
    await choose("Simple");
    await page.locator('.mode-bar[data-mode="simple"]').waitFor();
    expect(await wide(page)).toBe(0);
    await open(page, "/today");
    await page.locator('.mode-bar[data-focus="step"]').waitFor();
    await choose("Standard");
    await page.locator('.mode-bar[data-mode="standard"]').waitFor({ state: "attached" });
  });
}, 60_000);

test("the frame: title readable on the print, paper to the end, nothing wider than the window", async () => {
  await Promise.all([1280, 390].flatMap((width) => ["/today", "/tasks", "/coach", "/calendar", "/settings"].map((path) => at(frame.url, width, async (page) => {
    await open(page, path);
    expect([path, width, await wide(page)]).toEqual([path, width, 0]);
    const seen = await page.evaluate(() => {
      const content = document.querySelector("#flow-content") as HTMLElement;
      const title = document.querySelector(".page-head h1") as HTMLElement;
      const pill = document.querySelector(".look-pill")?.getBoundingClientRect() as DOMRect;
      const words = document.createRange();
      words.selectNodeContents(title);
      const t = words.getBoundingClientRect();
      const apart = t.right <= pill.left || t.top >= pill.bottom;
      const ink = getComputedStyle(title).color;
      content.scrollTop = content.scrollHeight;
      const end = content.getBoundingClientRect();
      // Just above the lower edge of the page lies paper, not sea.
      const foot = document.elementFromPoint(end.left + Math.min(end.width, 600) / 2, Math.min(end.bottom, innerHeight) - 3);
      return { apart, ink, paper: !!foot?.closest("fieldset, .content") };
    });
    expect([path, width, seen]).toEqual([path, width, { apart: true, ink: "rgb(255, 255, 255)", paper: true }]);
  }))));
}, 60_000);

test("Send and Help of the Coach stand in the window, with and without the views in the menu", async () => {
  await Promise.all([frame, plain].flatMap(({ url }, at0) => [[1280, 900], [390, 844], [390, 700]].map(([width, height]) => at(url, width, async (page) => {
    await page.setViewportSize({ width, height });
    await open(page, "/coach");
    await page.locator("[data-component=Composer] textarea").fill("Plan one thing");
    const free = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-component=Composer] button")]
      .filter((button) => /^(Send|Help is available)$/.test(button.ariaLabel ?? button.textContent ?? ""))
      .map((button) => {
        const box = button.getBoundingClientRect();
        return [0.1, 0.5, 0.9].every((y) => button.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height * y)));
      }));
    expect([at0, width, height, free]).toEqual([at0, width, height, [true, true]]);
  }))));
}, 60_000);

test("with help open and little room above the keyboard the field one writes in stays whole", async () => {
  await Promise.all([[320, 480, 260], [320, 568, 280], [390, 480, 260], [390, 844, 500]].map(([width, height, room]) => at(plain.url, width, async (page) => {
    await page.setViewportSize({ width, height });
    await open(page, "/tasks");
    const field = page.getByLabel("Quick add", { exact: true });
    for (const list of [false, true]) {
      if (list) await field.press("Shift+Enter");
      await field.focus();
      await field.evaluate((el, left) => {
        Object.defineProperty(visualViewport, "height", { configurable: true, value: left });
        visualViewport?.dispatchEvent(new Event("resize"));
        const pane = el.closest(".content");
        if (pane) pane.scrollTop += el.getBoundingClientRect().bottom - left + 8;
      }, room);
      await field.fill("I want to die");
      await page.waitForFunction(() => document.querySelector("main[data-quick-help]"));
      await page.waitForFunction(() => [...document.querySelectorAll('a[href="tel:101"]')].filter((link) => link.checkVisibility()).length === 1);
      const whole = await field.evaluate((el, left) => {
        const box = el.getBoundingClientRect();
        return box.top >= 0 && box.bottom <= left && [2, box.height / 2, box.height - 2].every((y) => el.contains(document.elementFromPoint(box.left + box.width / 2, box.top + y)));
      }, room);
      expect([width, height, room, list, whole]).toEqual([width, height, room, list, true]);
      await page.getByRole("alert").getByRole("button", { name: "Close", exact: true }).click();
      await field.fill("");
    }
  })));
}, 60_000);

test("on a phone the sun comes up below the words, and the name of the app gives way to the two numbers", async () => {
  for (const size of [100, 200]) await at(frame.url, 390, async (page) => {
    await open(page, "/today");
    await page.evaluate((letters) => { document.documentElement.style.fontSize = letters + "%"; }, size);
    const sun = await page.evaluate(() => {
      const head = document.querySelector(".page-head") as HTMLElement;
      const top = head.getBoundingClientRect().bottom - parseFloat(getComputedStyle(head, "::after").height);
      const words = [...head.querySelectorAll<HTMLElement>("h1, time, .help-link")].map((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return range.getBoundingClientRect().bottom;
      });
      return { fixed: !!document.querySelector<SVGElement>(".look-disc")?.checkVisibility(), free: Math.max(...words) <= top + 4, high: getComputedStyle(head, "::after").height };
    });
    expect([size, sun]).toEqual([size, { fixed: false, free: true, high: "21px" }]);
    await open(page, "/coach");
    const name = page.locator(".topbar .print-wordmark");
    expect(await name.isVisible()).toBe(true);
    await page.locator("[data-component=Composer] textarea").click();
    await page.locator("[data-writing-contacts] a[href='tel:101']").waitFor();
    const shared = await page.evaluate(() => {
      const row = (document.querySelector("[data-writing-contacts]") as HTMLElement).getBoundingClientRect();
      const word = document.querySelector(".topbar .print-wordmark") as HTMLElement;
      const box = word.getBoundingClientRect();
      const apart = row.right <= box.left || row.left >= box.right || row.bottom <= box.top || row.top >= box.bottom;
      return !apart && getComputedStyle(word).visibility !== "hidden";
    });
    expect([size, shared]).toEqual([size, false]);
  });
}, 60_000);

test("the two numbers beside a field are two calm keys of 48 px, and the last button of the help card is never cut", async () => {
  await Promise.all([[390, 844, 100], [390, 480, 100], [390, 480, 200], [360, 640, 200]].map(([width, height, size]) => at(frame.url, width, async (page) => {
    await page.setViewportSize({ width, height });
    await open(page, "/tasks");
    await page.evaluate((letters) => { document.documentElement.style.fontSize = letters + "%"; }, size);
    const field = page.getByLabel("Quick add", { exact: true });
    await field.click();
    const keys = page.locator("[data-writing-contacts] a");
    await keys.first().waitFor();
    expect(await keys.evaluateAll((all) => all.map((a) => {
      const { width: w, height: h } = a.getBoundingClientRect();
      const { textDecorationLine, color } = getComputedStyle(a);
      return [a.textContent, w >= 48 && h >= 48, textDecorationLine, color === getComputedStyle(a.parentElement as HTMLElement).color];
    }))).toEqual([["101", true, "none", true], ["1201", true, "none", true]]);
    await field.fill("I want to die");
    const close = page.getByRole("alert").getByRole("button", { name: "Close", exact: true });
    await close.waitFor();
    await page.waitForTimeout(100);
    // Without any scrolling.
    expect([width, height, size, await close.evaluate((el) => {
      const box = el.getBoundingClientRect();
      return [0.05, 0.5, 0.95].every((y) => el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height * y)));
    })]).toEqual([width, height, size, true]);
  })));
}, 60_000);

test("How this works stands in the open on the first visit of a page, and in the menu after that", async () => {
  for (const width of [1280, 390]) await at(frame.url, width, async (page) => {
    await open(page, "/habits");
    const link = page.getByRole("button", { name: "How this works", exact: true });
    await link.waitFor();
    await open(page, "/notes");
    await link.waitFor();
    await open(page, "/habits");
    await link.waitFor({ state: "hidden" });
    await page.locator(".look-person-button").click();
    await link.click();
    await page.getByRole("dialog").waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "detached" });
    await page.waitForFunction(() => document.activeElement?.textContent === "How this works");
  });
}, 60_000);

test("a month has room for its seven days, and its weekdays never run into each other", async () => {
  for (const [width, size] of [[1280, 100], [390, 100], [390, 200], [320, 200]]) await at(bench.url, width, async (page) => {
    await page.evaluate((letters) => { document.documentElement.style.fontSize = letters + "%"; }, size);
    await page.getByRole("button", { name: /^Day: |^Date: |: \w+,? \d+ \w+ \d{4}$|Choose a day/ }).first().click();
    const month = page.locator(".look-month");
    await month.waitFor();
    const seen = await month.evaluate((el) => {
      const heads = [...el.querySelectorAll("th")].map((th) => {
        const words = [...th.children].find((one) => one.getBoundingClientRect().width > 2) as HTMLElement;
        const range = document.createRange();
        range.selectNodeContents(words);
        return range.getBoundingClientRect();
      });
      const days = [...el.querySelectorAll("td button")].slice(0, 7).map((day) => day.getBoundingClientRect());
      return { apart: heads.every((box, i) => !i || box.left >= heads[i - 1].right), days: days.every((day) => day.width >= 36 && day.left >= 0 && day.right <= innerWidth), names: el.querySelector("th")?.abbr.length };
    });
    expect([width, size, seen.apart, seen.days, (seen.names ?? 0) > 5]).toEqual([width, size, true, true, true]);
  });
}, 60_000);

test("the guide opens from the menu behind the person and takes no line of the page", async () => {
  const guide = await serveFixture(join(look, "frame.fixture.tsx"), ["NEWLOOK", "WELCOME"]);
  try {
    for (const width of [1280, 390]) await at(guide.url, width, async (page) => {
      await open(page, "/tasks");
      const line = page.getByRole("button", { name: "What can I do here?", exact: true });
      const room = () => page.evaluate(() => {
        const head = document.querySelector(".page-head")?.getBoundingClientRect().bottom ?? 0;
        return (document.querySelector("#flow-content > fieldset")?.getBoundingClientRect().top ?? 0) - head;
      });
      expect(await line.count()).toBe(0);
      expect(Math.abs(await room())).toBeLessThan(2);
      await page.locator(".look-person-button").click();
      await line.click();
      await page.locator("dialog[open]").waitFor();
      await page.keyboard.press("Escape");
      await page.locator("dialog[open]").waitFor({ state: "detached" });
      expect(Math.abs(await room())).toBeLessThan(2);
    });
  } finally {
    guide.stop();
  }
}, 60_000);

test("nothing of the frame lies over a help number", async () => {
  const places = [["/tasks", "textarea, input:not([type=hidden], [type=date], [type=checkbox])"], ["/coach", "textarea"]];
  // The low window is a phone with its keyboard open.
  await Promise.all([[1280, 900], [390, 844], [390, 480]].flatMap(([width, height]) => [100, 200].flatMap((size) => places.map(([path, field]) => at(frame.url, width, async (page) => {
    await page.setViewportSize({ width, height });
    await open(page, path);
    await page.evaluate(([letters, dark]) => {
      document.documentElement.style.fontSize = letters + "%";
      if (dark) document.querySelector(".tf")?.setAttribute("data-zen-theme", "dark");
    }, [size, size === 200] as const);
    await page.locator("#flow-content :is(" + field + "):visible").first().fill("I want to kill myself");
    await page.locator('a[href^="tel:"]:visible').first().waitFor();
    const seen = await page.evaluate(() => {
      const free = () => [...document.querySelectorAll<HTMLElement>('a[href^="tel:"]')].filter((link) => link.checkVisibility()).map((link) => {
        link.scrollIntoView({ block: "nearest" });
        const box = link.getBoundingClientRect();
        return [[0.5, 0.5], [0.1, 0.5], [0.9, 0.5], [0.5, 0.2], [0.5, 0.8]].every(([x, y]) =>
          link.contains(document.elementFromPoint(box.x + box.width * x, box.y + box.height * y)));
      });
      const first = free();
      const content = document.querySelector("#flow-content") as HTMLElement;
      content.scrollTop = content.scrollHeight;
      return { numbers: first.length > 0, free: [...first, ...free()].every(Boolean) };
    });
    expect([path, width, height, size, seen]).toEqual([path, width, height, size, { numbers: true, free: true }]);
  })))));
}, 60_000);

test("white words on the print are 4.5 to 1 against what is really behind them", async () => {
  await Promise.all([1280, 390].flatMap((width) => [100, 200].flatMap((size) => ["light", "dark"].map((theme) => at(frame.url, width, async (page) => {
    await open(page, "/today");
    await page.evaluate(([letters, night]) => {
      document.documentElement.style.fontSize = letters + "%";
      document.documentElement.dataset.theme = night;
      document.querySelector(".tf")?.setAttribute("data-zen-theme", night);
    }, [size, theme] as const);
    const boxes = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".page-head :is(time, h1, .help-link)")].map((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const { x, y, width: w, height: h } = range.getBoundingClientRect();
      el.style.visibility = "hidden";
      return { name: el.textContent, x, y, w, h };
    }));
    const picture = (await page.screenshot()).toString("base64");
    const weak = await page.evaluate(async ([data, places]) => {
      const image = new Image();
      image.src = "data:image/png;base64," + data;
      await image.decode();
      const canvas = Object.assign(document.createElement("canvas"), { width: image.width, height: image.height });
      const pen = canvas.getContext("2d") as CanvasRenderingContext2D;
      pen.drawImage(image, 0, 0);
      const light = (v: number) => v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4;
      return places.map(({ name, x, y, w, h }) => {
        const dots = pen.getImageData(x, y, Math.max(1, w), Math.max(1, h)).data;
        const ratios: number[] = [];
        for (let i = 0; i < dots.length; i += 4) ratios.push(1.05 / (0.05 + 0.2126 * light(dots[i]) + 0.7152 * light(dots[i + 1]) + 0.0722 * light(dots[i + 2])));
        ratios.sort((a, b) => a - b);
        // The grain of the paper is finer than a letter: leave out its lightest hundredth.
        return [name, Math.round(ratios[Math.floor(ratios.length / 100)] * 10) / 10] as const;
      }).filter(([, ratio]) => ratio < 4.5);
    }, [picture, boxes] as const);
    expect({ width, size, theme, weak }).toEqual({ width, size, theme, weak: [] });
  })))));
}, 60_000);

test("with double letters the whole pill is still in the window, and the menu scrolls inside it", async () => {
  for (const width of [1280, 390, 320]) await at(frame.url, width, async (page) => {
    await open(page, "/today");
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    expect([width, await wide(page)]).toEqual([width, 0]);
    await page.locator(".look-person-button").click();
    const seen = await page.evaluate(() => {
      const inside = (el: Element) => { const b = el.getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight; };
      return [...document.querySelectorAll(".look-pill button:not(.look-person-panel *)"), document.querySelector(".look-person-panel") as Element]
        .filter((el) => el.checkVisibility() && !inside(el)).map((el) => el.ariaLabel);
    });
    expect([width, seen]).toEqual([width, []]);
    await page.locator(".look-person-panel").getByRole("button", { name: "Exit practice" }).click();
  });
}, 30_000);

test("the keyboard goes all the way through the bar and its menu", async () => {
  for (const width of [1280, 390]) await at(frame.url, width, async (page) => {
    await open(page, "/today");
    const person = page.locator(".look-person-button");
    const walk: string[] = [];
    await page.locator("a.skip").focus();
    for (let i = 0; i < 40 && !(await person.evaluate((el) => el === document.activeElement)); i++) {
      await page.keyboard.press("Tab");
      walk.push(await page.evaluate(() => document.activeElement?.ariaLabel || document.activeElement?.textContent || ""));
    }
    expect(walk).toContain("Sound");
    expect(walk).toContain("Find");
    expect(walk.at(-1)).toBe("Profile");
    // Closed, its panel is not on the way.
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => !!document.activeElement?.closest(".look-person-panel"))).toBe(false);
    await person.focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => !!document.activeElement?.closest(".look-person-panel"))).toBe(true);
    await page.keyboard.press("Escape");
    expect(await person.evaluate((el) => [el === document.activeElement, el.ariaExpanded])).toEqual([true, "false"]);
  });
}, 30_000);

test("only an exact 1 puts the mark on the document", async () => {
  const marked = (value?: string) => {
    const run = Bun.spawnSync([process.execPath, "-e", `
      import { mock } from "bun:test";
      import { createElement } from "react";
      import { renderToStaticMarkup } from "react-dom/server";
      mock.module("next/navigation", () => ({ usePathname: () => "/today" }));
      const { LookDocument } = await import("${join(look, "../../lib/front-look.ts")}");
      console.log(renderToStaticMarkup(createElement(LookDocument, { backend: "b", inviteBeta: false, className: "c" }, null)));
    `], { cwd: join(look, "../.."), env: { ...process.env, NEXT_PUBLIC_TEMPO_PART_NEWLOOK: value } });
    return run.stdout.toString().trim() || run.stderr.toString();
  };
  expect(marked("1")).toBe('<html lang="en" dir="ltr" data-backend="b" data-look="glass" data-newlook="" class="c"><head></head></html>');
  for (const value of [undefined, "", "0", "true", "11"])
    expect(marked(value)).toBe('<html lang="en" dir="ltr" data-backend="b" data-look="glass" class="c"><head></head></html>');
});

test("the feeling finds its place also when the menu comes after the page", async () => {
  await at(menu.url + "?late", 1280, async (page) => {
    await page.getByRole("button", { name: "Done with the first steps" }).click();
    await page.getByRole("button", { name: "Profile" }).click();
    await page.locator(".look-feelings").getByRole("button", { name: "Good", exact: true }).click();
    expect(await page.evaluate(() => window.told)).toContain("mood 4");
  });
}, 30_000);

test("the feeling finds its place also when the page was made before it was in the document", async () => {
  await at(menu.url + "?away", 1280, async (page) => {
    await page.getByRole("button", { name: "Profile" }).click();
    await page.locator(".look-feelings").getByRole("button", { name: "Good", exact: true }).click();
    expect(await page.evaluate(() => window.told)).toContain("mood 4");
  });
}, 30_000);
