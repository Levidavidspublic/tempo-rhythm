// bun apps/phone/walk-jan.ts (CHROME_BIN may name a local Chromium).
import assert from "node:assert/strict";
import { randomInt } from "node:crypto";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import { chromium, expect as check, type Page } from "@playwright/test";
import { operations } from "../web/lib/insforge/flow/operations";
import { practice } from "../web/lib/insforge/flow/practice";
import { forOwner, type Alarm } from "./parts/phoneapp/schedule";

const expect = check.configure({ timeout: 20000 });
const origin = "http://localhost:7130";
async function bundle(dir: string, enabled: boolean) {
  const result = Bun.spawn(["bunx", "expo", "export", "-p", "all", "-s", "--max-workers", "2", "--output-dir", dir], {
    cwd: import.meta.dir, stdout: "inherit", stderr: "inherit",
    env: { ...process.env, CI: "1", EXPO_OFFLINE: "1", EXPO_NO_TELEMETRY: "1", EXPO_NO_DOTENV: "1",
      EXPO_PUBLIC_INSFORGE_URL: origin, NEXT_PUBLIC_TEMPO_PART_PHONEAPP: enabled ? "1" : undefined },
  });
  assert.equal(await result.exited, 0, "Expo export");
  for (const platform of ["android", "ios", "web"]) {
    const folder = join(dir, "_expo/static/js", platform);
    const maps = readdirSync(folder).filter(file => file.endsWith(".map"));
    const sources: string[] = [];
    for (const file of maps) sources.push(...(await Bun.file(join(folder, file)).json()).sources);
    assert(sources.some(s => s.endsWith("phone/index.ts")), platform);
    assert.equal(sources.some(s => s.endsWith("phone/App.tsx")), !enabled, platform);
    assert.equal(sources.some(s => s.endsWith("parts/phoneapp/App.tsx")), enabled, platform);
    if (!enabled) assert(!sources.some(s => s.includes("parts/phoneapp/")), platform);
    console.log("PASS", platform, enabled ? "on" : "off");
  }
}

async function planning() {
  const early = Date.now() + 60000;
  const late = early + 60000;
  let rows: Alarm[] = [{ id: "tempo.other.one", at: early }, { id: "tempo.walk.old", at: 1 }];
  const plan = forOwner("walk", {
    async schedule(id, at) { rows.push({ id, at }); },
    async list() { return rows; },
    async cancel(id) { rows = rows.filter(row => row.id !== id); },
  }, () => crypto.randomUUID(), async () => true);
  await assert.rejects(plan.add(1));
  const undo = await plan.add(late);
  await plan.add(early);
  assert.deepEqual((await plan.list()).map(row => row.at), [early, late]);
  await undo();
  assert.deepEqual((await plan.list()).map(row => row.at), [early]);
  console.log("PASS planned times. Closed-app delivery NOT PROVEN");
}

