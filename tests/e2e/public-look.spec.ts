import { expect, type Page, test } from "@playwright/test";
import { paintedContrast } from "./painted";

/** The public pages in the approved look: docs/design/zen/DESIGN.md section 0. */
const pages = ["/", "/coming-soon", "/contact"];
test.describe.configure({ mode: "parallel" });
const phone = { width: 390, height: 844 };
const desk = { width: 1280, height: 900 };

/** What a person reads: size, font and contrast of every visible text. */
function texts(page: Page) {
  return page.evaluate(() => {
    const paint = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    if (!paint) throw new Error("no canvas");
    const rgba = (color: string) => {
      paint.clearRect(0, 0, 1, 1);
      paint.fillStyle = color;
      paint.fillRect(0, 0, 1, 1);
      const [r = 0, g = 0, b = 0, a = 0] = paint.getImageData(0, 0, 1, 1).data;
      return [r, g, b, a / 255] as const;
    };
    const light = (c: readonly number[]) =>
      [0.2126, 0.7152, 0.0722].reduce((sum, weight, i) => {
        const v = (c[i] ?? 0) / 255;
        return sum + weight * (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      }, 0);
    const over = (top: readonly number[], under: readonly number[]) =>
      [0, 1, 2].map((i) => (top[i] ?? 0) * (top[3] ?? 1) + (under[i] ?? 0) * (1 - (top[3] ?? 1)));
    const seen = (el: Element) =>
      el.checkVisibility({ opacityProperty: false, visibilityProperty: true }) &&
      el.getBoundingClientRect().width > 1 &&
      !el.closest("[aria-hidden=true], svg, script, style, nextjs-portal");
    const ground = (el: Element) => {
      const layers: (readonly number[])[] = [];
      for (let at: Element | null = el; at; at = at.parentElement) {
        const color = rgba(getComputedStyle(at).backgroundColor);
        if (color[3] > 0) layers.push(color);
        if (color[3] >= 1) break;
      }
      return layers.reverse().reduce<readonly number[]>((under, top) => over(top, under), [255, 255, 255]);
    };
    const found = [...document.querySelectorAll("body *")].filter(
      (el) => seen(el) && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim())
    );
    return {
      texts: found.map((el) => {
        const style = getComputedStyle(el);
        const under = ground(el);
        const [a = 0, b = 0] = [light(over(rgba(style.color), under)), light(under)].sort((x, y) => y - x);
        return {
          text: el.textContent?.trim().slice(0, 40) ?? "",
          size: Number.parseFloat(style.fontSize),
          font: style.fontFamily.split(",")[0] ?? "",
          contrast: (a + 0.05) / (b + 0.05),
        };
      }),
      filled: [...document.querySelectorAll("main a, main button, header a, header button, form button")]
        .filter((el) => seen(el) && el.getBoundingClientRect().top < innerHeight)
        .filter((el) => {
          const accent = getComputedStyle(el).getPropertyValue("--tp-accent");
          return rgba(getComputedStyle(el).backgroundColor).join() === rgba(accent).join();
        })
        .map((el) => el.textContent?.trim()),
      ground: light(rgba(getComputedStyle(document.querySelector("h1") ?? document.body).color)),
      sideways: document.documentElement.scrollWidth - innerWidth,
      height: document.documentElement.scrollHeight,
    };
  });
}

for (const path of pages) {
  for (const colorScheme of ["light", "dark"] as const) {
    test(`${path} is readable by ${colorScheme}, without small text or a code font`, async ({ page }) => {
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      for (const size of [phone, desk]) {
        await page.setViewportSize(size);
        await page.goto(path);
        const seen = await texts(page);
        expect(seen.texts.length).toBeGreaterThan(5);
        // Light ink on a dark page by night, dark ink on paper by day.
        if (colorScheme === "dark") expect(seen.ground).toBeGreaterThan(0.6);
        else expect(seen.ground).toBeLessThan(0.1);
        expect(seen.texts.filter((t) => t.size < 15)).toEqual([]);
        expect(seen.texts.filter((t) => /mono/i.test(t.font))).toEqual([]);
        expect(seen.texts.filter((t) => t.contrast < 4.5)).toEqual([]);
      }
    });
  }

  test(`${path} has one filled button in the first view and no sideways scroll`, async ({ page }) => {
    for (const size of [{ width: 320, height: 700 }, phone, desk]) {
      await page.setViewportSize(size);
      await page.goto(path);
      const seen = await texts(page);
      expect(seen.sideways).toBeLessThanOrEqual(0);
      expect(seen.filled).toHaveLength(1);
    }
  });
}

