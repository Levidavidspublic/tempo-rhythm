// Browser steps of the projects area. scripts/tempo-walk.ts runs them at 1280 and 390.
// Run only this area: TEMPO_WALK_AREAS=projects bun scripts/tempo-walk.ts
import { chooseDay, circle, expectDay, look, more, plannedDay } from "./look-day";
import { signOutButton } from "./part-looks";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, type Route } from "@playwright/test";
import type { AreaStep, AreaWalk } from "../tempo-walk";

const pictures = "/home/user/w/reports/projects";

function shiftDay(day: string, days: number) {
  const [year, month, date] = day.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1, date + days));
  return next.toISOString().slice(0, 10);
}

async function pickDay(page: AreaWalk["page"], day: string) {
  if (look) return chooseDay(page, day);
  const hidden = page.locator("input[name=do]");
  if (await hidden.count()) {
    const trigger = page.getByRole("button", { name: /Day to work on it/ });
    if (await trigger.count()) {
      await trigger.click();
      const [year, month, date] = day.split("-").map(Number);
      const label = new Date(year, month - 1, date).toLocaleDateString("en-GB", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      });
      const cell = page.getByRole("gridcell", { name: new RegExp(String(date) + ".*" + year) }).or(
        page.getByRole("button", { name: new RegExp(label, "i") })
      );
      if (await cell.count()) await cell.first().click();
      else await page.locator(`[data-day="${day}"], [data-date="${day}"]`).first().click();
      return;
    }
    await hidden.fill(day);
  }
}

async function dropLostReply(page: AreaWalk["page"]) {
  let dropPost = true;
  let blockGet = false;
  const match = "**/api/database/records/tasks*";
  const handler = async (route: Route) => {
    const req = route.request();
    if (dropPost && req.method() === "POST") {
      const committed = await route.fetch({ ignoreHTTPSErrors: true });
      if (!committed.ok()) throw new Error("lost post did not commit");
      dropPost = false;
      blockGet = true;
      await route.abort("failed");
      return;
    }
    if (blockGet && req.method() === "GET" && new URL(req.url()).searchParams.has("id")) {
      await route.abort("failed");
      return;
    }
    await route.continue();
  };
  await page.route(match, handler);
  return {
    restore() {
      dropPost = false;
      blockGet = false;
    },
    async stop() {
      await page.unroute(match, handler);
    },
  };
}

async function touchDrag(
  page: AreaWalk["page"],
  from: { x: number; y: number },
  to: { x: number; y: number },
  holdMs = 0
) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: from.x, y: from.y }],
  });
  if (holdMs) await page.waitForTimeout(holdMs);
  for (let i = 1; i <= 10; i++) {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [
        {
          x: from.x + ((to.x - from.x) * i) / 10,
          y: from.y + ((to.y - from.y) * i) / 10,
        },
      ],
    });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

async function shot(walk: AreaWalk, name: string, width: number) {
  const { page, rows, user } = walk;
  mkdirSync(pictures, { recursive: true });
  const [saved] = await rows`select theme from user_preferences where user_id=${user.id} and deleted_at is null`;
  if (!saved) await rows`insert into user_preferences(user_id) values(${user.id})`;
  for (const theme of ["light", "dark"] as const) {
    await rows`update user_preferences set theme=${theme} where user_id=${user.id}`;
    await page.reload();
    await page.locator(".tf .content > fieldset[aria-busy=false]").waitFor();
    await expect(page.locator(".tf")).toHaveAttribute("data-zen-theme", theme);
    await expect(page.getByText("Loading…", { exact: true })).toHaveCount(0);
    await page.screenshot({
      path: join(pictures, `fix1-${width}-${theme}-${name}.jpg`),
      quality: 82,
    });
  }
  await rows`update user_preferences set theme=${saved?.theme ?? "light"} where user_id=${user.id}`;
  await page.reload();
  await page.locator(".tf .content > fieldset[aria-busy=false]").waitFor();
  await expect(page.getByText("Loading…", { exact: true })).toHaveCount(0);
}

async function openProject(walk: AreaWalk, title: string) {
  await walk.flow("projects");
  await walk.page.getByRole("button", { name: title }).first().click();
  await walk.page.locator(".tf .content > fieldset[aria-busy=false]").waitFor();
  await expect(walk.page.getByRole("heading", { name: title })).toBeVisible();
}

async function showBoth(page: AreaWalk["page"], first: ReturnType<AreaWalk["page"]["locator"]>, second: ReturnType<AreaWalk["page"]["locator"]>) {
  const vp = page.viewportSize();
  await first.scrollIntoViewIfNeeded();
  await second.scrollIntoViewIfNeeded();
  if (!vp) return;
  for (let i = 0; i < 3; i++) {
    const a = await first.boundingBox();
    const b = await second.boundingBox();
    const seen = (box: { y: number; height: number } | null) =>
      !!box && box.y >= 0 && box.y + Math.min(box.height, 24) <= vp.height;
    if (seen(a) && seen(b)) return;
    await first.scrollIntoViewIfNeeded();
  }
}

