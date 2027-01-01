import { acknowledgedAccounts } from "./first-words-fixture";
acknowledgedAccounts();
// Tests of the keys area. Its wave 3 branch adds to this file.
import { afterAll, describe, expect, spyOn, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest } from "../../apps/web/node_modules/next/server";
import { createElement } from "../../apps/web/node_modules/react";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";
import { connect, fieldFor, KeyButtons, newer, type Note, Provider, removed, submission, why } from "../../apps/web/components/flow/AiKeys";
import { errorKey, PROVIDER_IDS } from "../../apps/web/components/settings/AiKeys";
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
      const known = rows.find((r) => r.id === a.id);
      if (known) {
        // Marked and live: nobody but this form wrote the row.
        const own = !known.deleted && Boolean(known.mark);
        if (own && known.mark === a.mark) {
          known.turn = Math.max(Number(known.turn ?? 0), Number(a.turn ?? 0)) || undefined;
          return { id: a.id };
        }
        if (!own || known.provider !== a.provider || !(Number(a.turn) > Number(known.turn))) return { changed: true };
        Object.assign(known, a, { version: Number(known.version) + 1 });
        return { id: a.id, replaced: true };
      }
      rows.unshift({ ...a, u, version: 1 });
      return { id: a.id };
    }
    if (op === "list") return { keys: live.map(({ sealed: _, mark, ...r }) => ({ ...r, as_sent: Boolean(mark) })) };
    if (op === "get") return { key: row ?? null };
    if (op === "resolve") return { key: live.find((r) => (r.models as string[]).includes(String(a.model))) ?? null };
    if (!row) return { missing: true, removed: false };
    if (a.version !== undefined && a.version !== row.version) return { stale: true };
    const { version: _, ...form } = a;
    Object.assign(row, op === "remove" ? { deleted: true, sealed: null } : form, { version: Number(row.version) + 1, mark: null });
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

describe("the same form number with something else in it", () => {
  const once = "00000000-0000-4000-9000-0000000000ab";
  const add = (s: ReturnType<typeof store>, more: Input = {}) =>
    aiKeys(A, { op: "add", provider: "xai", label: "Mine", key: RIGHT, models: "m1", once, ...more }, { db: s.db, env: ENV });
  test("unchanged it is the same key, and the mark of the form tells nobody the key", async () => {
    const s = store();
    expect(await add(s)).toEqual({ id: once });
    expect(await add(s, { key: ` ${RIGHT} ` })).toEqual({ id: once });
    expect(s.rows).toHaveLength(1);
    expect(s.rows[0].mark).toMatch(/^[0-9a-f]{64}$/);
    // Another server key, person or form number gives another mark.
    const other = store();
    await aiKeys(B, { op: "add", provider: "xai", label: "Mine", key: RIGHT, models: "m1", once }, { db: other.db, env: ENV });
    expect(other.rows[0].mark).not.toBe(s.rows[0].mark);
    expect(JSON.stringify(await aiKeys(A, { op: "list" }, { db: s.db, env: ENV }))).not.toContain(String(s.rows[0].mark));
  });
  test.each([
    ["key", { key: RIGHT2 }],
    ["key with the same end", { key: "another-key-aa11" }],
    ["models", { models: "m1, m2" }],
    ["provider", { provider: "kimi" }],
    ["name", { label: "Other" }],
    ["address", { provider: "custom", baseUrl: "https://llm.example.com/v1" }],
  ])("another %s answers changed, and writes nothing", async (_name, more) => {
    const s = store();
    await add(s);
    const was = { ...s.rows[0] };
    expect((await add(s, more)).code).toBe("changed");
    expect(s.rows).toEqual([was]);
  });
  test("replace takes a whole form, all or nothing", async () => {
    const s = store();
    await add(s);
    const whole = { op: "replace", id: once, version: 1, key: RIGHT2, provider: "custom", label: "Other", models: "m2", baseUrl: "https://llm.example.com/v1" };
    const deps = { db: s.db, env: ENV };
    expect((await aiKeys(A, { ...whole, baseUrl: "https://127.0.0.1/v1" }, deps)).code).toBe("bad_url");
    expect((await aiKeys(A, { ...whole, models: "" }, deps)).code).toBe("bad_input");
    expect((await aiKeys(B, whole, deps)).code).toBe("missing");
    expect(s.rows[0]).toMatchObject({ provider: "xai", hint: "aa11", version: 1 });
    expect(await aiKeys(A, whole, deps)).toEqual({ id: once, hint: "bb22" });
    expect(s.rows).toMatchObject([{ provider: "custom", label: "Other", base_url: "https://llm.example.com/v1", models: ["m2"], hint: "bb22", version: 2 }]);
  });
});

