import { expect, type Page, test } from "@playwright/test";

/** The public pages in the approved look: docs/design/zen/DESIGN.md section 0. */
const pages = ["/", "/coming-soon", "/contact"];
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
      if (size.width >= 390) expect(seen.filled).toHaveLength(1);
    }
  });
}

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
