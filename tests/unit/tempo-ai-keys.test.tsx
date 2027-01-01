import { acknowledgedAccounts } from "./first-words-fixture";
acknowledgedAccounts();
// Contract P04: bring-your-own AI keys (Tempo Flow TRD §4.3).
import { describe, expect, mock, test } from "bun:test";
import { createElement } from "../../apps/web/node_modules/react";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";
import {
  ByokError,
  checkBaseUrl,
  hintOf,
  open,
  parseModels,
  seal,
  serverKey,
  userEndpointResolver,
} from "../../apps/web/lib/ai/byok";
import { chat, type ProviderDeps } from "../../apps/web/lib/ai/provider";
import { AiKeysView, type AiKeysViewProps } from "../../apps/web/components/settings/AiKeys";
import { LocaleProvider } from "../../apps/web/components/providers/LocaleProvider";

const view = (props: AiKeysViewProps) =>
  renderToStaticMarkup(createElement(LocaleProvider, null, createElement(AiKeysView, props)));
import { aiKeys } from "../../apps/web/lib/server/ops/ai-keys";

const SERVER_KEY = Buffer.alloc(32, 7).toString("base64");
const ENV = { BYOK_ENCRYPTION_KEY: SERVER_KEY };
const TEST_KEY = "sk-test-SECRET-value-1234abcd";
const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";

type Row = {
  id: string;
  user_id: string;
  provider: string;
  label: string;
  base_url: string;
  models: string[];
  sealed: string | null;
  hint: string;
  created: number;
  deleted: boolean;
};

/** An in-memory stand-in for the ai_key(u, op, a) database function, same rules. */
function fakeDb() {
  const rows: Row[] = [];
  let clock = 0;
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const db = async (name: string, args: Record<string, unknown>) => {
    calls.push({ name, args });
    const u = String(args.u);
    const a = args.a as Record<string, unknown>;
    const live = rows.filter((r) => r.user_id === u && !r.deleted);
    const withSecret = (r: Row | undefined) =>
      r ? { key: { id: r.id, provider: r.provider, base_url: r.base_url, models: r.models, sealed: r.sealed } } : { key: null };
    switch (args.op) {
      case "add":
        if (live.length >= 20) return { full: true };
        rows.push({
          id: String(a.id),
          user_id: u,
          provider: String(a.provider),
          label: String(a.label),
          base_url: String(a.base_url),
          models: a.models as string[],
          sealed: String(a.sealed),
          hint: String(a.hint),
          created: ++clock,
          deleted: false,
        });
        return { id: a.id };
      case "list":
        return {
          keys: [...live]
            .sort((x, y) => y.created - x.created)
            .map((r) => ({ id: r.id, provider: r.provider, label: r.label, base_url: r.base_url, models: r.models, hint: r.hint, created_at: r.created })),
        };
      case "remove": {
        const r = live.find((x) => x.id === a.id);
        if (r) {
          r.deleted = true;
          r.sealed = null;
        }
        return { removed: Boolean(r) };
      }
      case "get":
        return withSecret(live.find((x) => x.id === a.id));
      case "resolve":
        return withSecret([...live].sort((x, y) => y.created - x.created).find((x) => x.models.includes(String(a.model))));
    }
    throw Error("bad op");
  };
  return { db, rows, calls };
}

let n = 0;
const newId = () => `00000000-0000-4000-9000-${String(++n).padStart(12, "0")}`;

describe("byok sealing", () => {
  test("seal and open round trip; another user or row cannot open it", async () => {
    const key = await serverKey(ENV);
    const sealed = await seal(key, A, "k1", TEST_KEY);
    expect(sealed).not.toContain(TEST_KEY);
    expect(await open(key, A, "k1", sealed)).toBe(TEST_KEY);
    await expect(open(key, B, "k1", sealed)).rejects.toBeInstanceOf(ByokError);
    await expect(open(key, A, "k2", sealed)).rejects.toBeInstanceOf(ByokError);
  });

  test("a missing or short server key fails closed", async () => {
    await expect(serverKey({})).rejects.toMatchObject({ code: "no_server_key" });
    await expect(serverKey({ BYOK_ENCRYPTION_KEY: Buffer.alloc(16).toString("base64") })).rejects.toMatchObject({
      code: "no_server_key",
    });
  });

  test("hint is the last 4 characters only", () => {
    expect(hintOf(TEST_KEY)).toBe("abcd");
  });

  test("custom URLs: https, public, no gateways", () => {
    expect(checkBaseUrl("https://llm.example.com/v1/")).toBe("https://llm.example.com/v1");
    for (const bad of [
      "http://llm.example.com/v1",
      "https://127.0.0.1/v1",
      "https://169.254.169.254/latest",
      "https://localhost:8080",
      "https://10.0.0.5",
      "https://box.internal/v1",
      "https://openrouter.ai/api/v1",
      "https://user:pw@llm.example.com",
      "https://[::1]/v1",
    ]) {
      expect(() => checkBaseUrl(bad)).toThrow(ByokError);
    }
  });

  test("model list parsing", () => {
    expect(parseModels("a, b\nb ,c")).toEqual(["a", "b", "c"]);
    expect(() => parseModels(" , ")).toThrow(ByokError);
  });
});

