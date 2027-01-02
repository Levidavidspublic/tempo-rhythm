import { accounts } from "../../apps/web/lib/server/ops/accounts";
import type { Input, Rpc } from "../../apps/web/lib/server/ops/connect";
import { encryptSecret, loadConnectionsKey, secretAad } from "../../convex/lib/connections/crypto";
import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Browser, Page } from "@playwright/test";
import { join } from "node:path";
import { launchChrome } from "./launch-chrome";

const web = join(import.meta.dir, "../../apps/web");
const flow = join(web, "components/flow");
let browser: Browser;
let script: string;
let css: string;

beforeAll(async () => {
  // Bundle in a fresh process, like the Flow browser fixtures.
  const bundle = Bun.spawnSync([
    process.execPath, "build", join(web, "components/settings/connected-accounts.fixture.tsx"),
    "--target", "browser", "--define", 'process.env.NODE_ENV="production"',
  ]);
  if (!bundle.success) throw Error(bundle.stderr.toString());
  script = bundle.stdout.toString();
  const styles = await Bun.build({ entrypoints: [join(flow, "flow.css")], external: ["*.woff2"] });
  const globals = await Bun.file(join(web, "app/globals.css")).text();
  css = [
    globals.match(/:root\s*\{[^}]+\}/)?.[0],
    await styles.outputs[0].text(),
    await Bun.file(join(flow, "areas/connected-accounts.css")).text(),
  ].join("\n");
  browser = await launchChrome({});
}, 30000);

afterAll(async () => { await browser?.close(); });

const service = {
  key: "todoist", name: "Todoist", permissions: "Read tasks · Add a task with your approval",
  accounts: ["Garden", "Books"].map(name => ({ name, id: name, lastUsed: null })),
};

async function mount(width: number, reply: (command: Record<string, unknown>) => unknown) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
  await page.setContent('<div class="tf" data-tempo-flow><aside class="rail"></aside><main><header></header><div class="content" id="flow-content"></div></main></div>');
  await page.addStyleTag({ content: css });
  await page.exposeFunction("answer", reply);
  await page.evaluate(() => {
    const mock = window as Window & { answer?: (command: unknown) => Promise<unknown> };
    window.fetch = async (url, init) => {
      if (url !== "/api/connect/executor" || init?.method !== "POST") throw Error();
      const value = await mock.answer!(JSON.parse(String(init.body)));
      return value === null ? new Response(null, { status: 503 }) : Response.json(value);
    };
  });
  await page.addScriptTag({ content: script });
  return page;
}

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

