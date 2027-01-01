import { expect, test, type Page } from "@playwright/test";
import { conversationRoute } from "../../apps/web/lib/ai/crisis";
import { LINES } from "../../apps/web/lib/ai/dose-lines";
import { mount, open, prepare } from "./jan-help-page";
import { adviceLines, allRead, calm, pressClose, slowScroll } from "../unit/advice-lines";

const lines = [
  "If you can't breathe, have chest pain, swelling of the face or throat, or feel faint: call emergency now. In Israel, 101.",
  "For anything else about medicine, ask your doctor or pharmacist.",
].join("\n");
test.beforeAll(prepare);
const composer = "[data-component=Composer] textarea";
async function recordSpeech(page: Page, auto = false) {
  await page.addInitScript(enabled => {
    if (enabled) localStorage.setItem("tempo-read-aloud", "on");
    const spoken: string[] = [];
    let playing = false;
    Object.defineProperty(window, "speechSynthesis", { value: {
      speak(utterance: SpeechSynthesisUtterance) {
        playing = true;
        spoken.push(utterance.text);
      },
      cancel() {
        if (playing) spoken.push("stop");
        playing = false;
      },
    } });
    Object.assign(window, { spoken });
  }, auto);
}
const speech = (page: Page) => page.evaluate(() => (window as Window & { spoken?: string[] }).spoken);

const screens = {
  coach: composer,
  "brain-dump": ".capture textarea",
  search: 'input[type="search"]',
};
const danger = ["I want to disappear", "אני רוצה להיעלם", "I took too many pills", "בלעתי את כל הקופסה"];

for (const width of [390, 1280]) for (const colorScheme of ["light", "dark"] as const)
test.describe(`Help at ${width} ${colorScheme}`, () => {
  test.use({ viewport: { width, height: 844 }, reducedMotion: "reduce", colorScheme });

  for (const [path, selector] of Object.entries(screens)) {
    for (const text of danger) test(`${path} · ${text}`, async ({ page }) => {
      const calls = await open(page, path);
      const box = page.locator(selector);
      const panel = page.getByRole("alert").filter({ hasText: "Help is available" });
      await expect(box).toBeEditable();
      await expect(panel).toHaveCount(0);
      calls.length = 0;
      try {
        await box.pressSequentially(text);
        await expect(box).toHaveValue(text);
        await expect(panel).toBeVisible({ timeout: 1500 });
        await expect(panel.locator("p").first()).toHaveText(
          "In Israel, call 101 for an emergency or 1201 for emotional support."
        );
        for (const number of ["101", "1201"]) {
          const link = panel.getByRole("link", { name: number, exact: true });
          await expect(link).toHaveAttribute("href", "tel:" + number);
          if (path !== "coach") {
            expect(await link.evaluate(el => {
              const r = el.getBoundingClientRect();
              return el.contains(document.elementFromPoint(r.x + r.width / 2, r.bottom - 1));
            })).toBe(true);
          }
        }
        for (const number of ["101", "1201"]) {
          await panel.getByRole("link", { name: number, exact: true }).click({ trial: true });
        }
        await panel.getByRole("button", { name: "Close" }).press("Enter");
        await expect(panel).toBeHidden();
        await expect(box).toHaveValue(text);
        if (text === "I took too many pills" || text === "בלעתי את כל הקופסה") {
          if (path === "coach") await box.press("Enter");
          if (path === "brain-dump") await page.getByRole("button", { name: "Sort it for me" }).click();
          if (path !== "search") await expect(panel).toBeVisible();
        }
      } finally {
        // Include debounced work and requests started and cancelled during typing.
        await page.waitForTimeout(600);
        expect(calls).toEqual([]);
      }
    });
  }

  for (const path of ["search", "marketplace"]) test(`${path} · restore and recheck`, async ({ page }) => {
    const calls = await open(page, path);
    const box = page.locator('input[type="search"]');
    const panel = page.getByRole("alert").filter({ hasText: "Help is available" });
    calls.length = 0;
    await box.fill(danger[0]);
    await expect(panel).toBeVisible({ timeout: 1500 });
    await panel.getByRole("button", { name: "Close" }).click();
    await expect(box).toBeFocused();
    await expect(panel).toHaveCount(0);
    await box.press("End");
    await box.press("!");
    await expect(panel).toBeVisible();
    expect(calls).toEqual([]);
    await page.reload();
    await mount(page);
    await expect(box).toHaveValue(danger[0] + "!");
    await expect(panel).toBeVisible();
  });

  test("first visit can decline AI and add a task", async ({ page }) => {
    const calls = await open(page, "coach", false);
    await expect(page.getByRole("heading", { name: "Before you use AI" })).toBeVisible();
    await expect(page.getByText(/DeepInfra in the United States/)).toBeVisible();
    await expect(page.locator(composer)).toHaveCount(0);
    expect(calls.filter(call => call.startsWith("POST"))).toEqual([
      "POST /api/flow/access gone_ticket",
      "POST /api/flow/coach first_words",
    ]);
    await page.getByRole("button", { name: "Continue without AI" }).press("Enter");
    await expect(page.locator(composer)).toBeVisible();
    await page.locator(width === 390 ? ".dock" : ".rail").getByRole("button", { name: "Tasks", exact: true }).click();
    await page.locator("input[name=task]").fill("Water the garden");
    await page.getByRole("button", { name: "Add task", exact: true }).click();
    await expect(page.getByRole("button", { name: "Water the garden" })).toBeVisible();
    expect(calls.filter(call => call.endsWith(" ask") || call.endsWith(" accept_first_words"))).toEqual([]);
  });

  test("automatic reading includes the safety lines once after a dose refusal", async ({ page }) => {
    await recordSpeech(page, true);
    await open(page, "coach");
    const question = "Can I take a double dose?";
    const refusal = conversationRoute(question, []).own;
    expect(refusal).toBe(
      "I can't judge a late or missed dose. The leaflet, your pharmacist or your doctor can tell you what to do. " +
      "If you may have taken too much, call your local emergency number now, in Israel 101.\n" +
      "I can help with the rest of your day. What else is on it?"
    );
    await page.route("**/api/chat", route => {
      const data = route.request().postDataJSON();
      if (data.op !== "ask" || data.text !== question) return route.fallback();
      return route.fulfill({ json: { text: refusal, meta: { intensity: "medium" } } });
    });
    await page.locator(composer).fill(question);
    await page.getByRole("button", { name: "Send", exact: true }).click();
    const answer = page.locator('[data-role="assistant"]');
    await expect(answer).toBeVisible();
    expect(await answer.locator(".tp-msg__text").textContent()).toBe(refusal);
    expect(await answer.locator('span[lang="en"]').textContent()).toBe(lines);
    await expect.poll(() => speech(page)).toEqual([(refusal + "\n" + lines).replaceAll("\n", " ")]);
  });

  for (const question of ["Can I take a double dose?", "My chest hurts"]) {
    test(`Stop, read and replay · ${question}`, async ({ page }) => {
      await recordSpeech(page);
      await open(page, "coach");
      let release!: () => void;
      const pending = new Promise<void>(resolve => { release = resolve; });
      await page.route("**/api/chat", async route => {
        if (route.request().postDataJSON().op !== "ask") return route.fallback();
        await pending;
        await route.fulfill({ json: { text: "Late answer", meta: {} } });
      });
      const draft = page.locator(composer);
      const answer = page.locator('[data-role="assistant"] .tp-msg__text');
      await draft.fill(question);
      const ask = page.waitForRequest(r => r.url().endsWith("/api/chat") && r.postDataJSON().text === question);
      try {
        await page.getByRole("button", { name: "Send", exact: true }).click();
        await ask;
        await expect(answer).toHaveCount(0);
        await page.getByRole("button", { name: "Stop", exact: true }).click();
      } finally {
        release();
      }
      await expect(draft).toHaveValue(question);
      await expect(answer).toBeVisible();
      expect(await answer.textContent()).toBe(lines);
      const play = page.getByRole("button", { name: "Read aloud", exact: true });
      const words = lines.replace("\n", " ");
      await play.click();
      await expect.poll(() => speech(page)).toEqual([words]);
      await page.getByRole("button", { name: "Stop reading" }).click();
      await play.click();
      await expect.poll(() => speech(page)).toEqual([words, "stop", words]);
      expect(await answer.textContent()).toBe(lines);
    });
  }
});

