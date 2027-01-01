// The real screens for one tester in the browser, without any server. Shared by the help specs.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { expect, type Page } from "@playwright/test";

let bundle: string;
let globals: string;

/** The styles of the whole app, as the root layout loads them. */
export async function appStyles() {
  const web = resolve("apps/web");
  const load = createRequire(resolve(web, "package.json"));
  const from = resolve(web, "app/globals.css");
  const styles = await load("postcss")([load("@tailwindcss/postcss")({ base: web })])
    .process(readFileSync(from), { from });
  // Include local fonts with the fixture. The first Hebrew glyph would otherwise
  // fetch a font mid-test. Keep the counter strict for every browser request.
  return String(styles.css).replace(/\.\.\/fonts\/([\w/-]+\.woff2)/g, (_, file) =>
    "data:font/woff2;base64," + readFileSync(resolve(web, "fonts", file)).toString("base64")
  ) + readFileSync("packages/ui/src/theme/tempo-flow-tokens.css", "utf8");
}

export async function prepare() {
  globals = await appStyles();
  bundle = execFileSync("bun", ["tests/e2e/jan-help-bundle.ts"], {
    encoding: "utf8", maxBuffer: 32 * 1024 * 1024,
  });
}

export async function open(page: Page, path: string, allowed = true, more: object = {}) {
  const calls: string[] = [];
  page.on("request", request => {
    const pathname = new URL(request.url()).pathname;
    const operation = request.postData() && request.headers()["content-type"]?.includes("application/json")
      ? request.postDataJSON()?.op : undefined;
    calls.push([request.method(), pathname, operation].filter(Boolean).join(" "));
  });
  await page.route("**/*", async route => {
    const req = route.request();
    if (req.isNavigationRequest() && req.url() === "https://local.invalid/" + path)
      return route.fulfill({ contentType: "text/html", body: "<body></body>" });
    const data = req.method() === "POST" ? req.postDataJSON() : {};
    if (data.op === "first_words")
      return route.fulfill({ json: { allowed, owner: data.owner, version: data.version } });
    if (data.op === "private.open") return route.fulfill({ json: { entries: [] } });
    if (data.op === "settings" && req.url().endsWith("/api/flow/reach"))
      return route.fulfill({ json: { coachOff: false, settings: { slowed: false, browserOn: false } } });
    if (data.op === "ask") return route.abort();
    return route.fulfill({ json: { items: [], models: [], chats: [], jobs: [], tools: [], ...more } });
  });
  await page.goto("https://local.invalid/" + path);
  // The field can be ready before the inbox count or the second capture read.
  // Subscribe before mounting so even an immediate response is observed.
  const startup: { url: string; body: { op: string; id?: null } }[] = allowed ? [{ url: "/api/rooms", body: { op: "needs_you" } }] : [];
  if (path === "brain-dump") startup.push({ url: "/api/flow/capture", body: { op: "undoable", id: null } });
  const responses = startup.map(({ url, body }) => page.waitForResponse(response =>
    response.url().endsWith(url) && response.request().postDataJSON().op === body.op
  ));
  await mount(page);
  if (allowed) {
    const screen = ({ "brain-dump": "dump", "notes/new": "newPage", focus: "beside", week: "weekly" } as Record<string, string>)[path] ?? path.replace(/^rooms\/.+/, "room");
    await expect(page.locator(`.tf[data-screen="${screen}"] fieldset[aria-busy=false]`).first()).toBeVisible();
    await page.waitForLoadState("networkidle");
    for (const [i, response] of (await Promise.all(responses)).entries()) {
      const { url, body } = startup[i];
      expect(response.ok()).toBe(true);
      expect(response.request().postDataJSON()).toEqual(body);
      expect(calls.filter(call => call.endsWith(" " + body.op))).toEqual([`POST ${url} ${body.op}`]);
    }
  }
  return calls;
}

export async function mount(page: Page) {
  await page.evaluate(() => {
    localStorage.setItem("tempo-theme", matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    document.documentElement.style.fontSize = "125%";
    Object.assign(window, { process: { env: {} } });
  });
  await page.addStyleTag({ content: globals });
  await page.addScriptTag({ content: bundle });
}
