import { expect, type Page, test } from "@playwright/test";
import { paintedContrast, wholePageContrast } from "./painted";

/** The public pages in the approved look: docs/design/zen/DESIGN.md section 0. */
const pages = ["/", "/coming-soon", "/contact"];
test.describe.configure({ mode: "parallel" });
const phone = { width: 390, height: 844 };
const desk = { width: 1280, height: 900 };
const small = { width: 320, height: 700 };
/** The same pages, and "/" as the live site shows it. */
const views = [...pages.map((path) => ({ name: path, path, host: "localhost:3000" })), { name: "/ at launch", path: "/", host: "tempoflow.dev" }];

/**
 * The start page and /contact are the live ones. Some strict tests below are red on the live site too
 * (release 8626e2bde), because of its look, which is to stay for now. They keep their full strength and
 * are marked here. Once the look is repaired, the mark turns red and has to go.
 */
const liveLook = (when = true) =>
  test.fail(when, "Known fault of the live look, red on release 8626e2bde as well. Do not soften this test.");
const start = (path: string, host = "") => path === "/coming-soon" || host === "tempoflow.dev";

/** Text at 200%: every text twice its size, as a browser's text zoom does it. */
function doubleText(page: Page) {
  return page.evaluate(() => {
    const texts = [...document.querySelectorAll<HTMLElement>("body *")].filter((el) => !el.closest("svg"));
    const sizes = texts.map((el) => Number.parseFloat(getComputedStyle(el).fontSize));
    texts.forEach((el, i) => el.style.setProperty("font-size", `${(sizes[i] ?? 16) * 2}px`, "important"));
  });
}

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
    const field = document.querySelector("#tf-email-hero");
    const fieldContrast = field && seen(field) ? [null, "::placeholder"].map((pseudo) => {
      const under = ground(field);
      const ink = rgba(getComputedStyle(field, pseudo).color);
      const a = light(over(ink, under));
      const b = light(under);
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    }) : [];
    return {
      fieldContrast,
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
      liveLook(path !== "/");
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
    liveLook(start(path));
    for (const size of [small, phone, desk]) {
      await page.setViewportSize(size);
      await page.goto(path);
      const seen = await texts(page);
      expect(seen.sideways).toBeLessThanOrEqual(0);
      expect(seen.filled).toHaveLength(1);
    }
  });
}

for (const { name, path, host } of views) {
  for (const colorScheme of ["light", "dark"] as const) {
    for (const size of [small, phone, desk]) {
      test(`every painted letter of ${name} stands out by ${colorScheme} at ${size.width}`, async ({ browser }) => {
        liveLook(start(path, host));
        test.setTimeout(150_000);
        const context = await browser.newContext({
          viewport: size,
          extraHTTPHeaders: { "x-forwarded-host": host },
          colorScheme,
          deviceScaleFactor: 2,
          reducedMotion: "reduce",
        });
        const page = await context.newPage();
        await page.goto(path);
        const { read, missed } = await wholePageContrast(page);
        expect(missed).toEqual([]);
        expect(read.filter((line) => line.contrast < 4.5)).toEqual([]);
        expect(read.length).toBeGreaterThan(15);
        await context.close();
      });
    }
  }

  test(`every control of ${name} shows whole words and a whole focus ring`, async ({ browser }) => {
    test.setTimeout(90_000);
    for (const size of [small, phone, desk])
      for (const colorScheme of ["light", "dark"] as const) {
        const context = await browser.newContext({
          viewport: size,
          colorScheme,
          reducedMotion: "reduce",
          extraHTTPHeaders: { "x-forwarded-host": host },
        });
        const page = await context.newPage();
        await page.goto(path);
        for (const scale of ["100%", "200%"]) {
          if (scale === "200%") await doubleText(page);
          const faults = await page.evaluate(() =>
            [...document.querySelectorAll<HTMLElement>("a, button, input, kbd")]
              .filter((el) => el.checkVisibility() && !el.closest(".tf-trap, nextjs-portal"))
              .flatMap((el) => {
                const box = el.getBoundingClientRect();
                const said = el.textContent?.trim().slice(0, 30) || el.id;
                const words = document.createRange();
                words.selectNodeContents(el);
                const cut =
                  el.scrollHeight > el.clientHeight + 1 && getComputedStyle(el).display !== "inline"
                    ? [`${said}: ${el.scrollHeight} in ${el.clientHeight}`]
                    : [];
                const out = [...words.getClientRects()].some(
                  (r) => r.width > 1 && (r.top < box.top - 1 || r.bottom > box.bottom + 1 || r.right > box.right + 1)
                );
                // The ring is 2 px wide and stands 2 px off.
                const ring = box.left < 4 || box.right > innerWidth - 4;
                return [...cut, ...(out ? [`${said}: words outside`] : []), ...(ring ? [`${said}: ring cut`] : [])];
              })
          );
          expect(faults, `${size.width}, ${colorScheme}, ${scale}`).toEqual([]);
        }
        await context.close();
      }
  });
}