for (const path of pages) {
  for (const colorScheme of ["light", "dark"] as const) {
    test(`every painted letter of ${path} stands out by ${colorScheme}`, async ({ browser }) => {
      test.setTimeout(120_000);
      for (const size of [{ width: 320, height: 700 }, desk]) {
        const context = await browser.newContext({
          viewport: size,
          colorScheme,
          deviceScaleFactor: 2,
          reducedMotion: "reduce",
        });
        const page = await context.newPage();
        await page.goto(path);
        await page.evaluate(() => document.fonts.ready);
        const height = await page.evaluate(() => document.documentElement.scrollHeight);
        let read = 0;
        for (let top = 0; top < height; top += size.height * 0.9) {
          await page.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), top);
          const lines = await paintedContrast(page);
          read += lines.filter((line) => line.strokes > 0).length;
          expect(lines.filter((line) => line.contrast < 4.5)).toEqual([]);
        }
        expect(read).toBeGreaterThan(15);
        await context.close();
      }
    });
  }

  test(`text at 200% makes ${path} longer, not wider`, async ({ page }) => {
    for (const width of [320, 390]) {
      for (const how of ["the browser's text size", "every text twice its size"]) {
        await page.setViewportSize({ width, height: 844 });
        await page.goto(path);
        const cut = await page.evaluate((all) => {
          if (all) {
            const texts = [...document.querySelectorAll<HTMLElement>("body *")].filter((el) => !el.closest("svg"));
            const sizes = texts.map((el) => Number.parseFloat(getComputedStyle(el).fontSize));
            texts.forEach((el, i) => el.style.setProperty("font-size", `${(sizes[i] ?? 16) * 2}px`, "important"));
          } else document.documentElement.style.fontSize = "200%";
          const outside = [...document.querySelectorAll("a, button, input, label, h1, h2, h3, p, dt, dd, li")]
            .filter((el) => el.checkVisibility() && !el.closest("[aria-hidden=true], nextjs-portal"))
            .filter((el) => el.getBoundingClientRect().right > innerWidth + 1 || el.scrollWidth > innerWidth)
            .map((el) => el.textContent?.slice(0, 40) || el.id);
          return { wide: document.documentElement.scrollWidth - innerWidth, outside };
        }, how !== "the browser's text size");
        expect(cut, `${width}, ${how}`).toEqual({ wide: 0, outside: [] });
      }
    }
  });
}

test("the join button is in the first view of a small phone", async ({ browser }) => {
  for (const host of ["localhost:3000", "tempoflow.dev"]) {
    const context = await browser.newContext({
      viewport: { width: 320, height: 700 },
      extraHTTPHeaders: { "x-forwarded-host": host },
    });
    const page = await context.newPage();
    await page.goto(host === "tempoflow.dev" ? "/" : "/coming-soon");
    const join = await page.getByRole("button", { name: "Join the waitlist" }).boundingBox();
    expect((join?.y ?? 9999) + (join?.height ?? 0)).toBeLessThanOrEqual(700);
    await context.close();
  }
});

for (const size of [{ width: 320, height: 700 }, phone, { width: 1000, height: 900 }, desk])
  test(`no petal lies behind the words at ${size.width}, also when motion is allowed`, async ({ browser }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext({ viewport: size, deviceScaleFactor: 2, colorScheme: "light" });
    const page = await context.newPage();
    await page.goto("/coming-soon");
    // What plays once at the start has played.
    await page.waitForFunction(() =>
      [...document.querySelectorAll("#top .tf-in")].every((el) => getComputedStyle(el).opacity === "1")
    );
    const lines = await paintedContrast(page);
    expect(lines.filter((line) => line.contrast < 4.5)).toEqual([]);
    await context.close();
  });

test("the example in the demo is one sheet, without a box on it", async ({ page }) => {
  await page.goto("/coming-soon");
  for (const step of [1, 2, 3]) {
    await page.locator(`[data-go="${step}"]`).click();
    const boxes = await page.locator(`[data-step="${step}"] div:visible`).evaluateAll((all) =>
      all
        .filter((el) => {
          const style = getComputedStyle(el);
          return (
            style.boxShadow !== "none" || style.borderLeftWidth !== "0px" || style.backgroundColor !== "rgba(0, 0, 0, 0)"
          );
        })
        .map((el) => el.textContent)
    );
    expect(boxes).toEqual([]);
  }
});

