// Tests of the keys area. Its wave 3 branch adds to this file.
import { afterAll, describe, expect, spyOn, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "../../apps/web/node_modules/next/server";
import { createElement } from "../../apps/web/node_modules/react";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";
import { Provider, why } from "../../apps/web/components/flow/AiKeys";
import { PROVIDER_IDS } from "../../apps/web/components/settings/AiKeys";
import { chatWithBudget, type UsageRow } from "../../apps/web/lib/ai/budget";
import { ByokError, checkAddress, checkBaseUrl, PRESETS, userEndpointResolver } from "../../apps/web/lib/ai/byok";
import { keysReplies, practiceProvider } from "../../apps/web/lib/ai/fakes/keys";
import { en } from "../../apps/web/lib/i18n-groups/ai-keys";
import { aiKeys, aiKeysRoute } from "../../apps/web/lib/server/ops/ai-keys";
import { keys, type ProviderRow, providerRows } from "../../apps/web/lib/server/ops/flow/keys";
import { flowRoute } from "../../apps/web/lib/server/ops/flow/proposals";
import { betaProxy } from "../../apps/web/proxy";

test("keys sends its operations to its own SQL function, for the owner it was given", async () => {
  const calls: unknown[] = [];
  await keys({
    u: "owner",
    op: "anything",
    input: { id: "1" },
    db: async (name, args) => {
      calls.push([name, args]);
      return {};
    },
  });
  expect(calls).toEqual([["flow_keys", { u: "owner", op: "anything", a: { id: "1" } }]]);
  for (const key of Object.keys(keysReplies)) expect(key).toStartWith("tool:keys-");
});

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const ENV = { BYOK_ENCRYPTION_KEY: Buffer.alloc(32, 9).toString("base64") };
// Invented. The stand-in below knows them, and no real provider does.
const RIGHT = "invented-right-key-aa11";
const RIGHT2 = "invented-right-key-bb22";
const WRONG = "invented-wrong-key-cc33";
type Input = Record<string, unknown>;

/** The rules of the ai_key function, in memory. insforge/tests/keys-wave3.sql checks the real one. */
function store() {
  const rows: Input[] = [];
  const calls: Input[] = [];
  const state = { broken: false };
  const db = async (name: string, { u, op, a: raw }: Input): Promise<Input> => {
    const a = raw as Input;
    calls.push({ name, u, op, a });
    if (state.broken) throw Error("the database is away");
    const live = rows.filter((r) => r.u === u && !r.deleted);
    const row = live.find((r) => r.id === a.id);
    if (name === "flow_keys") return { keys: live.map((r) => ({ id: r.id, provider: r.provider, label: r.label, hint: r.hint, models: r.models, createdAt: 1 })) };
    if (op === "add") {
      if (!row) rows.unshift({ ...a, u, version: 1 });
      return { id: a.id };
    }
    if (op === "list") return { keys: live.map(({ sealed: _, ...r }) => r) };
    if (op === "get") return { key: row ?? null };
    if (op === "resolve") return { key: live.find((r) => (r.models as string[]).includes(String(a.model))) ?? null };
    if (!row) return { missing: true, removed: false };
    if (a.version !== undefined && a.version !== row.version) return { stale: true };
    Object.assign(row, { version: Number(row.version) + 1 }, op === "remove" ? { deleted: true, sealed: null } : { sealed: a.sealed, hint: a.hint });
    return op === "remove" ? { removed: true } : { id: a.id, hint: a.hint };
  };
  return { db, rows, calls, state };
}

/** Plays the provider on this machine. The path picks how it behaves. */
const hits: { path: string; auth: string | null }[] = [];
const RAW = "raw provider words 7f3e";
const standIn = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  async fetch(request) {
    const { pathname } = new URL(request.url);
    const auth = request.headers.get("authorization");
    hits.push({ path: pathname, auth });
    const [, kind] = pathname.split("/");
    if (kind === "redirect") return Response.redirect(`http://127.0.0.1:${standIn.port}/landed/chat/completions`, 307);
    if (kind === "page") return new Response("<html>welcome</html>", { headers: { "content-type": "text/html" } });
    if (/^\d+$/.test(kind)) return Response.json({ error: { message: RAW } }, { status: Number(kind) });
    if (kind === "badkey400") return Response.json({ error: `${RAW}: Incorrect API key provided: ${auth}` }, { status: 400 });
    if (![`Bearer ${RIGHT}`, `Bearer ${RIGHT2}`].includes(auth ?? "")) return Response.json({ error: { message: `${RAW} ${auth}` } }, { status: 401 });
    const { model } = (await request.json()) as { model: string };
    if (model !== "m1") return Response.json({ error: { message: RAW } }, { status: 404 });
    return Response.json({ choices: [{ message: { role: "assistant", content: "Hi" } }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
  },
});
afterAll(() => standIn.stop(true));
const to = (kind: string) => (_url: string, init: RequestInit) => fetch(`http://127.0.0.1:${standIn.port}/${kind}/chat/completions`, init);
const outside = async () => ["93.184.215.14"];

async function saved(s: ReturnType<typeof store>, u = A, more: Input = {}) {
  const out = await aiKeys(u, { op: "add", provider: "xai", label: "Mine", key: RIGHT, models: "m1", ...more }, { db: s.db, env: ENV });
  return String(out.id);
}

describe("replace", () => {
  test("changes the key and its last 4 characters. The row, name and models stay", async () => {
    const s = store();
    const id = await saved(s);
    const was = { ...s.rows[0] };
    const out = await aiKeys(A, { op: "replace", id, key: RIGHT2 }, { db: s.db, env: ENV });
    expect(out).toEqual({ id, hint: "bb22" });
    expect(s.rows).toHaveLength(1);
    expect(s.rows[0]).toMatchObject({ id, label: was.label, models: was.models, provider: was.provider, base_url: was.base_url });
    expect((await userEndpointResolver(s.db, ENV)(A, "m1"))?.apiKey).toBe(RIGHT2);
    expect(JSON.stringify(s.calls)).not.toContain(RIGHT2);
  });
  test("tests nothing by itself", async () => {
    const s = store();
    const id = await saved(s);
    const before = hits.length;
    await aiKeys(A, { op: "replace", id, key: WRONG }, { db: s.db, env: ENV, fetch: to("ok") });
    expect(hits).toHaveLength(before);
  });
  test("when sealing or saving fails, the old key stays and works", async () => {
    const s = store();
    const id = await saved(s);
    const calls = s.calls.length;
    expect((await aiKeys(A, { op: "replace", id, key: RIGHT2 }, { db: s.db, env: {} })).code).toBe("no_server_key");
    expect(s.calls).toHaveLength(calls);
    s.state.broken = true;
    await expect(aiKeys(A, { op: "replace", id, key: RIGHT2 }, { db: s.db, env: ENV })).rejects.toThrow();
    s.state.broken = false;
    expect((await userEndpointResolver(s.db, ENV)(A, "m1"))?.apiKey).toBe(RIGHT);
  });
  test("an old version is stale, for replace and for remove, and changes nothing", async () => {
    const s = store();
    const id = await saved(s);
    const list = async () => ((await aiKeys(A, { op: "list" }, { db: s.db, env: ENV })).keys as { version: number }[])[0];
    const { version } = await list();
    await aiKeys(A, { op: "replace", id, key: RIGHT2, version }, { db: s.db, env: ENV });
    for (const op of ["replace", "remove"])
      expect((await aiKeys(A, { op, id, key: WRONG, version }, { db: s.db, env: ENV })).code).toBe("stale");
    expect(s.rows[0]).toMatchObject({ hint: "bb22", version: version + 1 });
    expect(await aiKeys(A, { op: "remove", id, version: (await list()).version }, { db: s.db, env: ENV })).toEqual({ removed: true });
  });
  test("another account replaces nothing, whatever owner it names", async () => {
    const s = store();
    const id = await saved(s);
    const out = await aiKeys(B, { op: "replace", id, key: RIGHT2, u: A, userId: A }, { db: s.db, env: ENV });
    expect(out.code).toBe("missing");
    expect(s.rows[0].hint).toBe("aa11");
    expect(s.calls.at(-1)?.u).toBe(B);
  });
  test.each([[""], ["two words"], ["x".repeat(4001)], [undefined], [7]])("refuses %p before anything is saved", async (key) => {
    const s = store();
    expect((await aiKeys(A, { op: "replace", id: A, key }, { db: s.db, env: ENV })).code).toBe("bad_input");
    expect((await aiKeys(A, { op: "replace", id: "x", key: RIGHT }, { db: s.db, env: ENV })).code).toBe("bad_input");
    expect(s.calls).toHaveLength(0);
  });
});

describe("add", () => {
  test("a form sent twice makes one key", async () => {
    const s = store();
    const once = "00000000-0000-4000-9000-0000000000aa";
    expect(await Promise.all([saved(s, A, { once }), saved(s, A, { once })])).toEqual([once, once]);
    expect(s.rows).toHaveLength(1);
    const bad = await aiKeys(A, { op: "add", provider: "xai", label: "x", key: RIGHT, models: "m", once: "1" }, { db: s.db, env: ENV });
    expect(bad.code).toBe("bad_input");
  });
});

describe("the Test button, against a local stand-in provider", () => {
  test.each([
    ["ok", RIGHT, "m1", { ok: true }],
    ["ok", WRONG, "m1", { ok: false, reason: "auth" }],
    ["ok", RIGHT, "m2", { ok: false, reason: "model" }],
    ["badkey400", WRONG, "m1", { ok: false, reason: "auth" }],
    ["400", RIGHT, "m1", { ok: false, reason: "model" }],
    ["403", RIGHT, "m1", { ok: false, reason: "model" }],
    ["402", RIGHT, "m1", { ok: false, reason: "limit" }],
    ["429", RIGHT, "m1", { ok: false, reason: "limit" }],
    ["500", RIGHT, "m1", { ok: false, reason: "unreachable" }],
    ["page", RIGHT, "m1", { ok: false, reason: "address" }],
    ["redirect", RIGHT, "m1", { ok: false, reason: "unreachable" }],
  ])("%s, %#", async (kind, key, models, answer) => {
    const s = store();
    const deps = { db: s.db, env: ENV, fetch: to(kind) };
    // Not saved yet, and saved.
    const fresh = await aiKeys(A, { op: "test", provider: "xai", key, models }, deps);
    expect(s.calls).toHaveLength(0);
    const id = await saved(s, A, { key, models });
    const kept = await aiKeys(A, { op: "test", id }, deps);
    expect(fresh).toEqual(answer);
    expect(kept).toEqual(answer);
    expect(JSON.stringify([fresh, kept])).not.toContain(RAW);
    expect(hits.some((h) => h.path.startsWith("/landed"))).toBe(false);
  });
  test("no connection", async () => {
    const gone = async () => Promise.reject(new TypeError(`fetch failed ${RIGHT}`));
    const out = await aiKeys(A, { op: "test", provider: "xai", key: RIGHT, models: "m1" }, { db: store().db, env: ENV, fetch: gone });
    expect(out).toEqual({ ok: false, reason: "unreachable" });
  });
  test("a new key for a saved row is tried at that row's address, and not saved", async () => {
    const s = store();
    const id = await saved(s);
    const deps = { db: s.db, env: ENV, fetch: to("ok") };
    expect(await aiKeys(A, { op: "test", id, key: WRONG }, deps)).toEqual({ ok: false, reason: "auth" });
    expect(await aiKeys(A, { op: "test", id, key: RIGHT2 }, deps)).toEqual({ ok: true });
    expect(hits.at(-1)?.auth).toBe(`Bearer ${RIGHT2}`);
    expect(s.rows[0].hint).toBe("aa11");
    expect(await aiKeys(B, { op: "test", id, key: RIGHT2 }, deps)).toEqual({ ok: false, reason: "missing" });
  });
  test("with the practice model nothing goes on the network", async () => {
    const spy = spyOn(globalThis, "fetch").mockImplementation((() => Promise.reject(Error("network"))) as never);
    try {
      const practice = (key: string, more = {}) =>
        aiKeys(A, { op: "test", provider: "custom", baseUrl: "https://llm.example.com", key, models: "m1", ...more }, { db: store().db, env: { ...ENV, AI_PROVIDER: "fake" } });
      expect(await practice(RIGHT)).toEqual({ ok: false, reason: "practice" });
      expect(await practice("tempo-practice-right-0001")).toEqual({ ok: true });
      for (const [word, because] of [["wrong", "auth"], ["model", "model"], ["limit", "limit"], ["offline", "unreachable"]])
        expect(await practice(`tempo-practice-${word}-0001`)).toEqual({ ok: false, reason: because });
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
    for (const key of ["", "right", "tempo-practice-", "tempo-practice-constructor-1"]) expect(practiceProvider(key)).toBeNull();
  });
});

describe("a custom address", () => {
  test.each([
    "https://openrouter.ai/api/v1",
    "https://OPENROUTER.ai./api/v1",
    "https://eu.openrouter.ai/api/v1",
    "https://localhost./v1",
    "https://127.1/v1",
    "https://2130706433/v1",
    "https://0x7f.0.0.1/v1",
    "https://[::ffff:127.0.0.1]/v1",
    "https://[fd00::1]/v1",
    "https://box.lan/v1",
    "https://box.home.arpa/v1",
    "https://intranet/v1",
    "https://llm.example.com/v1?to=x",
    `https://llm.example.com/${"x".repeat(300)}`,
    "ftp://llm.example.com",
    "",
  ])("%s is refused, for a test and for a save", async (baseUrl) => {
    expect(() => checkBaseUrl(baseUrl)).toThrow(ByokError);
    const s = store();
    for (const op of ["test", "add"]) {
      const out = await aiKeys(A, { op, provider: "custom", label: "x", key: RIGHT, models: "m1", baseUrl }, { db: s.db, env: ENV, fetch: to("ok"), resolve: outside });
      expect(out.code).toBe("bad_url");
    }
    expect(s.calls).toHaveLength(0);
  });
  test.each([["127.0.0.1"], ["10.1.2.3"], ["172.20.0.1"], ["192.168.1.1"], ["169.254.169.254"], ["100.64.0.1"], ["::1"], ["fe80::1"], ["fd00:ec2::254"], ["::ffff:10.0.0.1"]])(
    "a public name that points at %s is refused before anything is sent",
    async (address) => {
      const s = store();
      const before = hits.length;
      // One private address among public ones is enough.
      const resolve = async () => ["93.184.215.14", address];
      const deps = { db: s.db, env: ENV, fetch: to("ok"), resolve };
      const id = await saved(s, A, { provider: "custom", baseUrl: "https://llm.example.com/v1" });
      expect((await aiKeys(A, { op: "test", id }, deps)).code).toBe("bad_url");
      expect((await aiKeys(A, { op: "test", id, key: RIGHT2 }, deps)).code).toBe("bad_url");
      expect((await aiKeys(A, { op: "test", provider: "custom", baseUrl: "https://llm.example.com/v1", key: RIGHT, models: "m1" }, deps)).code).toBe("bad_url");
      expect(hits).toHaveLength(before);
      await expect(userEndpointResolver(s.db, ENV, resolve)(A, "m1")).rejects.toMatchObject({ code: "bad_url" });
    }
  );
  test("a public address works, and a name that is not there says no connection", async () => {
    const s = store();
    const id = await saved(s, A, { provider: "custom", baseUrl: "https://llm.example.com/v1/" });
    expect(await aiKeys(A, { op: "test", id }, { db: s.db, env: ENV, fetch: to("ok"), resolve: outside })).toEqual({ ok: true });
    expect((await userEndpointResolver(s.db, ENV, outside)(A, "m1"))?.baseUrl).toBe("https://llm.example.com/v1");
    const nowhere = () => Promise.reject(Error("ENOTFOUND"));
    expect(await checkAddress("https://llm.example.com", nowhere)).toBe(false);
    expect(await aiKeys(A, { op: "test", id }, { db: s.db, env: ENV, fetch: to("ok"), resolve: nowhere })).toEqual({ ok: false, reason: "unreachable" });
  });
  test("a chat answer is refused too, and never moves to Tempo's own key", async () => {
    const s = store();
    await saved(s, A, { provider: "custom", baseUrl: "https://llm.example.com/v1" });
    const before = hits.length;
    const recorded: UsageRow[] = [];
    const ledger = { spentToday: async () => 0, record: async (row: UsageRow) => void recorded.push(row) };
    const ask = (resolve: () => Promise<string[]>) =>
      chatWithBudget(
        { userId: A, model: "m1", intensity: "fast", messages: [{ role: "user", content: "Hi" }] },
        { ledger, deps: { env: { ...ENV, NODE_ENV: "production", DEEPINFRA_API_KEY: "invented-tempo-key" }, fetch: to("ok"), sleep: async () => {}, resolveUserEndpoint: userEndpointResolver(s.db, ENV, resolve) } }
      );
    await expect(ask(async () => ["10.0.0.1"])).rejects.toBeInstanceOf(ByokError);
    expect(hits).toHaveLength(before);
    expect((await ask(outside)).byok).toBe(true);
    expect(recorded).toMatchObject([{ byok: true, costUsd: 0, provider: "custom" }]);
  });
});

describe("the providers", () => {
  test("the list, each at the address from its own documents", () => {
    expect(PRESETS.map(({ id, baseUrl }) => [id, baseUrl])).toEqual([
      ["deepinfra", "https://api.deepinfra.com/v1/openai"],
      ["together", "https://api.together.xyz/v1"],
      ["openai", "https://api.openai.com/v1"],
      ["anthropic", "https://api.anthropic.com/v1"],
      ["google", "https://generativelanguage.googleapis.com/v1beta/openai"],
      ["mistral", "https://api.mistral.ai/v1"],
      ["groq", "https://api.groq.com/openai/v1"],
      ["xai", "https://api.grok.com/v1"],
      ["kimi", "https://api.moonshot.ai/v1"],
      ["minimax", "https://api.minimax.io/v1"],
      ["zai", "https://api.z.ai/api/paas/v4"],
      ["meta", "https://api.meta.ai/v1"],
      ["ollama", "https://ollama.com/v1"],
      ["custom", ""],
    ]);
    for (const { id, baseUrl } of PRESETS) if (id !== "custom") expect(checkBaseUrl(baseUrl)).toBe(baseUrl);
    // The older shell's form knows the same ones, by name.
    expect([...PROVIDER_IDS]).toEqual(PRESETS.map((p) => p.id) as typeof PROVIDER_IDS extends readonly (infer T)[] ? T[] : never);
    for (const id of PROVIDER_IDS) expect(en).toHaveProperty([`aik.provider.${id}`]);
  });
  test("no OpenRouter, and no sign-in anywhere", async () => {
    expect(JSON.stringify(PRESETS)).not.toMatch(/openrouter/i);
    const out = await aiKeys(A, { op: "test", provider: "openrouter", key: RIGHT, models: "m" }, { db: store().db, env: ENV, fetch: to("ok") });
    expect(out.code).toBe("bad_input");
    for (const row of providerRows([], true)) expect(row.ways).toEqual(["key"]);
  });
  test("connected first, in the shape of the contract, newest key first", async () => {
    const s = store();
    const first = await saved(s, A, { provider: "zai" });
    const second = await saved(s, A, { provider: "zai", key: RIGHT2 });
    const was = process.env.BYOK_ENCRYPTION_KEY;
    process.env.BYOK_ENCRYPTION_KEY = ENV.BYOK_ENCRYPTION_KEY;
    try {
      const ask = async (u: string) => ((await keys({ u, op: "providers", input: {}, db: s.db })) as { providers: ProviderRow[] }).providers;
      const rows = await ask(A);
      expect(rows).toHaveLength(PRESETS.length);
      expect(rows[0]).toEqual({
        id: "zai",
        name: "Z.ai",
        connected: true,
        ways: ["key"],
        keys: [
          { id: second, label: "Mine", hint: "bb22", models: ["m1"], createdAt: 1 },
          { id: first, label: "Mine", hint: "aa11", models: ["m1"], createdAt: 1 },
        ],
      });
      expect(rows.slice(1).every((r) => !r.connected && !r.keys.length)).toBe(true);
      expect((await ask(B)).some((r) => r.connected)).toBe(false);
      delete process.env.BYOK_ENCRYPTION_KEY;
      // Nothing can be saved: no way is offered.
      for (const row of await ask(A)) expect(row.ways).toEqual([]);
    } finally {
      if (was === undefined) delete process.env.BYOK_ENCRYPTION_KEY;
      else process.env.BYOK_ENCRYPTION_KEY = was;
    }
  });
  test("a key for a provider that left the list keeps its row, and can only be removed or tested", () => {
    const [row] = providerRows([{ id: A, provider: "old-one", label: "x", hint: "aa11", models: ["m"], createdAt: 1 }], true);
    expect(row).toMatchObject({ id: "old-one", connected: true, ways: [] });
  });
});

describe("the page", () => {
  const nothing = () => {};
  const act = { toggle: nothing, add: async () => true, test: nothing, replace: async () => true, remove: nothing };
  const draw = (row: Partial<ProviderRow>, more = {}) =>
    renderToStaticMarkup(
      createElement(Provider, {
        row: { id: "xai", name: "xAI", connected: false, ways: ["key"], keys: [], ...row },
        open: true,
        busy: false,
        saved: new Map(),
        act,
        ...more,
      })
    );
  const key = { id: A, label: "Work", hint: "aa11", models: ["m1"], createdAt: 1 };
  test("says the state in words, and opens", () => {
    expect(draw({}, { open: false })).toMatch(/aria-expanded="false".*Not on yet/);
    expect(draw({}, { open: false })).not.toContain("<form");
    const html = draw({ connected: true, keys: [key] });
    expect(html).toMatch(/aria-expanded="true".*Connected/);
    for (const name of ["Test Work", "Replace Work", "Remove Work"]) expect(html).toContain(`aria-label="${name}"`);
    expect(html).toContain("aa11");
  });
  test("the key field hides what is typed, and only the custom row asks for an address", () => {
    expect(draw({})).toMatch(/<input[^>]*type="password"[^>]*name="key"|<input[^>]*name="key"[^>]*type="password"/);
    expect(draw({})).not.toContain('name="address"');
    expect(draw({ id: "custom", name: "Custom" })).toContain('name="address"');
  });
  test("a way that does not work is not shown", () => {
    const html = draw({ ways: [] });
    expect(html).not.toContain("<form");
    expect(html).toContain("can’t be saved on this copy");
    for (const id of ["openai", "anthropic", "xai"]) expect(draw({ id })).not.toMatch(/sign in|log in|subscription/i);
  });
  test("each reason has its own plain words, with nothing from outside in them", () => {
    const words = ["auth", "model", "limit", "address", "unreachable", "missing", "stale"].map((code) => why(code, "m1"));
    expect(new Set(words).size).toBe(7);
    expect(why("model", "m1")).toContain("m1");
    for (const odd of ["constructor", RAW, undefined, 7]) expect(why(odd)).toBe("That didn’t work this time. Try again in a moment.");
  });
});

describe("the doors", () => {
  const origin = "https://beta.example.invalid";
  const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    new NextRequest(origin + path, { method: "POST", headers: { "content-type": "application/json", "x-tempo-session": "1", ...headers }, body: JSON.stringify(body) });
  test("the owner comes from the session, and the codes have their own status", async () => {
    const s = store();
    const id = await saved(s);
    const as = (u: string | null) => async () => u;
    expect((await aiKeysRoute(post("/api/ai-keys", { op: "list" }), s.db, as(null))).status).toBe(403);
    expect((await aiKeysRoute(post("/api/ai-keys", { op: "list" }, { "sec-fetch-site": "cross-site" }), s.db, as(A))).status).toBe(403);
    const theirs = await aiKeysRoute(post("/api/ai-keys", { op: "remove", id, u: A }), s.db, as(B));
    expect(await theirs.json()).toEqual({ removed: false });
    expect((await flowRoute(post("/api/flow/keys", { op: "providers", u: A }), keys, s.db, as(B))).status).toBe(200);
    expect(s.calls.slice(-2).every((c) => c.u === B)).toBe(true);
  });
  test("a key never comes back or goes in a log, whatever fails", async () => {
    const said: unknown[] = [];
    const spies = (["log", "warn", "error", "info", "debug"] as const).map((name) => spyOn(console, name).mockImplementation((...a: unknown[]) => void said.push(a)));
    const was = process.env.BYOK_ENCRYPTION_KEY;
    process.env.BYOK_ENCRYPTION_KEY = ENV.BYOK_ENCRYPTION_KEY;
    try {
      const s = store();
      const ask = async (body: unknown) => {
        const r = await aiKeysRoute(post("/api/ai-keys", body), s.db, async () => A);
        said.push(await r.text(), [...r.headers]);
        return r.status;
      };
      const form = { provider: "xai", label: "Mine", key: RIGHT, models: "m1" };
      expect(await ask({ op: "add", ...form, once: A })).toBe(200);
      expect(await ask({ op: "replace", id: A, key: RIGHT2, version: 9 })).toBe(409);
      expect(await ask({ op: "replace", id: B, key: RIGHT2 })).toBe(404);
      expect(await ask({ op: "test", id: A, key: RIGHT2 })).toBe(200);
      expect(await ask({ op: "list" })).toBe(200);
      s.state.broken = true;
      expect(await ask({ op: "replace", id: A, key: RIGHT2 })).toBe(503);
      expect(await ask({ op: "add", ...form })).toBe(503);
      const all = JSON.stringify(said);
      for (const secret of [RIGHT, RIGHT2, String(s.rows[0].sealed)]) expect(all).not.toContain(secret);
    } finally {
      if (was === undefined) delete process.env.BYOK_ENCRYPTION_KEY;
      else process.env.BYOK_ENCRYPTION_KEY = was;
      for (const spy of spies) spy.mockRestore();
    }
  });
  test("only /api/ai-keys gets a key from the page", () => {
    const page = readFileSync(join(import.meta.dir, "../../apps/web/components/flow/AiKeys.tsx"), "utf8");
    expect([...page.matchAll(/fetch\("([^"]+)"/g)].map((m) => m[1])).toEqual(["/api/ai-keys"]);
    expect([...page.matchAll(/callFlow<[^(]*\((.+)\)/g)].map((m) => m[1])).toEqual(['"keys" as FlowArea, "providers"']);
  });
  test("the agent test account gets 404 for the page and both addresses, a person does not", async () => {
    const session = (legacy: string | null) => async () => ({
      user: { id: A, email: "tester@example.invalid", emailVerified: true },
      gate: { user_id: A, approval_status: "approved", is_active: true, deleted_at: null, legacy_convex_id: legacy },
    });
    for (const [path, method] of [["/settings/ai-keys", "GET"], ["/api/ai-keys", "POST"], ["/api/flow/keys", "POST"]]) {
      const ask = (legacy: string | null) => betaProxy(new NextRequest(origin + path, { method }), session(legacy));
      expect((await ask(`agent:${A}`)).status, path).toBe(404);
      expect((await ask(null)).headers.get("x-middleware-next"), path).toBe("1");
    }
  });
});