describe("ai keys op", () => {
  test("the response never contains the key, on add or list", async () => {
    const { db, rows } = fakeDb();
    const added = await aiKeys(A, { op: "add", provider: "deepinfra", label: "Mine", key: TEST_KEY, models: "m1" }, { db, env: ENV, newId });
    expect(JSON.stringify(added)).not.toContain(TEST_KEY);
    expect(added.id).toBeString();
    const listed = await aiKeys(A, { op: "list" }, { db, env: ENV });
    const json = JSON.stringify(listed);
    expect(json).not.toContain(TEST_KEY);
    expect(json).not.toContain(rows[0]?.sealed ?? "x");
    expect(json).not.toContain("sealed");
    expect((listed.keys as { hint: string }[])[0]?.hint).toBe("abcd");
    // What is stored is sealed, not the key.
    expect(rows[0]?.sealed).not.toContain(TEST_KEY);
  });

  test("user B cannot list, test or use user A's key", async () => {
    const { db } = fakeDb();
    const added = await aiKeys(A, { op: "add", provider: "together", label: "A key", key: TEST_KEY, models: ["m1"] }, { db, env: ENV, newId });
    const listB = await aiKeys(B, { op: "list" }, { db, env: ENV });
    expect(listB.keys).toEqual([]);
    const fetchSpy = mock(async () => new Response("{}"));
    const testB = await aiKeys(B, { op: "test", id: added.id }, { db, env: ENV, fetch: fetchSpy });
    expect(testB).toEqual({ ok: false, reason: "missing" });
    expect(fetchSpy).not.toHaveBeenCalled();
    const removeB = await aiKeys(B, { op: "remove", id: added.id }, { db, env: ENV });
    expect(removeB.removed).toBe(false);
    const resolve = userEndpointResolver(db, ENV);
    expect(await resolve(B, "m1")).toBeNull();
    expect((await resolve(A, "m1"))?.apiKey).toBe(TEST_KEY);
  });

  test("a missing BYOK_ENCRYPTION_KEY makes add fail closed with a clear message", async () => {
    const { db, calls } = fakeDb();
    const out = await aiKeys(A, { op: "add", provider: "openai", label: "x", key: TEST_KEY, models: "m" }, { db, env: {}, newId });
    expect(out.code).toBe("no_server_key");
    expect(String(out.error)).toContain("server");
    expect(calls).toHaveLength(0);
  });

  test("remove clears the sealed key and hides the row", async () => {
    const { db, rows } = fakeDb();
    const added = await aiKeys(A, { op: "add", provider: "groq", label: "x", key: TEST_KEY, models: "m" }, { db, env: ENV, newId });
    expect((await aiKeys(A, { op: "remove", id: added.id }, { db, env: ENV })).removed).toBe(true);
    expect(rows[0]?.sealed).toBeNull();
    expect((await aiKeys(A, { op: "list" }, { db, env: ENV })).keys).toEqual([]);
    expect(await userEndpointResolver(db, ENV)(A, "m")).toBeNull();
  });

  test("Test sends one 1-token request with the user's key and says pass or fail", async () => {
    const { db } = fakeDb();
    const added = await aiKeys(A, { op: "add", provider: "mistral", label: "x", key: TEST_KEY, models: "m1" }, { db, env: ENV, newId });
    const seen: { url: string; body: Record<string, unknown>; auth: string }[] = [];
    const ok = mock(async (url: string, init: RequestInit) => {
      seen.push({ url, body: JSON.parse(String(init.body)), auth: String((init.headers as Record<string, string>).authorization) });
      return Response.json({ choices: [{ message: { content: "" } }] });
    });
    expect(await aiKeys(A, { op: "test", id: added.id }, { db, env: ENV, fetch: ok })).toEqual({ ok: true });
    expect(seen).toHaveLength(1);
    expect(seen[0]?.url).toBe("https://api.mistral.ai/v1/chat/completions");
    expect(seen[0]?.body.max_tokens).toBe(1);
    expect(seen[0]?.auth).toBe(`Bearer ${TEST_KEY}`);
    const denied = mock(async () => new Response("no", { status: 401 }));
    const out = await aiKeys(A, { op: "test", id: added.id }, { db, env: ENV, fetch: denied });
    expect(out).toEqual({ ok: false, reason: "auth" });
    expect(JSON.stringify(out)).not.toContain(TEST_KEY);
  });

  test("bad input and bad custom URLs are refused before anything is stored", async () => {
    const { db, calls } = fakeDb();
    const noKey = await aiKeys(A, { op: "add", provider: "openai", label: "x", key: "", models: "m" }, { db, env: ENV, newId });
    expect(noKey.code).toBe("bad_input");
    const badUrl = await aiKeys(
      A,
      { op: "add", provider: "custom", label: "x", key: TEST_KEY, models: "m", baseUrl: "https://127.0.0.1/v1" },
      { db, env: ENV, newId },
    );
    expect(badUrl.code).toBe("bad_url");
    const gateway = await aiKeys(A, { op: "add", provider: "openrouter", label: "x", key: TEST_KEY, models: "m" }, { db, env: ENV, newId });
    expect(gateway.code).toBe("bad_input");
    expect(calls).toHaveLength(0);
  });
});