test("Pricing is one press away in the header and the footer", async ({ page }) => {
  await page.setViewportSize(desk);
  await page.goto("/");
  await page.locator("header").getByRole("link", { name: "Pricing" }).click();
  await expect(page.locator("#pricing")).toBeInViewport();
  for (const width of [390, 960, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(page.locator("footer").getByRole("link", { name: "Pricing" })).toHaveAttribute("href", "#pricing");
    expect((await page.locator("header").boundingBox())?.height).toBeLessThan(90);
  }
});

test("the hills fade into the page", async ({ page }) => {
  await page.goto("/");
  const mask = await page.locator(".front-hills").evaluate((el) => getComputedStyle(el).maskImage);
  expect(mask).toMatch(/^linear-gradient\(.*rgba\(0, 0, 0, 0\)\)$/);
});

test("the waiting list never says yes beside another address", async ({ page }) => {
  let answer!: () => void;
  const slow = new Promise<void>((done) => {
    answer = done;
  });
  const sent: string[] = [];
  await page.route("**/api/waitlist", async (route) => {
    sent.push(route.request().postDataJSON().email);
    await slow;
    await route.fulfill({ status: 200, json: { ok: true } });
  });
  await page.goto("/coming-soon");
  const email = page.getByLabel("Your email");
  const yes = page.getByText("You're on the list.");
  await email.fill("first@example.com");
  await page.getByRole("button", { name: "Join the waitlist" }).click();
  await expect(email).not.toBeEditable();
  await email.press("End");
  await page.keyboard.type("x");
  await expect(email).toHaveValue("first@example.com");
  answer();
  await expect(yes).toBeVisible();
  expect(sent).toEqual(["first@example.com"]);
  await email.fill("second@example.com");
  await expect(yes).toBeHidden();
});

test("the front page has the seal mark, an indigo button and one way to sign up", async ({ page }) => {
  await page.goto("/");
  const colors = await page.evaluate(() => ({
    mark: getComputedStyle(document.querySelector("header a svg rect") as Element).fill,
    button: getComputedStyle(document.querySelector('main a[href="/sign-up"]') as Element).backgroundColor,
  }));
  expect(colors).toEqual({ mark: "rgb(179, 54, 43)", button: "rgb(31, 58, 95)" });
  await expect(page.locator('header a[href="/sign-up"]')).toHaveCount(0);
  await expect(page.locator('header a[href="/sign-in"]')).toBeVisible();
});

test("the front page's header is one row on a phone, and the page is short", async ({ page }) => {
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    const middles = await page
      .locator("header a:visible, header button:visible")
      .evaluateAll((all) => all.map((el) => { const r = el.getBoundingClientRect(); return r.top + r.height / 2; }));
    expect(middles.length).toBe(3);
    expect(Math.max(...middles) - Math.min(...middles)).toBeLessThan(4);
  }
  // It was 9,282 pixels.
  expect((await texts(page)).height).toBeLessThan(5500);
});

test("the launch page's header is one row on a phone, with a quiet sign-in", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: phone,
    extraHTTPHeaders: { "x-forwarded-host": "tempoflow.dev" },
  });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.locator(".tf-launch")).toBeVisible();
  const seen = await texts(page);
  expect(seen.filled).toEqual(["Join the waitlist"]);
  const bar = await page.locator(".tf-nav-bar").boundingBox();
  expect(bar?.height).toBeLessThan(70);
  const back = await page.locator("header .tf-beta").evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(back).toBe("rgba(0, 0, 0, 0)");
  await context.close();
});

test("nothing on coming-soon moves by itself in a rhythm", async ({ page }) => {
  await page.clock.install();
  await page.goto("/coming-soon");
  await expect(page.getByRole("button", { name: "Join the waitlist" })).toBeEnabled();
  const endless = await page.evaluate(
    () =>
      document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations === Number.POSITIVE_INFINITY).length
  );
  expect(endless).toBe(0);
  await page.clock.runFor(12_000);
  await expect(page.locator('[data-step="1"]')).toBeVisible();
  await expect(page.locator('[data-step="2"]')).toBeHidden();
});

test("a press on a demo tab before the scripts are there is not lost", async ({ page }) => {
  let release!: () => void;
  const scripts = new Promise<void>((ready) => {
    release = ready;
  });
  await page.route("**/_next/**/*.js*", async (route) => {
    await scripts;
    await route.continue();
  });
  const second = page.getByRole("tab", { name: /Tempo finds the beat/ });
  try {
    await page.goto("/coming-soon", { waitUntil: "commit" });
    await expect(second).toBeDisabled();
  } finally {
    release();
  }
  await second.click();
  await expect(page.locator('[data-step="2"]')).toBeVisible();
});