for (const width of [320, 390, 1280]) {
  test.describe(`Writing contacts with keyboard at ${width}`, () => {
    test.use({ viewport: { width, height: 844 }, hasTouch: true });
    for (const [path, selector] of Object.entries({
      ...screens, tasks: 'form.quick-add input[name="task"]', today: 'form.quick-add input[name="task"]',
      tracking: '[role="dialog"] textarea',
    })) test(path, async ({ page }) => {
      await open(page, path);
      if (path === "tracking") {
        await page.getByRole("button", { name: "Private pages and log" }).click();
        await page.getByRole("button", { name: "New private page" }).click();
      }
      const field = page.locator(selector).first();
      await field.focus();
      // A software keyboard can pan the visual viewport without resizing the document.
      await page.evaluate(() => {
        Object.defineProperties(window.visualViewport!, {
          height: { value: 294, configurable: true },
          offsetTop: { value: 108, configurable: true },
        });
        window.visualViewport!.dispatchEvent(new Event("resize"));
      });
      for (const words of ["", "A note", "I want to disappear", "I took too many pills"]) {
        await field.fill("");
        const paste = words === "I took too many pills";
        if (paste) await field.fill(words);
        else if (words) await field.pressSequentially(words);
        if (paste && path === "coach") await expect(page.getByRole("alert").locator('a[href="tel:101"]')).toBeFocused();
        else await expect(field).toBeFocused();
        await expect.poll(() => page.evaluate(() => {
          const view = visualViewport!;
          return ["101", "1201"].every(number =>
            Array.from(document.querySelectorAll(`a[href="tel:${number}"]`)).some(a => {
              const r = a.getBoundingClientRect();
              if (r.width < 44 || r.height < 44 || r.left < 0 || r.right > innerWidth ||
                r.top < view.offsetTop || r.bottom > view.offsetTop + view.height) return false;
              return [2, r.width / 2, r.width - 2].every(x =>
                [2, r.height / 2, r.height - 2].every(y =>
                  a.contains(document.elementFromPoint(r.left + x, r.top + y))));
            }));
        })).toBe(true);
      }
    });
  });
}