describe("provider.chat with a user's key", () => {
  test("a matching model uses the user's key and marks byok=true", async () => {
    const { db } = fakeDb();
    await aiKeys(A, { op: "add", provider: "together", label: "x", key: TEST_KEY, models: "their-model" }, { db, env: ENV, newId });
    const seen: { url: string; auth: string }[] = [];
    const deps: ProviderDeps = {
      env: { ...ENV, NODE_ENV: "production", DEEPINFRA_API_KEY: "builtin-key" },
      fetch: async (url, init) => {
        seen.push({ url, auth: String((init.headers as Record<string, string>).authorization) });
        return Response.json({ choices: [{ message: { content: "hi" } }], usage: { prompt_tokens: 3, completion_tokens: 1 } });
      },
      sleep: async () => {},
      resolveUserEndpoint: userEndpointResolver(db, ENV),
    };
    const out = await chat({ userId: A, model: "their-model", intensity: "fast", messages: [{ role: "user", content: "hi" }] }, deps);
    expect(out.byok).toBe(true);
    expect(out.costUsd).toBe(0);
    expect(seen[0]?.url).toBe("https://api.together.xyz/v1/chat/completions");
    expect(seen[0]?.auth).toBe(`Bearer ${TEST_KEY}`);
    // Another model, or another user, goes to the built-in provider.
    const other = await chat({ userId: B, model: "their-model", intensity: "fast", messages: [{ role: "user", content: "hi" }] }, deps);
    expect(other.byok).toBe(false);
    expect(seen[1]?.auth).toBe("Bearer builtin-key");
  });
});

describe("Settings → AI keys screen", () => {
  test("shows only the last 4 characters, and the empty state", () => {
    const html = view({
        keys: [{ id: "k1", provider: "deepinfra", label: "Home key", base_url: "https://api.deepinfra.com/v1/openai", models: ["m1"], hint: "abcd" }],
      });
    expect(html).toContain("…abcd");
    expect(html).toContain("Home key");
    expect(html).toContain('type="password"');
    expect(html).not.toContain(TEST_KEY);
    const empty = view({ keys: [] });
    expect(empty).toContain('data-testid="aik-empty"');
  });

  test("a form error is announced", () => {
    const html = view({ keys: [], formError: "aik.err.noServerKey" });
    expect(html).toContain('role="alert"');
    expect(html).toContain("server is not set up");
  });
});

test("one pending key test holds both test buttons", () => {
  const keys = ["first", "second"].map(id => ({
    id, provider: "deepinfra", label: id, base_url: "", models: ["m1"], hint: "abcd",
  }));
  const html = view({ keys, test: { id: "first", state: "testing" } });
  expect(html.match(/<button[^>]*aria-describedby=[^>]*aria-disabled="true"/g)).toHaveLength(2);
});
