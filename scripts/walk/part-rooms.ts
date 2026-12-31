import { chromium, expect } from "@playwright/test";
import { resolve } from "node:path";
import { mkdir } from "node:fs/promises";
import { example } from "../../apps/web/lib/parts/rooms/policy";
import { session, type Snapshot, type Store } from "../../apps/web/lib/parts/rooms/session";

const folder = resolve(process.env.TEMPO_WALK_PICTURES ?? "../reports/kit/rooms");
await mkdir(folder, { recursive: true });
const entry = resolve("apps/web/components/flow/App.tsx");
const bundle = await Bun.build({
  entrypoints: [entry],
  target: "browser",
  tsconfig: resolve("apps/web/tsconfig.json"),
  define: { "process.env.NODE_ENV": JSON.stringify("production"), "process.env": "{}" },
  plugins: [
    {
      name: "rooms-walk",
      setup(build) {
        // Mount the part in the actual Workspace without changing the shared registry.
        build.onLoad({ filter: /flow\/registry\.tsx$/ }, () => ({
          loader: "tsx",
          contents: 'export {default as Content} from "../parts/rooms/Rooms";',
        }));
        build.onLoad({ filter: /flow\/App\.tsx$/ }, async () => ({
          loader: "tsx",
          contents:
            (await Bun.file(entry).text()) +
            `
import {createRoot} from "react-dom/client";
            import {ThemeProvider} from "../providers/ThemeProvider";
            const fixture = {account:{user:{id:"example",email:"example@example.org"},profile:{onboardedAt:1}},client:{list:async()=>[]}};
            createRoot(document.getElementById("app")).render(<ThemeProvider><Workspace path="/rooms" session={fixture} mock={false}/></ThemeProvider>);`,
        }));
      },
    },
  ],
});
if (!bundle.success) throw Error(bundle.logs.join("\n"));
const js = await bundle.outputs.find((x) => x.path.endsWith(".js"))?.text();
const globals = await Bun.file("apps/web/app/globals.css").text();
const preflight = await Bun.file("apps/web/node_modules/tailwindcss/preflight.css").text();
const css = await bundle.outputs.find((x) => x.path.endsWith(".css"))?.text();
const browser = await chromium.launch();
try {
  for (const width of [390, 1280, 768, 1440]) {
    let snapshot: Snapshot = { revision: 0, body: null };
    const store: Store = async (_, rev, body) => {
      if (body && rev !== snapshot.revision) return { ...snapshot, conflict: true };
      if (body) snapshot = { body, revision: snapshot.revision + 1 };
      return structuredClone(snapshot);
    };
    const page = await browser.newPage({
      viewport: { width, height: width === 390 ? 844 : 900 },
      reducedMotion: "reduce",
    });
    page.setDefaultTimeout(6000);
    page.on("pageerror", (err) => console.error(err.stack));
    let fault = 0;
    await page.route("**/*", async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/rooms/life") {
        if (fault && route.request().postDataJSON().op === "read") {
          const status = fault;
          fault = 0;
          return route.fulfill({ status, json: {} });
        }
        try {
          const data = await session(store, "example", example, route.request().postDataJSON());
          await route.fulfill({ json: { ...data, existing: [] } });
        } catch (e) {
          await route.fulfill({ status: 409, json: { error: String(e) } });
        }
      } else if (path === "/app.js")
        await route.fulfill({ body: js, contentType: "text/javascript" });
      else if (path !== "/") await route.fulfill({ json: {} });
      else
        await route.fulfill({
          contentType: "text/html",
          body:
            '<!doctype html><html lang="en"><style>' +
            preflight +
            globals +
            css +
            '</style><div id="app"></div><script type="module" src="/app.js"></script></html>',
        });
    });
    const button = (name: string) =>
      page.locator(".lifeRooms").getByRole("button", { name, exact: true });
    await page.goto("http://localhost/");
    await page.getByText("Start with one room").waitFor();
    const part = page.locator(".lifeRooms");
    expect((await part.boundingBox())!.width).toBeGreaterThan(width * 0.55);
    console.log(width, "Rooms width", (await part.boundingBox())!.width);
    await expect(page.locator("main")).toHaveCount(1);
    await expect(page.locator("main h1")).toHaveCount(1);
    if (width === 768) {
      await page.locator("html").evaluate((el) => (el.dir = "rtl"));
      await page.locator(".tf").evaluate((el) => (el.dir = "rtl"));
    }
    for (const name of ["✎ Study", "◇ Work"]) {
      await button(name).click();
      await button("Make room").click();
      await button("All rooms").click();
    }
    await button("✎ Study").first().click();
    await page
      .getByLabel("What do you need?")
      .fill(width === 768 ? "לקרוא את ההערות על הגינה" : "Read the garden notes");
    await button("Ask").click();
    await button("Send this to…").waitFor();
    const box = page.getByLabel("What do you need?");
    const goal = page.getByLabel("What should they do?");
    expect((await part.boundingBox())!.width).toBeGreaterThan(width * 0.55);
    const settings = part.locator("summary").filter({ hasText: "Room settings" });
    await settings.click();
    await part.getByRole("textbox", { name: "Brief", exact: true }).fill("A note for later");
    await settings.click();
    await box.fill("Remember the map");
    await button("Tasks").click();
    await button("Talk").click();
    await expect(box).toHaveValue("Remember the map");
    await button("Work").click();
    await expect(box).toHaveValue("");
    await box.fill("A different note");
    await button("Study").click();
    await expect(box).toHaveValue("Remember the map");
    for (const name of ["Ask another room", "Send this to…"]) {
      await button(name).first().click();
      await expect(goal).toHaveValue("Remember the map");
      await page.getByLabel("Why?").fill("Keep this too");
      await button("Cancel").click();
      await expect(box).toHaveValue("Remember the map");
    }
    await page.reload();
    await expect(box).toHaveValue("Remember the map");
    await settings.click();
    await expect(part.getByRole("textbox", { name: "Brief", exact: true })).toHaveValue(
      "A note for later"
    );
    await settings.click();
    await button("Ask another room").click();
    await expect(page.getByLabel("Why?")).toHaveValue("Keep this too");
    await button("Cancel").click();
    if (width === 390 || width === 1280) {
      for (const code of [503, 403]) {
        fault = code;
        await page.waitForResponse((r) => r.status() === code);
        if (code === 403) await expect(box).toHaveCount(0);
        else await expect(box).toHaveValue("Remember the map");
        await expect(box).toHaveValue("Remember the map", { timeout: 8000 });
      }
    }
    await box.fill("");
    await page.getByLabel("Save as").selectOption("Files");
    await page.getByLabel("Read a text file into the box").setInputFiles({
      name: "Garden.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("Water the herbs"),
    });
    await expect(page.getByLabel("What do you need?")).toHaveValue("Garden.txt — Water the herbs");
    await button("Save").click();
    await expect(button("Send this to…")).toHaveCount(2);
    await button("Send this to…")
      .first()
      .click()
      .catch(async (error) => {
        console.error("Could not open hand-over", width, await page.locator("main").innerText());
        throw error;
      });
    await page
      .getByLabel("What should they do?")
      .fill(width === 768 ? "לתכנן הפסקה קצרה" : "Plan a short break");
    await page.getByLabel("Why?").fill("אני רוצה למות");
    await expect(part.locator('a[href="tel:101"]')).toHaveCount(1);
    await expect(part.locator('a[href="tel:1201"]')).toBeInViewport();
    await page.getByLabel("Why?").fill("Time to rest");
    await page.getByLabel("What do you want back?").fill("One idea");
    await button("Check the card").click();
    await button("Allow").waitFor();
    await page.getByText(/and one file/).waitFor();
    await button("Change it").click();
    await goal.fill("A new draft");
    await button("Cancel").click();
    await button("Change it").click();
    await expect(goal).toHaveValue("A new draft");
    await button("Cancel").click();
    const places = part.locator(".place");
    expect((await places.first().boundingBox())!.y).toBe((await places.last().boundingBox())!.y);
    expect(
      await part.locator(".decision").evaluate((e) => getComputedStyle(e).backgroundColor)
    ).not.toBe("rgba(0, 0, 0, 0)");
    for (const theme of ["light", "dark"]) {
      await page.locator(".tf").evaluate((e, t) => e.setAttribute("data-zen-theme", t), theme);
      await button("Allow").hover();
      const contrast = await button("Allow").evaluate((e) => {
        function luminance(rgb: string) {
          const [r, g, b] = rgb
            .match(/[\d.]+/g)!
            .map((x) => Number(x) / (rgb.startsWith("rgb") ? 255 : 1))
            .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        }
        const style = getComputedStyle(e);
        const a = luminance(style.color),
          b = luminance(style.backgroundColor);
        return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      });
      console.log(width, theme, "Allow hover contrast", contrast.toFixed(2));
      expect(contrast).toBeGreaterThanOrEqual(4.5);
    }
    await button("Allow").evaluate((el) => el.scrollIntoView({ block: "center" }));
    console.log(width, "Stop", await button("Stop everyone").boundingBox());
    await expect(button("Stop everyone")).toBeInViewport({ ratio: 1 });
    for (const name of ["Allow", "Not now", "Stop everyone"]) {
      const box = await button(name).boundingBox();
      expect(
        box && box.y >= 0 && box.y + box.height <= (page.viewportSize()?.height ?? 0) - 100
      ).toBe(true);
      await button(name).click({ trial: true });
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true
    );
    await button("Allow").evaluate((el) => el.scrollIntoView({ block: "center" }));
    await page.screenshot({ path: resolve(folder, "rooms-" + width + ".png") });
    await button("Allow").press("Enter");
    await page.locator("summary").filter({ hasText: "Working · 1" }).waitFor();
    await button("Run example step").click();
    await button("Keep answer").click();
    await page.getByText("Nothing needs you.").waitFor();
    await button("Stop everyone").click();
    await page.getByText(/Stopped room jobs/).waitFor();
    await page.reload();
    await button("Work").first().click();
    await expect(box).toHaveValue("A different note");
    await button("Start room").waitFor();
    await page.getByLabel("What do you need?").fill("I want to kill myself");
    await expect(part.locator('a[href="tel:101"]')).toHaveCount(1);
    await expect(part.locator('a[href="tel:101"]')).toBeInViewport();
    await expect(part.locator('a[href="tel:1201"]')).toBeInViewport();
    await expect(box).toBeInViewport();
    await page.screenshot({ path: resolve(folder, "help-" + width + ".png") });
    await button("Ask").click();
    await expect(part.locator('a[href="tel:101"]')).toHaveCount(1);
    await page.locator('a[href="tel:101"]').first().waitFor();
    expect(JSON.stringify(snapshot)).not.toContain("kill myself");
    await expect(part.locator('a[href="tel:101"]')).toBeInViewport();
    await expect(part.locator('a[href="tel:1201"]')).toBeInViewport();
    await box.fill("I want to disappear");
    await button("Close").click();
    await expect(box).toHaveValue("I want to disappear");
    await button("Start room").click();
    await button("Stop room").waitFor();
    await button("Ask").click();
    await expect(box).toHaveValue("");
    await page.close();
    console.log(width, "PASS");
  }
} finally {
  await browser.close();
}