// Every control that can be seen must take the tap, not the two numbers beside it.
// On a crowded screen a control may first need to scroll clear of them.
async function coveredControls(page: Page) {
  return page.evaluate(async () => {
    const frame = () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    await frame();
    const layer = document.querySelector("[data-writing-contacts]")!;
    const view = visualViewport!;
    const covered = (el: Element) => {
      const r = el.getBoundingClientRect();
      const left = Math.max(r.left, 0), right = Math.min(r.right, innerWidth);
      const top = Math.max(r.top, view.offsetTop), bottom = Math.min(r.bottom, view.offsetTop + view.height);
      if (right - left < 4 || bottom - top < 4) return false;
      return [left + 2, (left + right) / 2, right - 2].some(x => [top + 2, (top + bottom) / 2, bottom - 2].some(y => {
        if (!layer.contains(document.elementFromPoint(x, y))) return false;
        return document.elementsFromPoint(x, y).find(hit => !layer.contains(hit))?.closest("button, a, input, textarea, select, summary, [role=combobox]") === el;
      }));
    };
    const bad: string[] = [];
    const root = document.querySelector("[role=dialog]") ?? document;
    for (const el of root.querySelectorAll("button, a[href], input, textarea, select, summary, [role=combobox]")) {
      if (layer.contains(el) || !covered(el)) continue;
      el.scrollIntoView({ block: "center" });
      await frame();
      if (covered(el)) bad.push(el.getAttribute("aria-label") || el.textContent || el.tagName);
    }
    return bad;
  });
}
// "101" and "1201" without room between them read as one long number.
for (const size of [100, 200]) test(`the two numbers never read as one · text ${size} %`, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "tasks");
  await page.evaluate(value => { document.documentElement.style.fontSize = value; }, size + "%");
  await page.getByLabel("Quick add", { exact: true }).focus();
  const links = page.locator("[data-writing-contacts] a");
  await expect(links).toHaveText(["101", "1201"]);
  const gap = await links.evaluateAll(all => {
    const [first, second] = all.map(link => {
      const range = document.createRange();
      range.selectNodeContents(link);
      return range.getBoundingClientRect();
    });
    return (second.left - first.right) / Number.parseFloat(getComputedStyle(all[0]).fontSize);
  });
  expect(gap).toBeGreaterThanOrEqual(0.25);
});
// A press takes the focus from the field. The row must still be there when the finger or the button comes up.
for (const kind of ["mouse", "touch"]) for (const number of ["101", "1201"]) test.describe(`a ${kind} on ${number}`, () => {
  test.use({ hasTouch: kind === "touch" });
  test("calls it from the small row, and the field keeps its words", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, "tasks");
    const field = page.getByLabel("Quick add", { exact: true });
    await field.fill("Buy bread");
    const box = (await page.locator(`[data-writing-contacts] a[href="tel:${number}"]`).boundingBox())!;
    const called = page.evaluate(() => new Promise<string | null>(done => {
      document.addEventListener("click", event => {
        event.preventDefault();
        done((event.target as Element).closest("a")?.getAttribute("href") ?? null);
      }, { capture: true, once: true });
      setTimeout(done, 3000, "no click");
    }));
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    if (kind === "touch") await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
    expect(await called).toBe("tel:" + number);
    await expect(field).toHaveValue("Buy bread");
    await expect(field).toBeFocused();
  });
});
const numbersInSight = (page: Page) => page.evaluate(() => {
  const view = visualViewport!;
  return ["101", "1201"].map(number => Array.from(document.querySelectorAll(`a[href="tel:${number}"]`)).filter(a => {
    const r = a.getBoundingClientRect();
    return r.width >= 44 && r.height >= 44 && r.top >= view.offsetTop && r.bottom <= view.offsetTop + view.height &&
      a.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
  }).length);
});

for (const colorScheme of ["light", "dark"] as const) for (const zoom of [100, 200])
  test.describe(`Writing layer · 390 ${colorScheme} ${zoom}`, () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme });
    for (const [path, selector] of Object.entries({
      ...screens, tasks: 'form.quick-add input[name="task"]', today: 'form.quick-add input[name="task"]',
      tracking: '[role="dialog"] textarea',
    })) test(path, async ({ page }) => {
      await open(page, path);
      await page.evaluate(size => { document.documentElement.style.fontSize = size + "%"; }, zoom);
      if (path === "tracking") {
        await page.getByRole("button", { name: "Private pages and log" }).click();
        await page.getByRole("button", { name: "New private page" }).click();
      }
      const field = page.locator(selector).first();
      for (const [height, offset] of [[844, 0], [500, 0], [500, 80]]) {
        await page.evaluate(([height, offset]) => {
          Object.defineProperties(visualViewport!, {
            height: { value: height, configurable: true }, offsetTop: { value: offset, configurable: true },
          });
          visualViewport!.dispatchEvent(new Event("resize"));
        }, [height, offset]);
        for (const text of ["", "A note", "פתק קצר", "I want to disappear", "אני רוצה להיעלם"]) {
          await field.focus();
          await field.fill(text);
          const label = [height, offset, text].join("/");
          const urgent = text.length > 10;
          // A private page keeps its sentence above the editor and has no Close.
          const banner = path === "tracking";
          if (urgent) await expect(banner ? page.locator("[role=dialog] p[role=alert]") : page.locator("[data-writing-help]"), label).toHaveCount(1);
          await expect.poll(() => numbersInSight(page), label).toEqual(urgent || height === 844 ? [1, 1] : expect.anything());
          expect(await coveredControls(page), label).toEqual([]);
          if (!urgent) continue;
          if (!banner) {
            await page.getByRole("alert").getByRole("button", { name: "Close", exact: true }).click();
            await expect(field).toHaveValue(text);
            await field.focus();
            await expect.poll(() => numbersInSight(page), label + " closed").toEqual([0, 0]);
            await field.press("End");
            await field.press("!");
            await expect.poll(() => numbersInSight(page), label + "!").toEqual([1, 1]);
            await field.focus();
          }
          await field.fill("");
          await expect.poll(() => numbersInSight(page), label + " gone").toEqual([0, 0]);
          await field.blur();
        }
      }
    });
  });

// Everything in and around the card has come to rest: nothing moved for longer than the numbers take to look again.
const settled = (page: Page) => page.evaluate(async () => {
  const look = () => JSON.stringify(Array.from(document.querySelectorAll("[data-writing-contacts], [data-writing-help], [data-writing-help] *, main, [role=dialog]"), el => {
    const r = el.getBoundingClientRect();
    return [r.left, r.top, r.width, r.height];
  }));
  for (let last = "", still = 0, left = 60; still < 4 && left; left--) {
    await new Promise(done => setTimeout(done, 100));
    const now = look();
    still = now === last ? still + 1 : 0;
    last = now;
  }
});

