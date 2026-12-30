import { VERSION, TERMS } from "../../apps/web/lib/first-words";
import { strict as assert } from "node:assert";
import { resolve } from "node:path";
import { chromium, expect } from "@playwright/test";

const bundle = resolve(process.env.PHONE_EXPORT ?? "apps/phone/dist");
const pictures = process.env.PHONE_PICTURES ?? "../reports/kit/phoneapp";
const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN });
try {
  for (const width of [390, 768, 1280, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
    page.setDefaultTimeout(30000);
    const user = { id: crypto.randomUUID(), email: "river@example.test", emailVerified: true };
    const items = new Map<string, Record<string, unknown>[]>();
    let approved = false;
    let accepted = false;
    let acceptances = 0;
    let failedId: string | undefined;
    let failToday = false;
    let writes = 0;
    let fail = false;
    let denial: 401 | 403 | undefined;
    page.on("pageerror", (err) => console.error(err.message.slice(0, 200)));
    await page.route("**/*", (route) => {
      const request = route.request();
      const { origin, pathname, searchParams } = new URL(request.url());
      if (origin !== "http://localhost:7130") return route.abort();
      if (pathname === "/favicon.ico") return route.fulfill({ status: 204 });
      if (!pathname.startsWith("/api/")) {
        const path = resolve(bundle, "." + (pathname === "/" ? "/index.html" : pathname));
        return path.startsWith(bundle + "/") ? route.fulfill({ path }) : route.abort();
      }
      const ok = (json: unknown) => route.fulfill({ json });
      const reject = () => route.fulfill({ status: 403, body: "" });
      if (pathname.endsWith("/send-otp") || pathname.endsWith("/logout")) return ok({ success: true });
      if (pathname.endsWith("/sessions")) return ok({ user, accessToken: crypto.randomUUID() });
      if (denial === 401)
        return route.fulfill({ status: 401, json: { error: "AUTH_UNAUTHORIZED", message: "expired", statusCode: 401 } });
      if (!request.headers().authorization) return reject();
      if(pathname === "/api/flow/coach") {
        const {op,owner,version} = request.postDataJSON();
        if (op === "first_words" || op === "accept_first_words") {
          assert.equal(owner, user.id);
          assert.equal(version, VERSION);
          assert.equal(request.headers()["x-tempo-session"],"1");
          if(op === "accept_first_words") {
            accepted = true;
            acceptances++;
          }
          return ok({owner,version,allowed:accepted});
        }
      }
      if(pathname.startsWith("/api/flow/")) return ok({proposals:[]});
      if(pathname==="/api/chat"){
        assert(accepted);
        assert.equal(request.postDataJSON().text,"Start the dishes");
        return ok({text:"What could you do in two minutes?",chatId:null});
      }
      if (pathname.endsWith("/current")) return ok({ user });
      if (pathname.endsWith("/flow_archive") && approved) {
        const { p_resource, p_id } = request.postDataJSON();
        items.set(
          p_resource,
          (items.get(p_resource) ?? []).filter((r) => r.id !== p_id),
        );
        return ok(Date.now());
      }
      if (searchParams.get("user_id") !== "eq." + user.id && request.method() !== "POST")
        return reject();
      if (pathname.endsWith("/account_gate"))
        return ok([
          {
            user_id: user.id,
            email: user.email,
            approval_status: approved ? "approved" : "pending",
            is_active: true,
            deleted_at: null,
            role: "user",
            user_type: "paid",
          },
        ]);
      assert(approved);
      if (pathname.endsWith("/profiles"))
        return ok([{ user_id: user.id, name: "River", full_name: null, onboarded_at: 1 }]);
      const table = pathname.split("/").pop()!;
      if (failToday && table === "day_plans") return route.abort();
      const rows = items.get(table) ?? [];
      if (request.method() === "GET") return ok(rows);
      if (denial === 403)
        return route.fulfill({ status: 403, json: { code: "42501", message: "denied" } });
      if (fail) {
        failedId = request.postDataJSON().id;
        assert(failedId);
        fail = false;
        return route.abort();
      }
      const patch = request.postDataJSON();
      writes++;
      if (request.method() === "POST") {
        assert.equal(patch.user_id, user.id);
        const row = {
          created_at: 1,
          updated_at: 1,
          deleted_at: null,
          id: crypto.randomUUID(),
          ...patch,
        };
        items.set(table, [...rows, row]);
        return ok([{ id: row.id, user_id: user.id }]);
      }
      const row = rows.find((r) => "eq." + r.id === searchParams.get("id"));
      if (!row) return reject();
      Object.assign(row, patch);
      return ok([{ id: row.id, user_id: user.id }]);
    });
    const click = (name: string) => page.getByRole("button", { name, exact: true }).click();
    const field = (label: string) => page.getByLabel(label, { exact: true });
    const ready = async () => {
      await page.getByText("One moment…").waitFor({ state: "hidden" });
      if (await page.getByRole("alert").count())
        throw Error(await page.getByRole("alert").first().innerText());
    };
    const shot = async (name: string) => {
      await page.evaluate(async () => {
        await document.fonts.ready;
        await new Promise(requestAnimationFrame);
      });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (width === 390 || name === "today")
        await page.screenshot({ path: pictures + "/" + name + "-" + width + ".png" });
    };
    async function login() {
      await field("Email address").fill(user.email);
      await click("Send code");
      await field("Six-digit code").fill("123456");
      await click("Sign in");
    }
    await page.goto("http://localhost:7130", { timeout: 60000 });
    await field("Email address").waitFor();
    await shot("signin");
    await login();
    await page.getByText("Waiting for approval").waitFor();
    await click("Sign out");
    approved = true;
    await login();
    await click("Add a task");
    await ready();
    const title = "Water the basil";
    await field("New task").fill(title);
    await click("Add task");
    const task = page.getByRole("checkbox", { name: title });
    await task.waitFor();
    await task.click();
    await ready();
    await expect(task).toBeChecked();
    await click("Undo last change");
    await ready();
    await expect(task).not.toBeChecked();
    await click("Today");
    await shot("today");
    await click("Capture");
    const words = "לקנות לחם";
    await field("Empty your head").fill(words);
    await shot("capture");
    fail = true;
    await click("Save note");
    await page.getByRole("alert").waitFor();
    await expect(field("Empty your head")).toHaveValue(words);
    await click("Reload");
    await ready();
    await click("Save note");
    await ready();
    assert.equal(items.get("notes")?.[0].body, words);
    assert.equal(items.get("notes")?.[0].id,failedId);
    const before = writes;
    await field("Empty your head").fill("I want to kill myself");
    await page.locator("a[href='tel:101']").first().waitFor();
    await shot("help");
    await click("Close");
    await click("Save note");
    await click("Close");
    assert.equal(writes, before);
    await click("Coach");
    await field("Ask Coach").fill("Start the dishes");
    await click("Send");
    await page.getByText("Before you use AI").waitFor();
    await expect(page.getByText(TERMS)).toBeVisible();
    await click("Continue without AI");
    assert.equal(acceptances,0);
    await expect(field("Ask Coach")).toHaveValue("Start the dishes");
    await click("Send");
    await click("I understand");
    await expect(field("Ask Coach")).toHaveValue("Start the dishes");
    await click("Send");
    await page.getByText(/two minutes/).waitFor();
    assert.equal(acceptances,1);
    console.log("PASS",width,"new tester accepted the notice on the phone");
    await ready();
    await shot("coach");
    await click("More");
    await click("Calendar");
    await field("Event name").fill("Library");
    await click("Add 30 minutes");
    await ready();
    await shot("calendar");
    assert.equal(items.get("calendar_events")?.length, 1);
    await click("More");
    await click("Focus");
    await click("5 minutes");
    await shot("focus");
    await click("Finish and save");
    await ready();
    assert.equal(items.get("focus_blocks")?.length, 1);
    await click("More");
    await click("Calm");
    await click("Next");
    await shot("calm");
    await click("More");
    await click("Reminders");
    await shot("reminders");
    await click("More");
    await click("Settings");
    await shot("settings");
    await page.getByRole("checkbox").click();
    await ready();
    const note = field("Empty your head");
    const thought = "My unfinished thought";
    await click("Coach");
    await field("Ask Coach").fill("Next step");
    await click("Today");
    await click("Add a task");
    await field("New task").fill("Buy seeds");
    await click("Today");
    await click("Calendar");
    await field("Event name").fill("Walk");
    await field("Date (YYYY-MM-DD)").fill("2030-05-04");
    await click("Capture");
    await note.fill(thought);
    const saved = writes;
    async function loseAccess(reason: 401 | 403 | "pending", refresh = false) {
      if (refresh) await click("Today");
      approved = reason !== "pending";
      denial = reason === "pending" ? undefined : reason;
      await click(refresh ? "Refresh day" : "Save note");
      await field("Email address").waitFor();
      denial = undefined;
      assert.equal(writes, saved);
      await expect(page.getByText(thought)).toHaveCount(0);
      return page.getByText("Your words are still here. Sign in again.").isVisible();
    }
    for (const [reason, refresh] of [[401, false], [403, false], ["pending", false], [401, true]] as const) {
      const explained = await loseAccess(reason, refresh);
      approved = true;
      await login();
      await click("Capture");
      await ready();
      await expect(note).toHaveValue(thought);
      assert(explained);
    }
    for (const screen of ["Waiting for approval", "Try again"]) {
      assert(await loseAccess("pending"));
      if (screen === "Try again") {
        approved = true;
        failToday = true;
      }
      await login();
      await page.getByText(screen, { exact: true }).waitFor();
      await expect(page.getByText(thought)).toHaveCount(0);
      const explained = await page.getByText(/Your words are still here/).isVisible();
      await click("Sign out");
      failToday = false;
      approved = true;
      await login();
      await click("Capture");
      await ready();
      await expect(note, screen).toHaveValue(thought);
      assert(explained, screen);
      assert.equal(writes, saved);
    }
    await click("Coach");
    await expect(field("Ask Coach")).toHaveValue("Next step");
    await expect(page.getByText("Start the dishes")).toBeVisible();
    await click("Today");
    await click("Add a task");
    await expect(field("New task")).toHaveValue("Buy seeds");
    await click("Today");
    await click("Calendar");
    await expect(field("Event name")).toHaveValue("Walk");
    await expect(field("Date (YYYY-MM-DD)")).toHaveValue("2030-05-04");
    await page.reload();
    await login();
    await click("Capture");
    await ready();
    await expect(note).toHaveValue(thought);
    await click("More");
    await click("Settings");
    await click("Sign out");
    await click("Keep working");
    await click("Capture");
    await expect(note).toHaveValue(thought);
    await click("More");
    await click("Settings");
    await click("Sign out");
    await click("Discard and sign out");
    await login();
    await task.waitFor();
    await ready();
    await click("Capture");
    await page.getByText(words, { exact: true }).waitFor();
    await expect(field("Empty your head")).toHaveValue("");
    await note.fill(thought);
    await click("Coach");
    await field("Ask Coach").fill("Private draft");
    await click("Capture");
    await loseAccess(401);
    user.id = crypto.randomUUID();
    items.clear();
    await login();
    await click("Capture");
    await ready();
    await expect(note).toHaveValue("");
    await click("Coach");
    await expect(field("Ask Coach")).toHaveValue("");
    await page.close();
    console.log("PASS", width, writes, "fixture writes");
  }
} finally {
  await browser.close();
}
