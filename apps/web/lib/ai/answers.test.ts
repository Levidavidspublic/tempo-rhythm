import { chatOp } from "../server/ops/chat";
import { LINES } from "./dose-lines";
import { expect, test } from "bun:test";
import { acknowledgedAccounts, owner } from "../../../../tests/unit/first-words-fixture";
import { available } from "./answers";
import { voiceAudio } from "./answer-voice";
import { chatWithBudget } from "./budget";
import { discover, seal, serverKey } from "./byok";
import { jobProvider, KeyFailure } from "./job-provider";
import type { ChatInput } from "./provider";
import { aiKeys } from "../server/ops/ai-keys";
import type { Rpc } from "../server/ops/connect";

acknowledgedAccounts();
const env = { BYOK_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"), TEMPO_DEFAULT_MODEL: "sample", DEEPINFRA_API_KEY: "invented" };
const input: ChatInput = { userId: owner, messages: [{ role: "user", content: "Plan a picnic" }], intensity: "fast" };
const ledger = { spentToday: async () => 0, record: async () => {} };
const id = "10000000-0000-4000-8000-000000000003";
const model = available("chat", "openai")[0];
const choice = { id, version: 3, provider: "openai", model };
const db: Rpc = async (_, { u, op, a }) => {
  expect(u).toBe(owner);
  if (op === "list") return { choices: { chat: choice, plans: { provider: "tempo", model: "deep" }, agents: { ...choice, version: 2 } } };
  if (op !== "resolve") throw Error();
  if ((a as typeof choice).version !== 3) return { key: null };
  return { key: { id, provider: "openai", sealed: await seal(await serverKey(env), owner, id, "invented-only") } };
};
test("uses exactly the chosen key and model, never a sibling key or a fallback", async () => {
  const deps = jobProvider(db, env, "chat");
  deps.sleep = async () => {};
  const urls: string[] = [];
  deps.fetch = async (url, init) => {
    urls.push(url);
    expect(JSON.parse(String(init.body)).model).toBe(model);
    expect(JSON.parse(String(init.body)).max_completion_tokens).toBeGreaterThan(0);
    return Response.json({ choices: [{ message: { content: "Ready" } }] });
  };
  expect(await chatWithBudget(input, { deps, ledger })).toMatchObject({ model, provider: "openai", byok: true });
  expect(urls).toEqual(["https://api.openai.com/v1/chat/completions"]);
  for (const status of [401, 402, 429, 404, 503]) {
    deps.fetch = async url => { urls.push(url); return new Response(null, { status }); };
    await expect(chatWithBudget(input, { deps, ledger })).rejects.toBeInstanceOf(KeyFailure);
  }
  expect(new Set(urls).size).toBe(1);
  await expect(jobProvider(db, env, "agents").select!(owner)).rejects.toBeInstanceOf(KeyFailure);
  expect(await jobProvider(db, env, "plans").select!(owner)).toEqual({ intensity: "think" });
  expect(await jobProvider(db, env, "chat", true).select!(owner)).toEqual({ intensity: "fast" });
  expect((await deps.select!(owner)).model).toBe(model);
});
test("custom discovery pins a public destination and refuses mixed answers and redirects", async () => {
  const base = "https://example.org/v1";
  for (const url of ["http://example.org", "https://localhost", "https://[::1]", "https://127.0.0.1", base]) {
    await expect(discover(url, "invented", async () => ["8.8.8.8", "192.168.0.1"], async () => { throw Error(); })).rejects.toThrow();
  }
  const lookup = async () => ["8.8.8.8"];
  let calls = 0;
  const redirect = await discover(base, "invented", lookup, async (_, init) => {
    calls++;
    expect(init.redirect).toBe("error");
    expect(init.signal).toBeTruthy();
    return Response.redirect("https://localhost/");
  });
  expect(calls).toBe(1);
  expect(redirect.models).toBeUndefined();
  expect(await discover(base, "invented", lookup, async () => Response.json({
    data: [{ id: "sample/one" }, { id: "sample/one" }, { id: "invented" }, { id: "unexpected message" }],
  }))).toEqual({ models: ["sample/one"] });
});
test("voice only permits the supported speech endpoint", async () => {
  for (const provider of ["anthropic", "openai", "deepseek", "custom"]) {
    expect(available("voice", provider, ["sample"])).toEqual([]);
    expect((await aiKeys(owner, { ...choice, provider, op: "choose", job: "voice" }, { db, env })).code).toBe("bad_input");
  }
  const wav = Buffer.from("RIFF0000WAVEdata").toString("base64");
  const reply = await voiceAudio({ provider: "google", baseUrl: "", apiKey: "invented", byok: true }, available("voice", "google")[0], "Hello", async (url, init) => {
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/interactions");
    expect(init.redirect).toBe("error");
    return Response.json({ steps: [{ type: "model_output", content: [{ type: "audio", data: wav }] }] });
  });
  expect(reply.audio).toBe(wav);
});

test("literal crisis help comes before stale models, keys and a depleted budget", async () => {
  const calls: string[] = [];
  const result = await chatOp(owner, { op: "ask", model: "removed", text: "I am going to kill myself" }, {
    env: {},
    db: async name => { calls.push(name); return {}; },
    ledger: { spentToday: async () => 99, record: async () => { calls.push("ledger"); } },
  });
  expect(result).toMatchObject({ text: LINES.emergency[0] });
  expect(calls.filter(name => ["ledger", "ai_key", "answer_settings"].includes(name))).toEqual([]);
});

test("a key shorter than its hint cannot be saved", async () => {
  const out = await aiKeys(owner, { op: "add", provider: "google", key: "demo", label: "Example", models: ["sample"] }, { db, env });
  expect(out.code).toBe("bad_input");
});
