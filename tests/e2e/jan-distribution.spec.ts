import { expect, type Locator, type Page, test } from "@playwright/test";

const devices = {
  Windows: ["Windows NT 10.0; Win64; x64", "Win32"],
  Mac: ["Macintosh; Intel Mac OS X 10_15_7", "MacIntel"],
  Linux: ["X11; Linux x86_64", "Linux x86_64"],
  Android: ["Linux; Android 14; Pixel 8", "Linux armv8l"],
  iPhone: ["iPhone; CPU iPhone OS 17_0 like Mac OS X", "iPhone"],
  unknown: ["Unknown", "Unknown"],
} as const;

const viewports = [
  { width: 390, height: 844 },
  { width: 1280, height: 900 },
];
const selfHosted = process.env.TEMPO_SURFACE === "self-host";
const insforge = process.env.NEXT_PUBLIC_DATA_BACKEND === "insforge";

// Use real tab stops. Locator.press would focus even an element excluded from tab order.
async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  for (let i = 0; i < 30 && !(await target.evaluate((el) => el === document.activeElement)); i++) {
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
  await expect(target).toBeInViewport();
}

async function enter(page: Page, target: Locator) {
  await tabTo(page, target);
  await page.keyboard.press("Enter");
}

/** `said` is a sentence of the live start page that speaks of languages. It is read apart, word for word. */
async function english(page: Page, said = "") {
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await expect(page.locator("h1")).toHaveCSS("direction", "ltr");
  // No language picker on these screens. Check both markup and accessible names.
  await expect(page.locator('[hreflang]:not([hreflang|="en"]), [name=locale], [data-name=locale]')).toHaveCount(0);
  await expect(page.locator("main:not(:lang(en)), header:not(:lang(en)), footer:not(:lang(en))")).toHaveCount(0);
  const promises = /\b(Hebrew|Arabic|Spanish|French|multilingual|languages?|locale)\b|עברית|العربية|Español|Français/i;
  const body = await page.locator("body").ariaSnapshot();
  expect(body).toContain(said);
  expect(said ? body.replace(said, "") : body).not.toMatch(promises);
}

async function download(page: Page) {
  const response = await page.goto("/download");
  expect(new URL(page.url()).pathname, "signed-out Download destination").toBe("/download");
  expect(response?.status()).toBe(200);
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Open Tempo in your browser.",
    }),
  ).toBeVisible();
  await english(page);
}