describe("a save whose answer was lost", () => {
  const form = { provider: "xai", label: "xAI", key: RIGHT, models: "m1" };
  /** The page's own calls, against the server's own code. `drop` loses the answer to the next one of that kind. */
  function wire(kind = "ok") {
    const s = store();
    const lose = { op: "", before: false };
    const call = async (op: string, input: Input = {}) => {
      const lost = lose.op === op;
      if (lost) lose.op = "";
      if (lost && lose.before) throw Error("unavailable");
      const out = await aiKeys(A, { ...input, op }, { db: s.db, env: ENV, fetch: to(kind), resolve: outside });
      if (lost) throw Error("unavailable");
      return out as never;
    };
    const live = () => s.rows.filter((r) => !r.deleted);
    const holds = async (model: string) => (await userEndpointResolver(s.db, ENV, outside)(A, model))?.apiKey;
    return { s, lose, call, live, holds };
  }
  async function lost(before = false, sent: Input = form) {
    const w = wire();
    Object.assign(w.lose, { op: "add", before });
    const mine = submission();
    await expect(connect(mine, sent, w.call)).rejects.toThrow();
    expect(w.live()).toHaveLength(before ? 0 : 1);
    return { ...w, mine };
  }
  test("the same form again is the same key", async () => {
    const { call, mine, live, holds } = await lost();
    const out = await connect(mine, form, call);
    expect(out.said).toEqual({ text: "Connected. The key works." });
    // The number belongs to the open form. The page ends that form, and the next one has its own.
    expect(out.next.id).toBe(mine.id);
    expect(live()).toMatchObject([{ version: 1 }]);
    expect(await holds("m1")).toBe(RIGHT);
  });
  const own = { ...form, provider: "custom", baseUrl: "https://first.example.com/v1" };
  test.each([
    ["key", form, { key: RIGHT2 }],
    ["model list", form, { models: "m1, second" }],
    ["address", own, { baseUrl: "https://llm.example.com/v1" }],
  ])("with another %s, the new form takes its place, and the page says so", async (_name, was, more) => {
    const { call, mine, live, holds } = await lost(false, was);
    const now = { ...was, ...more };
    const out = await connect(mine, now, call);
    expect(out.said?.text).toBe("Connected. What you sent before was saved too, and this took its place. The key works.");
    expect(live()).toHaveLength(1);
    expect(live()[0]).toMatchObject({ provider: now.provider, models: now.models.split(", "), hint: now.key.slice(-4), version: 2 });
    if ("baseUrl" in now) expect(live()[0].base_url).toBe(now.baseUrl);
    expect(await holds("m1")).toBe(now.key);
  });
  test.each([
    ["provider", { provider: "kimi" }],
    ["provider, at an address", { provider: "custom", baseUrl: "https://llm.example.com/v1" }],
  ])("with another %s, nothing is written, however often it is sent", async (_name, more) => {
    const { s, call, mine, holds } = await lost();
    const was = structuredClone(s.rows);
    for (let i = 0; i < 2; i++) {
      const out = await connect(mine, { ...form, ...more, key: RIGHT2 }, call);
      expect(out).toMatchObject({ stays: true, said: { wrong: true }, next: { id: mine.id, spent: true } });
      expect(out.said?.text).toContain("Nothing was saved now.");
      expect(s.rows).toEqual(was);
    }
    expect(await holds("m1")).toBe(RIGHT);
  });
  test("when it was never saved, the new form is a new save", async () => {
    const { call, mine, live, holds } = await lost(true);
    const out = await connect(mine, { ...form, key: RIGHT2 }, call);
    expect(out.said?.text).toBe("Connected. The key works.");
    expect(live()).toMatchObject([{ hint: "bb22", version: 1 }]);
    expect(await holds("m1")).toBe(RIGHT2);
  });
  test("the first save arrives after the second: still one key, and the last one typed", async () => {
    const { s, call, mine, live, holds } = await lost(true);
    await connect(mine, { ...form, key: RIGHT2 }, call);
    expect((await aiKeys(A, { ...form, op: "add", once: mine.id }, { db: s.db, env: ENV })).code).toBe("changed");
    expect(live()).toHaveLength(1);
    expect(await holds("m1")).toBe(RIGHT2);
  });
  test("a new key that does not work replaces nothing, and the page says that the first one is there", async () => {
    const { call, mine, live, holds } = await lost();
    const out = await connect(mine, { ...form, key: WRONG }, call);
    expect(out).toMatchObject({ stays: true, said: { wrong: true, field: "key" } });
    expect(out.said?.text).toContain("What you sent before was saved after all");
    expect(out.said?.text).not.toContain("Nothing was saved");
    expect(await holds("m1")).toBe(RIGHT);
    // The next try still takes its place.
    await connect(out.next, { ...form, key: RIGHT2 }, call);
    expect(live()).toMatchObject([{ hint: "bb22", version: 2 }]);
  });
  test.each([["0", ["test"]], ["1", ["add"]]])("with somebody else signed in it says so, once, also after a lost answer (accounts %s)", async (on, asked) => {
    const before = process.env.NEXT_PUBLIC_TEMPO_PART_ACCOUNTS;
    process.env.NEXT_PUBLIC_TEMPO_PART_ACCOUNTS = on;
    try {
      const ops: string[] = [];
      const call = async (op: string) => { ops.push(op); return { code: "session" }; };
      const out = await connect({ ...submission(), lost: true }, form, call);
      expect(out).toMatchObject({ code: "session" });
      expect(out.said).toBeUndefined();
      expect(ops).toEqual(asked);
      expect(why(out.code)).toStartWith("Somebody else is signed in now.");
    } finally {
      if (before === undefined) delete process.env.NEXT_PUBLIC_TEMPO_PART_ACCOUNTS;
      else process.env.NEXT_PUBLIC_TEMPO_PART_ACCOUNTS = before;
    }
  });
  test("when nothing was saved, the page says that", async () => {
    const { call, mine } = await lost(true);
    const out = await connect(mine, { ...form, key: WRONG }, call);
    expect(out.said?.text).toContain("Nothing was saved.");
    expect(out.stays).toBe(false);
  });
  test("the answer to the replacement is lost too: one key, the last one typed", async () => {
    const { call, lose, mine, live, holds } = await lost();
    Object.assign(lose, { op: "add", before: false });
    await expect(connect(mine, { ...form, key: RIGHT2 }, call)).rejects.toThrow();
    const out = await connect(mine, { ...form, key: RIGHT2, models: "m1, third" }, call);
    expect(out.said?.wrong).toBeUndefined();
    expect(live()).toMatchObject([{ hint: "bb22", models: ["m1", "third"] }]);
    expect(await holds("third")).toBe(RIGHT2);
  });
  const edits: [string, Input][] = [["unchanged", {}], ["with another key", { key: RIGHT2 }], ["with other models", { models: "m1, second" }], ["with another provider", { provider: "kimi" }]];
  const KEY_ONLY = "The key you sent before was changed somewhere else. Nothing was saved now. To use what you typed, press Replace on that key.";
  const MORE_THAN_KEY =
    "The key you sent before was changed somewhere else. Nothing was saved now. Replace on that key changes only the key; its models stay: m1. To use what you typed, press “Save it as a new key”.";
  describe.each(edits)("somebody else was there after it, and the form comes again %s", (name, more) => {
    test("replaced elsewhere: nothing is written, however often it is sent", async () => {
      const { s, call, mine, live } = await lost();
      await aiKeys(A, { op: "replace", id: mine.id, key: "their-key-ee55", version: 1 }, { db: s.db, env: ENV });
      const was = structuredClone(s.rows);
      let next = mine;
      const words = name === "unchanged" || name === "with another key" ? KEY_ONLY : MORE_THAN_KEY;
      for (let i = 0; i < 3; i++) {
        const out = await connect(next, { ...form, ...more }, call);
        expect(out).toMatchObject({ stays: true, said: { wrong: true }, next: { id: mine.id, spent: true } });
        expect(out.said?.text).toBe(words);
        next = out.next;
      }
      expect(s.rows).toEqual(was);
      expect(live()).toMatchObject([{ hint: "ee55", version: 2 }]);
    });
    test("removed elsewhere: it stays gone, until the person says that it is a new key", async () => {
      const { s, call, mine, live } = await lost();
      await aiKeys(A, { op: "remove", id: mine.id, version: 1 }, { db: s.db, env: ENV });
      const was = structuredClone(s.rows);
      const out = await connect(mine, { ...form, ...more }, call);
      expect(out.said).toEqual({ text: "The key you sent before was removed somewhere else. Nothing was saved now. To connect it again, press “Save it as a new key”.", wrong: true });
      expect((await connect(out.next, { ...form, ...more }, call)).said).toEqual(out.said);
      expect(s.rows).toEqual(was);
      await connect(submission(), { ...form, ...more }, call);
      expect(live()).toHaveLength(1);
      expect(live()[0].id).not.toBe(mine.id);
    });
  });
  test("a wrong key after somebody else's change does not say that the first one is still there", async () => {
    const { s, call, mine } = await lost();
    await aiKeys(A, { op: "replace", id: mine.id, key: "their-key-ee55", version: 1 }, { db: s.db, env: ENV });
    const out = await connect(mine, { ...form, key: WRONG }, call);
    expect(out.said?.text).toContain("The key you sent before was changed somewhere else. Nothing was saved now.");
    expect(out.said?.text).not.toContain("until a new try works");
    expect(out.stays).toBe(true);
  });
  test("a save whose list cannot be read keeps the form id, so a second press makes no second row", async () => {
    const { call, live } = wire();
    const mine = submission();
    const first = await connect(mine, form, call);
    expect(first.said?.text).toBe("Connected. The key works.");
    expect(live()).toHaveLength(1);
    // The page keeps this id until the list was read. Sending the same form again is still one row.
    const again = await connect(mine, form, call);
    expect(again.said?.wrong).toBeUndefined();
    expect(live()).toHaveLength(1);
    const page = readFileSync(join(import.meta.dir, "../../apps/web/components/flow/AiKeys.tsx"), "utf8");
    expect(page).toContain("Connected. The list could not be read. Read it again");
    expect(page).toContain("Read it again");
  });
  test("an older send that arrives last changes nothing, also after a send that was not needed", async () => {
    const { s, call, mine, live, holds } = await lost();
    const late = (turn: number) => aiKeys(A, { ...form, op: "add", key: RIGHT2, once: mine.id, turn }, { db: s.db, env: ENV });
    // Send 2 is still on its way when send 3, the first form again, is answered.
    mine.turn = 2;
    expect((await connect(mine, form, call)).said?.text).toBe("Connected. The key works.");
    expect((await late(2)).code).toBe("changed");
    expect(live()).toMatchObject([{ hint: "aa11", version: 1 }]);
    expect(await holds("m1")).toBe(RIGHT);
  });
  test("both at once: one of the two is told, whoever is first", async () => {
    for (const first of ["form", "tab"]) {
      const { s, call, mine, live } = await lost();
      const form2 = () => connect(mine, { ...form, models: "m1, second" }, call);
      const tab = () => aiKeys(A, { op: "replace", id: mine.id, key: RIGHT2, version: 1 }, { db: s.db, env: ENV });
      const [a, b] = first === "form" ? [await form2(), await tab()] : (await Promise.all([tab(), form2()])).reverse() as [Awaited<ReturnType<typeof form2>>, Input];
      expect(live()).toHaveLength(1);
      expect(live()[0].version).toBe(2);
      expect([Boolean(a.said?.wrong), b.code]).toEqual(first === "form" ? [false, "stale"] : [true, undefined]);
      expect(live()[0].hint).toBe(first === "form" ? "aa11" : "bb22");
    }
  });
  test.each([[0], [-1], [1.5], ["2"], [1e9], [null]])("the count of sends is a small whole number, not %p", async (turn) => {
    const s = store();
    expect((await aiKeys(A, { ...form, op: "add", once: A, turn }, { db: s.db, env: ENV })).code).toBe("bad_input");
    expect(s.calls).toHaveLength(0);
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
  // Every one of these says HTTP 200.
  const good = { choices: [{ index: 0, message: { role: "assistant", content: "Hi" }, finish_reason: "length" }] };
  test.each([
    ["a yes", good, null],
    ["a yes with empty text", { choices: [{ message: { content: "" } }], usage: { completion_tokens: 1 } }, null],
    ["a yes that says there is no error", { ...good, error: null }, null],
    ["a wrong key, in words", { error: { message: "Invalid API key" } }, "auth"],
    ["a wrong key, as a plain text", { error: "Incorrect API key provided" }, "auth"],
    ["a wrong key, by number", { error: { message: RAW, code: 401 } }, "auth"],
    ["a wrong key, in a list", [{ error: { message: RAW, code: 401, status: "UNAUTHENTICATED" } }], "auth"],
    ["no access to the model", { error: { message: "You do not have access to model m1", code: "model_not_found" } }, "model"],
    ["no access, by number", { error: { message: RAW, code: "403" } }, "model"],
    ["a limit", { error: { message: "You exceeded your quota for this API key", code: "insufficient_quota" } }, "limit"],
    ["a limit, by number", { error: { message: RAW, code: 429 } }, "limit"],
    ["an error nobody can place", { error: { message: RAW } }, "unclear"],
    ["an error next to choices", { ...good, error: { message: "Invalid API key" } }, "auth"],
    ["an error inside the choice", { choices: [{ error: { code: 429 }, message: { content: "" } }] }, "limit"],
    ["no choices", { id: "x", object: "chat.completion" }, "unclear"],
    ["empty choices", { choices: [] }, "unclear"],
    ["choices that are not a list", { choices: { 0: good.choices[0] } }, "unclear"],
    ["a choice that is nothing", { choices: [null] }, "unclear"],
    ["an empty object", {}, "unclear"],
    ["a list", [good], "unclear"],
    ["nothing", null, "unclear"],
    ["a cut answer", JSON.stringify(good).slice(0, -3), "unclear"],
    ["two answers in one", JSON.stringify(good) + JSON.stringify(good), "unclear"],
    ["a very long answer", JSON.stringify({ ...good, more: "x".repeat(70_000) }), "unclear"],
    ["a long answer with the error at its end", JSON.stringify({ ...good, more: "x".repeat(20_000), error: { code: 401 } }), "auth"],
    ["no answer at all", "", "address"],
    ["a page", "<html>{}</html>", "address"],
  ])("with 200: %s", async (_name, body, because) => {
    const s = store();
    const id = await saved(s);
    const answer = async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status: 200 });
    const out = await aiKeys(A, { op: "test", id, key: RIGHT2 }, { db: s.db, env: ENV, fetch: answer });
    expect(out).toEqual(because ? { ok: false, reason: because } : { ok: true });
    expect(JSON.stringify(out)).not.toContain(RAW);
    expect(s.rows[0]).toMatchObject({ hint: "aa11", version: 1 });
  });
  test("with 200, and the connection breaks in the middle: not a yes", async () => {
    const broken = new ReadableStream({
      start(out) {
        out.enqueue(new TextEncoder().encode(JSON.stringify(good)));
        out.error(new TypeError("terminated"));
      },
    });
    const out = await aiKeys(A, { op: "test", provider: "xai", key: RIGHT, models: "m1" }, { db: store().db, env: ENV, fetch: async () => new Response(broken) });
    expect(out).toEqual({ ok: false, reason: "unreachable" });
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
      for (const [word, because] of [["wrong", "auth"], ["model", "model"], ["limit", "limit"], ["offline", "unreachable"], ["hidden", "auth"], ["half", "unclear"]])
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
    "https://0177.0.0.1/v1",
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
        { ledger, deps: { env: { ...ENV, NODE_ENV: "production", DEEPINFRA_API_KEY: "invented-tempo-key" }, fetch: to("ok"), sleep: async () => {}, resolveUserEndpoint: userEndpointResolver(s.db, ENV, resolve, () => to("ok")) } }
      );
    await expect(ask(async () => ["10.0.0.1"])).rejects.toBeInstanceOf(ByokError);
    expect(hits).toHaveLength(before);
    expect((await ask(outside)).byok).toBe(true);
    expect(recorded).toMatchObject([{ byok: true, costUsd: 0, provider: "custom" }]);
  });
});