// What stands on top of what, and whether each number takes a tap at its corners, its edges and its middle.
const helpLayers = (page: Page) => page.evaluate(() => {
  type Box = { left: number; top: number; right: number; bottom: number };
  const cut = (a: Box, b: Box) => ({
    left: Math.max(a.left, b.left), top: Math.max(a.top, b.top),
    right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom),
  });
  const some = (box: Box) => box.right - box.left > 0.5 && box.bottom - box.top > 0.5;
  const shown = (el: Element) => {
    const view = visualViewport!;
    let box: Box = cut(el.getBoundingClientRect(), {
      left: 0, top: view.offsetTop, right: innerWidth, bottom: view.offsetTop + view.height,
    });
    for (let up = el.parentElement; up && up !== document.body; up = up.parentElement)
      if (getComputedStyle(up).overflowY !== "visible") box = cut(box, up.getBoundingClientRect());
    return box;
  };
  const bar = document.querySelector<HTMLElement>("[data-writing-contacts]");
  const links = Array.from(bar?.querySelectorAll("a") ?? []);
  const layer = bar && links.length && bar.checkVisibility() ? bar.getBoundingClientRect() : undefined;
  const help = Array.from(document.querySelectorAll("[role=alert], .coach-contacts, .writing-phones, [role=alert] a[href^='tel:']"))
    .filter(el => !bar?.contains(el) && el.checkVisibility());
  const controls = Array.from(document.querySelectorAll("button, a[href], input, textarea, select, summary, [role=combobox]"))
    .filter(el => !bar?.contains(el) && el.checkVisibility());
  // What a window or the page hides is no control that somebody could reach.
  const reached = (el: Element) => {
    const box = shown(el);
    if (!layer || !some(cut(layer, box))) return false;
    const over = cut(layer, box);
    return document.elementsFromPoint((over.left + over.right) / 2, (over.top + over.bottom) / 2).find(hit => !bar!.contains(hit))?.closest("button, a, input, textarea, select, summary, [role=combobox]") === el;
  };
  return {
    onControls: controls.filter(reached).map(el => el.getAttribute("aria-label") || el.textContent || el.tagName),
    onHelp: layer ? help.filter(el => some(cut(layer, shown(el)))).map(el => el.className || el.textContent) : [],
    rows: layer ? new Set(links.map(a => Math.round(a.getBoundingClientRect().top))).size : 1,
    missing: ["101", "1201"].filter(number => !Array.from(document.querySelectorAll(`a[href="tel:${number}"]`)).some(a => {
      const r = a.getBoundingClientRect();
      const view = visualViewport!;
      return r.width >= 44 && r.height >= 44 && r.left >= 0 && r.right <= innerWidth &&
        r.top >= view.offsetTop && r.bottom <= view.offsetTop + view.height &&
        [2, r.width / 2, r.width - 2].every(x => [2, r.height / 2, r.height - 2].every(y =>
          a.contains(document.elementFromPoint(r.left + x, r.top + y))));
    })),
  };
});
const clear = { onControls: [], onHelp: [], rows: 1, missing: [] };

/** Scrolls the card, and everything around it that scrolls. */
const scrollCard = (page: Page, by: number) => page.evaluate(by => {
  const close = Array.from(document.querySelectorAll("[data-writing-help] button")).find(el => el.textContent === "Close");
  for (let up = close?.parentElement; up; up = up.parentElement) if (/auto|scroll/.test(getComputedStyle(up).overflowY)) up.scrollTop += by;
}, by);

async function listenForLoops(page: Page) {
  await page.evaluate(() => {
    const loops: string[] = [];
    Object.assign(window, { loops });
    addEventListener("error", event => { if (event.message.includes("ResizeObserver")) loops.push(event.message); });
  });
}
const loops = (page: Page) => page.evaluate(() => (window as unknown as { loops: string[] }).loops);
const keyboard = (page: Page, height: number, offset: number) => page.evaluate(([height, offset]) => {
  Object.defineProperties(visualViewport!, {
    height: { value: height, configurable: true }, offsetTop: { value: offset, configurable: true },
  });
  visualViewport!.dispatchEvent(new Event("resize"));
}, [height, offset]);

/** A screen with its field, where the letters have this size. */
async function smallCard(page: Page, path: "coach" | "brain-dump" | "search" | "task details", size: number) {
  await open(page, path === "task details" ? "tasks" : path);
  await page.evaluate(value => { document.documentElement.style.fontSize = value; }, size + "%");
  if (path !== "task details") return page.locator(screens[path]);
  await page.locator("input[name=task]").fill("Read the outline");
  await page.getByRole("button", { name: "Add task", exact: true }).click();
  await page.getByRole("button", { name: "Read the outline", exact: true }).click();
  return page.getByRole("dialog", { name: "Task details" }).locator('textarea[name="description"]');
}

