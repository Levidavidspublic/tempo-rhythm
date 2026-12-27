import { chromium, expect } from "@playwright/test";
import { readdirSync } from "node:fs";

export async function walkWeek(send: (body: Record<string, unknown>) => Promise<Response>, photos: string) {
  const bundle = await Bun.build({
    entrypoints: ["tests/e2e/week-render.tsx"], target: "browser", format: "esm",
    define: { global: "globalThis", "process.env.NODE_ENV": JSON.stringify("production") },
    tsconfig: "apps/web/tsconfig.json", loader: { ".css": "text" },
    plugins: [{ name: "workspace-react", setup(build) {
      build.onResolve({ filter: /^react\/jsx-runtime$/ }, () => ({
        path: Bun.resolveSync("react/jsx-runtime", process.cwd() + "/apps/web"),
      }));
    } }],
  });
  if (!bundle.success) throw new AggregateError(bundle.logs);
  const js = await bundle.outputs[0].text();
  const base = "apps/web/.next/static";
  const styles = await Promise.all(readdirSync(base, { recursive: true, encoding: "utf8" })
    .filter(file => file.endsWith(".css")).map(file => Bun.file(base + "/" + file).text()));
  const browser = await chromium.launch({ executablePath: Bun.which("chromium") ?? undefined });
  try {
    for (const width of [390, 1280]) {
      const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : 900 }, timezoneId: "UTC" });
      page.setDefaultTimeout(5000);
      page.on("pageerror", e => console.error(e.stack?.slice(0, 400)));
      const calls: string[] = [];
      await page.route("**/*", async route => {
        const url = new URL(route.request().url());
        if (url.hostname !== "example.invalid") return route.abort();
        const media = url.pathname.match(/^\/_next\/static\/media\/([\w.-]+)$/);
        if (media) return route.fulfill({ path: base + "/media/" + media[1] });
        if (url.pathname === "/api/flow/today") {
          const body = route.request().postDataJSON();
          calls.push(body.op);
          const response = await send(body);
          return route.fulfill({ status: response.status, contentType: "application/json", body: await response.text() });
        }
        if (url.pathname === "/fixture.js") return route.fulfill({ contentType: "application/javascript", body: js });
        return route.fulfill({ contentType: "text/html", body:
          '<!DOCTYPE html><html><meta name="viewport" content="width=device-width"><style>' +
          styles.join("\n") + '</style><body><div id="app"></div><script>window.global=window;window.process={env:{NODE_ENV:"production"}};</script><script type="module" src="/fixture.js"></script></body></html>' });
      });
      const click = (name: string) => page.getByRole("button", { name, exact: true }).click();
      const heading = (name: string) => expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
      for (const theme of ["light", "dark"]) {
        const url = "https://example.invalid/?theme=" + theme;
        const photo = async (label: string) => {
          expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
            [...document.querySelectorAll('[role="dialog"]')].every(e => e.scrollWidth <= e.clientWidth))).toBe(true);
          await page.screenshot({ path: photos + "/" + label + "-" + width + "-" + theme + ".png", animations: "disabled" });
        };
        await page.goto(url + "&before");
        await heading("Calendar");
        await expect(page.locator(".cal-tools")).toBeInViewport();
        await photo("before");
        await page.goto(url);
        calls.length = 0;
        await click("Plan my week");
        await heading("How full should this week be?");
        await photo("after");
        await click("Normal");
        await heading("What is left over?");
        for (let i = 0; i < 12; i++) await click("This week");
        await heading("What is already fixed?");
        await click("Close");
        await page.evaluate(() => { location.hash = "away"; });
        await heading("Tasks");
        await page.evaluate(() => { location.hash = "calendar"; });
        await heading("Calendar");
        await click("Plan my week");
        await heading("What is already fixed?");
        await photo("resumed");
        await click("See priorities");
        await heading("What matters this week?");
        await click("See the week");
        await heading("Spread things out");
        await photo("preview");
        await click("Edit");
        const move = page.getByRole("combobox").first();
        await move.click();
        await page.getByRole("option").last().click();
        await click("Review");
        expect(calls).toEqual(["week.open"]);
        await click("Accept");
        await heading("A small start for tomorrow");
        await page.reload();
        await click("Plan my week");
        await heading("Your accepted week");
        await click("Undo");
        await expect(page.getByRole("dialog")).toHaveCount(0);
        expect(calls).toEqual(["week.open", "week.accept", "week.open", "week.undo"]);
        console.log(width, theme, "six steps, leave and remount at step three, move, accept, reload, undo");
      }
      await page.close();
    }
  } finally {
    await browser.close();
  }
}
