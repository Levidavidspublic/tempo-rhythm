import { getAccessTokenCookieName } from "@insforge/sdk/ssr";
import { build } from "bun";
import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { chromium, type Locator } from "@playwright/test";
import { fixtureScript } from "../../../../tests/unit/fixture-script";
import { practice } from "../../lib/insforge/flow/practice";

/** Choose in a list as a person does: press it, then press the choice. */
const pick = async (list: Locator, value: string) => {
  await list.click();
  await list.page().locator(`[role=option][data-value="${value}"]`).click();
};
/** What the form around a list would send for it. */
const sent = (list: Locator) =>
  list.evaluate((el: HTMLButtonElement) => new FormData(el.form!).getAll(el.dataset.name!));

test("Flow only restores unsaved work in the same account and tab", async () => {
  const origin = "http://127.0.0.1";
  const built = await build({
    entrypoints: [`${import.meta.dir}/tab-fixture.tsx`],
    target: "browser",
    minify: true, // This bundle is loaded on every navigation at both widths.
    define: {
      global: "globalThis",
      "process.env": JSON.stringify({
        NODE_ENV: "production",
        NEXT_PUBLIC_INSFORGE_URL: origin,
        NEXT_PUBLIC_INSFORGE_ANON_KEY: "fixture",
      }),
    },
    loader: { ".css": "text" },
    plugins: [
      {
        name: "tab-fixture",
        setup(build) {
          build.onResolve({ filter: /tab-fixture\.tsx$/ }, ({ path }) => ({
            path,
            namespace: "test",
          }));
          build.onLoad({ filter: /.*/, namespace: "test" }, () => ({
            loader: "tsx",
            resolveDir: import.meta.dir,
            contents: `
            import {createRoot} from "react-dom/client";
            import {LocaleProvider} from "../providers/LocaleProvider";
            import {ThemeProvider} from "../providers/ThemeProvider";
            import {Workspace} from "./App";
            import {discardWork} from "../../lib/self/discard";
            const client=new Proxy({}, {get:(_,key)=>(...args)=>window.invoke(window.fixtureOwner,key,args)});
            const root=createRoot(document.body);
            const exit=()=>{discardWork(window.fixtureOwner);root.render(null)};
            const account=await client.account();
            if(account.user.id!==window.fixtureOwner)throw new Error("Wrong fixture account");
            window.mountedOwner=account.user.id;
            root.render(<LocaleProvider><ThemeProvider>
              <Workspace session={{client,account,status:"approved"}} path={location.pathname}
                mock={false} exit={exit} invalidate={exit} />
            </ThemeProvider></LocaleProvider>);
          `,
          }));
        },
      },
    ],
  });
  const js = await built.outputs[0].text();
  const browser = await chromium.launch({
    executablePath: [chromium.executablePath(), "/usr/bin/chromium"].find(existsSync),
  });
  try {
    for (const width of [390, 1280]) {
      const account = async () => {
        const { client, account } = practice();
        const uid = account.user.id;
        await client.updateProfile(uid, { onboardedAt: 1 });
        return { client, uid };
      };
      const first = await account();
      // Bind each loaded document to its own client. A late call from the
      // previous document cannot read data for a different account.
      const accounts = new Map([[first.uid, first.client]]);
      const signedIn = { account: first };
      const note = await first.client.create(first.uid, "notes", {
        id: crypto.randomUUID(),
        title: "Original",
        body: "Saved",
        pageType: "plain",
      });
      const page = await browser.newPage({
        viewport: { width, height: width === 390 ? 844 : 900 },
      });
      const expiry = Buffer.from(JSON.stringify({ exp: 4_000_000_000 })).toString("base64url");
      await page.context().addCookies([
        { url: origin, name: getAccessTokenCookieName(), value: `fixture.${expiry}.fixture` },
      ]);
      await page.route("**/*", (route) =>
        new URL(route.request().url()).origin === origin
          ? route.fulfill({ contentType: "text/html", body: "<!doctype html><body></body>" })
          : route.abort()
      );
      await page.route(origin + "/api/flow/today", (route) =>
        route.request().method() === "POST" && route.request().postDataJSON()?.op === "check_time"
          ? route.fulfill({ json: {} })
          : route.fallback()
      );
      await page.route(origin + "/tab.js", (route) =>
        route.fulfill({ contentType: "text/javascript", body: js })
      );
      // Plain pages now share the checked block writer. Refuse any stale
      // version, including a request that leaves out the starting title.
      await page.route(origin + "/api/flow/pages", async (route) => {
        const input = route.request().postDataJSON();
        if (input.op !== "save_tasks") return route.fallback();
        const { client, uid } = signedIn.account;
        const row = (await client.list(uid, "notes")).find(n => n._id === input.noteId);
        if (!row || row.title !== input.beforeTitle || row.body !== input.before) {
          return route.fulfill({ status: 409, json: { error: "stale" } });
        }
        await client.update(uid, "notes", row._id, { title: input.title, body: input.body });
        return route.fulfill({ json: { saved: true, noteId: row._id } });
      });
      // Quick add writes through the SDK. Flow reads the same account's rows on refresh.
      await page.route(origin + "/api/database/records/tasks?*", async (route) => {
        const request = route.request();
        if (request.method() === "GET") {
          const params = new URL(request.url()).searchParams;
          const { client, uid } = signedIn.account;
          if (params.get("user_id") !== "eq." + uid || params.get("deleted_at") !== "is.null") {
            return route.fulfill({ status: 403, json: { message: "Invalid task scope" } });
          }
          const cursor = params.get("id")?.replace(/^gt\./, "") ?? "";
          const tasks = (await client.list(uid, "tasks"))
            .filter((task) => task._id > cursor)
            .sort((a, b) => a._id.localeCompare(b._id))
            .slice(0, Number(params.get("limit")))
            .map((task) => ({
              id: task._id, title: task.title, status: task.status, do_on: task.doOn ?? null,
              due_at: task.dueAt ?? null, waiting_for: null, project_id: task.projectId ?? null,
              updated_at: task.updatedAt,
            }));
          return route.fulfill({ json: tasks });
        }
        if (request.method() !== "POST") return route.abort();
        const row = request.postDataJSON();
        const client = accounts.get(row.user_id);
        if (!client || signedIn.account.uid !== row.user_id) return route.fulfill({ status: 403, json: { message: "Unknown account" } });
        const { id, title, status, priority, do_on: doOn } = row;
        const task = { id, title, status, priority, doOn };
        await client.create(row.user_id, "tasks", task);
        return route.fulfill({
          status: 201,
          json: [{ id, title, status, do_on: doOn, due_at: row.due_at, waiting_for: null,
            project_id: row.project_id, updated_at: row.updated_at }],
        });
      });
      await page.exposeFunction("invoke", (owner: string, name: string, args: unknown[]) => {
        const client = accounts.get(owner);
        if (!client || !Object.hasOwn(client, name)) throw Error("Unknown operation");
        return Reflect.apply(client[name as keyof typeof client], client, args);
      });
      let discard = false;
      page.on("dialog", (dialog) =>
        dialog.type() === "confirm" && !discard ? dialog.dismiss() : dialog.accept()
      );
      const open = async (path?: string) => {
        if (path) await page.goto(origin + path);
        else await page.reload();
        await page.evaluate((id) => {
          Object.defineProperty(window, "fixtureOwner", { value: id });
        }, signedIn.account.uid);
        await fixtureScript(page, js);
        await page.locator(".content>fieldset").waitFor();
        expect(await page.evaluate(() => Reflect.get(window, "mountedOwner"))).toBe(signedIn.account.uid);
      };
      const button = (name: string) => page.getByRole("button", { name, exact: true }).first();
      const quick = page.locator("input[name=task]");
      const field = page.locator("[role=dialog] input[name=title]");
      const description = page.locator("[role=dialog] textarea[name=description]");
      const submit = page.locator("[role=dialog] button[type=submit]");
      await open("/tasks");
      await quick.fill("Buy camera bag");
      await open();
      expect(await quick.inputValue()).toBe("Buy camera bag");
      await button("Add task").click();
      await button("Buy camera bag").click();
      await field.fill("Buy lens case");
      await description.fill("Check the dimensions");
      const due = page.locator("[role=dialog] input[name=due]");
      const duration = page.locator("[role=dialog] input[name=duration]");
      await due.fill("2027-01-21");
      await duration.fill("35");
      const choices = { priority: "high", energy: "low", flex: "fixed", status: "in_progress" };
      const option = (name: string) => page.locator(`[role=dialog] [data-slot=select-trigger][data-name=${name}]`);
      for (const [name, value] of Object.entries(choices)) await pick(option(name), value);
      await open();
      expect(await quick.inputValue()).toBe("");
      await button("Buy camera bag").click();
      expect(await field.inputValue()).toBe("Buy lens case");
      expect(await description.inputValue()).toBe("Check the dimensions");
      expect(await due.inputValue()).toBe("2027-01-21");
      expect(await duration.inputValue()).toBe("35");
      for (const [name, value] of Object.entries(choices)) expect(await option(name).getAttribute("data-value")).toBe(value);
      for (const [name, value] of Object.entries(choices)) expect(await sent(option(name))).toEqual([value]);
      await button("Close").click();
      await button("Buy camera bag").click();
      expect(await field.inputValue()).toBe("Buy lens case");
      await submit.click();
      await button("Buy lens case").waitFor();
      await open();
      await button("Buy lens case").click();
      expect(await page.locator("[role=dialog]").getByText("Discard draft").count()).toBe(0);
      await field.fill("Lens size");
      const [task] = await first.client.list(first.uid, "tasks");
      await first.client.update(first.uid, "tasks", task._id, { title: "Newer saved task" });
      await open();
      await button("Newer saved task").click();
      await button("Keep my draft").click();
      expect(await field.inputValue()).toBe("Lens size");
      await open();
      await button("Newer saved task").click();
      await button("Discard draft").click();
      expect(await field.inputValue()).toBe("Newer saved task");
      await open("/tasks");
      await quick.fill("Unsaved task");
      await open("/today");
      expect(await quick.inputValue()).toBe("Unsaved task");
      await quick.fill("");
      await open("/tasks");
      expect(await quick.inputValue()).toBe("");
      await open("/plan");
      const intention = page.locator("input[name=aim]");
      const energy = page.locator("[data-slot=select-trigger][data-name=energy]");
      const firstTask = page.getByRole("checkbox", { name: "Newer saved task" });
      await pick(energy, "high");
      await firstTask.check();
      await intention.fill("Print the first proof");
      await button("Next").click();
      expect(await intention.inputValue()).toBe("");
      await button("Previous").click();
      expect(await intention.inputValue()).toBe("Print the first proof");
      expect(await energy.getAttribute("data-value")).toBe("high");
      expect(await firstTask.isChecked()).toBe(true);
      await open();
      expect(await intention.inputValue()).toBe("Print the first proof");
      expect(await energy.getAttribute("data-value")).toBe("high");
      expect(await sent(energy)).toEqual(["high"]);
      expect(await firstTask.isChecked()).toBe(true);
      await button("Discard draft").click();
      expect(await intention.inputValue()).toBe("");
      expect(await firstTask.isChecked()).toBe(false);
      expect(await energy.getAttribute("data-value")).toBe("medium");
      for (const [path, action] of [["/calendar", "Add event"], ["/plan", "Schedule block"]]) {
        await open(path);
        if (path === "/calendar") await button("New").click();
        await button(action).click();
        await field.fill("Collect prints");
        const start = page.locator("[role=dialog] input[type=time]").first();
        const extra = page.locator(path === "/calendar" ? "input[name=endTime]" : "input[name=minutes]");
        const end = path === "/calendar" ? "13:45" : "45";
        await start.fill("13:00");
        await extra.fill(end);
        const kind = page.locator("[role=dialog] [data-slot=select-trigger]").first();
        if (path === "/plan") {
          await pick(kind, "task");
          await pick(option("link"), task._id);
        }
        if (path === "/calendar") {
          await page.locator("input[name=start]").fill("2027-01-21");
          await page.locator("input[name=end]").fill("2027-01-21");
          await page.getByLabel("All day").check();
        }
        await open();
        if (path === "/calendar") await button("New").click();
        await button(action).click();
        expect(await field.inputValue()).toBe("Collect prints");
        if (path === "/plan") {
          expect(await kind.getAttribute("data-value")).toBe("task");
          expect(await option("link").getAttribute("data-value")).toBe(task._id);
        }
        if (path === "/calendar") {
          expect(await page.getByLabel("All day").isChecked()).toBe(true);
          expect(await page.locator("input[name=end]").inputValue()).toBe("2027-01-22");
          await page.getByLabel("All day").uncheck();
          expect(await page.locator("input[name=start]").inputValue()).toBe("2027-01-21");
          expect(await page.locator("input[name=end]").inputValue()).toBe("2027-01-21");
        }
        expect(await start.inputValue()).toBe("13:00");
        expect(await extra.inputValue()).toBe(end);
        await submit.click();
        await page.locator("[role=dialog]").waitFor({ state: "hidden" });
        await open();
        if (path === "/calendar") await button("New").click();
        await button(action).click();
        expect(await field.inputValue()).toBe("");
        expect(await start.inputValue()).toBe("09:00");
        if (path === "/plan") expect(await kind.getAttribute("data-value")).toBe("focus");
        await start.fill("17:30");
        await field.fill("Discard this");
        await button("Close").click();
        if (path === "/calendar") await button("New").click();
        await button(action).click();
        await button("Discard draft").click();
        expect(await field.inputValue()).toBe("");
        expect(await start.inputValue()).toBe("09:00");
        if (path === "/plan") expect(await kind.getAttribute("data-value")).toBe("focus");
      }
      const text = page.locator("textarea").first();
      await open("/brain-dump");
      await text.fill("Pack camera\nPrint photos");
      await open();
      expect(await text.inputValue()).toBe("Pack camera\nPrint photos");
      await page.getByText("Review tasks", { exact: true }).click();
      const proposal = page.locator(".coach-task-review li").first().locator("textarea");
      expect(await proposal.inputValue()).toBe("Pack camera");
      await proposal.fill("Pack lenses");
      await open();
      expect(await proposal.inputValue()).toBe("Pack lenses");
      await open(`/notes/${note}`);
      const title = page.getByLabel("Title", { exact: true });
      const inline = page.getByLabel("Inline task", { exact: true });
      await title.fill("Studio");
      const source = page.getByLabel("Edit the whole page");
      await page.getByText("Markdown source", { exact: true }).click();
      await source.fill("Bring the prints");
      await inline.fill("Pack bag");
      await open();
      expect(await title.inputValue()).toBe("Studio");
      expect(await source.inputValue()).toBe("Bring the prints");
      expect(await inline.inputValue()).toBe("Pack bag");
      await first.client.update(first.uid, "notes", note, { body: "Edited elsewhere" });
      await open();
      await page.getByText("Edited elsewhere", { exact: true }).waitFor();
      await page.getByText("Continue editing my draft").click();
      expect(await source.inputValue()).toBe("Bring the prints");
      await inline.fill("");
      await page.getByText("Save page", { exact: true }).click();
      await page.locator("[data-page-draft]").waitFor({ state: "hidden" });
      await page.getByText("Unsaved changes").waitFor({ state: "hidden" });
      expect((await first.client.list(first.uid, "notes")).find(n => n._id === note)).toMatchObject({
        title: "Studio", body: "Bring the prints",
      });
      await first.client.update(first.uid, "notes", note, { body: "Newer saved text" });
      await open();
      expect(await source.inputValue()).toBe("Newer saved text");
      await open("/tracking");
      const focus = page.getByLabel("Focus on", { exact: true });
      const link = page.getByRole("combobox", { name: "Link task", exact: true });
      const minutes = page.getByLabel("Minutes", { exact: true });
      await focus.fill("Select the cover");
      await pick(link, task._id);
      await minutes.fill("18");
      await open("/today");
      await open("/tracking");
      expect(await focus.inputValue()).toBe("Select the cover");
      expect(await link.getAttribute("data-value")).toBe(task._id);
      expect(await minutes.inputValue()).toBe("18");
      await button("Log minutes").click();
      await page.getByText("18 minutes total").waitFor();
      await open();
      expect(await focus.inputValue()).toBe("");
      expect(await link.getAttribute("data-value")).toBe("");
      expect(await minutes.inputValue()).toBe("");
      await focus.fill("Review the cover");
      await pick(link, task._id);
      await button("Start focus").click();
      await button("Pause").waitFor();
      await open();
      await button("Pause").click();
      const elapsed = page.locator("strong.feature");
      const paused = await elapsed.innerText();
      await open("/tasks");
      await open("/tracking");
      expect(await elapsed.innerText()).toBe(paused);
      await button("Resume").click();
      await button("Stop").click();
      await open();
      await button("Save elapsed time").waitFor();
      expect(await page.getByRole("heading", { name: "Review the cover" }).count()).toBe(1);
      await button("Save elapsed time").click();
      await button("Start focus").waitFor();
      await open();
      expect(await focus.inputValue()).toBe("");
      const logs = await first.client.list(first.uid, "focus_blocks");
      expect(logs.length).toBe(2);
      expect(logs.every((block) => block.taskId === task._id)).toBe(true);
      await button("Start focus").click();
      await button("Pause").waitFor();
      await open();
      discard = true;
      await button("Discard").click();
      await button("Discard session").click();
      discard = false;
      await open();
      expect(await button("Start focus").count()).toBe(1);
      expect((await first.client.list(first.uid, "focus_blocks")).length).toBe(2);
      // A pending receipt must stay separate from later edits.
      // A confirmed exit then clears the queue, while the device copy of the
      // edited page remains available only to the account that wrote it.
      await open(`/notes/${note}`);
      await title.fill("Unsent page title");
      await page.getByText("Kept in this tab, not sent yet").waitFor();
      await open("/tasks");
      const sends: string[] = [];
      const refused = origin + "/api/database/records/tasks?*";
      await page.route(refused, route => {
        if (route.request().method() !== "POST") return route.fallback();
        sends.push(route.request().postDataJSON().title);
        return route.fulfill({ status: 400, json: { message: "Unavailable" } });
      });
      const box = page.getByLabel("Quick add", { exact: true });
      await box.fill("Pending line");
      await box.press("Enter");
      await button("Check").waitFor();
      await box.fill("Queued line");
      await box.press("Enter");
      await box.fill("Still typing");
      await open("/brain-dump");
      expect(await proposal.inputValue()).toBe("Pack lenses");
      async function signOut() {
        const header = page.locator(".topbar");
        const avatar = header.locator(".avatar");
        if (await avatar.getAttribute("aria-expanded") === "false") await avatar.click();
        await header.getByRole("button", { name: "Sign out", exact: true }).click();
      }
      await signOut();
      expect(await proposal.inputValue()).toBe("Pack lenses");
      discard = true;
      await signOut();
      await page.locator(".tf").waitFor({ state: "hidden" });
      expect(await page.evaluate(() => sessionStorage.getItem("tempo:flow:tab:v1"))).toBeNull();
      await open("/tasks");
      expect(await box.inputValue()).toBe("");
      expect(await page.getByText(/Queued line|Still typing|Pending line/).count()).toBe(0);
      expect(sends).toEqual(["Pending line"]);
      await open("/brain-dump");
      await open();
      expect(await text.inputValue()).toBe("");
      await text.fill("Private");
      const previous = signedIn.account.uid;
      signedIn.account = await account();
      expect(signedIn.account.uid).not.toBe(previous);
      accounts.set(signedIn.account.uid, signedIn.account.client);
      await open();
      expect(await text.inputValue()).toBe("");
      expect(await page.evaluate(() => sessionStorage.getItem("tempo:flow:tab:v1") === null)).toBe(true);
      const second = signedIn.account;
      await second.client.create(second.uid, "notes", {
        id: note, title: "Second account", body: "Saved separately", pageType: "plain",
      });
      await open(`/notes/${note}`);
      expect(await title.inputValue()).toBe("Second account");
      expect(await page.getByText("Two versions of this page").count()).toBe(0);
      signedIn.account = first;
      await open();
      expect(await title.inputValue()).toBe("Unsent page title");
      await open("/tasks");
      await box.fill("Old receipt");
      await box.press("Enter");
      await button("Check").waitFor();
      await box.fill("Next receipt");
      await box.press("Enter");
      await box.fill("Not submitted");
      await page.evaluate(() => {
        const key = "tempo:flow:tab:v1";
        const tab = JSON.parse(sessionStorage.getItem(key)!);
        tab.savedAt -= 2 * 60 * 60 * 1000;
        sessionStorage.setItem(key, JSON.stringify(tab));
      });
      await open();
      await page.getByText(/We could not confirm that Old receipt was saved/).waitFor();
      expect(await box.inputValue()).toBe("Old receipt");
      await page.getByText("Waiting to save: Next receipt").waitFor();
      await page.getByText("Unfinished line: Not submitted").waitFor();
      signedIn.account = second;
      await open();
      expect(await box.inputValue()).toBe("");
      expect(await page.getByText(/Old receipt|Next receipt|Not submitted/).count()).toBe(0);
      expect(sends).toEqual(["Pending line", "Old receipt"]);
      await open("/brain-dump");
      await text.fill("Expired");
      await page.clock.install();
      await page.clock.fastForward(2 * 60 * 60 * 1000 + 1000);
      await open();
      expect(await text.inputValue()).toBe("");
      await page.addInitScript(() =>
        Object.defineProperty(window, "sessionStorage", {
          get() {
            throw new Error("Blocked");
          },
        })
      );
      await open();
      await text.fill("Available in memory");
      await page.getByText("Review tasks", { exact: true }).click();
      expect(await proposal.inputValue()).toBe("Available in memory");
      await page.close();
    }
  } finally {
    await browser.close();
  }
}, 120000);