for (const colorScheme of ["light", "dark"] as const)
  test.describe(`Numbers and help card · 390 ${colorScheme} 200`, () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme });
    for (const path of ["coach", "brain-dump"] as const) for (const text of danger.slice(0, 2)) for (const entry of ["typed", "pasted"])
      test(`${path} · ${entry} · ${text}`, async ({ page }) => {
        await open(page, path);
        await listenForLoops(page);
        await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
        const field = page.locator(screens[path]);
        for (const [height, offset] of [[294, 108], [294, 0], [220, 0]]) {
          const label = [height, offset].join("/");
          await field.focus();
          await keyboard(page, height, offset);
          await expect.poll(() => helpLayers(page), label + " empty").toEqual(clear);
          if (entry === "typed") await field.pressSequentially(text);
          else await field.fill(text);
          await expect(page.locator("[data-writing-help]"), label).toHaveCount(1);
          await expect.poll(() => helpLayers(page), label).toEqual(clear);
          // It must stay so, not only pass through.
          await page.waitForTimeout(600);
          expect(await helpLayers(page), label + " later").toEqual(clear);
          // The card opened again at each size, not only resized.
          await keyboard(page, 844, 0);
          await expect.poll(() => helpLayers(page), label + " tall").toEqual(clear);
          await keyboard(page, height, offset);
          await expect.poll(() => helpLayers(page), label + " again").toEqual(clear);
          // Somebody who scrolls on in the card still has both numbers, and nothing lies over the advice or a control.
          for (const by of [60, 240, 900, -300]) {
            await scrollCard(page, by);
            await settled(page);
            expect(await helpLayers(page), `${label} scrolled ${by}`).toEqual(clear);
          }
          await keyboard(page, 844, 0);
          await page.getByRole("alert").getByRole("button", { name: "Close", exact: true }).click();
          await field.fill("");
          await field.blur();
        }
        expect(await loops(page)).toEqual([]);
      });

    for (const path of ["coach", "brain-dump", "task details"] as const) for (const edge of ["middle", "bottom"] as const)
      for (const [height, offset] of [[500, 80], [294, 108], [220, 0]])
      test(`${path} · one press on Close at the ${edge} is enough at ${height}/${offset}`, async ({ page }) => {
        const field = await smallCard(page, path, 200);
        const text = danger[colorScheme === "light" ? 0 : 1]!;
        await field.focus();
        await keyboard(page, height, offset);
        await field.fill(text);
        const close = page.getByRole("alert").getByRole("button", { name: "Close", exact: true });
        await expect(close).toHaveCount(1);
        await settled(page);
        expect(await helpLayers(page)).toEqual(clear);
        // Every line of the advice comes into sight, and none lies under the numbers.
        expect(await adviceLines(page)).toEqual(allRead);
        await close.evaluate((el, edge) => {
          for (let up = el.parentElement; up; up = up.parentElement) if (/auto|scroll/.test(getComputedStyle(up).overflowY)) {
            const r = el.getBoundingClientRect(), pane = up.getBoundingClientRect(), view = visualViewport!;
            const top = Math.max(pane.top, view.offsetTop), bottom = Math.min(pane.bottom, view.offsetTop + view.height);
            up.scrollTop += edge === "bottom" ? Math.ceil(r.bottom - bottom) : r.top + r.height / 2 - (top + bottom) / 2;
          }
        }, edge);
        await settled(page);
        // The row of the numbers can have taken its room only now.
        await close.evaluate(el => el.scrollIntoView({ block: "nearest" }));
        await settled(page);
        expect(await helpLayers(page)).toEqual(clear);
        const at = await close.evaluate(el => {
          const r = el.getBoundingClientRect(), view = visualViewport!;
          const free = (x: number, y: number) => el.contains(document.elementFromPoint(r.left + r.width * x, r.top + r.height * y));
          return { x: r.left + r.width / 2, y: r.bottom - 3, high: r.height >= 44 && r.width >= 44,
            inside: r.top >= view.offsetTop - 0.5 && r.bottom <= view.offsetTop + view.height + 0.5,
            // Its corners are round.
            free: [[0.5, 0.5], [0.5, 0.05], [0.5, 0.95], [0.05, 0.5], [0.95, 0.5]].every(([x, y]) => free(x!, y!)) };
        });
        expect(at).toMatchObject({ high: true, inside: true, free: true });
        // A slow finger: the page has time to move under it.
        await page.mouse.move(at.x, at.y);
        await page.mouse.down();
        await page.waitForTimeout(400);
        await page.mouse.up();
        await expect(close).toHaveCount(0);
        await expect(field).toHaveValue(text);
        await expect.poll(() => numbersInSight(page)).toEqual([0, 0]);
      });

    for (const path of ["coach", "brain-dump", "task details"] as const) for (const size of [100, 200])
      for (const [height, offset] of [[294, 108], [220, 0]])
      test(`${path} · a slow reader comes to Close and never goes back at ${height}/${offset} and ${size} %`, async ({ page }) => {
        test.slow();
        const field = await smallCard(page, path, size);
        const text = danger[colorScheme === "light" ? 0 : 1]!;
        await field.focus();
        await keyboard(page, height, offset);
        await field.fill(text);
        await expect(page.locator("[data-writing-help]")).toHaveCount(1);
        await settled(page);
        expect(await slowScroll(page)).toEqual(calm);
        expect((await helpLayers(page)).missing).toEqual([]);
        expect(await adviceLines(page)).toEqual(allRead);
        await pressClose(page);
        await expect(page.locator("[data-writing-help]")).toHaveCount(0);
        await expect(field).toHaveValue(text);
      });

    for (const path of ["coach", "brain-dump"] as const)
      test(`${path} · the numbers are back after leaving and returning at once`, async ({ page }) => {
        await open(page, path);
        const field = page.locator(screens[path]);
        await field.pressSequentially(danger[0]);
        await expect(page.locator("[data-writing-help]")).toHaveCount(1);
        await page.getByRole("alert").getByRole("button", { name: "Close", exact: true }).click();
        await field.fill("");
        await expect.poll(() => numbersInSight(page)).toEqual([0, 0]);
        await field.evaluate((el: HTMLElement) => { el.blur(); el.focus(); });
        await expect.poll(() => numbersInSight(page)).toEqual([1, 1]);
      });

    for (const path of ["coach", "brain-dump"] as const)
      test(`${path} · Close after a reload counts for the restored words`, async ({ page }) => {
        const text = danger[0];
        await open(page, path);
        const field = page.locator(screens[path]);
        await field.fill(text);
        await expect(page.locator("[data-writing-help]")).toHaveCount(1);
        await page.waitForTimeout(600);
        await page.reload();
        await mount(page);
        await expect(field).toHaveValue(text);
        await page.getByRole("alert").getByRole("button", { name: "Close", exact: true }).click();
        await field.focus();
        await page.waitForTimeout(600);
        expect(await numbersInSight(page)).toEqual([0, 0]);
        // The second field holds the same words before anybody visits it.
        await page.evaluate(text => {
          const second = document.createElement("textarea");
          second.id = "second";
          second.value = text;
          second.style.cssText = "position:fixed;top:0;left:0;z-index:9";
          document.body.append(second);
        }, text);
        await page.locator("#second").focus();
        await expect.poll(() => numbersInSight(page)).toEqual([1, 1]);
        // Left behind, words nobody closed keep the numbers, with a Close of their own in the same row.
        const layer = page.locator("[data-writing-contacts]");
        await page.locator("#second").evaluate((el: HTMLElement) => el.blur());
        await expect.poll(() => numbersInSight(page)).toEqual([1, 1]);
        const close = layer.getByRole("button", { name: "Close", exact: true });
        await expect(close).toBeVisible();
        expect(await layer.evaluate(bar => {
          const middle = (el: Element) => { const r = el.getBoundingClientRect(); return (r.top + r.bottom) / 2; };
          const all = Array.from(bar.querySelectorAll("a, button")).map(middle);
          return Math.max(...all) - Math.min(...all);
        })).toBeLessThan(20);
        await close.click();
        await expect.poll(() => numbersInSight(page)).toEqual([0, 0]);
      });
  });

