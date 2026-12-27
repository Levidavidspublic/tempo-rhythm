import { assertSurface, assertTodayTap } from "../../scripts/walk/surface";
import { chromium, expect } from "@playwright/test";
import { readdirSync } from "node:fs";

export async function walkWeek(send: (body: Record<string, unknown>) => Promise<Response>, photos: string | undefined, competing: (action: "accept" | "undo" | "busy" | "free") => Promise<void>) {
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
      const page = await browser.newPage({ hasTouch: true, viewport: { width, height: width === 390 ? 844 : 900 }, timezoneId: "UTC" });
      page.setDefaultTimeout(5000);
      page.on("pageerror", e => console.error(e.stack?.slice(0, 400)));
      let fault = "";
      const calls: string[] = [];
      await page.route("**/*", async route => {
        const url = new URL(route.request().url());
        if (url.hostname !== "example.invalid") return route.abort();
        const media = url.pathname.match(/^\/_next\/static\/media\/([\w.-]+)$/);
        if (media) return route.fulfill({ path: base + "/media/" + media[1] });
        if (url.pathname === "/api/flow/today") {
          const body = route.request().postDataJSON();
          if (!body.op?.startsWith("week.")) return route.fallback();
          expect(route.request().headers()["x-tempo-zone"]).toBe("UTC");
          calls.push(body.op);
          if (body.op === "week.accept" && fault === "offline") return route.abort();
          if (body.op === "week.accept" && fault === "stale")
            return route.fulfill({ status: 409, json: { error: "stale" } });
          const response = await send(body);
          if (body.op === "week.undo" && fault === "lostUndo") return route.abort();
          if (body.op === "week.accept" && fault === "lost") return route.abort();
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
          if (photos) await page.screenshot({ path: photos + "/" + label + "-" + width + "-" + theme + ".png", animations: "disabled" });
        };
        await page.goto(url + "&before");
        await heading("Calendar");
        await expect(page.locator(".cal-tools")).toBeInViewport();
        await photo("before");
        await page.goto(url);
        calls.length = 0;
        await click("Plan my week");
        await heading("How full should this week be?");
        async function checkSurface() {
          await assertSurface(page, page.getByRole("dialog"));
          await assertTodayTap(page, async () => {
            const data = await (await send({ op: "week.open" })).json();
            return { saved: data.saved, busy: data.busy };
          });
        }
        async function aboveDock(name: string) {
          if (width !== 390) return;
          const control = page.getByRole("button", { name, exact: true });
          await control.evaluate(el => el.scrollIntoView({ block: "end" }));
          const dock = await page.locator(".dock").boundingBox();
          const rect = await control.boundingBox();
          expect(rect!.y + rect!.height).toBeLessThanOrEqual(dock!.y);
          expect(rect!.y).toBeGreaterThanOrEqual(0);
          const before = calls.length;
          await page.touchscreen.tap(36, dock!.y + 22);
          await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
          expect(calls.length).toBe(before);
          await expect(control).toBeVisible();
        }
        await aboveDock("Light");
        await checkSurface();
        await photo("after");
        await click("Normal");
        await heading("What is left over?");
        for (let i = 0; i < 12; i++) await click("This week");
        await heading("What is already fixed?");
        await click("Add a fixed time");
        const title = page.getByLabel("What’s missing?");
        await title.fill("Visit the violin maker");
        await page.getByLabel("Start", { exact: true }).fill("18:00");
        await page.getByLabel("Finish", { exact: true }).fill("19:00");
        await page.keyboard.press("Escape");
        await click("Plan my week");
        await expect(title).toHaveValue("Visit the violin maker");
        await click("Close");
        await page.evaluate(() => { location.hash = "away"; });
        await heading("Tasks");
        await page.evaluate(() => { location.hash = "calendar"; });
        await heading("Calendar");
        await click("Plan my week");
        await heading("What is already fixed?");
        await expect(title).toHaveValue("Visit the violin maker");
        await page.reload();
        await click("Plan my week");
        await expect(title).toHaveValue("Visit the violin maker");
        await expect(page.getByLabel("Start", { exact: true })).toHaveValue("18:00");
        await click("Add to preview");
        await page.reload();
        await click("Plan my week");
        await expect(page.getByText(/Visit the violin maker/)).toBeVisible();
        await photo("resumed");
        await click("See priorities");
        await heading("What matters this week?");
        await click("See the week");
        await heading("Spread things out");
        await expect(page.getByRole("heading", { name: "Spread things out" })).toBeFocused();
        await photo("preview");
        async function safeInset() {
          if (width !== 390) return;
          const session = await page.context().newCDPSession(page);
          try {
            await session.send("Emulation.setSafeAreaInsetsOverride", { insets: { bottom: 34 } });
            await checkSurface();
            await aboveDock("Reject");
            await aboveDock("Accept");
            const dock = (await page.locator(".dock").boundingBox())!;
            const accept = (await page.getByRole("button", { name: "Accept", exact: true }).boundingBox())!;
            expect(accept.y + accept.height).toBeLessThan(dock.y);
            console.log({ width, theme, inset: 34, acceptBottom: accept.y + accept.height, dockTop: dock.y });
          } finally {
            await session.send("Emulation.setSafeAreaInsetsOverride", { insets: {} });
            await session.detach();
          }
        }
        await aboveDock("Accept");
        await checkSurface();
        await safeInset();
        {
          await page.evaluate(() => { document.documentElement.style.fontSize = "125%"; });
          await checkSurface();
          await aboveDock("Reject");
          await aboveDock("Accept");
          await page.getByRole("button", { name: "Reject" }).scrollIntoViewIfNeeded();
          await photo("end-zoom");
          await safeInset();
          await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
        }
        await click("Edit");
        const move = page.getByRole("combobox").first();
        await move.click();
        await page.getByRole("option").last().click();
        await click("Review");
        expect(calls).toEqual(["week.open", "week.open", "week.open", "week.open"]);
        await expect(page.locator('[role="dialog"] [data-slot="card"]')).toHaveCount(0);
        for (fault of ["offline", "stale"]) {
          await click("Accept");
          await expect(page.getByRole("alert")).toBeVisible();
          await expect(page.getByText(/Visit the violin maker/)).toBeVisible();
          await expect(page.getByRole("button", { name: "Accept" })).toBeVisible();
        }
        calls.length = 0;
        fault = "lost";
        await click("Accept");
        await heading("A small start for tomorrow");
        await page.reload();
        await click("Plan my week");
        await heading("Your accepted week");
        await click("Undo");
        await expect(page.getByRole("dialog")).toHaveCount(0);
        expect(calls).toEqual(["week.accept", "week.open", "week.open", "week.undo"]);
        fault = "";
        async function addTime() {
          await click("Plan my week");
          await click("Normal");
          for (let i = 0; i < 12; i++) await click("This week");
          await click("Add a fixed time");
          await title.fill("Violin visit");
          await page.getByLabel("Start", { exact: true }).fill("18:00");
          await page.getByLabel("Finish", { exact: true }).fill("19:00");
          await click("Add to preview");
        }
        await addTime();
        await click("Add a fixed time");
        await title.fill("Unfinished words");
        await click("Close");
        await competing("accept");
        await page.reload();
        await click("Plan my week");
        await expect(page.getByText(/accepted in another tab/i)).toBeVisible();
        await click("Start a new plan");
        await expect(title).toHaveValue("Unfinished words");
        await expect(page.getByText(/Violin visit/)).toBeVisible();
        await click("Cancel");
        await click("See priorities");
        await click("See the week");
        await click("Reject");
        await competing("undo");
        await addTime();
        await click("See priorities");
        await click("See the week");
        await competing("accept");
        await click("Accept");
        await expect(page.getByText(/accepted in another tab/i)).toBeVisible();
        await page.reload();
        await click("Plan my week");
        await click("Start a new plan");
        await expect(page.getByText(/Violin visit/)).toBeVisible();
        await click("See priorities");
        await click("See the week");
        await click("Reject");
        await competing("undo");
        await addTime();
        await click("See priorities");
        await click("See the week");
        await competing("busy");
        await click("Accept");
        await expect(page.getByRole("alert")).toContainText("overlaps");
        await click("Remove");
        await expect(page.getByRole("alert")).toHaveCount(0);
        await click("See priorities");
        await click("See the week");
        await click("Accept");
        await heading("Your accepted week");
        fault = "lostUndo";
        await click("Undo");
        await expect(page.getByRole("dialog")).toHaveCount(0);
        fault = "";
        await competing("free");
        console.log(width, theme, "competing acceptance, unfinished form, overlap repair and lost undo");
        console.log(width, theme, "six steps, leave and remount at step three, move, accept, reload, undo");
      }
      await page.close();
    }
  } finally {
    await browser.close();
  }
}
