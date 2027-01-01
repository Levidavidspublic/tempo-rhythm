import { expect, type Page, test } from "@playwright/test";

const inviteBeta = process.env.TEMPO_SURFACE === "invite-beta";
// The beta opens these to visitors only with this exact server setting. Every other surface is as before.
const openPages = !inviteBeta || process.env.TEMPO_BETA_OPEN_PAGES === "1";
const betaOnly = ["/features", "/about", "/about/amit"];

async function expectSignIn(page: Page, path: string) {
  await expect(page).toHaveURL(url => url.pathname === "/sign-in" && url.searchParams.get("next") === path);
  await expect(page.getByRole("heading", { name: "Sign in", exact: true })).toBeVisible();
}

async function expectClosed(page: Page, paths: string[]) {
  for (const path of paths) {
    await page.goto(path);
    await expectSignIn(page, path);
  }
}

async function open(page: Page, path: string, title: RegExp) {
  const response = await page.goto(path);
  expect(response?.status(), path).toBe(200);
  expect(new URL(page.url()).pathname, path).toBe(path);
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

for (const width of [390, 1280]) {
  test.describe(`signed out at ${width}`, () => {
    test.use({ viewport: { width, height: 844 }, reducedMotion: "reduce" });
    test.setTimeout(120_000);

    for (const colorScheme of ["light", "dark"] as const) {
      test(`Helpers is short and private in ${colorScheme}`, async ({ page }) => {
        if (!openPages) return expectClosed(page, ["/helpers"]);
        await page.emulateMedia({ colorScheme });
        const requests: string[] = [];
        page.on("request", request => {
          if (new URL(request.url()).pathname.startsWith("/api/")) requests.push(request.method());
        });
        await open(page, "/helpers", /^For helpers and researchers$/);
        const article = page.getByRole("article");
        const sizes = await article.locator("h1,h2").evaluateAll(nodes =>
          nodes.map(node => parseFloat(getComputedStyle(node).fontSize)));
        expect(Math.max(...sizes.slice(1))).toBeLessThan(sizes[0]);
        if (width === 1280) {
          const lines = await article.locator("h1").evaluate(el =>
            Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)));
          expect(lines).toBeLessThanOrEqual(2);
        }
        await expect(article.getByRole("heading", { level: 2 })).toHaveText([
          "What Tempo does", "What it cannot do", "What Tempo keeps", "When you use AI",
        ]);
        const text = await article.innerText();
        expect(text.match(/not a treatment/gi)).toHaveLength(1);
        for (const words of ["without AI", "emergency care", "name, tasks, steps and ticks", "pages, calendar and habits",
          "no access", "browser keeps", "Practice data is temporary", "AI provider", "AI can make mistakes"]) {
          expect(text).toContain(words);
        }
        // Five minutes even at 60 words per minute. Keep sentences short too.
        expect(text.split(/\s+/).length).toBeLessThanOrEqual(300);
        for (const paragraph of await article.locator("p").allInnerTexts()) {
          for (const sentence of paragraph.split(".")) {
            expect(sentence.trim().split(/\s+/).length, sentence).toBeLessThanOrEqual(20);
          }
        }
        await article.evaluate(node => {
          for (const el of node.querySelectorAll("h1,h2,p,a")) {
            (el as HTMLElement).style.fontSize = parseFloat(getComputedStyle(el).fontSize) * 2 + "px";
          }
        });
        expect(await article.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
        const policy = article.getByRole("link", { name: /privacy policy/ });
        await expect(policy).toHaveAttribute("href", "/privacy");
        for (let i = 0; i < 20 && !await policy.evaluate(el => el === document.activeElement); i++) {
          await page.keyboard.press("Tab");
        }
        await expect(policy).toBeFocused();
        expect(requests).toEqual([]);
        const popup = page.waitForEvent("popup");
        await page.keyboard.press("Enter");
        const privacy = await popup;
        await expect(privacy.getByRole("heading", { level: 1, name: "Privacy" })).toBeVisible();
        await privacy.close();
      });
    }

    test("on beta the front page is the live start page with its waitlist", async ({ page }) => {
      test.skip(!inviteBeta, "the app's own front page is read below");
      await open(page, "/", /Find your rhythm\./);
      await expect(page).toHaveTitle("Tempo Flow - Coming soon");
      await expect(page.locator(".tf-page")).toContainText("An executive function aid for adults with ADHD, autism or learning disabilities.");
      // The beta rules refuse two script names of the development server, so nothing here needs a script.
      await expect(page.getByRole("button", { name: "Join the waitlist" })).toBeVisible();
      if (width === 390) await page.locator("header summary").click();
      const nav = page.getByRole("navigation", { name: "Main" });
      for (const [name, href] of [["About", "/about"], ["About me", "/about/amit"], ["Pricing", "/pricing"], ["Contact", "/contact"]])
        await expect(nav.getByRole("link", { name, exact: true })).toHaveAttribute("href", href);
      await nav.getByRole("link", { name: "Pricing", exact: true }).click();
      await expect(page.getByRole("heading", { level: 1, name: "Clear prices." })).toBeVisible();
    });

    test("the front page leads to a usable signup form", async ({ page }) => {
      test.skip(inviteBeta, "beta shows the live start page");
      await open(page, "/", /Less to hold/);
      const main = page.getByRole("main");
      await expect(main).toContainText("adults with ADHD, autism or learning disabilities");
      await expect(main).toContainText("Amit reviews each account before you can open your planner");
      await expect(main.locator(".print-cta")).toHaveCount(1);
      const join = main.getByRole("link", { name: "Join the free beta" });
      await expect(join).toHaveAttribute("href", "/sign-up");
      await join.press("Enter");
      await page.waitForURL(/\/sign-up$/);
      await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
      await expect(page.getByRole("link", { name: "1201", exact: true })).toBeVisible();
      if (!inviteBeta) {
        // The older backend cannot keep the age statement, so it takes no new accounts and sends people to sign in.
        await expect(page.getByText("New accounts can’t be made on this site.")).toBeVisible();
        await expect(page.locator("input")).toHaveCount(0);
        await page.getByRole("link", { name: "Sign in", exact: true }).click();
        await page.waitForURL(/\/sign-in/);
      }
      const email = page.locator('input[type="email"]');
      await email.fill("reader@example.invalid");
      await expect(email).toHaveValue("reader@example.invalid");
      const submit = page.locator('button[type="submit"]');
      await expect(submit).toBeVisible();
      await expect(submit).toBeEnabled();
      if (inviteBeta) {
        await expect(submit).toHaveText("Request sign-in code");
      } else {
        // The link way asks everyone for the statement. Without it nothing is sent.
        const age = page.getByRole("checkbox", { name: "I am at least 13 years old.", exact: true });
        await expect(age).not.toBeChecked();
        await submit.click();
        await expect(page.getByRole("alert").filter({ hasText: "Tick this box to get a link." })).toBeVisible();
        await expect(age).toBeFocused();
        await expect(page.getByText("We sent a sign-in link")).toHaveCount(0);
      }
    });

    test("the front page shows a product screenshot", async ({ page }) => {
      test.skip(inviteBeta, "beta shows the live start page");
      await open(page, "/", /Less to hold/);
      const screen = page.locator('main img[src="/tempo-today.webp"]');
      await expect(screen).toHaveCount(1);
      await screen.scrollIntoViewIfNeeded();
      await expect(screen).toBeVisible();
      await expect(screen).toHaveJSProperty("naturalWidth", 1160);
    });

    test("Features and About show public content on beta and keep the return path on app", async ({ page }) => {
      if (!openPages) return expectClosed(page, ["/features", "/download"]);
      await open(page, "/download", /^Open Tempo in your browser\.$/);
      if (!inviteBeta) {
        for (const path of betaOnly) {
          await page.goto(path);
          await expectSignIn(page, path);
        }
        return;
      }
      await open(page, "/features", /Inside Tempo Flow/);
      const main = page.getByRole("main");
      await expect(main.locator(".print-kicker")).toHaveText(["Today", "Tasks"]);
      await expect(main).toContainText("a first step");
      await expect(main).toContainText("Quick add");
      for (const screen of ["today", "tasks"]) {
        const image = main.locator(`img[src="/tempo-${screen}.webp"]`);
        await image.scrollIntoViewIfNeeded();
        await expect(image).toBeVisible();
        await expect(image).toHaveJSProperty("naturalWidth", 1160);
      }
      // The live words of these two.
      await open(page, "/about", /^About$/);
      await expect(main).toContainText("Tempo suggests and you decide.");
      await page.getByRole("contentinfo").getByRole("link", { name: "About me", exact: true }).click();
      await expect(page).toHaveURL(/\/about\/amit$/);
      await expect(main.getByRole("heading", { level: 1, name: /^About me$/ })).toBeVisible();
      await expect(main).toContainText("Hi, I'm Amit Levin.");
      await expect(page.getByRole("contentinfo").getByRole("link", { name: "Contact", exact: true })).toHaveAttribute("href", "/contact");
    });

    test("contact offers a working fallback when mail is unavailable", async ({ page }) => {
      await open(page, "/contact", /Write to Amit/);
      const main = page.getByRole("main");
      const mail = main.locator('a[href^="mailto:"]');
      const configured = process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim();
      if (configured || await mail.count()) {
        if (configured) await expect(mail).toHaveAttribute("href", "mailto:" + configured);
        await expect(mail).toHaveAttribute("href", /^mailto:[^@?\s]+@[^@?\s]+\.[a-z]+$/i);
        await expect(mail).toBeVisible();
        return;
      }
      await expect(main).toContainText("Email contact is currently unavailable");
      await main.getByRole("link", { name: /Where to use Tempo/ }).click();
      await expect(page).toHaveURL("/download");
      await expect(main.getByRole("heading", { level: 1, name: /^Open Tempo in your browser\.$/ })).toBeVisible();
      await page.goBack();
      await main.getByRole("link", { name: "Explore features" }).click();
      if (inviteBeta) await expect(main.getByRole("heading", { name: /Inside Tempo Flow/ })).toBeVisible();
      else await expectSignIn(page, "/features");
    });

    test("contact offers both help numbers without opening email", async ({ page }) => {
      await open(page, "/contact", /Write to Amit/);
      for (const number of ["101", "1201"]) {
        const phone = page.locator(`main a[href="tel:${number}"]`);
        await expect(phone).toHaveCount(1);
        await expect(phone).toBeVisible();
        await expect(phone).toContainText(number);
      }
    });

    for (const colorScheme of ["light", "dark"] as const)
      for (const scale of [100, 200])
        test(`both help numbers can be tapped in ${colorScheme} at ${scale}%`, async ({ page }) => {
          await page.emulateMedia({ colorScheme });
          await open(page, "/contact", /Write to Amit/);
          if (scale === 200)
            await page.evaluate(() => {
              const all = [...document.querySelectorAll<HTMLElement>("body *")];
              const sizes = all.map((el) => parseFloat(getComputedStyle(el).fontSize));
              all.forEach((el, i) => el.style.setProperty("font-size", `${(sizes[i] ?? 16) * 2}px`, "important"));
            });
          await expect(page.getByRole("heading", { level: 2, name: "Need help now?" })).toBeVisible();
          await expect(page.getByText("For an emergency, call your local emergency number. In Israel, you can call these numbers.", { exact: true })).toBeVisible();
          // Count real presses, without starting a call.
          await page.evaluate(() => {
            const pressed: string[] = [];
            Object.assign(window, { pressed });
            addEventListener("click", (event) => {
              const link = (event.target as Element).closest("a");
              if (link) pressed.push(link.getAttribute("href") ?? "");
              event.preventDefault();
            }, true);
          });
          for (const [href, words] of [["tel:101", "101 for an emergency"], ["tel:1201", "1201 for emotional support"]]) {
            const line = page.locator(`main a[href="${href}"]`);
            await expect(line).toHaveText(words);
            await line.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
            await expect(line).toBeInViewport({ ratio: 1 });
            const box = await line.boundingBox();
            expect(box?.height).toBeGreaterThanOrEqual(44);
            expect(box?.width).toBeGreaterThanOrEqual(44);
            await line.click();
          }
          expect(await page.evaluate(() => (window as unknown as { pressed: string[] }).pressed)).toEqual(["tel:101", "tel:1201"]);
          expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
        });

    for (const colorScheme of ["light", "dark"] as const)
      test(`sign-in shows both help numbers above its card in ${colorScheme}`, async ({ page }) => {
        await page.emulateMedia({ colorScheme });
        await open(page, "/sign-in", /^Sign in$/);
        for (const size of [100, 200]) {
          await page.evaluate((percent) => { document.documentElement.style.fontSize = `${percent}%`; }, size);
          const card = await page.locator("[data-component=AuthCard]").boundingBox();
          for (const number of ["101", "1201"]) {
            const link = page.locator(`[data-help-now] a[href="tel:${number}"]`);
            await expect(link).toBeVisible();
            await link.click({ trial: true });
            const box = (await link.boundingBox())!;
            expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
            expect(box.y + box.height).toBeLessThanOrEqual(card!.y);
          }
          expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
          await page.screenshot({ path: test.info().outputPath(`sign-in-${size}.png`), fullPage: true });
        }
        // A new person says the age here, unless a page for new accounts is open and named.
        const asks = process.env.NEXT_PUBLIC_DATA_BACKEND !== "insforge" || !openPages;
        await expect(page.getByRole("checkbox", { name: "I am at least 13 years old.", exact: true })).toHaveCount(asks ? 1 : 0);
      });

    test("sign-in offers a new account only where sign-up is open", async ({ page }) => {
      await open(page, "/sign-in", /^Sign in$/);
      await expect(page.getByRole("link", { name: "Create one" })).toHaveCount(openPages ? 1 : 0);
      if (!openPages) await expectClosed(page, ["/sign-up"]);
      else await open(page, "/sign-up", /^Create your account$/);
    });

    test("contact shows the one live address and the way back", async ({ page }) => {
      await open(page, "/contact", /Write to Amit/);
      const main = page.getByRole("main");
      const mail = main.locator('a[href^="mailto:"]');
      // One constant. An old build setting changes nothing.
      await expect(mail).toHaveAttribute("href", "mailto:amitlevin@amitlevin.tech");
      await expect(mail).toHaveText("amitlevin@amitlevin.tech");
      await expect(mail).toBeVisible();
      await expect(main).not.toContainText("Email contact is currently unavailable");
      await main.getByRole("link", { name: /Back to the home page/ }).click();
      await expect(page).toHaveURL("/");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    });

    test("legal pages disclose their draft status", async ({ page }) => {
      for (const [path, title] of [["/privacy", /^Privacy$/], ["/terms", /^Terms of use$/]] as const) {
        await open(page, path, title);
        await expect(page.getByText("Draft — to be reviewed.", { exact: true })).toBeVisible();
      }
    });

    test("news has dated entries, newest first", async ({ page }) => {
      if (!openPages) return expectClosed(page, ["/changelog"]);
      await open(page, "/changelog", /What's new in Tempo/);
      const entries = page.locator("article time");
      await expect(entries.first()).toBeVisible();
      const dates = await entries.evaluateAll(nodes => nodes.map(node => node.getAttribute("datetime")));
      for (const date of dates) expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(dates).toEqual([...dates].sort().reverse());
      if (width === 1280) {
        // The live header: no link to a part of the front page, and Pricing has its own page.
        await expect(page.locator('header a[href*="#"]')).toHaveCount(0);
        await page.locator('header a[href="/pricing"]').click();
        await expect(page.getByRole("heading", { level: 1, name: "Clear prices." })).toBeInViewport();
      }
    });
  });
}

test("front page links respect the surface at tablet width", async ({ page }) => {
  test.setTimeout(120_000);
  if (inviteBeta) {
    await page.setViewportSize({ width: 768, height: 900 });
    await open(page, "/", /Find your rhythm\./);
    const own = await page.locator('a[href^="/"]:visible').evaluateAll(nodes =>
      [...new Set(nodes.map(node => node.getAttribute("href") ?? ""))].sort());
    expect(own).toEqual(["/about", "/about/amit", "/contact", "/pricing", "/privacy", "/sign-in", "/terms"]);
    for (const path of own) {
      expect((await page.goto(path))?.status(), path).toBe(200);
      expect(new URL(page.url()).pathname).toBe(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    }
    return;
  }
  await page.setViewportSize({ width: 768, height: 900 });
  await open(page, "/", /Less to hold/);
  const links = await page.locator("a[href]").evaluateAll(nodes =>
    [...new Set(nodes.map(node => (node as HTMLAnchorElement).href))]);
  const home = new URL(page.url());
  const paths = links.map(link => new URL(link).pathname);
  for (const path of ["/helpers", "/download", ...betaOnly, "/contact",
    "/sign-in", "/sign-up", "/changelog", "/privacy", "/terms"]) {
    expect(paths).toContain(path);
  }
  for (const link of links) {
    const url = new URL(link);
    expect(url.origin).toBe(home.origin);
    const response = await page.goto(link);
    expect(response?.ok(), link).toBe(true);
    if (url.pathname === "/download") await expect(page.getByRole("heading", { level: 1 })).toHaveText("Open Tempo in your browser.");
    if (!inviteBeta && betaOnly.includes(url.pathname)) {
      await expectSignIn(page, url.pathname);
      continue;
    }
    expect(new URL(page.url()).pathname).toBe(url.pathname);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    if (url.hash) await expect(page.locator(url.hash)).toBeVisible();
  }
});

test("only exact help and news reads are public", async ({ request }) => {
  for (const path of ["/helpers", "/changelog"]) {
    const exact = await request.get(path, { maxRedirects: 0 });
    expect(exact.status()).toBe(openPages ? 200 : 307);
    if (!openPages) expect(new URL(exact.headers().location!, exact.url()).search).toBe(`?next=${encodeURIComponent(path)}`);
    const child = await request.get(path + "/private", { maxRedirects: 0 });
    expect(child.status()).toBe(307);
    const redirect = new URL(child.headers().location, child.url());
    expect(redirect.pathname).toBe("/sign-in");
    expect(redirect.searchParams.get("next")).toBe(path + "/private");
    const post = await request.post(path, { maxRedirects: 0 });
    expect(post.status()).toBe(inviteBeta ? 403 : 307);
  }
});
