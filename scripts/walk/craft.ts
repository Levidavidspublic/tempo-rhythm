import { expect, type Page } from "@playwright/test";
import { screenName } from "../../apps/web/components/flow/routes";
import type { AreaStep } from "../tempo-walk";

const targets = [
  "tasks",
  "notes",
  "calendar",
  "today",
  "coach",
  "chat",
  "jobs",
  "rooms",
  "needsYou",
  "agentMap",
] as const;

// Let the local server commit. Deliver the reply only after the person has
// moved and at least three seconds have elapsed, even on an idle machine.
async function holdReply(tab: Page, saving: boolean) {
  let writes = 0;
  let release!: () => void;
  let delivered = false;
  let status = 0;
  let saved: boolean | undefined;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const url = saving ? "**/api/database/rpc/flow_add_plan*" : "**/api/chat";
  await tab.route(url, async (route) => {
    const req = route.request();
    if (req.method() !== "POST" || (!saving && (new URL(req.url()).origin !== new URL(tab.url()).origin || req.postDataJSON().op !== "ask")))
      return route.fallback();
    writes++;
    const hold = Promise.all([gate, Bun.sleep(3100)]);
    if (saving) {
      const response = await route.fetch({ headers: { ...req.headers(), "accept-encoding": "identity" } });
      status = response.status();
      await hold;
      await route.fulfill({ response });
    } else {
      // Playwright's request client under Bun can stall after the headers of a chunked reply.
      const response = await fetch(req.url(), {
        method: "POST", headers: { ...(await req.allHeaders()), "accept-encoding": "identity" },
        body: req.postData(), redirect: "error", signal: AbortSignal.timeout(15000),
      }).catch(() => null);
      if (!response) return route.abort("failed");
      status = response.status;
      const contentType = response.headers.get("content-type") ?? "application/json";
      const text = await response.text().catch(() => null);
      if (text === null) return route.abort("failed");
      // Streaming Coach sends progress first. Only the final result proves a save.
      try {
        const body = contentType.includes("application/x-ndjson")
          ? JSON.parse(text.trimEnd().split("\n").at(-1)!).result
          : JSON.parse(text);
        if (typeof body?.saved === "boolean") saved = body.saved;
      } catch {
        return route.abort("failed");
      }
      await hold;
      await route.fulfill({ status, contentType, body: text });
    }
    delivered = true;
  });
  return { writes: () => writes, release, delivered: () => delivered, result: () => ({ status, saved }) };
}

/** 101 and 1201 can be tapped on the screen that covers private work, also in dark and with large text. */
async function helpOnClosedScreen(tab: Page, name: string) {
  const folder = process.env.TEMPO_CRAFT_PICTURES;
  for (const colorScheme of ["light", "dark"] as const) {
    await tab.emulateMedia({ colorScheme });
    for (const size of [100, 200]) {
      await tab.evaluate((percent) => { document.documentElement.style.fontSize = percent + "%"; }, size);
      // The access header and the closed workspace each show both numbers.
      for (const section of ["[data-help-now]", ".access-sheet"]) {
        for (const number of ["101", "1201"]) {
          await tab.locator(`${section} a[href="tel:${number}"]:visible`).click({ trial: true });
        }
      }
      if (folder) await tab.screenshot({ path: `${folder}/${name}-${colorScheme}-${size}.png`, fullPage: true });
    }
  }
  await tab.emulateMedia({ colorScheme: null });
  await tab.evaluate(() => { document.documentElement.style.fontSize = ""; });
}