function quickSteps(project: boolean): AreaStep[] {
  const screen = project ? "List" : "Tasks";
  const match = "**/api/database/records/tasks*";
  const scenario = (name: string, run: AreaStep["run"]): AreaStep => ({
    name: screen + " quick add " + name,
    needs: ["open a project and see the next step"],
    async run(walk) {
      try {
        await run(walk);
      } catch (error) {
        // A broken send in one trial must not supply the next trial's ID.
        await walk.page.evaluate(() => {
          for (const key of Object.keys(sessionStorage))
            if (key === "tempo:flow:tab:v1" || key.startsWith("tempo.projects.send.")) sessionStorage.removeItem(key);
        });
        throw error;
      }
    },
  });
  async function form(walk: AreaWalk) {
    const { page, rows, user, width } = walk;
    const kitchen = "Kitchen " + width;
    const open = async () => {
      if (project) {
        await openProject(walk, kitchen);
        await page.getByRole("tab", { name: "List" }).click();
      } else await walk.flow("tasks");
    };
    await open();
    const [note] = await rows`select id from notes where user_id=${user.id} and title=${kitchen}`;
    const field = page.locator("[name=task], [name=nextTask]").last();
    // The box of the new look keeps its button, and it is off while there is nothing it may send.
    const noAdd = () => look ? expect(walk.button("Add task")).toBeDisabled() : expect(walk.button("Add task")).toHaveCount(0);
    const offered = async () => await walk.button("Add task").isVisible() && (!look || await walk.button("Add task").isEnabled());
    const onDay = (day: string) => expectDay(page, day);
    const today = await plannedDay(page);
    const day = shiftDay(today, today.endsWith("-28") ? -1 : 28 - Number(today.slice(-2)));
    const check = walk.button("Check");
    const saved = page.getByText("Saved", { exact: true }).first();
    const title = (kind: string) => [screen, width, kind].join(" ");
    async function read(words: string, planned = day) {
      const found = await rows`select id,project_id,do_on::text as day,due_at from tasks
        where user_id=${user.id} and title=${words} and deleted_at is null`;
      assert.equal(found.length, 1);
      assert.equal(found[0].project_id, project ? note.id : null);
      assert.equal(found[0].day, planned);
      assert.equal(found[0].due_at, null);
      return found[0].id;
    }
    async function locked(words: string) {
      if (look) {
        // What was sent stands under the field. The field itself is free for the next task and never holds these words twice.
        await expect(page.locator(".look-add")).toContainText(words);
        await expect(field).toHaveValue("");
      } else {
        await expect(page.locator("[name=task]")).toHaveValue(words);
        await expect(page.locator("[name=task]")).toBeDisabled();
      }
      await onDay(day);
      await expect(project || look ? page.getByRole("button", { name: /Day to work on it/ }) : page.locator("input[name=do]")).toBeDisabled();
      await expect(walk.button("Add as a new task")).toHaveCount(0);
    }
    async function uncertain(words: string) {
      await expect(page.getByText("I can't tell yet if this was saved.", { exact: !look })).toBeVisible();
      await locked(words);
      await expect(check).toBeEnabled();
      await noAdd();
      await expect(walk.button("Discard draft")).toHaveCount(0);
      await expect(walk.button("Discard")).toBeEnabled();
      await expect(page.getByText("The task may have been saved.", { exact: !look })).toBeVisible();
    }
    async function submit(words: string) {
      await field.fill(words);
      await expect(saved).toBeHidden();
      await pickDay(page, day);
      await field.press("Enter");
    }
    async function done(words: string) {
      await expect(saved).toBeVisible();
      await expect(field).toHaveValue("");
      await expect(field).toBeEnabled();
      await onDay(today);
      await expect(walk.button(words)).toBeVisible();
    }
    return { open, field, noAdd, offered, onDay, today, day, check, title, read, locked, uncertain, submit, done };
  }
  return [
    scenario("a second delivery answered 429 keeps the committed ID", async (walk) => {
      const { page, rows, user } = walk;
      const f = await form(walk);
      const words = f.title("Second delivery");
      const deliveries: string[] = [];
      const handler = async (route: Route) => {
        if (route.request().method() !== "POST" || deliveries.length) return route.continue();
        const id = route.request().postDataJSON().id;
        deliveries.push(id);
        assert.ok((await route.fetch({ ignoreHTTPSErrors: true })).ok());
        // Lose the first answer and throttle the duplicate before it reaches SQL.
        const second = await route.fetch({
          ignoreHTTPSErrors: true, headers: { ...route.request().headers(), "x-walk-throttle": id },
        });
        assert.equal(second.status(), 429);
        deliveries.push((await second.json()).id);
        return route.fulfill({ response: second });
      };
      await page.route(match, handler);
      try {
        await f.submit(words);
        const wait = page.getByText("I couldn't check yet. Try Check again in a moment.", { exact: !look });
        await expect(wait.or(page.getByText("Please wait before trying again."))).toBeVisible();
        const id = await f.read(words);
        assert.deepEqual(deliveries, [id, id]);
        const add = walk.button("Add task");
        const offered = await f.offered();
        if (offered) await add.click();
        else {
          await expect(wait).toBeVisible();
          await f.locked(words);
          await expect(walk.button("Discard")).toBeEnabled();
          await f.check.click();
        }
        await f.done(words);
        assert.equal((await rows`select id from tasks where user_id=${user.id} and title=${words}`).length, 1);
        assert.equal(await f.read(words), id);
        assert.equal(offered, false);
      } finally { await page.unroute(match, handler); }
    }),
    scenario("a lasting 400 allows discard after two checks and reload", async (walk) => {
      const { page, rows, user } = walk;
      const f = await form(walk);
      const words = f.title("Persistent error");
      const ids: string[] = [];
      const handler = (route: Route) => {
        if (route.request().method() !== "POST") return route.continue();
        ids.push(route.request().postDataJSON().id);
        return route.fulfill({ status: 400, json: { message: "Bad request" } });
      };
      await page.route(match, handler);
      try {
        await f.submit(words);
        for (const step of ["check", "check", "reload", ...(project ? [] : ["today"])]) {
          await expect(f.check).toBeEnabled();
          await f.locked(words);
          if (step === "check") await f.check.click();
          else if (step === "reload") await page.reload();
          else await walk.flow("today");
        }
        await expect(f.check).toBeEnabled();
        assert.equal(ids.length, project ? 4 : 5);
        assert.equal(new Set(ids).size, 1);
        assert.equal((await rows`select id from tasks where user_id=${user.id} and title=${words}`).length, 0);
        await f.uncertain(words);
        await walk.button("Discard").click();
        await expect(f.field).toHaveValue("");
        await expect(f.field).toBeEnabled();
        await f.onDay(f.today);
        await expect(f.check).toHaveCount(0);
        await f.open();
        await expect(f.field).toHaveValue("");
        assert.equal((await rows`select id from tasks where user_id=${user.id} and title=${words}`).length, 0);
      } finally { await page.unroute(match, handler); }
    }),
    scenario("rejects a NUL in the title before posting", async (walk) => {
      const f = await form(walk);
      const words = f.title("Invalid\0title");
      let posts = 0;
      const count = (route: Route) => {
        if (route.request().method() === "POST") posts++;
        return route.continue();
      };
      await walk.page.route(match, count);
      try {
        await f.submit(words);
        await expect(walk.page.getByText("Check the task title and day.")).toBeVisible();
        await expect(f.field).toHaveValue(words);
        await expect(f.field).toBeEnabled();
        await f.onDay(f.day);
        assert.equal(posts, 0);
        await f.field.fill("");
        await pickDay(walk.page, f.today);
      } finally { await walk.page.unroute(match, count); }
    }),
    scenario("locks the day and restores the send", async (walk) => {
      const { page } = walk;
      const f = await form(walk);
      for (const kind of ["Lost day", "Lost keep"]) {
        const words = f.title(kind);
        const gate = await dropLostReply(page);
        try {
          await f.submit(words);
          await f.uncertain(words);
          const id = await f.read(words);
          if (kind === "Lost keep") {
            if (project) {
              await page.getByRole("tab", { name: "Board" }).click();
              await page.getByRole("tab", { name: "List" }).click();
            } else await f.open();
            await f.uncertain(words);
          }
          gate.restore();
          if (kind === "Lost day") await f.check.click();
          else await page.evaluate(() => window.dispatchEvent(new Event("online")));
          await f.done(words);
          assert.equal(await f.read(words), id);
        } finally { await gate.stop(); }
      }
    }),
    scenario("keeps a second tab's rename without offering a copy", async (walk) => {
      const { page, beta, rows, user } = walk;
      const f = await form(walk);
      const words = f.title("Lost"), renamed = f.title("Other");
      const gate = await dropLostReply(page);
      const other = await page.context().newPage();
      try {
        await f.submit(words);
        await expect.poll(async () => (await rows`select id from tasks where user_id=${user.id} and title=${words}`).length).toBe(1);
        const id = await f.read(words);
        await other.goto(beta + "/tasks");
        await expect(other.locator("[name=task]")).toHaveValue("");
        await other.getByRole("button", { name: words, exact: true }).click();
        await other.locator("input[name=title]").fill(renamed);
        await other.getByRole("button", { name: "Save", exact: true }).click();
        await expect(other.getByRole("button", { name: renamed, exact: true })).toBeVisible();
        assert.equal(await f.read(renamed), id);
        await f.uncertain(words);
        gate.restore();
        await f.check.evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
        await f.done(renamed);
        assert.equal(await f.read(renamed), id);
        assert.equal((await rows`select id from tasks where user_id=${user.id} and title in (${words},${f.title("Mine")})`).length, 0);
      } finally { await gate.stop(); await other.close(); }
    }),
    scenario("reloads mid-send and races a late first insert", async (walk) => {
      const { page, rows, user } = walk;
      const f = await form(walk);
      const words = f.title("Late");
      let first: Route | undefined;
      let holdLookup = true;
      const posts: string[] = [];
      const handler = async (route: Route) => {
        if (first && holdLookup && new URL(route.request().url()).searchParams.has("id")) return route.abort("failed");
        if (route.request().method() !== "POST") return route.continue();
        posts.push(route.request().postDataJSON().id);
        if (!first) { first = route; return; }
        // Deliver the original only once the retry's empty lookup has led to another POST.
        assert.ok((await first.fetch({ ignoreHTTPSErrors: true })).ok());
        await route.continue();
      };
      await page.route(match, handler);
      try {
        await f.submit(words);
        await expect.poll(() => posts.length).toBe(1);
        await f.locked(words);
        await expect(walk.button("Add task")).toBeDisabled();
        assert.equal((await rows`select id from tasks where user_id=${user.id} and title=${words}`).length, 0);
        await page.reload();
        await f.locked(words);
        await f.uncertain(words);
        assert.equal((await rows`select id from tasks where user_id=${user.id} and title=${words}`).length, 0);
        holdLookup = false;
        await f.check.click();
        await f.done(words);
        const id = await f.read(words);
        assert.deepEqual(posts, [id, id]);
      } finally { await page.unroute(match, handler); }
    }),
    scenario("keeps the same ID when the original arrives after the retry", async (walk) => {
      const { page } = walk;
      const f = await form(walk);
      const words = f.title("After");
      let first: Route | undefined;
      const handler = async (route: Route) => {
        if (!first && route.request().method() === "POST") { first = route; return; }
        await route.continue();
      };
      await page.route(match, handler);
      try {
        await f.submit(words);
        await expect.poll(() => !!first).toBe(true);
        await f.locked(words);
        await page.reload();
        await f.done(words);
        const id = await f.read(words);
        assert.ok(first);
        assert.equal(first.request().postDataJSON().id, id);
        const late = await first.fetch({ ignoreHTTPSErrors: true });
        assert.equal(late.ok(), false);
        assert.equal(await f.read(words), id);
      } finally { await page.unroute(match, handler); }
    }),
    scenario("a rate-limited retry keeps the original ID until it arrives", async (walk) => {
      const { page, rows, user } = walk;
      const f = await form(walk);
      const words = f.title("Slow");
      let first: Route | undefined;
      const posts: string[] = [];
      const handler = async (route: Route) => {
        if (route.request().method() !== "POST") return route.continue();
        posts.push(route.request().postDataJSON().id);
        if (!first) { first = route; return; }
        if (posts.length === 2) return route.fulfill({ status: 429, json: { message: "Please wait" } });
        await route.continue();
      };
      await page.route(match, handler);
      try {
        await f.submit(words);
        await expect.poll(() => !!first).toBe(true);
        await f.locked(words);
        await page.reload();
        const wait = page.getByText("I couldn't check yet. Try Check again in a moment.", { exact: !look });
        const add = walk.button("Add task");
        await expect(wait.or(page.getByText("Please wait before trying again."))).toBeVisible();
        assert.ok(first);
        const id = first.request().postDataJSON().id;
        assert.deepEqual(posts, [id, id]);
        assert.equal((await rows`select id from tasks where user_id=${user.id} and title=${words}`).length, 0);
        const offeredAdd = await f.offered();
        assert.equal((await first.fetch({ ignoreHTTPSErrors: true })).status(), 200);
        assert.equal(await f.read(words), id);
        // Follow the offered action on the old form too, to expose a duplicate in SQL.
        if (offeredAdd) await add.click();
        else {
          await expect(wait).toBeVisible();
          await f.locked(words);
          await f.noAdd();
          await f.check.click();
        }
        await f.done(words);
        assert.equal(await f.read(words), id);
        assert.equal((await rows`select id from tasks where user_id=${user.id} and title=${words}`).length, 1);
        assert.equal(offeredAdd, false);
        assert.deepEqual(posts, [id, id]);
      } finally { await page.unroute(match, handler); }
    }),
    scenario("a throttled receipt after duplicate delivery keeps the first ID", async (walk) => {
      const { page, rows, user } = walk;
      const f = await form(walk);
      const words = f.title("Duplicate delivery");
      const posts: string[] = [];
      let throttled = false;
      const handler = async (route: Route) => {
        const request = route.request();
        if (request.method() === "POST") {
          posts.push(request.postDataJSON().id);
          if (posts.length === 1) {
            // Deliver the same browser request twice. Map the fixture's duplicate error to HTTP 409.
            const first = await route.fetch({ ignoreHTTPSErrors: true });
            assert.equal(first.status(), 200);
            const duplicate = await route.fetch({ ignoreHTTPSErrors: true });
            assert.equal(duplicate.status(), 400);
            return route.fulfill({ status: 409, json: { code: "23505", message: "Duplicate ID" } });
          }
        }
        if (!throttled && request.method() === "GET" && new URL(request.url()).searchParams.get("id") === "eq." + posts[0]) {
          throttled = true;
          return route.fulfill({ status: 429, json: { message: "Please wait" } });
        }
        await route.continue();
      };
      await page.route(match, handler);
      try {
        await f.submit(words);
        const wait = page.getByText("I couldn't check yet. Try Check again in a moment.", { exact: !look });
        await expect(wait.or(page.getByText("Please wait before trying again."))).toBeVisible();
        assert.ok(throttled);
        assert.equal(await f.read(words), posts[0]);
        const add = walk.button("Add task");
        const offeredAdd = await f.offered();
        if (offeredAdd) await add.click();
        else {
          await expect(wait).toBeVisible();
          await f.locked(words);
          await f.noAdd();
          await f.check.click();
        }
        await f.done(words);
        assert.equal(await f.read(words), posts[0]);
        assert.equal((await rows`select id from tasks where user_id=${user.id} and title=${words}`).length, 1);
        assert.equal(offeredAdd, false);
        assert.equal(posts.length, 1);
      } finally { await page.unroute(match, handler); }
    }),
    scenario("a temporary access error on Check keeps the same approved account's send", async (walk) => {
      const { page } = walk;
      const f = await form(walk);
      const words = f.title("Access check");
      const gate = await dropLostReply(page);
      try {
        await f.submit(words);
        await f.uncertain(words);
      } finally { await gate.stop(); }
      const id = await f.read(words);
      for (const [status, throttle] of [[401, false], [403, false], [403, true]] as const) {
        const account = "**/api/database/records/account_gate*";
        let limited = false;
        const limit = (route: Route) => {
          limited = true;
          return route.fulfill({ status: 429, json: { message: "Please wait" } });
        };
        if (throttle) await page.route(account, limit);
        const deny = (route: Route) => new URL(route.request().url()).searchParams.has("id")
          ? route.fulfill({ status, json: { message: "Denied" } }) : route.continue();
        await page.route(match, deny);
        try {
          const denied = page.waitForResponse(response => response.status() === status && response.url().includes("/records/tasks"));
          await f.check.click();
          await denied;
          await f.uncertain(words);
          assert.equal(limited, throttle);
        } finally {
          await page.unroute(match, deny);
          if (throttle) await page.unroute(account, limit);
        }
      }
      await f.check.click();
      await f.done(words);
      assert.equal(await f.read(words), id);
    }),
    scenario("a first rate limit keeps the words locked", async (walk) => {
      const { page } = walk;
      const f = await form(walk);
      const words = f.title("Wait");
      const deny = (route: Route) => route.request().method() === "POST"
        ? route.fulfill({ status: 429, json: { message: "Please wait" } })
        : route.continue();
      await page.route(match, deny);
      try {
        await f.submit(words);
        await expect(page.getByText("I couldn't check yet. Try Check again in a moment.")).toBeVisible();
        await f.locked(words);
        await expect(f.check).toBeEnabled();
        await expect(walk.button("Discard")).toBeEnabled();
      } finally { await page.unroute(match, deny); }
      await f.check.click();
      await f.done(words);
      await f.read(words);
    }),
    scenario("an expired send keeps the warning and chosen day with the words", async (walk) => {
      const { page, rows, user } = walk;
      const f = await form(walk);
      const words = f.title("Expired");
      const offline = (route: Route) => route.request().method() === "POST"
        ? route.abort("failed") : route.continue();
      await page.route(match, offline);
      try {
        await f.submit(words);
        await f.uncertain(words);
      } finally { await page.unroute(match, offline); }
      const ageDraft = () => page.evaluate(() => {
        const key = "tempo:flow:tab:v1";
        const draft = JSON.parse(sessionStorage.getItem(key)!);
        draft.savedAt -= 2 * 60 * 60 * 1000;
        sessionStorage.setItem(key, JSON.stringify(draft));
      });
      const warning = page.getByText(
        `We could not confirm that ${words} was saved. Look in your list before you add it again.`,
        { exact: true }
      );
      await ageDraft();
      if (project) {
        // The first reload is on a different screen. The project is opened after another draft lifetime.
        await walk.flow("projects");
        await ageDraft();
        await f.open();
      } else await page.reload();
      await expect(warning).toBeVisible();
      await f.onDay(f.day);
      await expect(f.field).toHaveValue(words);
      await expect(f.field).toBeEnabled();
      await expect(f.check).toHaveCount(0);
      await page.reload();
      await expect(f.field).toHaveValue(words);
      await expect(warning).toBeVisible();
      await f.onDay(f.day);
      if (project) {
        await page.getByRole("tab", { name: "Board" }).click();
        await page.getByRole("tab", { name: "List" }).click();
      } else await walk.flow("today");
      await expect(warning).toBeVisible();
      await expect(f.field).toHaveValue(words);
      await f.onDay(f.day);
      assert.equal((await rows`select id from tasks where user_id=${user.id} and title=${words}`).length, 0);
      if (!project) {
        await f.field.fill(words + " edited");
        await expect(warning).toHaveCount(0);
        await f.open();
        await expect(f.field).toHaveValue(words + " edited");
        await expect(page.getByText(/We could not confirm that/)).toHaveCount(0);
      }
      await walk.button("Discard draft").click();
      await expect(f.field).toHaveValue("");
      await expect(warning).toHaveCount(0);
      await page.route(match, offline);
      try {
        await f.submit(words);
        await f.uncertain(words);
        await ageDraft();
        await page.reload();
        await expect(warning).toBeVisible();
        await f.field.press("Enter");
        await f.uncertain(words);
        await expect(warning).toBeVisible();
      } finally { await page.unroute(match, offline); }
      await f.check.click();
      await f.done(words);
      await expect(warning).toHaveCount(0);
      await f.read(words);
    }),
    scenario("keeps the original send after a 422", async (walk) => {
      const { page } = walk;
      const f = await form(walk);
      const words = f.title("Refused");
      const deny = (route: Route) => route.request().method() === "POST"
        ? route.fulfill({ status: 422, json: { code: "23514", message: "Invalid task" } })
        : route.continue();
      await page.route(match, deny);
      try {
        await f.submit(words);
        await f.uncertain(words);
      } finally { await page.unroute(match, deny); }
      await f.check.click();
      await f.done(words);
      await f.read(words);
    }),
    scenario("recognizes a removed row", async (walk) => {
      const { page, rows, user } = walk;
      const f = await form(walk);
      const words = f.title("Removed");
      const gate = await dropLostReply(page);
      try {
        await f.submit(words);
        await f.uncertain(words);
        const id = await f.read(words);
        await rows`update tasks set deleted_at=${Date.now()} where id=${id} and user_id=${user.id}`;
        gate.restore();
        await f.check.click();
        await expect(f.field).toHaveValue("");
        await expect(page.getByText("Saved", { exact: true })).toBeVisible();
        const removed = await rows`select id,deleted_at from tasks where user_id=${user.id} and title=${words}`;
        assert.equal(removed.length, 1);
        assert.equal(removed[0].id, id);
        assert.ok(removed[0].deleted_at);
      } finally { await gate.stop(); }
    }),
    scenario("discards at sign-out and starts fresh", async (walk) => {
      const { page } = walk;
      const f = await form(walk);
      const words = f.title("Discard"), next = f.title("Unrelated");
      const gate = await dropLostReply(page);
      try {
        await f.submit(words);
        await expect.poll(async () => (await walk.rows`select id from tasks where user_id=${walk.user.id} and title=${words}`).length).toBe(1);
        const id = await f.read(words);
        await expect(page.getByText(/Please retry|I can.t tell yet if this was saved/).first()).toBeVisible();
        gate.restore();
        let prompt = "";
        page.once("dialog", async (dialog) => { prompt = dialog.message(); await dialog.accept(); });
        await (await signOutButton(page)).click();
        await page.locator(".tf").waitFor({ state: "hidden" });
        assert.equal(prompt, "Leave and discard your unsaved changes?");
        await page.waitForURL(/\/sign-in/);
        const retained = await page.evaluate(() => Object.keys(sessionStorage).some(k =>
          k.startsWith("tempo.projects.send.") || k === "tempo:flow:tab:v1"));
        await walk.signBackIn(true);
        assert.equal(await page.locator("input, textarea").evaluateAll((fields, value) => fields.some(field => (field as HTMLInputElement).value === value), words), false);
        await (await signOutButton(page)).click();
        await page.waitForURL(/\/sign-in/);
        await walk.signBackIn();
        assert.equal(retained, false);
        await f.open();
        await expect(f.field).toHaveValue("");
        await f.onDay(f.today);
        await f.field.fill(next);
        await f.field.press("Enter");
        await f.done(next);
        assert.notEqual(await f.read(next, f.today), id);
        assert.equal(await f.read(words), id);
      } finally { await gate.stop(); }
    }),
  ];
}