async function account(page: Page, path: string) {
  await expect(page).toHaveURL(path);
  const name = path.startsWith("/sign-in") ? "Sign in" : "Create your account";
  await expect(page.getByRole("heading", { level: 1, name, exact: true })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Email" })).toBeEditable();
  await english(page);
}

// On the beta, Download is open to visitors only with this exact setting. jan-helpers.spec.ts pins it closed.
test.skip(
  process.env.TEMPO_SURFACE === "invite-beta" && process.env.TEMPO_BETA_OPEN_PAGES !== "1",
  "Download is closed on this beta",
);

// Select the actual server surface before Playwright starts Next. A forwarded host
// alone cannot turn the default app into a self-hosted instance.
for (const viewport of viewports) {
  test.describe(`signed out at ${viewport.width}px`, () => {
    test.use({ viewport, locale: "he-IL", contextOptions: { reducedMotion: "reduce" } });

    if (selfHosted) {
      // Keep the redirect check independent of whether the landing page can hydrate.
      if (insforge) {
        test("self-host preserves the full download URL at the sign-in gate", async ({ page }) => {
          const target = "/download?from=menu";
          const response = await page.goto(target);
          expect(response?.status()).toBe(200);
          await expect(page).toHaveURL(`/sign-in?next=${encodeURIComponent(target)}`);
          await expect(page.getByRole("heading", { level: 1, name: "Sign in", exact: true })).toBeVisible();
          await expect(page.getByRole("textbox", { name: "Email" })).toBeVisible();
          await english(page);
        });
      }
      const behavior = insforge ? "opens sign-in from the landing page" : "keeps sign-in and downloads closed";
      test(`self-host ${behavior}`, async ({ page }) => {
        const response = await page.goto("/");
        expect(response?.status()).toBe(200);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await english(page, "Write in any language.");
        const nav = page.getByRole("navigation", { name: "Main" });
        if (insforge) {
          const signIn = nav.getByRole("link", {
            name: "Beta tester? Sign in",
          });
          await expect(signIn).toHaveAttribute("href", "/sign-in");
          await enter(page, signIn);
          await account(page, "/sign-in");
        } else {
          const disabled = nav.getByRole("button", { name: /Beta tester/ });
          await expect(disabled).toBeVisible();
          await expect(disabled).toBeDisabled();
          // The live header shows the demo link at both widths. It is the last active header link.
          const before = nav.getByRole("link", { name: "See it work" });
          await tabTo(page, before);
          await page.keyboard.press("Tab");
          await expect(disabled).not.toBeFocused();
          await expect(page.getByRole("textbox", { name: "Your email" })).toBeFocused();
          for (const path of ["/download", "/sign-in"]) {
            const closed = await page.goto(path);
            expect(closed?.status()).toBe(404);
            await expect(page.locator("body")).toHaveText("Not found");
          }
        }
      });
    } else {
      test("the header opens Download by keyboard", async ({ page }) => {
        await page.goto("/");
        const header = page.getByRole("banner");
        if (viewport.width === 390) await enter(page, header.locator("summary"));
        const link = header.getByRole("link", {
          name: "Download",
          exact: true,
        });
        await expect(link).toHaveAttribute("href", "/download");
        await english(page);
        await enter(page, link);
        await page.waitForURL((url) => url.pathname !== "/");
        expect(new URL(page.url()).pathname).toBe("/download");
        await expect(page.getByRole("main").getByRole("term")).toHaveCount(5);
      });

      test("every navigation destination on Download opens a local screen", async ({ page }) => {
        test.setTimeout(90_000);
        await download(page);
        const links = await page
          .locator("header a, footer a")
          .evaluateAll((all) => all.map((link) => link.getAttribute("href")));
        for (const path of ["/helpers", "/changelog"]) {
          await expect(page.locator(`footer a[href="${path}"]`)).toHaveCount(1);
        }
        const destinations = [
          "/",
          "/features",
          "/about",
          "/about/amit",
          "/pricing",
          "/download",
          "/contact",
          "/helpers",
          "/changelog",
          "/sign-in",
          "/privacy",
          "/terms",
        ];
        expect([...new Set(links)].sort()).toEqual([...destinations].sort());
        for (const path of destinations) {
          const response = await page.goto(path);
          expect(response?.status(), path).toBe(200);
          // Only invite-beta opens these pages signed out. public-look.spec.ts pins the app's About redirect.
          const gated =
            process.env.TEMPO_SURFACE !== "invite-beta" && ["/features", "/about", "/about/amit"].includes(path);
          await expect(page).toHaveURL(gated ? `/sign-in?next=${encodeURIComponent(path)}` : path);
          await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
          if (path === "/pricing") await expect(page.getByRole("heading", { level: 1 })).toHaveText("Clear prices.");
        }
      });

      for (const [device, [os, browserPlatform]] of Object.entries(devices)) {
        test.describe(device, () => {
          const browser =
            device === "iPhone"
              ? "Version/17.0 Mobile/15E148 Safari/604.1"
              : `Chrome/131.0.0.0 ${device === "Android" ? "Mobile " : ""}Safari/537.36`;
          test.use({
            userAgent: `Mozilla/5.0 (${os}) AppleWebKit/537.36 (KHTML, like Gecko) ${browser}`,
          });
          test("offers the browser and identifies every unavailable build without an action", async ({ page }) => {
            await page.addInitScript((value) => {
              Object.defineProperty(navigator, "platform", { value });
            }, browserPlatform);
            let downloaded = false;
            page.on("download", () => {
              downloaded = true;
            });
            await download(page);
            const main = page.getByRole("main");
            // The local server has no native release URLs. Even one active installer is a fault.
            await expect(main.getByRole("link")).toHaveCount(2);
            await expect(main.locator("a[href]")).toHaveCount(2);
            await expect(main.locator("button, input, [role=button], [download]")).toHaveCount(0);
            await expect(main.locator("dl :is(a[href], [role=link], [tabindex], [onclick])")).toHaveCount(0);
            await expect(main.getByRole("link", { name: "Sign in on the web" })).toHaveAttribute("href", "/sign-in");
            await expect(main.getByRole("link", { name: /Join the free beta/ })).toHaveAttribute("href", "/sign-up");
            await expect(main.getByRole("term")).toHaveCount(5);
            for (const platform of ["Windows", "Mac", "Linux", "Android", "iPhone"]) {
              const row = main.locator("dl > div").filter({ has: page.getByText(platform, { exact: true }) });
              const status = platform === "iPhone" ? "TestFlight by invitation for now" : "In testing";
              await expect(row.getByRole("term")).toHaveText(platform);
              await expect(row.getByRole("term")).toBeVisible();
              const definition = row.getByRole("definition");
              await expect(definition).toBeVisible();
              await expect(definition).toHaveText(status, {
                useInnerText: true,
              });
              expect(await definition.ariaSnapshot()).toContain(status);
            }
            await tabTo(page, main.getByRole("link", { name: "Sign in on the web" }));
            await tabTo(page, main.getByRole("link", { name: /Join the free beta/ }));
            await page.keyboard.press("Tab");
            await expect(page.getByRole("contentinfo").getByRole("link", { name: "Features" })).toBeFocused();
            expect(downloaded).toBe(false);
            await expect(page).toHaveURL("/download");
          });
        });
      }

      for (const [label, path] of [
        ["Sign in on the web", "/sign-in"],
        ["Join the free beta", "/sign-up"],
      ] as const) {
        // The older backend cannot keep the age statement, so its sign-up sends people to the sign-in form.
        const closed = path === "/sign-up" && !insforge;
        test(`Download → ${label} reaches an editable form by keyboard`, async ({ page }) => {
          await download(page);
          const link = page.getByRole("main").getByRole("link", { name: label });
          await expect(link).toHaveAttribute("href", path);
          await enter(page, link);
          if (closed) {
            await expect(page.getByText("New accounts can’t be made on this site.")).toBeVisible();
            await enter(page, page.getByRole("link", { name: "Sign in", exact: true }));
          }
          await account(page, closed ? "/sign-in?next=%2Ftoday" : path);
        });
      }
    }
  });
}