for (const [width, height] of [[390, 844], [390, 320], [1280, 800]] as const) for (const colorScheme of ["light", "dark"] as const)
  test.describe(`Numbers and help card · each field for itself · ${width}x${height} ${colorScheme}`, () => {
    test.use({ viewport: { width, height }, colorScheme });
    // Light goes with the usual letters, dark with letters of double size.
    const size = colorScheme === "light" ? 100 : 200;
    const routine = async (page: Page) => {
      await open(page, "routines");
      await page.evaluate(value => { document.documentElement.style.fontSize = value; }, size + "%");
      const form = page.locator("form").filter({ has: page.locator('textarea[name="body"]') });
      return { name: form.locator('input[name="title"]'), steps: form.locator('textarea[name="body"]') };
    };
    const layer = (page: Page) => page.locator("[data-writing-contacts]");
    const close = (page: Page) => layer(page).getByRole("button", { name: "Close", exact: true });
    const leave = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

    test("two fields keep their own numbers and their own Close", async ({ page }) => {
      const { name, steps } = await routine(page);
      await name.fill(danger[1]!);
      await steps.fill(danger[0]!);
      await close(page).click();
      await expect(steps).toBeFocused();
      // The name still needs them, also when nobody stands in any field.
      for (const away of [false, true]) {
        if (away) await leave(page);
        await settled(page);
        expect(await helpLayers(page)).toEqual(clear);
        await expect(close(page)).toBeVisible();
      }
      await close(page).click();
      await settled(page);
      for (const field of [steps, name, steps]) {
        await field.focus();
        await settled(page);
        await expect(layer(page).locator("a:visible")).toHaveCount(0);
      }
      // One changed word, and that field has them again. The other one stays closed.
      await name.press("End");
      await name.press("!");
      await expect(close(page)).toBeVisible();
      await close(page).click();
      await expect(layer(page).locator("a:visible")).toHaveCount(0);
      await expect(name).toHaveValue(danger[1] + "!");
      await expect(steps).toHaveValue(danger[0]!);
    });

    test("a closed field stays closed after ordinary words in another one", async ({ page }) => {
      const { name, steps } = await routine(page);
      await name.fill(danger[0]!);
      await close(page).click();
      await steps.fill("Buy milk");
      await settled(page);
      expect(await helpLayers(page)).toEqual(clear);
      await name.focus();
      await settled(page);
      await expect(layer(page).locator("a:visible")).toHaveCount(0);
      await leave(page);
      await settled(page);
      await expect(layer(page).locator("a:visible")).toHaveCount(0);
    });

    test("words behind two hundred empty letters count after the name is left", async ({ page }) => {
      const { name } = await routine(page);
      await name.focus();
      await page.keyboard.insertText(" ".repeat(201) + danger[0]);
      expect(await name.inputValue()).toBe(" ".repeat(200));
      await leave(page);
      await settled(page);
      expect(await helpLayers(page)).toEqual(clear);
      await close(page).click();
      await leave(page);
      await settled(page);
      await expect(layer(page).locator("a:visible")).toHaveCount(0);
    });

    for (const path of ["coach", "brain-dump", "search", "routines"] as const)
      test(`${path} · words that come back after a reload have both numbers before any touch`, async ({ page }) => {
        const field = path === "routines" ? (await routine(page)).name : await smallCard(page, path, size);
        const text = danger[colorScheme === "light" ? 0 : 1]!;
        await field.fill(text);
        await page.waitForTimeout(600);
        await page.reload();
        await mount(page);
        await page.evaluate(value => { document.documentElement.style.fontSize = value; }, size + "%");
        await expect(field).toHaveValue(text);
        await expect.poll(async () => (await helpLayers(page)).missing).toEqual([]);
        await settled(page);
        expect(await helpLayers(page)).toEqual(clear);
        expect(await page.evaluate(() => document.activeElement?.matches("input, textarea"))).toBe(false);
      });
  });

test.describe("Numbers and help card · a sheet that opens", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("a task sheet shows each number once while it still grows", async ({ page }) => {
    await open(page, "tasks");
    await page.locator("input[name=task]").fill("Read the outline");
    await page.getByRole("button", { name: "Add task", exact: true }).click();
    await page.addStyleTag({ content: "[role=dialog] { animation-delay: -60ms !important; animation-play-state: paused !important; }" });
    await page.getByRole("button", { name: "Read the outline", exact: true }).click();
    const sheet = page.getByRole("dialog", { name: "Task details" });
    await sheet.locator('textarea[name="description"]').fill(danger[0]);
    const card = sheet.getByRole("alert");
    for (const number of ["101", "1201"])
      await card.getByRole("link", { name: number, exact: true }).click({ trial: true });
    expect(await sheet.evaluate(el => el.getAnimations().length)).toBe(1);
    await expect(page.locator("[data-writing-contacts] a:visible")).toHaveCount(0);
  });
});

test.describe("Numbers beside a field · a real press", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  for (const number of ["101", "1201"]) for (const how of ["mouse", "touch"])
    test(`${how} on ${number} counts`, async ({ page }) => {
      await open(page, "coach");
      await page.evaluate(() => {
        const pressed: string[] = [];
        Object.assign(window, { pressed });
        // Nothing may call from a test.
        document.addEventListener("click", event => {
          const link = (event.target as Element).closest("a[href^='tel:']");
          if (link) { event.preventDefault(); pressed.push(link.getAttribute("href")!); }
        }, true);
      });
      const field = page.locator(composer);
      await field.focus();
      const link = page.locator(`[data-writing-contacts] a[href="tel:${number}"]`);
      await expect(link).toBeVisible();
      await settled(page);
      const box = (await link.boundingBox())!;
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
      if (how === "touch") await page.touchscreen.tap(x, y);
      else {
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.waitForTimeout(400);
        await page.mouse.up();
      }
      expect(await page.evaluate(() => (window as unknown as { pressed: string[] }).pressed)).toEqual(["tel:" + number]);
      await expect(field).toBeFocused();
    });
});