// Two processes with the same script: Node, which runs the built app, and Bun, which runs the tests.
describe("the connection to a custom address", () => {
  const dir = mkdtempSync(join(tmpdir(), "keys-send-"));
  afterAll(() => rmSync(dir, { recursive: true }));
  const web = join(import.meta.dir, "../../apps/web/lib");
  const ready = (async () => {
    await Bun.write(
      join(dir, "entry.ts"),
      `export { chat, INTENSITY_SETTINGS } from ${JSON.stringify(join(web, "ai/provider"))};
export { chatWithBudget } from ${JSON.stringify(join(web, "ai/budget"))};
import { firstWordsStore } from ${JSON.stringify(join(web, "server/first-words"))};
import { VERSION } from ${JSON.stringify(join(web, "first-words"))};
firstWordsStore.read = async (owner) => ({ owner, version: VERSION, accepted: 1 });
export { sendTo, testEndpoint, seal, serverKey, userEndpointResolver } from ${JSON.stringify(join(web, "ai/byok"))};`
    );
    const built = await Bun.build({ entrypoints: [join(dir, "entry.ts")], outdir: dir, target: "node", format: "cjs", naming: "app.cjs" });
    if (!built.success) throw Error("the bundle was not made");
    const cert = Bun.spawnSync(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", join(dir, "key.pem"), "-out", join(dir, "cert.pem"), "-days", "2", "-subj", "/CN=llm.example.com", "-addext", "subjectAltName=DNS:llm.example.com"]);
    if (!cert.success) throw Error("the certificate was not made");
    await Bun.write(join(dir, "run.cjs"), CHILD);
  })();
  test.each(["node", "bun"])("%s: one lookup, one address, the name kept, stop and time limit as before", async (runtime) => {
    await ready;
    const child = Bun.spawn([Bun.which(runtime) ?? runtime, join(dir, "run.cjs")], { env: { PATH: process.env.PATH, NODE_EXTRA_CA_CERTS: join(dir, "cert.pem"), NODE_ENV: "production" }, stdout: "pipe", stderr: "pipe" });
    const [out, err] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
    expect(err.replaceAll(/.*(Warning|--trace).*\n?/g, "")).toBe("");
    const got = JSON.parse(out);
    const PUBLIC = "93.184.215.14";
    expect(got.broke).toBeUndefined();
    expect(got.runtime).toBe(runtime);
    expect(got.chat).toEqual({ text: "Hello", byok: true, costUsd: 0, recorded: [{ byok: true, costUsd: 0, provider: "custom" }], lookups: ["llm.example.com"], to: [PUBLIC] });
    // Bun's own server does not tell which name was asked for. The certificate is checked in both (`otherName`).
    if (runtime === "node") expect(got.asked).toBe("llm.example.com");
    expect(got.seen).toEqual({ host: "llm.example.com", path: "/v1/chat/completions", auth: "Bearer invented-key", model: "m1" });
    // An address with its own port. Bun compares the certificate with the Host header, port and all, so there it is
    // refused before anything is sent. The app runs on Node.
    if (runtime === "node") expect(got.ownPort).toEqual({ answer: { ok: true }, host: "llm.example.com:8443" });
    else expect(got.ownPort).toMatchObject({ answer: { ok: false } });
    // The name now points at this machine. Refused, and nothing is connected.
    expect(got.moved).toEqual({ code: "bad_url", lookups: 2, to: [PUBLIC], normal: 0 });
    expect(got.gone).toEqual({ code: "unavailable", to: 0, normal: 0 });
    expect(got.test).toEqual({ ok: true });
    expect(got.otherName).toEqual({ answer: { ok: false, reason: "unreachable" }, reached: 0 });
    expect(got.redirect).toEqual({ answer: { ok: false, reason: "unreachable" }, landed: 0, to: [PUBLIC] });
    expect(got.cut).toEqual({ ok: false, reason: "unreachable" });
    expect(got.refused).toEqual({ ok: false, reason: "auth" });
    expect(got.stream).toEqual(["first", "last"]);
    expect(got.stopBefore).toBe("AbortError");
    expect(got.stopDuring).toBe("AbortError");
    expect(got.stopChat).toEqual({ name: "AbortError", sent: 1 });
    expect(got.timeLimit).toEqual({ code: "timeout", sent: 2 });
    expect(got.leftOpen).toBe(0);
  }, 30_000);
});
const CHILD = String.raw`
const https = require("node:https"), dns = require("node:dns/promises"), fs = require("node:fs"), path = require("node:path");
const at = (n) => path.join(__dirname, n);
const PUBLIC = "93.184.215.14", ENV = { NODE_ENV: "production", BYOK_ENCRYPTION_KEY: Buffer.alloc(32, 9).toString("base64") };
let lookups = [], answers = [], to = [], seen = [], release, sockets = new Set();
// The machine's own name service: a public address first, this machine afterwards.
dns.lookup = async (name) => { lookups.push(name); const next = answers.length > 1 ? answers.shift() : answers[0]; if (!next) throw Error("ENOTFOUND"); return next.map((address) => ({ address })); };
// The wire: the public address is the stand-in below. Anything else is noted and goes where it says.
const real = https.request;
https.request = (options) => { if (options.lookup) throw Error("a second lookup"); to.push(options.host); return real(options.host === PUBLIC ? { ...options, host: "127.0.0.1", port: server.address().port } : options); };
const app = require("./app.cjs");
const server = https.createServer({ key: fs.readFileSync(at("key.pem")), cert: fs.readFileSync(at("cert.pem")) }, (req, res) => {
  let body = "";
  req.on("data", (d) => (body += d)).on("end", () => {
    const kind = req.url.split("/")[1];
    seen.push({ kind, host: req.headers.host, name: req.socket.servername, path: req.url, auth: req.headers.authorization, model: body && JSON.parse(body).model });
    const good = JSON.stringify({ choices: [{ message: { content: "Hello" } }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
    if (kind === "hang") return;
    if (kind === "redirect") return res.writeHead(307, { location: "/landed" }).end();
    if (kind === "401") return res.writeHead(401).end("no");
    if (kind === "cut") { res.writeHead(200, { "content-length": good.length + 50 }); res.write(good); return setTimeout(() => res.destroy(), 50); }
    if (kind === "slow") { res.writeHead(200); res.write("first"); release = () => res.end("last"); return; }
    res.writeHead(200, { "content-type": "application/json" }).end(good);
  });
});
server.on("secureConnection", (s) => { sockets.add(s); s.on("close", () => sockets.delete(s)); s.on("error", () => {}); });
server.on("tlsClientError", () => {});
const limit = (p) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(Error("it never ended")), 5000))]);
const failed = (p) => limit(p).then(() => ({ name: "it went well" }), (e) => e);
server.listen(0, "127.0.0.1", async () => {
  const got = { runtime: process.versions.bun ? "bun" : "node" };
  try {
    const sealed = await app.seal(await app.serverKey(ENV), "u", "k", "invented-key");
    let host = "llm.example.com", kind = "v1", normal = 0;
    const db = async () => ({ key: { id: "k", provider: "custom", base_url: "https://" + host + "/" + kind, models: ["m1"], sealed } });
    const find = app.userEndpointResolver(db, ENV);
    const deps = { env: { ...ENV, DEEPINFRA_API_KEY: "invented-tempo-key" }, fetch: async () => { normal++; throw Error("the normal sender"); }, sleep: async () => {}, resolveUserEndpoint: find };
    const input = { userId: "u", model: "m1", intensity: "fast", messages: [{ role: "user", content: "Hi" }] };
    const reset = (...next) => { lookups = []; to = []; seen = []; normal = 0; answers = next; };
    const recorded = [];
    const ledger = { spentToday: async () => 1e9, record: async ({ byok, costUsd, provider }) => void recorded.push({ byok, costUsd, provider }) };

    reset([PUBLIC], ["127.0.0.1"]);
    const { text, byok, costUsd } = await limit(app.chatWithBudget(input, { ledger, deps }));
    got.chat = { text, byok, costUsd, recorded, lookups: [...lookups], to: [...to] };
    const { kind: _, name, ...first } = seen[0]; got.seen = first; got.asked = name;
    got.moved = { code: (await failed(app.chatWithBudget(input, { ledger, deps }))).code, lookups: lookups.length, to: [...to], normal };
    reset(); got.gone = { code: (await failed(app.chat(input, deps))).code, to: to.length, normal };

    const tried = async () => limit(app.testEndpoint(await find("u", "m1"), "m1"));
    reset([PUBLIC], ["127.0.0.1"]); got.test = await tried();
    reset([PUBLIC]); host = "llm.example.com:8443"; got.ownPort = { answer: await tried(), host: seen[0]?.host };
    reset([PUBLIC]); host = "other.example.com"; got.otherName = { answer: await tried(), reached: seen.length }; host = "llm.example.com";
    reset([PUBLIC]); kind = "redirect"; got.redirect = { answer: await tried(), landed: seen.filter((s) => s.kind === "landed").length, to: [...to] };
    reset([PUBLIC]); kind = "cut"; got.cut = await tried();
    reset([PUBLIC]); kind = "401"; got.refused = await tried();

    const send = app.sendTo(PUBLIC), link = (k) => "https://llm.example.com/" + k;
    const words = new TextDecoder();
    let reader = (await limit(send(link("slow"), { method: "POST", body: "{}" }))).body.getReader();
    got.stream = [words.decode((await limit(reader.read())).value)]; release(); got.stream.push(words.decode((await limit(reader.read())).value));
    let stop = new AbortController(); stop.abort();
    got.stopBefore = (await failed(send(link("v1"), { method: "POST", body: "{}", signal: stop.signal }))).name;
    stop = new AbortController();
    reader = (await limit(send(link("slow"), { method: "POST", body: "{}", signal: stop.signal }))).body.getReader();
    await limit(reader.read()); setTimeout(() => stop.abort(), 30); got.stopDuring = (await failed(reader.read())).name;

    reset([PUBLIC]); kind = "hang"; stop = new AbortController(); setTimeout(() => stop.abort(), 200);
    got.stopChat = { name: (await failed(app.chat({ ...input, signal: stop.signal }, deps))).name, sent: seen.length };
    reset([PUBLIC]); app.INTENSITY_SETTINGS.fast.timeoutMs = 300;
    got.timeLimit = { code: (await failed(app.chat(input, deps))).code, sent: seen.length };
    for (let i = 0; sockets.size && i < 40; i++) await new Promise((r) => setTimeout(r, 50));
    got.leftOpen = sockets.size;
  } catch (e) { got.broke = String(e && e.stack); }
  console.log(JSON.stringify(got));
  process.exit();
});
`;

describe("the providers", () => {
  test("the list, each at the address from its own documents", () => {
    expect(PRESETS.map(({ id, baseUrl }) => [id, baseUrl])).toEqual([
      ["deepseek", "https://api.deepseek.com"],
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
  const act = { toggle: nothing, read: nothing, add: async () => ({}), test: nothing, replace: async () => true, remove: nothing };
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
  test("a failure is tied to its field, and the Models field keeps its help", () => {
    const field = (html: string, name: string) => new RegExp(`<input[^>]*name="${name}"[^>]*>`).exec(html)?.[0] ?? "";
    const invalid = (html: string, name: string) => /\saria-invalid="([^"]*)"/.exec(field(html, name))?.[1];
    // The names of the attributes themselves, on every element. Their values are left out: a class name may hold the word.
    const names = (tag: string) => [...tag.replaceAll(/="[^"]*"/g, "=").matchAll(/\s([\w:-]+)(?==|\s|\/|>)/g)].map((m) => m[1]);
    const marked = (html: string) => [...html.matchAll(/<[a-z][^>]*>/gi)].filter((m) => names(m[0]).includes("aria-invalid"));
    const aria = (html: string, name: string) => names(field(html, name)).filter((n) => n.startsWith("aria-"));
    expect(marked('<p class="aria-invalid:x"><b aria-invalid="true">')).toHaveLength(1);
    expect(aria('<input class="aria-invalid:x" name="key" aria-errormessage="x">', "key")).toEqual(["aria-errormessage"]);
    const note = (more: Partial<Note>): Note => ({ row: "xai", text: "Words.", wrong: true, ...more });
    const clean = draw({});
    expect(marked(clean)).toEqual([]);
    expect(invalid(clean, "key")).toBeUndefined();
    expect(invalid(clean, "models")).toBeUndefined();
    expect(field(clean, "models")).toContain('aria-describedby="keys-models-help"');
    const model = draw({}, { note: note({ field: "models" }) });
    expect(invalid(model, "models")).toBe("true");
    expect(field(model, "models")).toContain('aria-describedby="keys-models-help keys-note-xai"');
    expect(invalid(model, "key")).toBeUndefined();
    expect(aria(model, "key")).toEqual([]);
    expect(marked(model)).toHaveLength(1);
    expect(model).toMatch(/<output id="keys-note-xai"[^>]*>Words\./);
    const wrong = draw({}, { note: note({ field: "key" }) });
    expect(invalid(wrong, "key")).toBe("true");
    expect(field(wrong, "key")).toContain('aria-describedby="keys-note-xai"');
    expect(invalid(wrong, "models")).toBeUndefined();
    const address = draw({ id: "custom", name: "Custom" }, { note: note({ row: "custom", field: "address" }) });
    expect(invalid(address, "address")).toBe("true");
    expect(field(address, "address")).toContain('aria-describedby="keys-note-custom"');
    // Nothing is marked for good news, for a reason without a field, or for another key's news.
    for (const more of [{ wrong: false, field: "key" as const }, {}, { field: "key" as const, item: A }]) {
      const html = draw({}, { note: note(more) });
      expect(marked(html)).toEqual([]);
      expect(aria(html, "key")).toEqual([]);
      expect(invalid(html, "key")).toBeUndefined();
      expect(invalid(html, "models")).toBeUndefined();
    }
  });
  test("which field each reason is about", () => {
    const all = ["key", "models", "address"] as const;
    const of = (code: unknown, has: readonly ("key" | "models" | "address")[] = all) => fieldFor(code, [...has]);
    expect(["auth", "limit", "unclear", "bad_input", "model", "address", "bad_url", "unreachable"].map((c) => of(c))).toEqual(["key", "key", "key", "key", "models", "address", "address", "address"]);
    // Only a key is asked for on replace, and a named provider has no address to type.
    expect(of("model", ["key"])).toBe("key");
    expect(of("address", ["key", "models"])).toBe("key");
    for (const code of ["unreachable", "full", "stale", "constructor", undefined]) expect(of(code, ["key", "models"])).toBeUndefined();
  });
  test("after a removal: which key went, and Tempo's own AI only when no key is left", () => {
    expect(removed("xAI", [{ connected: false }])).toBe("Your xAI key was removed. Tempo’s own AI answers again.");
    expect(removed("xAI", [{ connected: false }, { connected: true }])).toBe("Your xAI key was removed.");
  });
  test("after somebody else's change the form offers a new key by itself, and only then", () => {
    expect(draw({})).not.toContain("Save it as a new key");
    const buttons = (apart: boolean) => renderToStaticMarkup(createElement(KeyButtons, { busy: false, apart }));
    expect(buttons(false)).not.toContain("Save it as a new key");
    const html = buttons(true);
    expect(html).toContain("Save it as a new key");
    expect(html.indexOf("Try it and connect")).toBeLessThan(html.indexOf("Save it as a new key"));
  });
  test("a form changed after a send: the words say what is saved and that the form was edited after it was sent, and only when that happened", () => {
    expect(newer({ hint: "aa11", models: ["m1", "m2"] })).toBe("Your key that ends in aa11, for m1, m2, is saved. This form was edited after you last sent it.");
    expect(draw({})).not.toContain("edited after you last sent it");
  });
  test("the replace form says that only the key changes, and which models stay", () => {
    const page = readFileSync(join(import.meta.dir, "../../apps/web/components/flow/AiKeys.tsx"), "utf8");
    expect(page).toContain("Only the key changes. Models:");
  });
  test("the older shell sends the version it showed too", () => {
    const page = readFileSync(join(import.meta.dir, "../../apps/web/components/settings/AiKeys.tsx"), "utf8");
    expect(page).toMatch(/op: "remove", id, version }/);
    expect(errorKey("stale")).toBe("aik.err.stale");
  });
  test("a way that does not work is not shown", () => {
    const html = draw({ ways: [] });
    expect(html).not.toContain("<form");
    expect(html).toContain("can’t be saved on this copy");
    for (const id of ["openai", "anthropic", "xai"]) expect(draw({ id })).not.toMatch(/sign in|log in|subscription/i);
  });
  test("each reason has its own plain words, with nothing from outside in them", () => {
    const words = ["auth", "model", "limit", "address", "unclear", "unreachable", "missing", "stale"].map((code) => why(code, "m1"));
    expect(new Set(words).size).toBe(8);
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