async function walk(page: Page, dir: string) {
  const { client, account } = practice();
  const user = { ...account.user, email: "walk@example.invalid" };
  const uid = user.id;
  const web = operations(client, uid, () => {});
  const fromWeb = "Water the fern";
  const fromPhone = "Fold the map";
  const draft = "Unfinished list";
  let token = "";
  let refresh = "";
  let code = "";
  let signedIn = false;
  let offline = false;
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.name));

  // Only the SDK wire format is simulated. Both sides use the same practice rows.
  await page.context().route("**/*", async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (offline || url.origin !== origin) return route.abort();
    const path = url.pathname;
    if (!path.startsWith("/api/")) {
      const file = resolve(dir, `.${path === "/" ? "/index.html" : path}`);
      if (path === "/favicon.ico") return route.fulfill({ status: 204 });
      return file.startsWith(dir + sep) ? route.fulfill({ path: file }) : route.abort();
    }
    const ok = (json: unknown) => route.fulfill({ json });
    const deny = () => route.fulfill({ status: 403 });
    if (path.endsWith("/send-otp") && request.postDataJSON().email === user.email) {
      code = String(randomInt(100000, 1000000));
      return ok({ success: true });
    }
    if (path.endsWith("/sessions") && code && request.postDataJSON().otp === code) {
      code = "";
      signedIn = true;
      token = crypto.randomUUID();
      refresh = crypto.randomUUID();
      return route.fulfill({ json: { user, accessToken: token },
        headers: { "Set-Cookie": `practice=${refresh}; Path=/api/auth; HttpOnly; SameSite=Strict` } });
    }
    if (path.endsWith("/refresh")) {
      if (!signedIn || await request.headerValue("cookie") !== `practice=${refresh}`) return deny();
      return ok({ user, accessToken: token });
    }
    if (!signedIn || request.headers().authorization !== `Bearer ${token}`) return deny();
    if (path.endsWith("/current")) return ok({ user });
    if (path.endsWith("/logout")) {
      signedIn = false;
      return route.fulfill({ json: { success: true },
        headers: { "Set-Cookie": "practice=; Path=/api/auth; Max-Age=0" } });
    }
    if (path.endsWith("/tasks") && request.method() === "POST") {
      const { user_id, id, title, priority, status } = request.postDataJSON();
      await client.create(user_id, "tasks", { id, title, priority, status });
      return ok([{ id, user_id }]);
    }
    if (request.method() !== "GET") return deny();
    const owner = url.searchParams.get("user_id")?.slice(3) ?? "";
    const tasks = await client.list(owner, "tasks");
    // The SDK requests id.asc and checks the cursor across rows.
    if (url.searchParams.get("order") === "id.asc")
      tasks.sort((a, b) => a._id.localeCompare(b._id));
    if (path.endsWith("/account_gate")) return ok([{ user_id: uid, email: user.email,
      approval_status: account.access?.status, is_active: true, deleted_at: null, role: "user", user_type: "paid" }]);
    if (path.endsWith("/profiles")) return ok([{ user_id: uid, name: "Sprout", full_name: null, onboarded_at: 1 }]);
    if (path.endsWith("/tasks")) return ok(tasks.map(({ _id, createdAt, updatedAt, ...fields }) => ({
      ...fields, id: _id, user_id: uid, created_at: createdAt, updated_at: updatedAt, deleted_at: null,
    })));
    if (/\/(user_preferences|day_plans|notes|calendar_events|focus_blocks|notifications)$/.test(path))
      return ok([]);
    return deny();
  });

  page.setDefaultTimeout(20000);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const click = (name: string) => button(name).click();
  const field = (name: string) => page.getByLabel(name, { exact: true });
  const email = field("Email address");
  const task = (name: string) => page.getByRole("checkbox", { name, exact: true });
  async function login() {
    await email.fill(user.email);
    await click("Send code");
    await field("Six-digit code").waitFor();
    assert(code);
    await field("Six-digit code").fill(code);
    await click("Sign in");
    await expect(task(fromWeb)).toBeVisible();
  }
  await page.goto(origin);
  await expect(email).toBeVisible();
  assert.equal(await page.evaluate(() => innerWidth), 390);
  offline = true;
  await page.context().setOffline(true);
  assert.equal(await page.evaluate(() => navigator.onLine), false);
  await click("Get help");
  const help = page.getByRole("alert");
  await expect(help.getByText(/contact your local emergency number now/)).toBeVisible();
  for (const number of ["101", "1201"]) {
    const link = help.getByRole("link", { name: number, exact: true });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", `tel:${number}`);
  }
  await click("Close");
  await page.context().setOffline(false);
  offline = false;
  console.log("PASS first screen and signed-out offline help");

  await web.create("tasks", { title: fromWeb, priority: "medium", status: "todo" });
  await login();
  await click("Add a task");
  await field("New task").fill(fromPhone);
  await click("Add task");
  await expect(task(fromPhone)).toBeVisible();
  await expect(task(fromWeb)).toBeVisible();
  assert.deepEqual((await client.list(uid, "tasks")).map(t => t.title).sort(), [fromPhone, fromWeb].sort());
  console.log("PASS sign-in and one task each way");

  await field("New task").fill(draft);
  await click("More");
  await click("Settings");
  await click("Sign out");
  await click("Discard and sign out");
  for (let i = 0; i < 2; i++) {
    if (i) await page.reload();
    await expect(email).toHaveValue("");
    await expect(page.getByRole("checkbox")).toHaveCount(0);
    assert(!signedIn);
    const state = await page.context().storageState({ indexedDB: true });
    const visible = await page.evaluate(() => [document.body.innerText, { ...sessionStorage }]);
    for (const value of [user.email, uid, token, refresh, "Sprout", draft, fromWeb, fromPhone])
      assert(!JSON.stringify([state, visible]).includes(value), "signed-out residue");
  }
  await login();
  await click("Add a task");
  await expect(field("New task")).toHaveValue("");
  console.log("PASS sign-out and draft removal");

  assert.deepEqual(errors, []);
  await page.reload();
  await expect(task(fromWeb), "reload must retain sign-in").toBeVisible();
  await expect(task(fromPhone)).toBeVisible();
  assert.deepEqual(errors, []);
  console.log("PASS signed-in reload");
}

const root = mkdtempSync(join(tmpdir(), "jan-"));
try {
  await planning();
  await bundle(join(root, "off"), false);
  const dir = join(root, "on");
  await bundle(dir, true);
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN });
  try {
    await walk(await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" }), dir);
  } finally {
    await browser.close();
  }
} finally {
  rmSync(root, { recursive: true, force: true });
}