for (const path of pages) {
  test(`text at 200% makes ${path} longer, not wider`, async ({ page }) => {
    for (const width of [320, 390]) {
      for (const how of ["the browser's text size", "every text twice its size"]) {
        await page.setViewportSize({ width, height: 844 });
        await page.goto(path);
        if (how !== "the browser's text size") await doubleText(page);
        const cut = await page.evaluate((all) => {
          if (!all) document.documentElement.style.fontSize = "200%";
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
  liveLook();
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
    liveLook();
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
  liveLook();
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

test("the waiting list never says yes to an address that was not saved", async ({ page }) => {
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
  const yes = page.getByRole("status").filter({ hasText: "You're on the list." });
  await email.fill("first@example.com");
  await page.getByRole("button", { name: "Join the waitlist" }).click();
  await expect(email).not.toBeEditable();
  await expect(page.getByRole("button", { name: "Joining…" })).toHaveAttribute("aria-busy", "true");
  await email.press("End");
  await page.keyboard.type("x");
  await expect(email).toHaveValue("first@example.com");
  answer();
  await expect(yes).toContainText("first@example.com");
  expect(sent).toEqual(["first@example.com"]);
});

for (const colorScheme of ["light", "dark"] as const)
  test(`a person sees and hears that they are on the list, by ${colorScheme}`, async ({ browser }) => {
    test.setTimeout(90_000);
    for (const size of [small, phone, desk])
      for (const scale of ["100%", "200%"]) {
        const context = await browser.newContext({ viewport: size, colorScheme });
        const page = await context.newPage();
        const sent: string[] = [];
        const reply = { status: 200 };
        await page.route("**/api/waitlist", async (route) => {
          sent.push(route.request().postDataJSON().email);
          await route.fulfill({ status: reply.status, json: { ok: reply.status === 200 } });
        });
        await page.goto("/coming-soon");
        const email = page.getByLabel("Your email");
        const join = page.getByRole("button", { name: "Join the waitlist" });
        const yes = page.getByRole("status").filter({ hasText: "You're on the list." });
        const close = page.getByRole("button", { name: "Close" });
        await expect(join).toBeEnabled();
        if (scale === "200%") await doubleText(page);
        await email.fill(" First@Example.com ");
        await email.press("Enter");
        // In view as a whole, under the header, with the focus on it, and it names the address.
        await expect(yes).toBeFocused();
        await expect(yes).toContainText("The address we saved: first@example.com");
        await expect(yes).toBeInViewport({ ratio: 1 });
        await expect(close).toBeInViewport({ ratio: 1 });
        const free = await yes.evaluate((el) => {
          const head = document.querySelector("header > div")?.getBoundingClientRect().bottom ?? 0;
          return el.getBoundingClientRect().top - Math.max(0, head);
        });
        expect(free, `${size.width}, ${scale}`).toBeGreaterThanOrEqual(0);
        // Keys do not take it away. A new address does, when it is sent.
        await page.keyboard.press("Escape");
        await page.keyboard.press("a");
        await email.fill("second@example.com");
        await expect(yes).toContainText("first@example.com");
        reply.status = 502;
        await email.press("Enter");
        await expect(page.locator(".tf-page").getByRole("alert")).toBeVisible();
        await expect(yes).toBeHidden();
        reply.status = 200;
        await email.press("Enter");
        await expect(yes).toContainText("second@example.com");
        await close.click();
        await expect(yes).toBeHidden();
        await expect(email).toBeFocused();
        expect(sent).toHaveLength(3);
        await context.close();
      }
  });

test("scrolling never blurs the form, and no text shines through the header", async ({ browser }) => {
  liveLook();
  test.setTimeout(120_000);
  for (const { path, host } of views.filter((view) => /soon|launch/.test(view.name)))
    for (const size of [small, phone, desk]) {
      const context = await browser.newContext({ viewport: size, extraHTTPHeaders: { "x-forwarded-host": host } });
      const page = await context.newPage();
      await page.goto(path);
      await page.waitForFunction(() =>
        [...document.querySelectorAll("#top .tf-in")].every((el) => getComputedStyle(el).opacity === "1")
      );
      for (const top of [200, 400, 600]) {
        await page.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), top);
        await page.waitForTimeout(100);
        const seen = await page.evaluate(() => {
          const around: string[] = [];
          for (let el = document.querySelector("form[data-join]"); el; el = el.parentElement) {
            const style = getComputedStyle(el);
            if (Number(style.opacity) < 1 || !/^(?:none|blur\(0px\))$/.test(style.filter)) around.push(el.className);
          }
          const paint = document.createElement("canvas").getContext("2d");
          if (!paint) throw new Error("no canvas");
          paint.fillStyle = getComputedStyle(document.querySelector(".tf-nav-bar") as Element).backgroundColor;
          paint.fillRect(0, 0, 1, 1);
          return { around, header: paint.getImageData(0, 0, 1, 1).data[3] };
        });
        expect(seen).toEqual({ around: [], header: 255 });
      }
      await context.close();
    }
});

test("the meter never passes what it did not measure", async ({ page }) => {
  const line = (style: string) => `<p style="font: 200 15px sans-serif; ${style}">Thin and half see-through</p>`;
  await page.setContent(
    `<body style="background: #fff">${line("color: rgb(0 0 0 / 30%); font-size: 7px")}${line("color: #fff")}${line("color: #000; font-size: 20px")}</body>`
  );
  const [faint, none, clear] = await paintedContrast(page);
  expect(faint?.contrast).toBeGreaterThan(1);
  expect(faint?.contrast).toBeLessThan(4.5);
  expect(none?.contrast).toBe(1);
  expect(clear?.contrast).toBeGreaterThan(15);
});

test("the front page has a white tile, indigo mark and one way to sign up", async ({ page }) => {
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await page.goto("/");
    const mark = page.locator("header a svg").first();
    await expect(mark.locator("rect").first()).toHaveCSS("fill", "rgb(255, 255, 255)");
    await expect(mark.locator("path").first()).toHaveCSS("fill", "rgb(31, 78, 140)");
    const join = page.locator('main a[href="/sign-up"]').first();
    await expect(join).toHaveCSS("background-color", colorScheme === "light" ? "rgb(31, 78, 140)" : "rgb(156, 200, 238)");
    await expect(join).toHaveCSS("border-top-width", "0px");
    await expect(page.locator('header a[href="/sign-up"]')).toHaveCount(0);
    await expect(page.locator('header a[href="/sign-in"]')).toBeVisible();
  }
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
  liveLook();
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
  liveLook();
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

test("the first view explains Tempo and opens sign-up in one press", async ({ page }) => {
  for (const size of [phone, desk]) {
    await page.setViewportSize(size);
    await page.goto("/");
    const intro = page.locator(".front-hero");
    await expect(intro.getByText(/Tempo Flow is a planner and coach/)).toBeInViewport({ ratio: 1 });
    const join = intro.getByRole("link", { name: "Join the free beta" });
    await expect(join).toBeInViewport({ ratio: 1 });
    await join.click();
    await expect(page).toHaveURL(/\/sign-up(?:\?|$)/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  }
});

test("a missing waitlist confirmation keeps the address ready for retry", async ({ page }) => {
  await page.setViewportSize(phone);
  await page.route("**/api/waitlist", (route) => route.fulfill({ status: 200, json: { ok: false } }));
  await page.goto("/coming-soon");
  await expect(page.getByRole("button", { name: "Join the waitlist" })).toBeEnabled();
  const email = page.getByLabel("Your email");
  await email.fill("dana@example.com");
  await email.press("Enter");
  const problem = page.locator(".tf-page").getByRole("alert");
  await expect(problem).toBeFocused();
  await expect(problem).toBeInViewport({ ratio: 1 });
  await expect(email).toHaveValue("dana@example.com");
  await expect(email).toHaveAccessibleDescription(/Try again in a moment/);
  await expect(page.locator("[data-joined]")).toBeHidden();
});

test("signed-out About keeps the return path at sign-in", async ({ page }) => {
  for (const size of [phone, desk]) {
    await page.setViewportSize(size);
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      await page.goto("/about");
      const destination = new URL(page.url());
      expect(destination.pathname).toBe("/sign-in");
      expect(destination.searchParams.get("next")).toBe("/about");
      await expect(page.getByRole("heading", { name: "Sign in", exact: true })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    }
  }
});

// Beside the strict tests above: what is marked there may not get worse unseen.
const today = {
  faint: {
    "Get things done. Don't burn out.": 3.7,
    "Beta tester? Sign in with a magic link": 3.4,
    "Beta tester? Sign in": 2.8,
    "· No spam, ever.": 3.9,
    "No spam, ever.": 3.9,
    "Coming next: your words, sent for you.": 4.1,
    "Based on each product's public pages and": 2.9,
    "We're letting people in slowly, so the c": 4.3,
  } as Record<string, number>,
  unseen: ["Tempo · now", "One next step, not fifty.", "A coach that remembers you.", "Coming next: nudges that sound like a fr"],
};
for (const colorScheme of ["light", "dark"] as const)
  for (const size of [small, phone, desk])
    test(`no other text of the live start page gets pale or hidden by ${colorScheme} at ${size.width}`, async ({ browser }) => {
      test.setTimeout(150_000);
      const context = await browser.newContext({
        viewport: size,
        extraHTTPHeaders: { "x-forwarded-host": "tempoflow.dev" },
        deviceScaleFactor: 2,
        reducedMotion: "reduce",
        colorScheme,
      });
      const page = await context.newPage();
      await page.goto("/");
      const { read, missed } = await wholePageContrast(page);
      // The wide table scrolls inside its own frame, so the meter cannot see every cell.
      const cells = await page
        .locator(".tf-page table :is(caption, th, td)")
        .evaluateAll((all) => all.map((el) => el.textContent?.trim().slice(0, 40)));
      expect(missed.filter((text) => !cells.includes(text) && !today.unseen.includes(text))).toEqual([]);
      expect(read.filter((line) => line.contrast < (today.faint[line.text] ?? 4.5))).toEqual([]);
      await context.close();
    });

// The same words as in "no petal lies behind the words", while everything moves as it does for most people.
for (const colorScheme of ["light", "dark"] as const)
  for (const size of [small, phone, { width: 1000, height: 900 }, desk])
    test(`with normal motion no word of the first view gets paler by ${colorScheme} at ${size.width}`, async ({ browser }) => {
      test.setTimeout(90_000);
      const context = await browser.newContext({
        viewport: size,
        deviceScaleFactor: 2,
        colorScheme,
        reducedMotion: "no-preference",
      });
      const page = await context.newPage();
      await page.goto("/coming-soon");
      await page.waitForFunction(() =>
        [...document.querySelectorAll("#top .tf-in")].every((el) => getComputedStyle(el).opacity === "1")
      );
      const lines = await paintedContrast(page);
      expect(lines.map((line) => line.text)).toContain("Find your rhythm.");
      expect(lines.filter((line) => line.contrast < (today.faint[line.text] ?? 4.5))).toEqual([]);
      await context.close();
    });

test("one press on a demo tab is enough, also while the example moves by itself", async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: "no-preference" });
  const page = await context.newPage();
  await page.goto("/coming-soon");
  for (const step of [2, 3, 1]) {
    await page.locator(`[data-go="${step}"]`).click();
    await expect(page.locator(`[data-step="${step}"]`)).toBeVisible();
  }
  // A press ends the movement of the example: its next turn would come after 5.2 seconds.
  await page.waitForTimeout(6_000);
  await expect(page.locator('[data-step="1"]')).toBeVisible();
  await context.close();
});

test("the live start page moves by itself only where motion is welcome", async ({ browser }) => {
  for (const reducedMotion of ["reduce", "no-preference"] as const) {
    const context = await browser.newContext({ reducedMotion });
    const page = await context.newPage();
    await page.clock.install();
    await page.goto("/coming-soon");
    await expect(page.getByRole("button", { name: "Join the waitlist" })).toBeEnabled();
    const endless = await page.evaluate(
      () =>
        document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations === Number.POSITIVE_INFINITY).length
    );
    // The live page has ten small drawings that repeat, and its example steps on by itself.
    if (reducedMotion === "reduce") expect(endless).toBe(0);
    else expect(endless).toBeLessThanOrEqual(10);
    await page.clock.runFor(12_000);
    if (reducedMotion === "reduce") {
      await expect(page.locator('[data-step="1"]')).toBeVisible();
      await expect(page.locator('[data-step="2"]')).toBeHidden();
    }
    await context.close();
  }
});

for (const colorScheme of ["light", "dark"] as const) test(`the public pages and the sign-in card wear the paint of the live site, and the app keeps its own, by ${colorScheme}`, async ({ page }) => {
  test.setTimeout(150_000);
  const ground = (selector: string) =>
    page.locator(selector).first().evaluate((el) => getComputedStyle(el).backgroundColor);
  const day = colorScheme === "light";
  await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
  for (const [path, selector] of [["/contact", "body"], ["/privacy", "body"], ["/terms", "body"], ["/changelog", "body"], ["/sign-in", ".tp-auth"]] as const) {
    await page.goto(path);
    expect(await ground(selector), path).toBe(day ? "rgb(243, 238, 228)" : "rgb(22, 20, 18)");
  }
  // These two have one theme, by day and by night.
  await page.goto("/coming-soon");
  expect(await ground(".tf-root")).toBe("rgb(247, 243, 234)");
  await page.goto("/pricing");
  expect(await ground(".zenPricingPreview")).toBe("rgb(247, 243, 234)");
  await page.goto("/sign-up");
  await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
  expect(await ground("body")).toBe(day ? "rgb(243, 248, 252)" : "rgb(10, 24, 43)");
  // One press from a page in the app's paint to a public one: the paint follows.
  await page.getByRole("link", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("No password.")).toBeVisible();
  expect(await ground(".tp-auth")).toBe(day ? "rgb(243, 238, 228)" : "rgb(22, 20, 18)");
});

test.describe("first HTML", () => {
  test.use({ javaScriptEnabled: false, colorScheme: "light" });

  test("the server paints public pages in paper and Today in glass without scripts", async ({ page }) => {
    test.setTimeout(150_000);
    const front = ["/coming-soon", "/contact", "/privacy", "/terms", "/changelog", "/pricing", "/sign-in", "/sign-up"];
    for (const path of [...front, "/today"]) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(200);
      expect(new URL(page.url()).pathname).toBe(path);
      const html = (await response!.text()).match(/<html\b[^>]*>/i)?.[0];
      expect.soft(html, path).toContain(`data-look="${path === "/today" ? "glass" : "paper"}"`);
      if (["/contact", "/privacy", "/terms", "/changelog"].includes(path)) {
        await expect.soft(page.locator("body"), path).toHaveCSS("background-color", "rgb(243, 238, 228)");
      }
      if (path === "/pricing") {
        await expect.soft(page.locator(".zenPricingPreview"), path).toHaveCSS("background-color", "rgb(247, 243, 234)");
      }
    }
  });
});

function hydrationErrors(page: Page) {
  const errors: string[] = [];
  const record = (message: string) => {
    if (/418|hydrat/i.test(message)) errors.push(message);
  };
  page.on("pageerror", (error) => record(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") record(message.text());
  });
  return errors;
}

// Run against each local surface. The beta uses the production server so
// the browser exercises the same chunks and React errors as the built app.
test.describe("root document", () => {
  const surface = process.env.TEMPO_SURFACE ?? "app";

  test("first HTML matches the surface without scripts", async ({ browser }) => {
    const page = await browser.newPage({ javaScriptEnabled: false });
    const response = await page.goto("/");
    expect(response?.status()).toBe(200);
    const look = ["launch-only", "coming-soon"].includes(surface) ? "paper" : "glass";
    expect((await response!.text()).match(/<html\b[^>]*>/i)?.[0]).toContain(`data-look="${look}"`);
    if (surface === "invite-beta") await expect(page.locator(".tf-launch")).toBeVisible();
    await page.close();
  });

  if (surface === "invite-beta") {
    // Some Next servers preserve "/" during a rewrite. Exercise the other
    // case too, with the real destination HTML served at the browser's "/".
    if (process.env.TEMPO_BETA_OPEN_PAGES === "1") {
      test("the rewritten response hydrates at the original address", async ({ page }) => {
        const errors = hydrationErrors(page);
        const destination = await page.request.get("/coming-soon");
        expect(destination.status()).toBe(200);
        expect.soft((await destination.text()).match(/<html\b[^>]*>/i)?.[0]).toContain('data-look="glass"');
        await page.route("/", (route) => route.fulfill({ response: destination }));
        await page.goto("/");
        await expect(page.locator(".tf-launch [data-go='1']")).toBeEnabled();
        expect(errors).toEqual([]);
      });
    }

    for (const viewport of [phone, desk]) {
      test(`hydrates and stays readable at ${viewport.width}`, async ({ browser }) => {
        test.setTimeout(150_000);
        for (const colorScheme of ["light", "dark"] as const) {
          const page = await browser.newPage({ viewport, colorScheme, reducedMotion: "reduce" });
          const errors = hydrationErrors(page);
          await page.goto("/");
          await expect(page.locator(".tf-launch [data-go='1']")).toBeEnabled();
          await expect(page.locator("html")).toHaveAttribute("data-look", "glass");
          await page.evaluate(() => document.fonts.ready);
          if (colorScheme === "dark") {
            if (viewport === phone) await page.locator(".tf-menu summary").click();
            for (const step of [1, 2, 3]) {
              await page.locator(`[data-go="${step}"]`).click();
              const seen = await texts(page);
              expect(seen.texts.length).toBeGreaterThan(50);
              expect.soft(seen.texts.filter((t) => t.contrast < 4.5)).toEqual([]);
              expect(seen.fieldContrast).toHaveLength(2);
              expect.soft(Math.min(...seen.fieldContrast)).toBeGreaterThanOrEqual(4.5);
            }
          }
          expect.soft(errors).toEqual([]);
          await page.close();
        }
      });
    }
  }
});