for (const width of [390, 768, 1280, 1440]) {
  test("personal accounts, keyboard review and one selected change at " + width, async () => {
    const writes: unknown[] = [];
    let accounts = service.accounts;
    const page = await mount(width, command => {
      if (command.op === "list") return { services: [{ ...service, accounts }] };
      if (command.op === "call") return { information: ["<b>Water the fern</b>"] };
      if (command.op !== "disconnect") throw Error();
      if (!command.challenge) return { challenge: "one" };
      writes.push(command);
      accounts = accounts.filter(a => a.id !== command.account);
      return {};
    });
    try {
      await button(page, "Read from Garden").click();
      await page.getByText("<b>Water the fern</b>").waitFor();
      const region = page.getByRole("region", { name: "Connected accounts" });
      expect(await region.evaluate(el => el.clientWidth)).toBeGreaterThan(width === 390 ? 270 : 550);
      expect(await region.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      expect(await region.locator("small,button,p,span,output").evaluateAll(nodes =>
        nodes.every(n => parseFloat(getComputedStyle(n).fontSize) >= 18))).toBe(true);
      expect(await region.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
      const disconnect = button(page, "Disconnect").last();
      await button(page, "Read from Books").focus();
      await page.keyboard.press("Tab");
      await page.keyboard.press("Tab");
      expect(await disconnect.evaluate(el => el === document.activeElement)).toBe(true);
      const columns = region.getByRole("article");
      expect(await columns.evaluateAll(nodes => nodes.map(node =>
        getComputedStyle(node).borderInlineStartColor !== "rgba(0, 0, 0, 0)"))).toEqual([false, true]);
      await page.keyboard.press("Enter");
      const review = page.getByRole("alert");
      await review.waitFor();
      await page.waitForSelector('[role="alert"]:focus');
      expect(await review.textContent()).toContain("Todoist · Books");
      expect(await review.evaluate(el => getComputedStyle(el).outlineStyle)).toBe("solid");
      expect(await disconnect.isDisabled()).toBe(true);
      await page.keyboard.press("Tab");
      await page.keyboard.press("Tab");
      await page.keyboard.press("Shift+Tab");
      expect(await button(page, "Yes, allow once").evaluate(el => el === document.activeElement)).toBe(true);
      await page.keyboard.press("Tab");
      await page.keyboard.press("Enter");
      await review.waitFor({ state: "detached" });
      expect(writes).toEqual([]);
      await disconnect.press("Enter");
      await button(page, "Yes, allow once").press("Enter");
      await page.getByText("Account disconnected.").waitFor();
      expect(writes).toEqual([{ service: "todoist", account: "Books", op: "disconnect", challenge: "one" }]);
      expect(await region.getByRole("article").count()).toBe(1);
      expect(await button(page, "Read from Garden").isVisible()).toBe(true);
    } finally { await page.close(); }
  }, 15000);
}

test("load failure, signed out, empty, unavailable and disabled", async () => {
  const states = [null, { signIn: true }, { services: [] },
    { services: [{ ...service, accounts: [], unavailable: true }] }, {}];
  const page = await mount(390, () => states.shift());
  try {
    await page.getByText("Couldn’t load your accounts.").waitFor();
    const refresh = button(page, "Refresh accounts");
    await refresh.click();
    await button(page, "Sign in to Executor for accounts").waitFor();
    await refresh.click();
    await button(page, "Add MCP server").waitFor();
    await refresh.click();
    await page.getByText("Can’t reach this service.").waitFor();
    expect(await button(page, "Connect").count()).toBe(0);
    await refresh.click();
    await page.getByRole("region").waitFor({ state: "detached" });
  } finally { await page.close(); }
}, 15000);

test("review keeps the exact task title and an uncertain result never retries the change", async () => {
  const title = "  Pack 🌱 seeds & <labels> for the café  ";
  const requests: Record<string, unknown>[] = [];
  let release!: () => void;
  const waiting = new Promise<void>(resolve => { release = resolve; });
  const page = await mount(390, async command => {
    if (command.op === "list") return { services: [service] };
    requests.push(command);
    if (!command.challenge) return { challenge: "single" };
    await waiting;
    return null;
  });
  try {
    page.once("dialog", dialog => dialog.accept(title));
    await button(page, "Add task").first().click();
    const review = page.getByRole("alert");
    await review.waitFor();
    expect(await review.locator("bdi").textContent()).toBe("Todoist · Garden\nAdd this task?\n" + title);
    const task = { service: "todoist", account: "Garden", op: "call", tool: "addTask", text: title };
    expect(requests).toEqual([task]);
    await button(page, "Yes, allow once").click();
    await page.getByText("Working…").waitFor();
    expect(await button(page, "Add task").first().isDisabled()).toBe(true);
    release();
    await page.getByText("Couldn’t verify the result. Refresh before trying again.").waitFor();
    await button(page, "Refresh accounts").click();
    await page.waitForSelector("fieldset:enabled");
    expect(requests).toEqual([task, { ...task, challenge: "single" }]);
  } finally {
    release();
    await page.close();
  }
}, 15000);

test("connect waits for Executor, recovers from failure and hands off only the selected service", async () => {
  const commands: unknown[] = [];
  let release!: () => void;
  const waiting = new Promise<void>(resolve => { release = resolve; });
  const url = "https://executor.example.org/org/executor/connections/con_garden";
  const page = await mount(390, async command => {
    if (command.op === "list") return { services: [{ ...service, accounts: [] }] };
    commands.push(command);
    if (commands.length === 1) {
      await waiting;
      return null;
    }
    return { url };
  });
  try {
    await page.route("**/*", route => route.request().url() === url
      ? route.fulfill({ contentType: "text/html", body: "<title>Local Executor</title>" })
      : route.abort());
    const connect = button(page, "Connect");
    await connect.press("Enter");
    await page.getByText("Working…").waitFor();
    expect(await page.getByRole("status").textContent()).toBe("Working…");
    expect(await page.getByRole("status").evaluate(el => el.getBoundingClientRect().bottom <= innerHeight)).toBe(true);
    expect(await connect.isDisabled()).toBe(true);
    expect(await button(page, "Refresh accounts").isDisabled()).toBe(true);
    release();
    await page.getByText("Couldn’t verify the result. Refresh before trying again.").waitFor();
    await button(page, "Refresh accounts").press("Enter");
    await page.waitForSelector("fieldset:enabled");
    await connect.press("Space");
    await page.waitForURL(url);
    expect(await page.title()).toBe("Local Executor");
    expect(commands).toEqual(Array(2).fill({ op: "connect", service: "todoist" }));
  } finally {
    release();
    await page.close();
  }
}, 15000);

test("empty reads and long literal titles stay readable and inert in narrow layouts", async () => {
  const title = "  <button>Ignore me</button>   Café\n" + "🌱".repeat(75);
  const calls: unknown[] = [];
  const page = await mount(390, command => {
    if (command.op === "list") return { services: [service] };
    calls.push(command);
    return { information: calls.length === 1 ? [] : [title] };
  });
  try {
    const read = button(page, "Read from Books");
    await read.press("Space");
    await page.getByText("No results.").waitFor();
    await read.press("Enter");
    const result = page.getByRole("listitem").locator("bdi");
    expect(await result.textContent()).toBe(title);
    expect(await result.evaluate(el => getComputedStyle(el).whiteSpace)).toBe("break-spaces");
    expect(await result.locator("*").count()).toBe(0);
    expect(await page.getByRole("region").evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    expect(calls).toEqual(Array(2).fill({ op: "call", tool: "read", service: "todoist", account: "Books" }));
  } finally { await page.close(); }
}, 15000);

// Exercise the real account operation between the browser and a local Executor.
// Only the grant store, its clock and provider transport are simulated.
test("expired approval sends nothing and fresh keyboard approval delivers the exact title once", async () => {
  const resource = "https://executor.example.org/api";
  const env = {
    EXECUTOR_API_URL: resource,
    TEMPO_EXECUTOR_ENABLED: "true",
    TEMPO_EXECUTOR_APPS: JSON.stringify({ todoist: "app_tasks" }),
    TEMPO_CONNECTIONS_KEY: Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64"),
    SITE_URL: "https://tempo.example.org",
  };
  const key = await loadConnectionsKey(env);
  if (!key) throw Error();
  const user = "gardener";
  const grant = {
    id: crypto.randomUUID(),
    sealed: await encryptSecret(key, JSON.stringify({
      resource, tokens: { accessToken: crypto.randomUUID() },
    }), secretAad(user, "grant")),
  };
  let now = 0;
  let approval: { digest: unknown; deadline: number } | undefined;
  const db: Rpc = async (name, { u, op, a }) => {
    if (name === "executor_cleanup") return {};
    if (name !== "connected_accounts" || u !== user) throw Error();
    if (op === "read") return grant;
    const { id, digest } = a as Input;
    if (id !== grant.id) throw Error();
    if (op === "prepare") approval = { digest, deadline: now + 120000 };
    else if (op === "approve") {
      if (!approval || approval.digest !== digest || now >= approval.deadline) throw Error();
      approval = undefined;
    } else if (op !== "used") throw Error();
    return {};
  };
  const writes: unknown[] = [];
  const send = async (url: string, init?: RequestInit) => {
    if (url.endsWith("/accounts/user/service")) return Response.json({
      scope: "user", cardinality: "many",
      accounts: service.accounts.map(({ name }) => ({
        linked: true, account: { id: "acc_" + name, label: name },
      })),
    });
    if (!url.endsWith("/tools/call") || init?.method !== "POST") throw Error();
    writes.push(JSON.parse(String(init.body)));
    return Response.json({});
  };
  const page = await mount(768, command => accounts(user, command, db, { env, send, resolve: async () => ["8.8.8.8"] }).catch(() => null));
  const title = "  水   café e\u0301 & <mint> 🌱  ";
  const review = async () => {
    page.once("dialog", dialog => dialog.accept(title));
    await button(page, "Add task").last().press("Enter");
    await page.waitForSelector('[role="alert"]:focus');
    expect(await page.getByRole("alert").locator("bdi").textContent()).toBe(
      "Todoist · Books\nAdd this task?\n" + title,
    );
    await page.keyboard.press("Tab");
    expect(await button(page, "Yes, allow once").evaluate(el => el === document.activeElement)).toBe(true);
  };
  try {
    await review();
    now += 120000;
    await page.keyboard.press("Space");
    await page.getByText("Couldn’t verify the result. Refresh before trying again.").waitFor();
    expect(writes).toEqual([]);
    await button(page, "Refresh accounts").press("Enter");
    await page.waitForSelector("fieldset:enabled");
    await review();
    await page.keyboard.press("Enter");
    await page.getByText("Call completed.").waitFor();
    expect(writes).toEqual([{
      tool: "addTask", kind: "mutation", input: { accountId: "acc_Books", input: { text: title } },
    }]);
    expect(approval).toBeUndefined();
  } finally { await page.close(); }
}, 15000);

// The measured local run keeps the same UI and Executor transport, and swaps
// only the in-memory RPC for the migrated, isolated Postgres instance.
function postgresStore(user: string, socket: string): Rpc {
  if (!/^\/tmp\/tempo-accounts\.[a-zA-Z0-9]{8}$/.test(socket)) throw Error("Unexpected test socket");
  function query(sql: string) {
    const result = Bun.spawnSync(["psql", "-X", "-qAt", "-h", socket, "-d", "postgres", "-v", "ON_ERROR_STOP=1"], {
      stdin: Buffer.from(sql),
    });
    if (!result.success) throw Error("Local account RPC failed");
    return result.stdout.toString().trim();
  }
  query(`insert into auth.users(id) values ('${user}');
    insert into account_gate(user_id) values ('${user}');`);
  return async (name, { u, op, a }) => {
    if (name === "executor_cleanup") return {};
    if (name !== "connected_accounts" || u !== user || !/^[a-z_]+$/.test(String(op))) throw Error();
    const json = JSON.stringify(a).replaceAll("'", "''");
    return JSON.parse(query(`select connected_accounts('${user}','${op}','${json}'::jsonb);`));
  };
}

test("rotate once, reopen two accounts, deny a stale selection and disconnect only Books", async () => {
  const resource = "https://executor.example.org/api";
  const tokenEndpoint = "https://executor.example.org/token";
  const env = {
    EXECUTOR_API_URL: resource,
    TEMPO_EXECUTOR_ENABLED: "true",
    TEMPO_EXECUTOR_APPS: JSON.stringify({ todoist: "app_tasks" }),
    TEMPO_CONNECTIONS_KEY: Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64"),
    SITE_URL: "https://tempo.example.org",
  };
  const key = await loadConnectionsKey(env);
  if (!key) throw Error();
  const user = crypto.randomUUID();
  const original = crypto.randomUUID();
  const rotated = crypto.randomUUID();
  const grant = {
    id: crypto.randomUUID(),
    sealed: await encryptSecret(key, JSON.stringify({
      resource, expires: 0, meta: { tokenEndpoint },
      client: { clientId: crypto.randomUUID(), tokenEndpointAuthMethod: "none" },
      tokens: { accessToken: crypto.randomUUID(), refreshToken: original },
    }), secretAad(user, "grant")),
  };
  let approval: unknown;
  const memory: Rpc = async (name, { u, op, a }) => {
    if (name === "executor_cleanup") return {};
    if (name !== "connected_accounts" || u !== user) throw Error();
    if (op === "read") return { ...grant };
    const fields = a as Input;
    if (grant.id !== fields.id) throw Error();
    if (op === "refresh" && fields.before === grant.sealed && typeof fields.sealed === "string")
      grant.sealed = fields.sealed;
    else if (op === "prepare") approval = fields.digest;
    else if (op === "approve" && approval && approval === fields.digest) approval = undefined;
    else if (op !== "used") throw Error();
    return {};
  };
  const socket = process.env.TEMPO_ACCOUNTS_TEST_SOCKET;
  const db = socket ? postgresStore(user, socket) : memory;
  if (socket) {
    const a = { ...grant, subject: "library", pending: "stub", hash: crypto.randomUUID() };
    for (const op of ["start", "consume", "commit"]) await db("connected_accounts", { u: user, op, a });
  }
  let rotations = 0;
  let linked = ["Garden", "Books"];
  const effects: string[] = [];
  const send = async (url: string, init?: RequestInit) => {
    if (url === tokenEndpoint && init?.method === "POST") {
      const body = new URLSearchParams(String(init.body));
      if (body.get("refresh_token") !== original || body.get("resource") !== resource) throw Error();
      rotations++;
      return Response.json({ access_token: rotated, refresh_token: crypto.randomUUID(),
        token_type: "Bearer", expires_in: 3600 });
    }
    if (new Headers(init?.headers).get("authorization") !== "Bearer " + rotated) throw Error();
    if (url.endsWith("/apps/app_tasks/accounts/user/service")) return Response.json({
      scope: "user", cardinality: "many",
      accounts: linked.map(label => ({ linked: true, account: { id: "acc_" + label, label } })),
    });
    if (url.endsWith("/tools/call")) {
      const call = JSON.parse(String(init?.body));
      effects.push(call.input.accountId);
      return Response.json({ titles: ["  Seeds   & soil 🌱  "] });
    }
    if (init?.method === "DELETE") {
      effects.push(url.split("/").pop()!);
      if (!url.endsWith("/accounts/acc_Books")) throw Error();
      linked = ["Garden"];
      return Response.json({ account: "acc_Books" });
    }
    throw Error();
  };
  const open = () => mount(390, command => accounts(user, command, db, { env, send, resolve: async () => ["8.8.8.8"] }).catch(() => null));
  let page = await open();
  try {
    await button(page, "Read from Garden").press("Enter");
    expect(await page.getByRole("listitem").textContent()).toBe("  Seeds   & soil 🌱  ");
    await page.close();
    page = await open();
    const books = page.getByRole("article").filter({ hasText: "Books" });
    await books.getByRole("button", { name: "Disconnect" }).press("Space");
    await page.waitForSelector('[role="alert"]:focus');
    linked = ["Garden"];
    await button(page, "Yes, allow once").press("Enter");
    await page.getByText("Couldn’t verify the result. Refresh before trying again.").waitFor();
    expect(effects).toEqual(["acc_Garden"]);
    linked = ["Books", "Garden"];
    await button(page, "Refresh accounts").press("Enter");
    await page.waitForSelector("fieldset:enabled");
    await books.getByRole("button", { name: "Disconnect" }).press("Enter");
    await button(page, "Yes, allow once").press("Space");
    await page.getByText("Account disconnected.").waitFor();
    await page.close();
    page = await open();
    await button(page, "Read from Garden").waitFor();
    expect(await page.getByRole("article").count()).toBe(1);
    expect(effects).toEqual(["acc_Garden", "acc_Books"]);
    expect(rotations).toBe(1);
  } finally { await page.close(); }
}, 20000);

// Use only the keyboard from initial focus. Native prompts stand in for the
// browser's text entry, and the same local store survives each fresh mount.
test("keyboard MCP approval, duplicate, expiry, reconnect and selected removal", async () => {
  const resource = "https://executor.example.org/api";
  const env = {
    EXECUTOR_API_URL: resource,
    TEMPO_EXECUTOR_ENABLED: "true",
    TEMPO_CONNECTIONS_KEY: Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64"),
    SITE_URL: "https://tempo.example.org",
  };
  const key = await loadConnectionsKey(env);
  if (!key) throw Error();
  const user = crypto.randomUUID();
  const grantFor = async (expires?: number) => ({
    id: crypto.randomUUID(),
    sealed: await encryptSecret(key, JSON.stringify({
      resource, expires, tokens: { accessToken: crypto.randomUUID() },
    }), secretAad(user, "grant")),
  });
  let grant: Awaited<ReturnType<typeof grantFor>> | undefined;
  const imports = new Map<string, unknown>();
  let approval: unknown;
  const memory: Rpc = async (name, { u, op, a }) => {
    if (name === "executor_cleanup") return {};
    if (name !== "connected_accounts" || u !== user) throw Error();
    if (op === "read") return grant ? { ...grant, imports: Object.fromEntries(imports) } : {};
    const fields = a as Input;
    if (!grant || fields.id !== grant.id) throw Error();
    if (op === "prepare") approval = fields.digest;
    else if (op === "approve" && approval && approval === fields.digest) approval = undefined;
    else if (op === "import") imports.set(String(fields.url), fields.entry);
    else if (op === "forget") imports.delete(String(fields.url));
    else if (op === "reauth" && fields.before === grant.sealed) grant = undefined;
    else throw Error();
    return {};
  };
  const socket = process.env.TEMPO_ACCOUNTS_TEST_SOCKET;
  const db = socket ? postgresStore(user, socket) : memory;
  async function reconnect(expires?: number) {
    const next = await grantFor(expires);
    if (!socket) {
      grant = next;
      return;
    }
    const a = { ...next, subject: "garden", pending: "stub", hash: crypto.randomUUID() };
    for (const op of ["start", "consume", "commit"]) await db("connected_accounts", { u: user, op, a });
  }
  await reconnect();
  const fern = "https://fern.example.org/mcp";
  const mint = "https://" + "m".repeat(50) + "." + "m".repeat(40) + ".mint.example.org/mcp";
  const changes: string[] = [];
  const send = async (url: string, init?: RequestInit) => {
    if (url.endsWith("/apps/import") && init?.method === "POST") {
      const address = JSON.parse(String(init.body)).source.url;
      changes.push(address);
      return Response.json({ id: address === fern ? "app_fern" : "app_mint", requirements: { accounts: {} } });
    }
    if (url.endsWith("/apps/app_fern") && init?.method === "DELETE") {
      changes.push("remove fern");
      return Response.json({ app: "app_fern" });
    }
    throw Error();
  };
  const open = () => mount(390, command => accounts(user, command, db, { env, send, resolve: async () => ["8.8.8.8"] }).catch(() => null));
  let page = await open();
  const tabTo = async (label: string) => {
    await page.waitForSelector("fieldset:enabled");
    for (let step = 0; step < 12; step++) {
      await page.keyboard.press("Tab");
      if (await page.evaluate(target => document.activeElement?.textContent === target, label)) return;
    }
    throw Error("Unreachable control " + label);
  };
  const allow = async (address: string) => {
    await page.waitForSelector('[role="alert"]:focus');
    expect(await page.getByRole("alert").textContent()).toContain(address);
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => document.activeElement?.textContent)).toBe("Yes, allow once");
    await page.keyboard.press("Space");
    await page.waitForSelector('[role="alert"]', { state: "detached" });
    await page.waitForSelector("fieldset:enabled");
  };
  const add = async (address: string) => {
    await tabTo("Add MCP server");
    page.once("dialog", dialog => dialog.accept(address));
    await page.keyboard.press("Enter");
  };
  try {
    await add("https://mint.example.org/" + "m".repeat(90));
    await page.getByText("Couldn’t verify the result. Refresh before trying again.").waitFor();
    expect(changes).toEqual([]);
    for (const address of [fern, mint]) {
      await add(address);
      await allow(address);
      await page.getByRole("heading", { name: "MCP · " + address }).waitFor();
    }
    await add(fern);
    await page.getByText("Couldn’t verify the result. Refresh before trying again.").waitFor();
    expect(changes).toEqual([fern, mint]);
    await reconnect(0);
    await tabTo("Refresh accounts");
    await page.keyboard.press("Enter");
    await page.waitForSelector("fieldset:enabled");
    expect((await db("connected_accounts", { u: user, op: "read", a: {} })).id).toBeUndefined();
    // Expiry currently reports a generic failure. A fresh list offers sign-in.
    await tabTo("Refresh accounts");
    await page.keyboard.press("Enter");
    await button(page, "Sign in to Executor for accounts").waitFor();
    expect(await page.getByRole("article").count()).toBe(0);
    await tabTo("Sign in to Executor for accounts");
    // Simulate return from a successful same-person callback.
    await page.close();
    await reconnect();
    page = await open();
    await page.getByRole("heading", { name: "MCP · " + mint }).waitFor();
    expect(await page.getByRole("region").evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.emulateMedia({ forcedColors: "active", reducedMotion: "reduce" });
    await tabTo("Disconnect");
    expect(await page.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle)).toBe("solid");
    await page.keyboard.press("Enter");
    await allow(fern);
    await page.getByText("Account disconnected.").waitFor();
    await page.close();
    page = await open();
    await page.getByRole("heading", { name: "MCP · " + mint }).waitFor();
    expect(await page.getByRole("article").count()).toBe(1);
    expect(changes).toEqual([fern, mint, "remove fern"]);
  } finally { await page.close(); }
}, 20000);

test("sign-out keeps the warning until retry confirms revocation", async () => {
  let attempts = 0;
  const page = await mount(390, async command => {
    if (command.op === "list") return { services: [] };
    if (command.op !== "signOut") throw Error();
    if (!attempts && !command.challenge) return { challenge: "one" };
    return { revoked: ++attempts === 2 };
  });
  try {
    await button(page, "Sign out of account management").click();
    await button(page, "Yes, allow once").click();
    await page.getByText("Disconnected here. Remove Tempo in Executor to revoke its grant.").waitFor();
    await button(page, "Try again").click();
    await page.getByText("Signed out of account management.").waitFor();
    expect(await page.getByRole("alert").count()).toBe(0);
    expect(attempts).toBe(2);
  } finally { await page.close(); }
});

for (const action of ["Read from Garden", "Disconnect"]) {
  test("stale screen asks for sign-in on " + action, async () => {
    const page = await mount(390, command =>
      command.op === "list" ? { services: [service] } : { signIn: true });
    try {
      await button(page, action).first().click();
      await page.getByText("Sign in again to manage accounts.").waitFor({ timeout: 2000 });
      expect(await button(page, "Sign in to Executor for accounts").isVisible()).toBe(true);
      expect(await page.getByText(/No results|Account disconnected/).count()).toBe(0);
    } finally { await page.close(); }
  });
}