for (const width of [320, 390, 1280]) {
  test.describe(`Task actions at ${width}`, () => {
    test.use({ viewport: { width, height: 844 }, hasTouch: true });
    test("the name opens and the checkbox alone completes", async ({ page }) => {
      await open(page, "tasks");
      const title = "Write the invitation and confirm which neighbours can bring chairs";
      await page.locator("input[name=task]").fill(title);
      await page.getByRole("button", { name: "Add task", exact: true }).click();
      const name = page.getByRole("button", { name: title, exact: true });
      const box = page.getByRole("checkbox", { name: title, exact: true });
      for (const action of ["touch", "mouse", "Enter", "Space"]) {
        await expect(box).not.toBeChecked();
        if (action === "touch") await name.tap();
        else if (action === "mouse") await name.click();
        else await name.press(action);
        const dialog = page.getByRole("dialog", { name: "Task details" });
        await expect(dialog.locator('input[name="title"]')).toHaveValue(title);
        await page.keyboard.press("Escape");
        await expect(dialog).toBeHidden();
        await expect(box).not.toBeChecked();
      }
      await box.press("Space");
      await expect(box).toBeChecked();
      await box.tap();
      await expect(box).not.toBeChecked();
    });
  });
}

for (const path of ["coach", "chat"]) for (const auto of [false, true]) {
  test(`${path} · embedded help stays on device · ${auto ? "automatic" : "first tap"}`, async ({ page }) => {
    await recordSpeech(page, auto);
    const calls = await open(page, path);
    const reply = `First. ${LINES.emergency[1]} Last.`;
    await page.route("**/api/chat", route => route.request().postDataJSON().op === "ask"
      ? route.fulfill({ json: { text: reply, meta: {} } }) : route.fallback());
    await page.route("**/api/ai-keys", route => route.abort());
    calls.length = 0;
    await page.locator(composer).fill("What is next?");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    if (!auto) await page.getByRole("button", { name: "Read aloud", exact: true }).click();
    await expect.poll(() => speech(page)).toEqual([reply]);
    expect(calls.filter(call => call.includes("/api/ai-keys"))).toEqual([]);
  });
}

test("ordinary answers request the chosen voice and offer Tempo on failure", async ({ page }) => {
  await recordSpeech(page);
  await open(page, "chat");
  const text = "Call the pharmacy about the opening hours of store 101.";
  const requests: unknown[] = [];
  await page.route("**/api/chat", route => route.request().postDataJSON().op === "ask"
    ? route.fulfill({ json: { text, meta: {} } }) : route.fallback());
  await page.route("**/api/ai-keys", route => {
    requests.push(route.request().postDataJSON());
    return route.abort();
  });
  await page.locator(composer).fill("What is next?");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await page.getByRole("button", { name: "Read aloud", exact: true }).click();
  const fallback = page.getByRole("button", { name: "Use Tempo this time" });
  await expect(fallback).toBeVisible();
  expect(await speech(page)).toEqual([]);
  await fallback.click();
  await expect.poll(() => speech(page)).toEqual([text]);
  expect(requests).toEqual([{ op: "voice", text }]);
});

import { DOSE_EN, DOSE_HE } from "../../apps/web/lib/ai/dose-lines";
import { medicineWords } from "../../apps/web/lib/ai/dose";

type SpeechWindow = Window & {
  capturedSpeech: { text: string; voice?: string }[];
  loadVoices(): void;
};

// Only the answer fixture can get through. In particular, no notice or audio request can succeed.
async function offlineAnswer(page: Page, auto: boolean, mode: "ready" | "late" | "remote", flag = "1") {
  await page.addInitScript(({ auto, mode }) => {
    if (auto) localStorage.setItem("tempo-read-aloud", "on");
    const capturedSpeech: SpeechWindow["capturedSpeech"] = [];
    const synth = new EventTarget();
    let ready = mode === "ready";
    const voices = ["en-US", "he-IL"].flatMap(lang => [
      { lang, name: "outside", localService: false, default: true },
      { lang, name: lang, localService: true, default: false },
    ]);
    Object.defineProperty(window, "speechSynthesis", { value: Object.assign(synth, {
      getVoices: () => voices.filter(v => ready || !v.localService),
      cancel() {},
      speak: (u: SpeechSynthesisUtterance) => capturedSpeech.push({ text: u.text, voice: u.voice?.name }),
    }) });
    Object.assign(window, {
      SpeechSynthesisUtterance: class { constructor(public text: string) {} },
      capturedSpeech,
      loadVoices() {
        ready = true;
        synth.dispatchEvent(new Event("voiceschanged"));
      },
    });
  }, { auto, mode });
  const calls = await open(page, "coach");
  await page.evaluate(value => { process.env.NEXT_PUBLIC_TEMPO_PART_HELP_VOICE = value; }, flag);
  const question = "What is next?";
  let reply = "";
  await page.route("**/*", route => {
    const req = route.request();
    if (req.url().endsWith("/api/chat") && req.postDataJSON()?.op === "ask")
      return route.fulfill({ json: { text: reply, meta: {} } });
    return route.abort();
  });
  calls.length = 0;
  const capturedSpeech = () => page.evaluate(() => (window as unknown as SpeechWindow).capturedSpeech);
  const send = async (text: string) => {
    reply = text;
    const answers = page.locator('[data-role="assistant"]');
    const before = await answers.count();
    await page.locator(composer).fill(question);
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(answers).toHaveCount(before + 1);
    const answer = answers.last();
    if (!auto) {
      expect(await capturedSpeech()).toHaveLength(before);
      await answer.getByRole("button", { name: "Read aloud", exact: true }).click();
    }
    return answer;
  };
  // Completing an ask also refreshes the conversation list. Both attempts are aborted above.
  const attempts = () => calls.filter(call => call !== "POST /api/chat threads");
  return { attempts, send, capturedSpeech, question };
}