export const steps: AreaStep[] = [
  {
    name: "open a project and see the next step",
    async run(walk) {
      const { rows, user, page, width } = walk;
      const now = Date.now();
      const project = crypto.randomUUID();
      await rows`insert into notes(id,user_id,title,body,page_type,created_at,updated_at)
        values(${project},${user.id},${"Kitchen " + width},'Paint.','project',${now},${now})`;
      await rows`insert into tasks(user_id,title,status,priority,project_id,project_name,created_at,updated_at)
        values
          (${user.id},${"Measure the wall " + width},'todo','medium',${project},${"Kitchen " + width},${now},${now}),
          (${user.id},${"Buy tape " + width},'todo','medium',${project},${"Kitchen " + width},${now + 1},${now + 1}),
          (${user.id},${"Cover the floor " + width},'todo','medium',${project},${"Kitchen " + width},${now + 2},${now + 2})`;
      await walk.flow("projects");
      await expect(page.getByRole("button", { name: "+ New", exact: true })).toBeVisible();
      await expect(page.getByText("Kitchen " + width)).toBeVisible();
      await shot(walk, "projects", width);
      await openProject(walk, "Kitchen " + width);
      await expect(page.getByText("Next small step")).toBeVisible();
      await expect(page.getByRole("button", { name: "Measure the wall " + width, exact: true })).toBeVisible();
      await shot(walk, "next", width);
    },
  },
  {
    name: "start the next step",
    needs: ["open a project and see the next step"],
    async run(walk) {
      const { page, rows, user, width } = walk;
      await openProject(walk, "Kitchen " + width);
      await page.getByRole("button", { name: "Start", exact: true }).click();
      await expect(page.getByRole("button", { name: /Pause|Start focus|Open current timer|Start this step/ })).toBeVisible({
        timeout: 15000,
      });
      const [saved] = await rows`select status from tasks where user_id = ${user.id} and title = ${"Measure the wall " + width}`;
      assert.equal(saved.status, "in_progress");
    },
  },
  {
    name: "a cancelled drag does not move on a later tap",
    needs: ["start the next step"],
    async run(walk) {
      const { page, rows, user, width } = walk;
      await openProject(walk, "Kitchen " + width);
      await page.getByRole("tab", { name: "Board" }).click();
      const card = page.locator(".projects-card").filter({ hasText: "Buy tape " + width });
      const doing = page.getByRole("heading", { name: "Doing now" });
      const title = page.getByRole("heading", { name: "Kitchen " + width });
      await card.scrollIntoViewIfNeeded();
      const from = await card.boundingBox();
      const away = await title.boundingBox();
      assert.ok(from && away);
      await page.mouse.move(from.x + 8, from.y + 8);
      await page.mouse.down();
      await page.mouse.move(away.x + 8, away.y + 8, { steps: 10 });
      await page.mouse.up();
      await doing.click();
      const [row] = await rows`select status from tasks where user_id = ${user.id} and title = ${"Buy tape " + width}`;
      assert.equal(row.status, "todo");
    },
  },
  {
    name: "board drag and keyboard",
    needs: ["start the next step", "a cancelled drag does not move on a later tap"],
    async run(walk) {
      const { page, rows, user, width } = walk;
      await openProject(walk, "Kitchen " + width);
      await page.getByRole("tab", { name: "Board" }).click();
      await expect(page.getByRole("heading", { name: "To do" })).toBeVisible();
      await shot(walk, "board", width);
      await openProject(walk, "Kitchen " + width);
      await page.getByRole("tab", { name: "Board" }).click();
      const tape = page.locator(".projects-card").filter({ hasText: "Buy tape " + width });
      const doing = page.locator("section[aria-label='Doing now']");
      await tape.scrollIntoViewIfNeeded();
      await doing.scrollIntoViewIfNeeded();
      await tape.locator("bdi").dragTo(doing);
      await expect(doing.getByText("Buy tape " + width)).toBeVisible();
      const floor = page.locator(".projects-card").filter({ hasText: "Cover the floor " + width });
      await floor.press("ArrowRight");
      await expect(doing.getByText("Cover the floor " + width)).toBeVisible();
      const [dragged] = await rows`select status, waiting_for from tasks where user_id = ${user.id} and title = ${"Buy tape " + width}`;
      const [keyed] = await rows`select status from tasks where user_id = ${user.id} and title = ${"Cover the floor " + width}`;
      assert.equal(dragged.status, "in_progress");
      assert.equal(keyed.status, "in_progress");
    },
  },
  {
    name: "reload shows Doing now on Today and Tasks",
    needs: ["board drag and keyboard"],
    async run(walk) {
      const { page, width } = walk;
      await page.reload();
      await walk.flow("today");
      // Today's task control is a named checkbox. All three new rows must be reachable.
      for (const title of ["Buy tape ", "Cover the floor ", "Measure the wall "]) {
        // The new look has the next one on its card, with Done as a button, and the later ones behind "… more".
        if (look && !await page.getByLabel("Done: " + title + width, { exact: true }).isVisible()) await page.getByRole("button", { name: /^\d+ more$/ }).click();
        await expect(look ? page.getByLabel("Done: " + title + width, { exact: true }) : circle(page, title + width)).toBeVisible();
      }
      const { rows, user } = walk;
      const [tape] = await rows`select status from tasks where user_id = ${user.id} and title = ${"Buy tape " + width}`;
      const [floor] = await rows`select status from tasks where user_id = ${user.id} and title = ${"Cover the floor " + width}`;
      assert.equal(tape.status, "in_progress");
      assert.equal(floor.status, "in_progress");
      await walk.flow("tasks");
      await expect(page.getByRole("button", { name: "Buy tape " + width, exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Buy tape " + width, exact: true }).click();
      if (look) await page.getByText("Project, energy and more", { exact: true }).click();
      await expect(page.getByText(/In progress|Doing now/).first()).toBeVisible();
      const [again] = await rows`select status from tasks where user_id = ${user.id} and title = ${"Buy tape " + width}`;
      assert.equal(again.status, "in_progress");
    },
  },
  {
    name: "four views",
    needs: ["open a project and see the next step"],
    async run(walk) {
      const { page, width } = walk;
      await openProject(walk, "Kitchen " + width);
      for (const name of ["Next step", "List", "Board", "Dates"] as const) {
        await page.getByRole("tab", { name }).click();
        await expect(page.getByText("Next small step")).toBeVisible();
        await expect(page.getByRole("tab", { name, selected: true })).toBeVisible();
        if (name === "List") await expect(page.getByRole("button", { name: "Buy tape " + width, exact: true })).toBeVisible();
        if (name === "Dates") {
          await expect(page.getByText("Must be done by").first()).toBeVisible();
          await expect(page.getByRole("button", { name: /Must be done by/ }).first()).toBeVisible();
        }
        await shot(walk, name.toLowerCase().replace(" ", "-"), width);
      }
    },
  },
  {
    name: "rest and wake",
    needs: ["open a project and see the next step"],
    async run(walk) {
      const { page, rows, user, width } = walk;
      await openProject(walk, "Kitchen " + width);
      await page.getByRole("button", { name: "Put to rest", exact: true }).click();
      await expect(page.getByText("This project is resting")).toBeVisible();
      const [held] = await rows`select resting_at, title from notes where user_id = ${user.id} and title = ${"Kitchen " + width}`;
      assert.ok(held.resting_at);
      await walk.flow("projects");
      await expect(page.getByRole("heading", { name: "Resting" })).toBeVisible();
      await openProject(walk, "Kitchen " + width);
      await page.getByRole("button", { name: "Wake", exact: true }).click();
      await expect(page.getByRole("button", { name: "Put to rest", exact: true })).toBeVisible();
      const [awake] = await rows`select resting_at, title from notes where user_id = ${user.id} and title = ${"Kitchen " + width}`;
      assert.equal(awake.resting_at, null);
      assert.equal(awake.title, "Kitchen " + width);
    },
  },
  {
    name: "two tabs",
    needs: ["board drag and keyboard"],
    async run(walk) {
      const { page, width, beta } = walk;
      await openProject(walk, "Kitchen " + width);
      await page.getByRole("tab", { name: "Board" }).click();
      const other = await page.context().newPage();
      await other.goto(beta + "/projects");
      await other.getByRole("button", { name: "Kitchen " + width }).first().click();
      await other.getByRole("tab", { name: "Board" }).click();
      await other.locator(".tf .content > fieldset[aria-busy='false']").waitFor();
      const tape = other.locator(".projects-card").filter({ hasText: "Buy tape " + width });
      await expect(tape).toBeVisible();
      await tape.getByRole("button", { name: "Move" }).click();
      await other.getByRole("menuitem", { name: "Done", exact: true }).click();
      await other.locator(".tf .content > fieldset[aria-busy='false']").waitFor();
      await expect(other.locator("section[aria-label='Done']").getByText("Buy tape " + width)).toBeVisible();
      await page.locator(".tf .content > fieldset[aria-busy='false']").waitFor();
      await page.locator(".projects-card").filter({ hasText: "Buy tape " + width }).getByRole("button", { name: "Move" }).click();
      await page.getByRole("menuitem", { name: "To do", exact: true }).click();
      await expect(page.getByText(/another tab|back where it was/i).first()).toBeVisible();
      await other.close();
    },
  },
  {
    name: "account b reads nothing",
    needs: ["open a project and see the next step"],
    async run(walk) {
      const { rows, other, user, width } = walk;
      const seen = await rows`select title from notes where user_id = ${user.id} and title = ${"Kitchen " + width}`;
      assert.equal(seen.length, 1);
      const [before] = await rows`select onboarded_at from profiles where user_id = ${other.id}`;
      await rows.begin(async (tx) => {
        const stamp = Date.now();
        await tx`insert into profiles(user_id, name, onboarded_at, created_at, updated_at) values (${other.id}, 'Walk', ${stamp}, ${stamp}, ${stamp})
          on conflict (user_id) do update set name = coalesce(profiles.name, 'Walk'), onboarded_at = coalesce(profiles.onboarded_at, ${stamp})`;
        const [ready] = await tx`select onboarded_at from profiles where user_id = ${other.id}`;
        assert.ok(ready?.onboarded_at);
        await tx`set local role authenticated`;
        await tx`select set_config('request.jwt.claim.sub', ${other.id}, true), set_config('request.jwt.claim.role', 'authenticated', true)`;
        const hidden = await tx`select title from notes where title = ${"Kitchen " + width}`;
        assert.equal(hidden.length, 0);
        const tasks = await tx`select title from tasks where title in (${"Measure the wall " + width}, ${"Buy tape " + width}, ${"Cover the floor " + width})`;
        assert.equal(tasks.length, 0);
      });
      if (!before) await rows`delete from profiles where user_id = ${other.id}`;
      else if (before.onboarded_at == null)
        await rows`update profiles set onboarded_at = null where user_id = ${other.id}`;
    },
  },
  {
    name: "quick add writes one task with its day",
    needs: ["open a project and see the next step"],
    async run(walk) {
      const { page, rows, user, width } = walk;
      await openProject(walk, "Kitchen " + width);
      await page.getByRole("tab", { name: "List" }).click();
      await page.locator("[name=task]").fill("Retry " + width);
      await page.getByRole("button", { name: "Add task", exact: true }).click();
      await expect(page.getByRole("button", { name: "Retry " + width, exact: true })).toBeVisible();
      const saved = await rows`select id, do_on::text as do_on, due_at from tasks where user_id = ${user.id} and title = ${"Retry " + width} and deleted_at is null`;
      assert.equal(saved.length, 1);
      assert.ok(saved[0].do_on);
      assert.equal(saved[0].due_at, null);
    },
  },
  {
    name: "Dates aligns controls with and without a deadline",
    needs: ["quick add writes one task with its day"],
    async run(walk) {
      const { page, width, user, rows } = walk;
      const title = "Retry " + width;
      await rows`update tasks set due_at=${Date.now()} where user_id=${user.id} and title=${title}`;
      try {
        await openProject(walk, "Kitchen " + width);
        await page.getByRole("tab", { name: "Dates" }).click();
        const dated = page.locator(".projects-dates").filter({ hasText: title });
        const plain = page.locator(".projects-dates").filter({ hasText: "Buy tape " + width });
        await expect(dated.getByRole("button", { name: "Clear date" })).toBeVisible();
        await expect(plain.getByRole("button", { name: "Clear date" })).toHaveCount(0);
        for (const name of [/Tomorrow/, /Must be done by/]) {
          const a = await dated.getByRole("button", { name }).boundingBox();
          const b = await plain.getByRole("button", { name }).boundingBox();
          assert.ok(a && b);
          assert.equal(a.x, b.x);
        }
      } finally {
        await rows`update tasks set due_at=null where user_id=${user.id} and title=${title}`;
      }
    },
  },
  ...quickSteps(false),
  ...quickSteps(true),
  {
    name: "a finger can drag a card and a swipe still scrolls",
    needs: ["open a project and see the next step"],
    async run(walk) {
      const { page, rows, user, width } = walk;
      const now = Date.now();
      const projectId = crypto.randomUUID();
      const project = "Touch " + width;
      await rows`insert into notes(id,user_id,title,body,page_type,created_at,updated_at)
        values(${projectId},${user.id},${project},'','project',${now},${now})`;
      await rows`insert into tasks(user_id,title,status,priority,project_id,project_name,created_at,updated_at)
        values
          (${user.id},${"Tape " + width},'todo','medium',${projectId},${project},${now},${now}),
          (${user.id},${"Roll " + width},'todo','medium',${projectId},${project},${now + 1},${now + 1}),
          (${user.id},${"Long board " + width},'todo','medium',${projectId},${project},${now + 2},${now + 2})`;
      await openProject(walk, project);
      await page.getByRole("tab", { name: "Board" }).click();
      const roll = page.locator(".projects-card").filter({ hasText: "Roll " + width });
      const doing = page.getByRole("heading", { name: "Doing now" });
      const handle = roll.getByRole("button", { name: "Drag Roll " + width });
      await showBoth(page, handle, doing);
      const from = await handle.boundingBox();
      const to = await doing.boundingBox();
      assert.ok(from && to);
      await touchDrag(page, { x: from.x + from.width / 2, y: from.y + from.height / 2 }, { x: to.x + 12, y: to.y + 12 });
      await page.locator(".tf .content > fieldset[aria-busy=false]").waitFor();
      const [moved] = await rows`select status from tasks where user_id = ${user.id} and title = ${"Roll " + width}`;
      assert.equal(moved.status, "in_progress");

      const tape = page.locator("section[aria-label='To do'] .projects-card").filter({ hasText: "Tape " + width });
      await expect(tape).toHaveCount(1);
      await showBoth(page, tape.locator("bdi"), doing);
      const titleBox = await tape.locator("bdi").boundingBox();
      const doingBox = await doing.boundingBox();
      assert.ok(titleBox && doingBox);
      await touchDrag(
        page,
        { x: titleBox.x + 8, y: titleBox.y + 8 },
        { x: doingBox.x + 12, y: doingBox.y + 12 },
        800
      );
      await page.locator(".tf .content > fieldset[aria-busy=false]").waitFor();
      const [held] = await rows`select status from tasks where user_id = ${user.id} and title = ${"Tape " + width}`;
      assert.equal(held.status, "in_progress");

      for (let i = 0; i < 10; i++) {
        await rows`insert into tasks(user_id,title,status,priority,project_id,project_name,created_at,updated_at)
          values (${user.id},${"Pad " + width + " " + i},'todo','medium',${projectId},${project},${now + 3 + i},${now + 3 + i})`;
      }
      await page.reload();
      await page.locator(".tf .content > fieldset[aria-busy=false]").waitFor();
      await page.getByRole("tab", { name: "Board" }).click();

      const card = page.locator(".projects-card").filter({ hasText: "Long board " + width });
      await page.evaluate(() => {
        window.scrollTo(0, 0);
        const content = document.querySelector(".tf .content");
        if (content instanceof HTMLElement) content.scrollTop = 0;
      });
      await card.scrollIntoViewIfNeeded();
      const readScroll = () =>
        page.evaluate(() => {
          const content = document.querySelector(".tf .content");
          return Math.max(
            window.scrollY,
            document.documentElement.scrollTop,
            content instanceof HTMLElement ? content.scrollTop : 0
          );
        });
      const before = await readScroll();
      const box = await card.boundingBox();
      assert.ok(box);
      const start = { x: box.x + 16, y: box.y + box.height - 12 };
      await touchDrag(page, start, { x: start.x, y: start.y - 180 });
      const after = await readScroll();
      const [still] = await rows`select status, updated_at from tasks where user_id = ${user.id} and title = ${"Long board " + width}`;
      assert.equal(still.status, "todo");
      assert.ok(after !== before);
    },
  },
  {
    name: "empty board add a task focuses quick add",
    async run(walk) {
      const { page, rows, user, width } = walk;
      const now = Date.now();
      const project = crypto.randomUUID();
      await rows`insert into notes(id,user_id,title,body,page_type,created_at,updated_at)
        values(${project},${user.id},${"Empty " + width},'','project',${now},${now})`;
      await walk.flow("projects");
      await page.getByRole("button", { name: "Empty " + width }).first().click();
      await page.getByRole("tab", { name: "Board" }).click();
      await page.getByRole("button", { name: "Add a task", exact: true }).click();
      await expect(page.locator("[name=task]")).toBeFocused();
    },
  },
  {
    name: "keys in a waiting field do not move the card",
    needs: ["board drag and keyboard"],
    async run(walk) {
      const { page, rows, user, width } = walk;
      await openProject(walk, "Kitchen " + width);
      await page.getByRole("tab", { name: "Board" }).click();
      const card = page.locator(".projects-card").filter({ hasText: "Cover the floor " + width });
      await card.getByRole("button", { name: "Move" }).click();
      await page.getByRole("menuitem", { name: "Waiting for", exact: true }).click();
      const field = page.locator(".projects-card").filter({ hasText: "Cover the floor " + width }).locator("input").first();
      await field.fill("Alice");
      await field.press("Tab");
      await page.locator(".tf .content > fieldset[aria-busy=false]").waitFor();
      await field.click();
      await field.press("ArrowRight");
      const [row] = await rows`select status, waiting_for, completed_at from tasks where user_id = ${user.id} and title = ${"Cover the floor " + width}`;
      assert.equal(row.status, "in_progress");
      assert.equal(row.waiting_for, "Alice");
      assert.equal(row.completed_at, null);
    },
  },
  {
    name: "waiting for does not save when it did not change",
    needs: ["keys in a waiting field do not move the card"],
    async run(walk) {
      const { page, rows, user, width } = walk;
      await openProject(walk, "Kitchen " + width);
      await page.getByRole("tab", { name: "Board" }).click();
      const field = page.locator(".projects-card").filter({ hasText: "Cover the floor " + width }).locator("input").first();
      const [before] = await rows`select updated_at, waiting_for from tasks where user_id = ${user.id} and title = ${"Cover the floor " + width}`;
      await field.click();
      await field.press("Tab");
      await page.locator(".tf .content > fieldset[aria-busy=false]").waitFor();
      const [after] = await rows`select updated_at, waiting_for from tasks where user_id = ${user.id} and title = ${"Cover the floor " + width}`;
      assert.equal(after.waiting_for, before.waiting_for);
      assert.equal(String(after.updated_at), String(before.updated_at));
    },
  },
  {
    name: "a tick in the same tab still lets the next move save",
    needs: ["open a project and see the next step"],
    async run(walk) {
      const { page, rows, user, width } = walk;
      await openProject(walk, "Kitchen " + width);
      await page.getByRole("tab", { name: "List" }).click();
      await page.getByRole("checkbox", { name: "Measure the wall " + width }).click();
      await page.locator(".tf .content > fieldset[aria-busy=false]").waitFor();
      await page.getByRole("tab", { name: "Board" }).click();
      await page.locator(".projects-card").filter({ hasText: "Measure the wall " + width }).getByRole("button", { name: "Move" }).click();
      await page.getByRole("menuitem", { name: "To do", exact: true }).click();
      await expect(page.locator("section[aria-label='To do']").getByText("Measure the wall " + width)).toBeVisible();
      await page.locator(".tf .content > fieldset[aria-busy=false]").waitFor();
      await expect(page.getByText(/another tab/i)).toHaveCount(0);
      const [row] = await rows`select status from tasks where user_id = ${user.id} and title = ${"Measure the wall " + width}`;
      assert.equal(row.status, "todo");
    },
  },
  {
    name: "Projects and Today agree on Tomorrow in both directions",
    needs: ["open a project and see the next step"],
    async run(walk) {
      const { page, width, rows, user } = walk;
      const project = "Kitchen " + width, title = "Choose paint " + width;
      await openProject(walk, project);
      await page.getByRole("tab", { name: "List" }).click();
      const today = await plannedDay(page);
      const tomorrow = shiftDay(today, 1);
      await page.locator("[name=task]").fill(title);
      await walk.button("Add task").click();
      await expect(walk.button(title)).toBeVisible();
      const read = async () => (await rows`select id,do_on::text as day,due_at from tasks
        where user_id=${user.id} and title=${title} and deleted_at is null`)[0];
      const task = await read();
      assert.equal(task.day, today);
      const dates = page.getByRole("tab", { name: "Dates" });
      await dates.click();
      const dated = page.locator(".projects-dates").filter({ hasText: title });
      await dated.getByRole("button", { name: "Tomorrow" }).click();
      await expect(dated.locator("small")).toHaveText("for tomorrow");
      assert.deepEqual(await read(), { ...task, day: tomorrow, due_at: null });
      await walk.flow("today");
      const line = page.locator('[data-task="' + task.id + '"]');
      await expect(page.locator(look ? ".look-hero" : ".today-three")).toBeVisible();
      await expect(line).toHaveCount(0);

      const saturday = shiftDay(today, -1 - new Date(today).getUTCDay());
      const due = Date.parse(saturday) - 86400000;
      await rows`update tasks set do_on=${saturday},due_at=${due},updated_at=updated_at+1 where id=${task.id}`;
      await walk.flow("today");
      await walk.button("Left over from before").click();
      if (look) {
        await more(page, title, "Tomorrow");
        await expect.poll(async () => (await read()).day).toBe(tomorrow);
      } else {
        await line.getByRole("button", { name: "Tomorrow" }).click();
        await expect(line).toHaveCount(0);
      }
      await openProject(walk, project);
      await dates.click();
      await expect(dated.locator("small")).toHaveText(/^for tomorrow · by /);
      const moved = await read();
      assert.equal(moved.id, task.id);
      assert.equal(moved.day, tomorrow);
      assert.equal(Number(moved.due_at), due);
    },
  },
];
