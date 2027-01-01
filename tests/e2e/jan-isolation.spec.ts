import { execFileSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";
import { practice } from "../../apps/web/lib/insforge/flow/practice";
import { uuid, type Backend } from "../../apps/web/lib/insforge/flow/contract";
import { memoryMessage, parseCoachContext } from "../../apps/web/lib/ai/coach-memory";

// Mount LiveFlow as in beta-flow-bundle. Each navigation restores the active
// session and existing rows, including after a same-tab account change.
function bundle() {
  return execFileSync("bun", ["-e", `
    const web = process.cwd() + "/apps/web";
    const result = await Bun.build({
      entrypoints: [web + "/components/flow/isolation.tsx"], target: "browser", minify: true,
      define: { "process.env": JSON.stringify({ NODE_ENV: "production" }), global: "globalThis" },
      plugins: [{ name: "owners", setup(build) {
        build.onResolve({filter: /isolation\\.tsx$/}, ({path}) => ({path, namespace:"entry"}));
        build.onLoad({filter: /.*/, namespace:"entry"}, () => ({
          loader: "tsx", resolveDir: web + "/components/flow", contents: \`
            import {createRoot} from "react-dom/client";
            import {LiveFlow} from "./Auth";
            import {ThemeProvider} from "../providers/ThemeProvider";
            import {LocaleProvider} from "../providers/LocaleProvider";
            const root = createRoot(document.body);
            function render() {
              root.render(<ThemeProvider><LocaleProvider>
                <LiveFlow path={location.pathname}/>
              </LocaleProvider></ThemeProvider>);
            }
            window.addEventListener("popstate", render);
            render();
          \`
        }));
        build.onLoad({filter: /flow\\/adapter\\.ts$/}, () => ({
          loader:"ts", contents: \`
            import {practice} from "./practice";
            export function browserAdapter() {
              return {
                subscribe(fn) { window.switchOwner = fn; },
                async restore() {
                  const account = await window.currentAccount();
                  const {client} = practice();
                  for (const op of ["account", "list", "create", "archive", "approvals"])
                    client[op] = (...args) => window.invoke(account.user.id, op, args);
                  return {status:"approved", client, account};
                }
              };
            }
          \`
        }));
      }}]
    });
    if (!result.success) throw new AggregateError(result.logs);
    const read = async ext => (await result.outputs.find(f => f.path.endsWith(ext)).text());
    console.log(JSON.stringify({js: await read(".js"), css: await read(".css")}));
  `], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
}

const removed = "Violet parcel";
const forgotten = "I collect silver acorns";
const tag = "Orchid";
const draft = tag + " unfinished";
const origin = "https://beta.example.com";

async function workspace(name: string, otherFile?: string) {
  const { account, client } = practice();
  const uid = account.user.id;
  account.access!.isAdmin = !otherFile;
  account.user.email = name + "@example.invalid";
  account.profile = await client.updateProfile(uid, { name, onboardedAt: 1 });
  const file = await client.create(uid, "notes", {
    id: uuid(), pageType: "plain", title: name + ".md", body: name + " manuscript",
  });
  const note = await client.create(uid, "notes", {
    id: uuid(), pageType: "plain", title: name + " page",
    body: "[" + name + ".md](/notes/" + file + ")" +
      (otherFile ? "\n\n[Reference](/notes/" + otherFile + ")" : ""),
  });
  // Conversations are read-only in the browser facade. Supply a saved turn.
  const conversationId = uuid();
  const stamp = { createdAt: Date.now(), updatedAt: Date.now() };
  const history = {
    conversations: [{ ...stamp, _id: conversationId, title: name + " talk" }],
    messages: [{ ...stamp, _id: uuid(), conversationId, role: "user", content: name + " message" }],
  };
  const remember = (content: string) => client.create(uid, "memories", {
    id: uuid(), content, sector: "general", salience: 1, decayRate: 0, lastAccessed: Date.now(),
    accessCount: 0, source: "other", importedAt: Date.now(),
  });
  await remember(name + " fact");
  const task = await client.create(uid, "tasks", {
    id: uuid(), title: name + " task", status: "todo", priority: "medium",
  });
  // Exercise the real prompt formatter on the practice rows. SQL selection
  // and the retired-word filter have a separate disposable database check.
  async function prompt() {
    const read = async (key: "tasks" | "notes" | "memories") =>
      (await client.list(uid, key)).map(row => ({ ...row, id: row._id }));
    return memoryMessage(parseCoachContext({
      tasks: await read("tasks"), notes: await read("notes"), memories: await read("memories"),
    }));
  }
  return { uid, account, client, note, file, task, history, remember, prompt };
}

async function exercise(page: Page, assets: { js: string; css: string }) {
  const a = await workspace(tag);
  const b = await workspace("Cobalt", a.file);
  let active = a;
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("dialog", dialog => dialog.accept());
  await page.exposeFunction("currentAccount", () => active.account);
  await page.exposeFunction("invoke", (owner: string, op: keyof Backend, args: unknown[]) => {
    if (owner !== active.uid || (op !== "account" && args[0] !== owner) || (op === "approvals" && active !== a)) {
      errors.push("Unexpected workspace request");
      throw Error("Unexpected workspace request");
    }
    if (op === "approvals") return [{ id: b.uid, email: b.account.user.email, status: "approved" }];
    if (op === "list" && (args[1] === "conversations" || args[1] === "messages"))
      return active.history[args[1]];
    return Reflect.apply(active.client[op], active.client, args);
  });
  // Install the bundle once per tab, including real Back and reload navigations.
  await page.addInitScript({ content: `document.addEventListener("DOMContentLoaded", () => {
    const style = document.createElement("style");
    style.textContent = ${JSON.stringify(assets.css)};
    document.head.append(style);
    ${assets.js}
  }, { once: true });` });
  await page.route("**/*", async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin) return route.abort();
    if (request.isNavigationRequest()) return route.fulfill({
      contentType: "text/html",
      body: "<!doctype html><body></body>",
    });
    if (request.method() !== "POST") return route.abort();
    const { op, owner, version, content } = request.postDataJSON();
    if (active === a && op === "admin_list")
      return route.fulfill({ json: { people: [], waiting: 0, more: false } });
    if (active === a && op === "agent_visits")
      return route.fulfill({ json: { agents: [], visits: [] } });
    if (op === "first_words" && owner === active.uid)
      return route.fulfill({ json: { owner, version, allowed: true } });
    if (url.pathname === "/api/flow/coach" && op === "remember") {
      const id = await active.remember(content);
      return route.fulfill({ json: { memory: { id, content } } });
    }
    if (op === "proposals.list" || op === "undoable") return route.fulfill({ json: { proposals: [] } });
    if (op === "held") return route.fulfill({ json: { held: [], unknown: false } });
    if (op === "needs_you") return route.fulfill({ json: { items: [] } });
    if (op === "gone_ticket" || op === "seen") return route.fulfill({ json: {} });
    if (op === "age") return route.fulfill({ json: { ask: false } });
    if (op === "settings") return route.fulfill({ json: { settings: {} } });
    if (url.pathname === "/api/connect/agents") return route.fulfill({ json: { jobs: [], tools: [] } });
    errors.push(url.pathname + " " + op);
    return route.abort();
  });

  const main = page.locator(".content > fieldset");
  const input = main.locator("input[name=task]");
  const title = main.getByRole("textbox", { name: "Title", exact: true });
  const memory = main.getByRole("textbox", { name: "Memory", exact: true });
  const search = main.getByRole("searchbox");
  const button = (name: string) => main.getByRole("button", { name, exact: true });
  async function ready(screen: string) {
    await expect(page.locator(`[data-screen="${screen}"] .content > fieldset`)).toHaveAttribute("aria-busy", "false");
    await expect(main).toBeVisible();
    await expect(page.locator(".tf [role=alert]")).toHaveCount(0);
    if (active === b) {
      await expect(page.locator("body")).not.toContainText(tag);
      const values = await page.locator("input, textarea, a").evaluateAll(nodes =>
        nodes.map(node => node instanceof HTMLAnchorElement ? node.href : (node as HTMLInputElement).value));
      expect(values.join(" ")).not.toContain(tag);
    }
    expect(errors).toEqual([]);
  }
  async function open(path: string, screen: string) {
    await page.goto(origin + path);
    await ready(screen);
  }
  async function reload(screen: string) {
    await page.reload();
    await ready(screen);
  }
  async function history(name: string) {
    await open("/history", "history");
    await button(name + " talk").click();
    await expect(main.locator("article p")).toHaveText(name + " message");
    await expect(main.locator(".history-list button")).toHaveCount(1);
  }
  async function noMatch(term: string) {
    await search.fill(term);
    await expect(main.getByText("Try a different word from a task or page.")).toBeVisible();
    await expect(main.locator(".result")).toHaveCount(0);
  }
  await open("/admin/approvals", "approvals");
  await expect(button("Approve email")).toBeVisible();
  const taskAddress = "/tasks#task-" + a.task;
  await open(taskAddress, "tasks");
  await expect(page.getByRole("dialog").locator("input[name=title]")).toHaveValue(tag + " task");
  await open("/tasks", "tasks");
  await input.fill(removed);
  await button("Add task").click();
  const row = main.locator("[data-task]").filter({ hasText: removed });
  await expect(row).toBeVisible();
  await open("/search", "search");
  await search.fill(removed);
  await expect(main.locator(".result")).toContainText(removed);
  await search.fill(tag);
  await expect(main.locator(".result")).toHaveCount(3);
  expect((await main.locator(".result bdi").allTextContents()).sort()).toEqual(
    [tag + " task", tag + " page", tag + ".md"].sort()
  );
  await history(tag);
  await open("/settings/memory", "memory");
  await main.getByLabel("New memory").fill(forgotten);
  await button("Remember").click();
  await search.fill(forgotten);
  await expect(memory).toHaveValue(forgotten);
  const before = await a.prompt();
  expect(before).toContain(forgotten);
  expect(before).toContain(removed);
  await button("Forget").click();
  const noMemory = main.getByText("No memories match your search.");
  await expect(noMemory).toBeVisible();
  await reload("memory");
  await expect(memory).toHaveValue(tag + " fact");
  await search.fill(forgotten);
  await expect(noMemory).toBeVisible();
  await open("/tasks", "tasks");
  await row.getByRole("button", { name: "Remove" }).click();
  await expect(row).toHaveCount(0);
  await reload("tasks");
  await expect(button(tag + " task")).toBeVisible();
  await expect(row).toHaveCount(0);
  await open("/search", "search");
  await noMatch(removed);
  const after = await a.prompt();
  expect(after).toContain(tag + " fact");
  expect(after).toContain(tag + " task");
  expect(after).not.toContain(forgotten);
  expect(after).not.toContain(removed);

  await open("/notes/" + a.note, "page");
  await expect(title).toHaveValue(tag + " page");
  await button(tag + ".md").click();
  await expect(page).toHaveURL(origin + "/notes/" + a.file);
  await reload("page");
  await expect(title).toHaveValue(tag + ".md");
  await button("Preview").click();
  await expect(main.locator(".prose")).toContainText(tag + " manuscript");
  await open("/tasks", "tasks");
  await input.fill(draft);
  await reload("tasks");
  await expect(input).toHaveValue(draft);

  // Keep the same tab, history, storage and React root through the change.
  active = b;
  await page.evaluate("window.switchOwner()");
  await expect(button("Cobalt task")).toBeVisible();
  await ready("tasks");
  await expect(input).toHaveValue("");
  expect(await page.evaluate(() => sessionStorage.getItem("tempo:flow:tab:v1"))).toBeNull();
  await reload("tasks");
  await expect(input).toHaveValue("");
  await expect(button("Cobalt task")).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(origin + "/notes/" + a.file);
  const unavailable = main.getByText("This item is unavailable.");
  await ready("page");
  await expect(unavailable).toBeVisible();
  for (const path of ["/notes/" + a.note, "/p/" + a.note, "/notes/" + a.file, "/admin/approvals"]) {
    const screen = path.startsWith("/admin") ? "approvals" : "page";
    await open(path, screen);
    await expect(unavailable).toBeVisible();
    await reload(screen);
    await expect(unavailable).toBeVisible();
    await expect(button("Go back")).toBeVisible();
  }
  await open(taskAddress, "tasks");
  await expect(button("Cobalt task")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await reload("tasks");
  await expect(button("Cobalt task")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await open("/notes/" + b.note, "page");
  await expect(title).toHaveValue("Cobalt page");
  await button("Preview").click();
  await expect(main.locator(".prose").getByRole("button", { name: "Cobalt.md" })).toBeVisible();
  await expect(main.locator(".prose")).toContainText("Reference");
  await expect(main.locator(".prose").locator("a,button")).toHaveCount(1);
  await expect(main.locator("a[href*='" + a.file + "']")).toHaveCount(0);
  await open("/search", "search");
  await search.fill("Cobalt");
  await expect(main.locator(".result")).toHaveCount(3);
  await noMatch(tag);
  await history("Cobalt");
  await open("/settings/memory", "memory");
  await expect(memory).toHaveValue("Cobalt fact");
  await search.fill(tag);
  await expect(noMemory).toBeVisible();
  expect(await b.prompt()).toContain("Cobalt task");
  expect(await b.prompt()).not.toContain(tag);
  expect(await a.prompt()).toContain(tag + ".md");
  expect(errors).toEqual([]);
}

if (typeof Bun === "undefined") {
  let assets: { js: string; css: string };
  test.beforeAll(() => { assets = JSON.parse(bundle()); });
  for (const width of [390, 1280]) {
    test(`private workspace survives account changes at ${width}px (practice accounts, no database)`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await exercise(page, assets);
    });
  }
} else {
  database().then(() => console.log("PASS disposable database isolation")).catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}

// Run directly with Bun after scripts/insforge-local/run.sh. Use its disposable database only.
// The normal Playwright runner never requires a database or a service credential.
async function database() {
  const { SQL } = await import("bun");
  const { checkPages } = await import("../../scripts/walk/pages");
  const { contextWithoutRetired } = await import("../../apps/web/lib/ai/coach-memory");
  const { retiredGuard } = await import("../../apps/web/lib/ai/retired-guard");
  const root = process.env.HOME + "/work/captain/pg-loop1-a";
  const pool = new SQL({
    adapter: "postgres", path: root + "/.s.PGSQL.55432", database: "tempo_test", username: "postgres", max: 1,
  });
  try {
    const sql = await pool.reserve();
    try {
      const [config] = await sql`show data_directory`;
      expect(config.data_directory).toBe(root + "/data");
      await sql`begin`;
      const a = uuid(), b = uuid();
      async function asUser(id: string) {
        await sql`set local role authenticated`;
        await sql`select set_config('request.jwt.claim.sub',${id},true), set_config('request.jwt.claim.role','authenticated',true)`;
      }
      for (const id of [a, b]) {
        await sql`insert into auth.users(id,email,email_verified) values(${id},${id + "@example.invalid"},true)`;
        await sql`update account_gate set approval_status='approved', is_active=true where user_id=${id}`;
        await asUser(id);
        await sql`select flow_ensure_profile()`;
        await sql`update profiles set onboarded_at=1 where user_id=auth.uid()`;
        expect((await sql`select flow_ready() as ready`)[0].ready).toBe(true);
        await sql`reset role`;
      }
      await sql`set local role project_admin`;
      await checkPages(sql, a, b);
      const [chat] = await sql`select chat_thread(${a},'begin',
        jsonb_build_object('turn',gen_random_uuid(),'title','Orchid talk','user','Orchid message'))->>'id' as id`;
      expect(chat.id).toBeTruthy();
      const link = JSON.stringify({
        conversation_id: chat.id, url: "https://example.invalid/orchid.md", status: "ready",
        source: { name: "Orchid.md", kind: "markdown", mime: "text/markdown", size: 17,
          status: "ready", chunks: ["Orchid manuscript"] },
      });
      const [saved] = await sql`select source_link_store(${a},'add',${link}::text::jsonb) as link`;
      expect(saved.link.source_id).toBeTruthy();
      const read = async (uid: string) => (await sql`select
        chat_thread(${uid},'open',jsonb_build_object('id',${chat.id}::text)) as opened,
        chat_thread(${uid},'search','{"q":"Orchid"}') as found,
        source_link_store(${uid},'list',jsonb_build_object('conversation_id',${chat.id}::text)) as linked,
        source_context(${uid},'Orchid','{}') as sources`)[0];
      const own = await read(a);
      expect(own.opened.chat.messages[0].content).toBe("Orchid message");
      expect(own.found.chats[0].id).toBe(chat.id);
      expect(own.linked.links[0].source_id).toBe(saved.link.source_id);
      expect(own.sources.hits).toContainEqual(expect.objectContaining({ content: "Orchid manuscript" }));
      const other = await read(b);
      expect(other.opened.chat).toBeNull();
      expect(other.found.chats).toEqual([]);
      expect(other.linked.links).toEqual([]);
      expect(other.sources.hits).toEqual([]);

      const [task] = await sql`insert into tasks(user_id,title,status,priority,created_at,updated_at)
        values(${a},${removed},'todo','medium',1,1) returning id`;
      await sql`insert into tasks(user_id,title,status,priority,created_at,updated_at) values
        (${a},'Orchid task','todo','medium',1,1),(${b},'Cobalt task','todo','medium',1,1)`;
      const [fact] = await sql`select flow_coach(${a},'remember',jsonb_build_object('content',${forgotten}::text))#>>'{memory,id}' as id`;
      await sql`select flow_coach(${a},'remember','{"content":"Orchid fact"}')`;
      // Keep a second fact live so archiving alone cannot hide the wording.
      const quote = "Orchid quote: " + forgotten;
      await sql`select flow_coach(${a},'remember',jsonb_build_object('content',${quote}::text))`;
      const prompt = async (uid: string) => {
        const [row] = await sql`select flow_coach(${uid},'context','{"text":"Orchid Violet Cobalt"}') as raw,
          flow_coach(${uid},'retired','{}') as retired, flow_coach(${uid},'open_tasks','{}') as planner`;
        const guard = await retiredGuard(async () => row.retired)();
        return { prompt: memoryMessage(parseCoachContext(contextWithoutRetired(row.raw, guard))), planner: row.planner };
      };
      const before = await prompt(a);
      expect(before.prompt).toContain(quote);
      expect(before.prompt).toContain(removed);
      expect(before.prompt).toContain(forgotten);
      expect(JSON.stringify(before.planner)).toContain(removed);
      const second = await prompt(b);
      expect(second.prompt).toContain("Cobalt task");
      expect(JSON.stringify(second)).not.toMatch(/Orchid|Violet|silver acorns/);

      // No owner filter here. The database role must restrict these reads.
      const visible = async () => (await sql`select title from tasks where deleted_at is null
        union all select content from memories where deleted_at is null order by title`).map((r: { title: string }) => r.title);
      const pagesAndTalks = async () => (await sql`select title from notes
        union all select title from conversations
        union all select content from messages`).map((r: { title: string }) => r.title);
      await asUser(b);
      expect(await pagesAndTalks()).toEqual([]);
      expect(await visible()).toEqual(["Cobalt task"]);
      for (const [resource, id] of [["tasks", task.id], ["memories", fact.id]]) {
        await sql`savepoint foreign_archive`;
        await expect(sql`select flow_archive(${resource},${id},false)`).rejects.toMatchObject({ errno: "P0002" });
        await sql`rollback to savepoint foreign_archive`;
        await sql`release savepoint foreign_archive`;
      }
      await sql`do $$ begin
        perform public.flow_approvals();
        raise exception 'Expected a non-admin account';
        exception when insufficient_privilege then null;
      end $$`;
      await asUser(a);
      expect(await visible()).toEqual(expect.arrayContaining([removed, forgotten, quote]));
      expect(await pagesAndTalks()).toEqual(expect.arrayContaining(["Orchard", "Orchid talk", "Orchid message"]));
      await sql`select flow_archive('memories',${fact.id},false), flow_archive('tasks',${task.id},false)`;
      expect(await visible()).toEqual(["Orchid fact", quote, "Orchid task"]);
      await sql`set local role project_admin`;
      const after = await prompt(a);
      expect(after.prompt).toContain("Orchid fact");
      expect(after.prompt).toContain("Orchid task");
      expect(JSON.stringify(after)).not.toContain(removed);
      expect(JSON.stringify(after)).not.toContain(forgotten);
    } finally {
      await sql`rollback`;
      sql.release();
    }
  } finally {
    await pool.close();
  }
}