export const steps: AreaStep[] = [
  {
    name: "device reading choices survive sign out",
    async run({ signedInTab, beta, width }) {
      for (const scheme of ["light", "dark"] as const) {
        const tab = await signedInTab();
        try {
          await tab.emulateMedia({ colorScheme: scheme, reducedMotion: "no-preference" });
          const switches = ["Larger text", "Reading mode", "Reduce motion"].map((name) =>
            tab.getByRole("checkbox", { name, exact: true }));
          const picture = async (label: string) => {
            const folder = process.env.TEMPO_READING_PICTURES;
            if (folder) await tab.screenshot({
              path: `${folder}/${width}-${scheme}-${label}.png`,
              fullPage: true, mask: [tab.locator("input[type=email], #otp-code")],
            });
          };
          const workspace = tab.locator(".tf");
          const checkWorkspace = async (on: boolean) => {
            await expect(workspace).toHaveAttribute("data-zen-theme", scheme);
            for (const attr of ["large", "reading", "still"])
              await expect(workspace).toHaveAttribute("data-" + attr, String(on));
          };
          const checkForm = async (on: boolean) => {
            const email = tab.locator("input[type=email]");
            await expect(email).toBeEditable();
            await expect(email).toHaveValue("");
            await expect(tab.locator("html")).toHaveAttribute("data-theme", scheme);
            // The access sheet floors input text at 19px. Verify the device token as well.
            await expect(email).toHaveCSS("--tp-text-md", on ? "20px" : "17px");
            await expect(email).toHaveCSS("font-size", on ? "20px" : "19px");
            await expect(tab.locator(".tp-auth")).toHaveCSS("word-spacing", on ? /[1-9]/ : "0px");
            if (on) await expect(email).toHaveCSS("transition-duration", "0s");
            expect(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
          };
          const settings = async () => {
            await tab.goto(beta + "/settings/preferences");
            await switches[0].waitFor();
          };
          const choose = async (name: string) => {
            await tab.getByRole("combobox", { name: "Theme" }).click();
            await tab.getByRole("option", { name, exact: true }).click();
            const theme = tab.getByRole("combobox", { name: "Theme" });
            await expect(tab.locator("[data-setting]").filter({ has: theme }).locator("output")).toHaveText("Saved");
            await expect(theme).toContainText(name);
            await expect(tab.locator(".content > fieldset")).toHaveAttribute("aria-busy", "false");
          };
          await settings();
          const original = await tab.getByRole("combobox", { name: "Theme" }).innerText();
          await choose(scheme === "light" ? "Light" : "Dark");
          // The explicit choice must beat the browser's opposite colour scheme.
          await tab.emulateMedia({ colorScheme: scheme === "light" ? "dark" : "light" });
          for (const on of [true, false]) {
            for (const box of switches) {
              if ((await box.isChecked()) !== on) await box.click();
              await expect(box).toBeChecked({ checked: on });
              await expect(tab.locator(".content > fieldset")).toHaveAttribute("aria-busy", "false");
            }
            await checkWorkspace(on);
            await tab.locator(".topbar .exit").click();
            await checkForm(on);
            await picture(on ? "sign-in" : "ordinary");
            await tab.getByRole("link", { name: "Create one" }).click();
            await tab.getByRole("heading", { name: "Create your account" }).waitFor();
            await checkForm(on);
            await picture(on ? "sign-up" : "ordinary-sign-up");
            await signedInTab(tab);
            await checkWorkspace(on);
            await settings();
            await tab.reload();
            await checkWorkspace(on);
            for (const box of switches) await expect(box).toBeChecked({ checked: on });
          }
          await choose(original.trim());
        } finally {
          await tab.context().close();
        }
      }
    },
  },
  ...(["insforge", "account_gate", "expired"] as const).map((fault): AreaStep => ({
    name: "Coach draft survives proxy refusal during " + fault,
    async run({ newPage, expectFailure, page, width, beta, signedInTab, failInsforge, user }) {
      const expired = fault === "expired";
      const context = (expired ? await signedInTab() : page).context();
      const tab = await newPage(context);
      const words = "Keep this thought " + fault + width;
      const text = tab.getByRole("textbox", { name: "Message", exact: true });
      try {
        await tab.goto(beta + "/coach");
        await text.fill(words);
        await tab.waitForLoadState("networkidle");
        if (expired) {
          await tab.context().clearCookies({ name: "insforge_access_token" });
          const names = (await tab.context().cookies()).map((cookie) => cookie.name);
          expect(names).not.toContain("insforge_access_token");
          expect(names).toContain("insforge_refresh_token");
        } else failInsforge(fault);
        expectFailure(tab, "POST", "/api/auth/insforge/refresh", 403);
        const response = tab.waitForResponse("**/api/auth/insforge/refresh");
        await tab.evaluate(() => window.dispatchEvent(new Event("focus")));
        expect((await response).status()).toBe(403);
        if (expired) {
          await expect(tab.locator(".tp-auth").getByRole("alert")).toContainText("Your session ended");
          await expect(tab.locator(".tf")).toHaveCount(0);
          await helpOnClosedScreen(tab, "ended-" + width);
        } else {
          await expect(tab.getByText("Connecting again...", { exact: true })).toBeVisible();
          await expect(text).toHaveValue(words);
          await expect(text).toBeFocused();
          expectFailure(tab, "GET", "/coach", 503);
          const cold = await tab.reload();
          expect(cold?.status()).toBe(503);
          await expect(tab).toHaveURL(beta + "/coach");
          await expect(tab.getByText("Connecting again...", { exact: true })).toBeVisible();
          await expect(text).toHaveCount(0);
        }
        const stored = await tab.evaluate(() => sessionStorage.getItem("tempo:flow:tab:v1"));
        failInsforge(null);
        if (expired) {
          await signedInTab(tab);
          await tab.goto(beta + "/coach");
        }
        await expect(text).toHaveValue(words, { timeout: 20000 });
        expect(JSON.parse(stored ?? "null")?.owner).toBe(user.id);
        expect(stored).toContain(words);
      } finally {
        failInsforge(null);
        if (expired) await tab.context().close();
        else await tab.close();
      }
    },
  })),
  ...["offline", "503"].map((fault): AreaStep => ({
    name: "Coach draft survives an access check while " + fault,
    async run({ newPage, expectFailure, failRoute, page, width, beta, user }) {
      const tab = await newPage(page.context());
      const refresh = "**/api/auth/insforge/refresh";
      const words = "Keep this thought " + fault + width;
      const text = tab.getByRole("textbox", { name: "Message", exact: true });
      try {
        await tab.goto(beta + "/coach");
        await text.fill(words);
        if (fault === "offline") {
          await tab.context().setOffline(true);
          expectFailure(tab, "POST", "/api/auth/insforge/refresh", "net::ERR_INTERNET_DISCONNECTED");
        }
        else await tab.route(refresh, (route) => failRoute(route, { status: 503 }));
        await tab.evaluate(() => window.dispatchEvent(new Event("focus")));
        const connecting = tab.getByText("Connecting again...", { exact: true });
        await expect(connecting).toBeVisible();
        await expect(text).toHaveValue(words);
        await expect(text).toBeFocused();
        const retry = tab.getByRole("button", { name: "Retry" });
        if (fault === "503") {
          // Finish the intercepted retry before restoring the real session route.
          const [response] = await Promise.all([tab.waitForResponse(refresh), retry.click()]);
          expect(response.status()).toBe(503);
        } else {
          expectFailure(tab, "POST", "/api/auth/insforge/refresh", "net::ERR_INTERNET_DISCONNECTED");
          await retry.click();
        }
        const stored = await tab.evaluate(() => sessionStorage.getItem("tempo:flow:tab:v1"));
        if (fault === "503") await tab.unrouteAll({ behavior: "wait" });
        else await tab.context().setOffline(false);
        await expect(connecting).toHaveCount(0, { timeout: 25000 });
        await expect(text).toHaveValue(words);
        expect(JSON.parse(stored ?? "null")?.owner).toBe(user.id);
        expect(stored).toContain(words);
      } finally {
        await tab.context().setOffline(false);
        await tab.close();
      }
    },
  })),
  {
    name: "a minute without an answer hides the Coach draft and shows help",
    async run({ newPage, failRoute, page, width, beta }) {
      const tab = await newPage(page.context());
      const refresh = "**/api/auth/insforge/refresh";
      const words = "Keep this thought hidden" + width;
      const text = tab.getByRole("textbox", { name: "Message", exact: true });
      try {
        await tab.clock.install();
        await tab.goto(beta + "/coach");
        await text.fill(words);
        await tab.route(refresh, (route) => failRoute(route, { status: 503 }));
        await tab.evaluate(() => window.dispatchEvent(new Event("focus")));
        await expect(tab.getByText("Connecting again...", { exact: true })).toBeVisible();
        await expect(text).toHaveValue(words);
        await tab.clock.fastForward(56_000);
        await expect(tab.locator(".tf")).toHaveCount(0);
        await helpOnClosedScreen(tab, "hidden-" + width);
        await tab.unrouteAll({ behavior: "wait" });
        await tab.clock.fastForward(21_000);
        await expect(text).toHaveValue(words);
      } finally {
        await tab.close();
      }
    },
  },
  {
    name: "failure while closed marks Coach until reopened",
    async run({ newPage, failRoute, page, beta }) {
      const tab = await newPage(page.context());
      const button = (name: string) => tab.getByRole("button", { name, exact: true });
      let release!: () => void;
      const held = new Promise<void>((resolve) => { release = resolve; });
      try {
        await tab.goto(beta + "/tasks");
        await button("Coach panel").click();
        await tab.route("**/api/chat", async (route) => {
          if (route.request().postDataJSON().op !== "ask") return route.fallback();
          await held;
          await failRoute(route, { status: 503, json: { error: "Unavailable" } });
        });
        await tab.getByRole("textbox", { name: "Message", exact: true }).fill("Check this");
        await button("Send").click();
        await button("Close coach").click();
        await expect(tab.locator(".side-coach")).toBeHidden();
        release();
        await expect(button("Coach panel")).toHaveAttribute("aria-description", "Coach could not answer");
        await expect(button("Coach panel").locator(".waiting-dot")).toBeVisible();
        await button("Coach panel").click();
        await expect(tab.getByText("Answer failed.", { exact: true })).toBeVisible();
        await expect(button("Coach panel").locator(".waiting-dot")).toHaveCount(0);
      } finally {
        release();
        await tab.close();
      }
    },
  },
  {
    name: "sign-out during an answer and a save clears both tabs",
    async run({ newPage, expectFailure, signedInTab, user, other, rows, width, beta }) {
      const tab = await signedInTab();
      const second = await newPage(tab.context());
      const unsent = await newPage(tab.context());
      const words = "Private trail question " + width;
      const task = "Private trail plan " + width;
      const text = (p: typeof tab) => p.getByRole("textbox", { name: "Message", exact: true });
      const press = (name: string) => tab.getByRole("button", { name, exact: true }).first().click();
      const ask = await holdReply(second, false);
      const save = await holdReply(tab, true);
      try {
        await unsent.goto(beta + "/coach");
        await text(unsent).fill("Unsent thought");
        expect(await unsent.evaluate(() => sessionStorage.getItem("tempo:flow:tab:v1"))).toContain("Unsent thought");
        // Simulate a sleeping tab that misses both forms of notification.
        await second.addInitScript(() => {
          Object.defineProperty(window, "BroadcastChannel", { value: undefined });
          window.addEventListener("storage", (event) => event.stopImmediatePropagation(), true);
        });
        await second.goto(beta + "/coach");
        await text(second).fill(words);
        await tab.goto(beta + "/coach");
        await text(tab).fill(task);
        await press("Draft an action");
        await press("Plan tasks");
        await second.getByRole("button", { name: "Send", exact: true }).click();
        await press("Accept and save");
        await expect.poll(async () => (await rows`select id from tasks where user_id=${user.id} and title=${task}`).length).toBe(1);
        await expect.poll(async () => (await rows`select id from messages where user_id=${user.id} and conversation_id in
          (select conversation_id from messages where user_id=${user.id} and content=${words})`).length).toBe(2);
        await press("Sign out");
        await tab.locator("#sign-in-email").waitFor();
        await expect(unsent.locator(".tf")).toHaveCount(0);
        expect(await unsent.evaluate(() => sessionStorage.getItem("tempo:flow:tab:v1"))).toBeNull();
        await unsent.bringToFront();
        await unsent.evaluate(() => window.dispatchEvent(new Event("focus")));
        await expect(unsent.locator(".tf")).toHaveCount(0);
        expect(await unsent.evaluate(() => sessionStorage.getItem("tempo:flow:tab:v1"))).toBeNull();
        const mark = "tempo:flow:sign-out:" + user.id;
        expect(Number(await tab.evaluate((key) => localStorage.getItem(key), mark))).toBeGreaterThan(0);
        expect(await second.evaluate(() => sessionStorage.getItem("tempo:flow:tab:v1"))).toContain(words);
        expectFailure(second, "POST", "/api/auth/insforge/refresh", 403);
        await second.bringToFront();
        await second.evaluate(() => window.dispatchEvent(new Event("focus")));
        // The beta proxy refuses refresh with 403 after logout. Check the
        // unmounted workspace and its storage before navigating anywhere.
        await expect(second.locator(".tf")).toHaveCount(0);
        expect(await second.evaluate(() => sessionStorage.getItem("tempo:flow:tab:v1"))).toBeNull();
        await second.goto(beta + "/coach");
        await second.locator("#sign-in-email").waitFor();
        ask.release();
        save.release();
        await expect.poll(() => ask.delivered() && save.delivered()).toBe(true);
        expect([ask.writes(), save.writes()]).toEqual([1, 1]);
        for (const page of [tab, second]) {
          expect(await page.evaluate(() => sessionStorage.getItem("tempo:flow:tab:v1"))).toBeNull();
          await expect(text(page)).toHaveCount(0);
        }
        expect(await rows`select id from messages where user_id=${other.id} and content=${words}`).toHaveLength(0);
        expect(await rows`select id from tasks where user_id=${other.id} and title=${task}`).toHaveLength(0);
        const left = await tab.evaluate((key) => localStorage.getItem(key), mark);
        await signedInTab(tab);
        // It stays, so that a tab that slept through all of this still knows.
        expect(await tab.evaluate((key) => localStorage.getItem(key), mark)).toBe(left);
      } finally {
        ask.release();
        save.release();
        await tab.context().close();
      }
    },
  },
  ...["reopen", "leave page", "find", "closed", "away", "two moves", "stop", "stop hidden", "save", "save closed", "save find", "save two moves"].map(
    (way): AreaStep => ({
      name: "held Coach reply " + way,
      async run({ newPage, page, width, beta, rows, user, expectFailure }) {
        const tab = await newPage(page.context());
        const button = (name: string) => tab.getByRole("button", { name, exact: true }).first();
        const press = (name: string) => button(name).click();
        const saving = way.startsWith("save");
        const words = "Check the trail " + way + " " + width;
        const text = tab.getByRole("textbox", { name: "Message", exact: true });
        const answer = tab.locator('.tp-msg[data-role="assistant"] .tp-msg__text');
        const held = await holdReply(tab, saving);
        try {
          const full = ["save", "leave page", "away", "two moves", "save two moves"].includes(way);
          await tab.goto(beta + (full ? "/coach" : "/tasks"));
          if (!full) await press("Coach panel");
          await text.fill(words);
          if (saving) {
            await press("Draft an action");
            await press("Plan tasks");
            await press("Accept and save");
          } else {
            if (way.startsWith("stop")) expectFailure(tab, "POST", "/api/chat", "net::ERR_ABORTED", "ask");
            await press("Send");
          }
          await expect.poll(held.writes).toBe(1);
          if (full) {
            await press("Tasks");
            await expect(tab).toHaveURL(/\/tasks$/);
            if (way.endsWith("two moves")) {
              await press("Today");
              await expect(tab).toHaveURL(/\/today$/);
            }
          } else if (way.endsWith("find")) {
            await tab.keyboard.press("Control+k");
            await tab.getByRole("option", { name: "Coach", exact: true }).click();
            await expect(tab).toHaveURL(/\/coach$/);
          } else if (way !== "stop") {
            await press("Close coach");
            await expect(text).toBeHidden();
          }
          if (way === "reopen" || way === "leave page") await press("Coach panel");
          if (way.startsWith("stop")) {
            // Stop after the server commits, while the browser is still waiting for delivery.
            await expect.poll(held.result).toEqual({ status: 200, saved: true });
            await press("Stop");
          }
          held.release();
          if (saving) {
            await expect.poll(async () => (await rows`select id from tasks where user_id=${user.id} and title=${words}`).length).toBe(1);
          } else {
            let roles: string[] = [];
            await expect.poll(async () => {
              const turns = await rows`select role from messages where user_id=${user.id} and conversation_id in
                (select conversation_id from messages where user_id=${user.id} and content=${words}) order by role`;
              roles = turns.map(({ role }: { role: string }) => role);
              return roles;
            }).toEqual(["assistant", "user"]).catch(() => {
              const { status, saved } = held.result();
              throw Error(`missing Coach turns: HTTP ${status || "pending"}, saved=${saved}, roles=[${roles}], delivered=${held.delivered()}`);
            });
          }
          await expect.poll(held.delivered).toBe(true).catch(() => {
            const { status, saved } = held.result();
            throw Error(`missing Coach delivery after commit: HTTP ${status || "pending"}, saved=${saved}, requests=${held.writes()}`);
          });
          if (!saving) expect(held.result()).toEqual({ status: 200, saved: true });
          if (await text.isHidden()) {
            if (!saving && !way.startsWith("stop"))
              await expect(button("Coach panel")).toHaveAttribute("aria-description", "Coach answered");
            await press("Coach panel");
          }
          if (saving) {
            await expect(text).toHaveValue("");
            await expect(tab.getByText("Action saved.", { exact: true })).toBeVisible();
            await expect(button("Accept and save")).toHaveCount(0);
            expect(await rows`select id from tasks where title=${words}`).toHaveLength(1);
          } else {
            if (way.startsWith("stop")) {
              await expect(tab.getByText(/Answer stopped/)).toBeVisible();
              await expect(answer).toHaveCount(0);
            } else {
              await expect(answer).toHaveCount(1);
              const saved = await rows`select content from messages where role='assistant' and user_id=${user.id}
                and conversation_id in (select conversation_id from messages where user_id=${user.id} and content=${words})`;
              // The whole answer is saved. The screen leaves out its source marks, and nothing else.
              const seen = await answer.textContent();
              expect(seen).not.toMatch(/\[S\d/);
              expect(saved.map((row: { content: string }) => row.content.replace(/ ?\[S\d+\]/g, ""))).toEqual([seen]);
            }
            await expect(tab.getByText(/Waiting for Coach/)).toHaveCount(0);
            await expect(button("Your chats")).toBeEnabled();
            await press("Your chats");
            await expect(button("Your chats")).toHaveAttribute("aria-expanded", "true");
            await press("New chat");
            await expect(answer).toHaveCount(0);
          }
          expect(held.writes()).toBe(1);
        } finally {
          held.release();
          await tab.close();
        }
      },
    })
  ),
  {
    name: "A unconfirmed save keeps the open review through Reload",
    async run({ newPage, failRoute, page, width, beta, rows, user }) {
      // Isolate deliberate network faults from the other signed-in steps.
      const tab = await newPage(page.context());
      const press = (name: string) => tab.getByRole("button", { name, exact: true }).first().click();
      try {
        for (const screen of ["tasks", "coach"]) {
          await tab.goto(beta + "/" + screen);
          if (screen === "tasks") await press("Coach panel");
          const text = tab.getByRole("textbox", { name: "Message", exact: true });
          const first = "Check map " + width + screen;
          const second = "Pack lunch " + width + screen;
          const lines = first + "\n" + second;
          const saved = () => rows`select title from tasks where user_id=${user.id}
            and title in (${first},${second}) and deleted_at is null order by title`;
          await press("Draft an action");
          await expect(tab.getByText("Write something first.", { exact: true })).toHaveCount(1);
          await text.fill(lines);
          await press("Plan tasks");
          const plan = "**/api/database/rpc/flow_add_plan*";
          await tab.route(plan, (route) => route.request().method() === "POST" ? failRoute(route, "failed") : route.fallback());
          await press("Accept and save");
          await expect(tab.locator("#flow-error")).toContainText("Save unconfirmed");
          await tab.unroute(plan);
          expect(await saved()).toHaveLength(0);
          const checked = tab.waitForResponse((response) =>
            response.request().method() === "GET" && response.url().includes("/records/tasks?"));
          const original = await text.elementHandle();
          await press("Reload");
          await checked;
          await expect(tab.getByText(/No matching records found/)).toBeVisible();
          expect(await original.evaluate((el) => el.isConnected)).toBe(true);
          await expect(text).toHaveValue(lines);
          const accept = tab.getByRole("button", { name: "Accept and save" });
          await expect(accept).toBeEnabled();
          expect(await saved()).toHaveLength(0);
          await accept.click();
          await expect(text).toHaveValue("");
          expect((await saved()).map((row: { title: string }) => row.title)).toEqual([first, second]);

          // A lost response can also mean the write succeeded. Reload must only read.
          const lost = "Reply lost " + screen + width;
          await press("Draft an action");
          await text.fill(lost);
          await press("Plan tasks");
          let writes = 0;
          await tab.route(plan, async (route) => {
            if (route.request().method() !== "POST") return route.fallback();
            writes++;
            await route.fetch();
            await failRoute(route, "failed");
          });
          await press("Accept and save");
          await expect(tab.locator("#flow-error")).toContainText("Save unconfirmed");
          await press("Reload");
          await expect(tab.getByText(/Found 1 of 1 records/)).toBeVisible();
          await expect(text).toHaveValue(lost);
          await expect(accept).toBeEnabled();
          expect(writes).toBe(1);
          await tab.unroute(plan);
          expect(await rows`select id from tasks where user_id=${user.id} and title=${lost}`).toHaveLength(1);
          await text.fill("");
        }
      } finally {
        await tab.close();
      }
    },
  },
  {
    name: "B failed Today load keeps both coach inputs",
    async run({ newPage, failRoute, page, width, beta, rows, user }) {
      const tab = await newPage(page.context());
      const press = (name: string) => tab.getByRole("button", { name, exact: true }).first().click();
      try {
        await tab.goto(beta + "/tasks");
        await press("Coach panel");
        const text = tab.getByRole("textbox", { name: "Message", exact: true });
        const obstacle = tab.getByLabel("What is in the way?", { exact: false });
        const draft = "Keep this task " + width;
        await text.fill(draft);
        await press("I’m stuck");
        await obstacle.fill("Need time");
        if (width === 390) await press("Close coach");
        const reads = "**/api/database/records/day_plans*";
        await tab.route(reads, (route) => failRoute(route, "failed"));
        await press("Today");
        await expect(tab.locator("#flow-error")).toBeVisible();
        await tab.unroute(reads);
        if (width === 390) await press("Coach panel");
        await expect(tab.locator("#flow-error")).toBeVisible();
        await expect(text).toHaveValue(draft);
        await expect(text).toBeDisabled();
        await expect(tab.getByText(/Your draft is here/)).toBeVisible();
        await press("Reload");
        await expect(text).toBeEnabled();
        await expect(text).toHaveValue(draft);
        await expect(obstacle).toHaveValue("Need time");
        expect(await rows`select id from tasks where user_id=${user.id} and title=${draft}`).toHaveLength(0);
      } finally {
        await tab.close();
      }
    },
  },
  {
    name: "reload clears covering layers before the first Back",
    async run({ flow, page, button, width }) {
      for (const layer of width === 390 ? ["Coach panel", "More", "Find"] : ["More", "Find"]) {
        await flow("today");
        await button("Tasks").click();
        await expect(page).toHaveURL(/\/tasks$/);
        await button(layer).click();
        await expect(page.locator(".side-coach:visible, [role=dialog]")).toBeVisible();
        await page.reload();
        await page.getByLabel("Quick add").waitFor();
        await button("Find").click();
        await page.locator("[cmdk-input]").press("Escape");
        await expect(page.getByRole("dialog")).toBeHidden();
        await expect(page.locator(".side-coach")).toBeHidden();
        await page.goBack();
        await expect(page).toHaveURL(/\/today$/);
      }
    },
  },
  {
    name: "a second tap on Close coach cannot activate the page underneath",
    async run({ flow, page, button }) {
      await flow("tasks");
      await button("Coach panel").click();
      const close = button("Close coach");
      await close.waitFor();
      const box = (await close.boundingBox())!;
      const x = box.x + box.width - 12;
      const y = box.y + box.height / 2;
      await page.evaluate(() => {
        document.querySelector(".topbar")?.addEventListener("click", () => {
          document.body.dataset.hitBehind = "true";
        });
      });
      await page.mouse.click(x, y);
      await page.waitForTimeout(180);
      await page.mouse.click(x, y);
      await expect(page.locator(".side-coach")).toBeHidden();
      await page.waitForLoadState("networkidle");
      await expect(page).toHaveURL(/\/tasks$/);
      await expect(page.getByRole("dialog")).toBeHidden();
      await expect(page.getByLabel("Quick add")).toBeVisible();
      await expect(page.locator("body")).not.toHaveAttribute("data-hit-behind", "true");
    },
  },
  {
    name: "coach keeps the draft beside the task list",
    async run({ page, width, flow, button }) {
      await flow("tasks");
      const quick = page.getByLabel("Quick add");
      await quick.fill("Keep the page");
      const coach = page.locator(".side-coach");
      await button("Coach panel").click();
      const draft = coach.getByRole("textbox", { name: "Message", exact: true });
      await draft.fill("Keep the draft");
      if (width === 1280) await quick.fill("Still usable");
      else await expect(quick).toBeHidden();
      await button("Close coach").click();
      await expect(quick).toHaveValue(width === 1280 ? "Still usable" : "Keep the page");
      await quick.fill("");
      const title = "Fresh coach task " + width;
      await quick.fill(title);
      await quick.press("Enter");
      await expect(page.getByRole("checkbox", { name: title, exact: true })).toBeVisible();
      await button("Coach panel").press("Enter");
      await expect(draft).toHaveValue("Keep the draft");
      await coach.getByRole("button", { name: "I’m stuck", exact: true }).click();
      await coach.getByLabel("Which task?").click();
      await page.getByRole("option", { name: title, exact: true }).click();
      await expect(coach.getByLabel("Which task?")).toHaveText(title);
      await draft.press("Escape");
      await expect(coach).toBeHidden();
      await expect(button("Coach panel")).toBeFocused();
      await button("Coach panel").click();
      await draft.fill("");
      await button("Close coach").click();
      await expect(coach).toBeHidden();
      if (width === 1280) {
        await button("Fold menu").press("Enter");
        await page.reload();
        await button("Expand menu").press("Enter");
        await expect(button("Fold menu")).toBeVisible();
      }
    },
  },
  {
    name: "More and Find open ten destinations with the keyboard",
    async run({ page, width, flow, rows, user, button }) {
      const [old] =
        await rows`select theme from user_preferences where user_id=${user.id} and deleted_at is null`;
      if (!old) await rows`insert into user_preferences(user_id) values(${user.id})`;
      try {
        for (const theme of ["light", "dark"]) {
          await rows`update user_preferences set theme=${theme} where user_id=${user.id}`;
          await flow("today");
          await expect(page.locator(".tf")).toHaveAttribute("data-zen-theme", theme);
          const capture = async (part: string) => {
            const folder = process.env.TEMPO_CRAFT_PICTURES;
            if (folder) {
              await page.evaluate(() => document.fonts.ready.then(() => undefined));
              await page.evaluate(() => Promise.all(document.getAnimations()
                .filter((a) => a.effect?.getTiming().iterations !== Infinity)
                .map((a) => a.finished.catch(() => undefined))));
              await page.screenshot({ path: `${folder}/fix2-${part}-${width}-${theme}.png` });
            }
          };
          await page.waitForLoadState("networkidle");
          await capture("menu");
          for (const part of ["More", "Find"]) {
            await button(part).click();
            const layer = page.getByRole("dialog");
            await expect(layer).toBeVisible();
            if (part === "More" && width === 390) {
              await expect(layer.getByRole("heading", { name: "More" })).toBeFocused();
              const first = layer.locator(".palette-list button");
              await expect(first.nth(0)).toHaveAccessibleName("Inbox");
              await expect(first.nth(1)).toHaveAccessibleName("Needs your yes");
            }
            await capture(part.toLowerCase());
            await page.goBack();
            await expect(layer).toBeHidden();
            await expect(page).toHaveURL(/\/today$/);
          }
          await button("Coach panel").click();
          const draft = page.getByRole("textbox", { name: "Message", exact: true });
          await expect(draft).toBeVisible();
          await expect(draft).not.toHaveCSS("border-top-width", "0px");
          await expect(draft).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
          await page.waitForLoadState("networkidle");
          if (width === 1280) {
            // Today must switch to one column when Coach takes the other half.
            const main = (await page.locator(".today-main").boundingBox())!;
            const day = (await page.locator(".today-day").boundingBox())!;
            expect(main.width).toBeGreaterThan(400);
            expect(day.y).toBeGreaterThan(main.y);
          }
          await capture("coach");
          await draft.fill("Keep my place");
          await draft.press("Control+b");
          if (width === 390) await page.goBack();
          else {
            await expect(button("Fold menu")).toBeVisible();
            await button("Close coach").click();
          }
          await expect(draft).toBeHidden();
          await expect(page).toHaveURL(/\/today$/);
          await button("Find").click();
          await page.getByRole("option", { name: "Coach", exact: true }).click();
          await expect(page).toHaveURL(/\/coach$/);
          await expect(draft).toHaveValue("Keep my place");
          await button("Coach panel").click();
          await expect(draft).toBeFocused();
          await draft.fill("");
          await expect(page.locator(".side-coach")).toBeHidden();
          await page.goBack();
          await expect(page).toHaveURL(/\/today$/);
          if (width === 390) {
            await button("Empty your head").click();
            await expect(page).toHaveURL(/\/brain-dump$/);
            await page.goBack();
            await expect(page).toHaveURL(/\/today$/);
          }
          for (const key of targets) {
            const name = screenName(key);
            if (theme === "light") {
              await page
                .locator(width === 390 ? ".topbar" : ".rail")
                .getByRole("button", {
                  name: "More",
                  exact: true,
                })
                .press("Enter");
              const dialog = page.getByRole("dialog");
              await expect(width === 390
                ? dialog.getByRole("heading", { name: "More" })
                : dialog.getByRole("searchbox", { name: "Search" })).toBeFocused();
              const list = page.locator("[role=dialog] .palette-list");
              await expect(list.getByText("Private mailbox", { exact: true })).toBeVisible();
              await expect(list.getByText("Updates", { exact: true })).toBeVisible();
              const destination = list.getByRole("button", { name, exact: true });
              await destination.focus();
              await expect(destination).toBeFocused();
              await destination.press("Enter");
              await expect(dialog).toBeHidden();
            } else {
              await page.keyboard.press("Control+k");
              const input = page.locator("[cmdk-input]");
              await expect(input).toBeFocused();
              await input.fill(name);
              await expect(page.getByRole("option", { name, exact: true })).toHaveAttribute(
                "aria-selected",
                "true"
              );
              await input.press("Enter");
            }
            await expect(page.locator(".page-head h1")).toHaveText(name);
            await page.locator(".content > fieldset").waitFor();
            if (key === "chat" || key === "coach")
              await expect(page.locator("[data-component=Composer] textarea")).toHaveCount(1);
            if (key === "rooms") {
              // Wait for the room list and its links before leaving this client-side route.
              await page.locator('[data-component="RoomList"] :is([data-component="RoomRows"], .tp-empty)').waitFor();
              await page.waitForLoadState("networkidle");
            }
            const count = await page.locator('[data-slot="card"] [data-slot="card"]').count();
            console.log("craft", width, theme, key, "nested cards", count);
            expect(count).toBe(0);
            expect(
              await page.evaluate(
                () =>
                  document.documentElement.scrollWidth <= innerWidth &&
                  [...document.querySelectorAll(".content, .rail, .dock")].every(
                    (el) => el.scrollWidth <= el.clientWidth + 1
                  )
              )
            ).toBe(true);
          }
        }
      } finally {
        await rows`update user_preferences set theme=${old?.theme ?? "system"} where user_id=${user.id}`;
      }
    },
  },
  {
    name: "Find keeps screens first while tasks and pages load and after a failed read",
    async run({ page, width, user, rows, navigate, flow }) {
      const title = "Paper lantern " + width;
      const task = "Pack crayons " + width;
      const [note] = await rows`insert into notes(user_id,title,body,created_at,updated_at)
        values(${user.id},${title},'Blue tissue',1,1) returning id`;
      await rows`insert into tasks(user_id,title,status,priority,created_at,updated_at)
        values(${user.id},${task},'todo','low',1,2)`;
      await flow("study");
      const input = page.locator("[cmdk-input]");
      const selected = page.locator("[cmdk-item][aria-selected=true]");
      const notes = "**/api/database/records/notes*";
      let release!: () => void;
      const held = new Promise<void>((resolve) => { release = resolve; });
      await page.route(notes, async (route) => {
        if (route.request().method() !== "GET") return route.fallback();
        await held;
        // An unreadable reply, confined to this tab.
        await route.fulfill({ json: { unavailable: true } });
      });
      try {
        await page.keyboard.press("Control+k");
        await expect(input).toBeFocused();
        await input.fill("pa");
        await expect(selected).toHaveText("Pages");
        await expect(page.getByText("Finding tasks and pages…")).toBeVisible();
        release();
        await expect(page.getByText("Tasks and pages could not load.")).toBeVisible();
        await expect(selected).toHaveText("Pages");
        await input.press("Enter");
        await expect(page).toHaveURL(/\/notes$/);
      } finally {
        release();
        await page.unroute(notes);
      }
      await page.locator(".content > fieldset").waitFor();
      await page.keyboard.press("Control+k");
      await expect(input).toHaveValue("");
      await input.fill("pa");
      await expect(page.getByRole("option", { name: title + " Page" })).toBeVisible();
      await expect(page.getByRole("option", { name: task + " Task" })).toBeVisible();
      await expect(page.locator("[cmdk-item]").first()).toHaveText("Pages");
      await input.fill("blue tissue");
      await expect(selected).toContainText(title);
      await input.press("Enter");
      await expect(page).toHaveURL(new RegExp("/notes/" + note.id + "$"));
      await page.locator(".content > fieldset").waitFor();
      for (const screen of ["command", "empty", "insights", "modules", "study", "search"] as const)
        await navigate(screen);
      await page.locator(".content input[type=search]").fill("Pack crayons");
      await page.locator(".content .result").filter({ hasText: task }).click();
      await expect(page).toHaveURL(/\/tasks$/);
    },
  },
];