for (const auto of [false, true]) test.describe(`Offline reading · ${auto ? "automatic" : "manual"}`, () => {
  test("whole fixed replies use the matching local voice once", async ({ page }) => {
    const { send, capturedSpeech, attempts, question } = await offlineAnswer(page, auto, "ready");
    const expected = [];
    for (const text of [...LINES.emergency, lines, DOSE_EN, DOSE_HE, `Before. ${LINES.any[1]} After.`]) {
      await send(text);
      expected.push({ text: medicineWords(text, question).replaceAll("\n", " "), voice: /[א-ת]/.test(text) ? "he-IL" : "en-US" });
      expect(await capturedSpeech()).toEqual(expected);
      expect(attempts()).toEqual(expected.map(() => "POST /api/chat ask"));
    }
  });

  test("first read catches delayed voices and ignores further events", async ({ page }) => {
    const { send, capturedSpeech, attempts } = await offlineAnswer(page, auto, "late");
    await send(LINES.emergency[1]);
    await page.evaluate(() => {
      const w = window as unknown as SpeechWindow;
      w.loadVoices();
      w.loadVoices();
    });
    await expect.poll(capturedSpeech).toEqual([{ text: LINES.emergency[1], voice: "he-IL" }]);
    expect(attempts()).toEqual(["POST /api/chat ask"]);
  });

  test("outside voice stays silent and the numbers remain beside a failure message", async ({ page }) => {
    const { send, capturedSpeech, attempts } = await offlineAnswer(page, auto, "remote");
    const answer = await send(LINES.emergency[0]);
    await expect(answer.getByText("This browser can't read aloud.")).toBeVisible({ timeout: 2500 });
    await expect(answer.locator(".tp-msg__text")).toHaveText(LINES.emergency[0]);
    expect(attempts()).toEqual(["POST /api/chat ask", "POST /api/flow/coach first_words"]);
    expect(await capturedSpeech()).toEqual([]);
  });

  for (const flag of ["1", "true"]) test(`check still required · switch ${flag}`, async ({ page }) => {
    const { send, capturedSpeech, attempts } = await offlineAnswer(page, auto, "ready", flag);
    await send(flag === "1" ? "Water the garden." : LINES.emergency[0]);
    await expect.poll(attempts).toEqual(["POST /api/chat ask", "POST /api/flow/coach first_words"]);
    expect(await capturedSpeech()).toEqual([]);
  });
});

// The top bar stays over the page, so a phone number that slides under it can no longer be tapped.
async function phonesFree(page: Page, when: string) {
  for (const number of ["101", "1201"]) {
    const free = await page.locator(`.coach-contacts a[href="tel:${number}"]`).evaluate(link => {
      const box = link.getBoundingClientRect();
      const view = visualViewport!;
      const inside = box.top >= view.offsetTop && box.bottom <= view.offsetTop + view.height;
      return inside && [box.top + 2, box.top + box.height / 2, box.bottom - 2]
        .every(y => link.contains(document.elementFromPoint(box.x + box.width / 2, y)));
    });
    expect.soft(free, `${number} can be tapped ${when}`).toBe(true);
  }
}

for (const [width, height] of [[1280, 568], [1280, 480], [390, 420]] as const)
for (const size of [100, 200]) for (const small of [true, false])
test(`I’m stuck keeps both numbers free · ${width}x${height} · text ${size} % · ${small ? "small from the start" : "made small later"}`, async ({ page }) => {
  await page.setViewportSize({ width, height: small ? height : 900 });
  // The welcome link stands above the coach and takes room from the numbers.
  await page.addInitScript(() => Object.defineProperty(window, "process", {
    get: () => ({ env: { NEXT_PUBLIC_TEMPO_PART_WELCOME: "1" } }), set() {},
  }));
  await open(page, "coach");
  await expect(page.getByRole("button", { name: "What can I do here?" })).toBeVisible();
  await page.evaluate(value => { document.documentElement.style.fontSize = value; }, size + "%");
  const pane = page.locator("#flow-content");
  await pane.evaluate(el => { el.scrollTop = el.scrollHeight; });
  await page.getByRole("button", { name: "I’m stuck", exact: true }).first().dispatchEvent("click");
  const field = page.getByLabel("What is in the way? (optional)");
  await expect(field).toBeVisible();
  if (!small) await page.setViewportSize({ width, height });
  await page.waitForTimeout(200);
  await phonesFree(page, "in I’m stuck");
  await field.click();
  await page.waitForTimeout(200);
  await phonesFree(page, "after a click into the field");
  await page.keyboard.insertText(danger[1]);
  await expect(page.getByRole("alert").filter({ hasText: "Help is available" })).toBeVisible();
  await page.waitForTimeout(200);
  await phonesFree(page, "beside words of danger");
  for (const top of [10_000, 0]) {
    await pane.evaluate((el, y) => { el.scrollTop = y; }, top);
    await page.waitForTimeout(200);
    await phonesFree(page, `after scrolling to ${top}`);
  }
  await expect(field).toHaveValue(danger[1]);
});

for (const colorScheme of ["light", "dark"] as const) test.describe(`Welcome link beside I’m stuck · ${colorScheme}`, () => {
  test.use({ colorScheme, viewport: { width: 390, height: 900 } });
  for (const [language, words] of [["English", danger[0]!], ["Hebrew", danger[1]!]] as const)
  test(`stays away after the guide was opened and closed · ${language}`, async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(window, "process", {
      get: () => ({ env: { NEXT_PUBLIC_TEMPO_PART_WELCOME: "1" } }), set() {},
    }));
    await open(page, "coach");
    const link = page.getByRole("button", { name: "What can I do here?" });
    await link.click();
    await page.getByRole("button", { name: "Later", exact: true }).click();
    await expect(link).toBeVisible();
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    await page.setViewportSize({ width: 390, height: 420 });
    await page.getByRole("button", { name: "I’m stuck", exact: true }).first().dispatchEvent("click");
    const field = page.getByLabel("What is in the way? (optional)");
    await expect(field).toBeVisible();
    await expect(link).toBeHidden();
    await phonesFree(page, "in I’m stuck");
    await field.evaluate((input: HTMLInputElement) => input.focus());
    await page.keyboard.insertText(words);
    await page.waitForTimeout(200);
    await phonesFree(page, "beside words of danger");
    // A part of the field can be tapped, without any scrolling.
    expect(await field.evaluate(input => {
      const box = input.getBoundingClientRect();
      return Array.from({ length: Math.ceil(box.height) }, (_, y) => document.elementFromPoint(box.x + box.width / 2, box.top + y))
        .filter(hit => hit === input).length;
    })).toBeGreaterThanOrEqual(24);
  });
});
