import { acknowledgedAccounts } from "../../../../tests/unit/first-words-fixture";
acknowledgedAccounts();
// The person's own key: who gets the words when it cannot be opened. All keys and names are invented.
import { expect, test } from "bun:test";
import { chatWithBudget } from "./budget";
import { seal, serverKey, testEndpoint, userEndpointResolver } from "./byok";

const A = "00000000-0000-4000-8000-00000000000a";
const ID = "00000000-0000-4000-8000-0000000000b1";
const GOOD = Buffer.alloc(32, 9).toString("base64");

async function ask(env: Record<string, string>, saved: boolean) {
  const sealed = await seal(await serverKey({ BYOK_ENCRYPTION_KEY: GOOD }), A, ID, "invented-own-key");
  const db = async () => ({ key: saved ? { id: ID, provider: "openai", base_url: "https://api.openai.com/v1", models: ["m1"], sealed } : null });
  const sent: { url: string; auth: string | null }[] = [];
  const rows: unknown[] = [];
  const answer = await chatWithBudget(
    { userId: A, model: saved ? "m1" : "deepseek-ai/DeepSeek-V4.1-Flash-1214", intensity: "fast", messages: [{ role: "user", content: "A private thought" }] },
    {
      ledger: { spentToday: async () => 0, record: async (row) => void rows.push(row) },
      deps: {
        env: { NODE_ENV: "production", DEEPINFRA_API_KEY: "invented-tempo-key" },
        sleep: async () => {},
        resolveUserEndpoint: userEndpointResolver(db, env),
        fetch: async (url, init) => {
          sent.push({ url, auth: new Headers(init.headers).get("authorization") });
          return Response.json({ choices: [{ message: { content: "Hello" } }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
        },
      },
    }
  ).then((out) => out.text, (error: { code?: string }) => ({ code: error.code }));
  return { answer, sent, rows };
}

test("a saved key that cannot be opened stops the question, and never moves it to Tempo's own provider", async () => {
  for (const [env, code] of [
    [{}, "no_server_key"],
    [{ BYOK_ENCRYPTION_KEY: "" }, "no_server_key"],
    [{ BYOK_ENCRYPTION_KEY: "too-short" }, "no_server_key"],
    [{ BYOK_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString("base64") }, "sealed_broken"],
  ] as [Record<string, string>, string][])
    expect(await ask(env, true)).toEqual({ answer: { code }, sent: [], rows: [] });
});
test("the saved key is used when it opens, and without one Tempo's provider answers as before", async () => {
  expect((await ask({ BYOK_ENCRYPTION_KEY: GOOD }, true)).sent).toEqual([{ url: "https://api.openai.com/v1/chat/completions", auth: "Bearer invented-own-key" }]);
  for (const env of [{}, { BYOK_ENCRYPTION_KEY: GOOD }] as Record<string, string>[])
    expect(await ask(env, false)).toMatchObject({ answer: "Hello", sent: [{ auth: "Bearer invented-tempo-key" }] });
});
test("the Test button says yes only to an answer that a chat can read", async () => {
  const end = { provider: "custom", baseUrl: "https://llm.example.com/v1", apiKey: "invented", byok: true };
  const says = (choice: unknown) => testEndpoint(end, "m1", async () => Response.json({ choices: [choice] }));
  for (const choice of [{ message: { content: "Hi" } }, { message: { content: "" } }, { finish_reason: "length" }, { message: { content: null }, finish_reason: "length" }])
    expect(await says(choice)).toEqual({ ok: true });
  for (const choice of [{}, { message: {} }, { message: { content: null } }, { message: { content: 5 }, finish_reason: "length" }])
    expect(await says(choice)).toEqual({ ok: false, reason: "unclear" });
});
