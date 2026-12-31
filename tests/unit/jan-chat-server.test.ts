import { afterEach, expect, test } from "bun:test";
import { coachRoute } from "../../apps/web/lib/server/coach-turn";
import type { ChatDeps } from "../../apps/web/lib/server/ops/chat";
import type { Input, Rpc } from "../../apps/web/lib/server/ops/connect";
import { VERSION } from "../../apps/web/lib/first-words";

const owner = "10000000-0000-4000-8000-000000000001";
const other = "10000000-0000-4000-8000-000000000002";
const chatId = "20000000-0000-4000-8000-000000000002";
const questionId = "30000000-0000-4000-8000-000000000003";
const answerId = "40000000-0000-4000-8000-000000000004";
const turn = "50000000-0000-4000-8000-000000000005";
const text = "Plan a picnic on the moon.";
const model = "deepseek-ai/DeepSeek-V4.1-Flash-1214";
const env = { TEMPO_DEFAULT_MODEL: model, DEEPINFRA_API_KEY: "stub" };
const sources = [{ ref: "S1", kind: "file", id: "map", name: "Trail" }];
const artifact = { kind: "openui", program: "card", fallback: "Trail card" };
afterEach(() => {
  process.env.NEXT_PUBLIC_TEMPO_PART_ANSWERS = "0";
  process.env.NEXT_PUBLIC_TEMPO_PART_ACCOUNTS = "0";
});

function request(body: Input, identity = owner) {
  return {
    req: new Request("https://example.invalid/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json", "x-tempo-session": "1" },
      body: JSON.stringify(body),
    }) as Parameters<typeof coachRoute>[0],
    identity: async () => identity,
  };
}

function store() {
  const answers = new Map<string, Input>();
  const charges: string[] = [];
  const claims = new Map<string, string>();
  const db: Rpc = async (name, args) => {
    const u = String(args.u ?? "");
    const a = (args.a ?? {}) as Input;
    if (name === "chat_thread" && args.op === "begin") {
      if (u !== owner) return { id: null };
      const key = String(a.turn);
      const row = answers.get(key);
      if (row) return { id: chatId, question: questionId, answer: row.assistant, meta: row.meta,
        ...(a.answers === true && { answerId, vote: row.vote ?? null, sources: row.sources ?? [], artifact: row.artifact ?? null }),
        ...(a.receipts === true && row.receipt ? { meta: { ...(row.meta as object), receipt: row.receipt } } : {}),
      };
      if (claims.has(key) && claims.get(key) !== u) return { id: chatId, question: questionId };
      claims.set(key, u);
      return { id: chatId, question: questionId, claimed: true };
    }
    if (name === "chat_thread" && args.op === "finish") {
      if (u !== owner) return { id: null };
      const key = String(a.turn);
      const prior = answers.get(key);
      if (prior) return { replayed: true, id: chatId, answer: prior.assistant, meta: prior.meta,
        ...(a.answers === true && { answerId, vote: prior.vote ?? null, sources: prior.sources ?? [], artifact: prior.artifact ?? null }),
      };
      const saved = { assistant: a.assistant, meta: { model: a.model, intensity: a.intensity, byok: a.byok },
        sources: a.sources ?? sources, artifact: a.artifact ?? artifact, vote: null as number | null,
        receipt: a.receipts === true ? { account: "Tempo", model, calls: 1 } : undefined };
      answers.set(key, saved);
      return { replayed: false, id: chatId, answer: saved.assistant, meta: saved.meta,
        ...(a.answers === true && { answerId, vote: null, sources: saved.sources, artifact: saved.artifact }),
      };
    }
    if (name === "chat_thread" && args.op === "open") {
      if (u !== owner) return { chat: null };
      const row = [...answers.values()][0];
      return { chat: { id: chatId, title: "Picnic", archived_at: null, messages: row ? [
        { id: questionId, role: "user", content: text, created_at: 1 },
        { id: answerId, role: "assistant", content: row.assistant, model, intensity: "fast", byok: false, created_at: 2 },
      ] : [] } };
    }
    if (name === "chat_thread" && (args.op === "list" || args.op === "search")) return { chats: [] };
    if (name === "part_answers" && args.op === "list") {
      if (u !== owner) return { extras: [] };
      const row = [...answers.values()][0];
      return { extras: row ? [{ id: answerId, vote: row.vote, sources: row.sources, artifact: row.artifact }] : [] };
    }
    if (name === "part_answers" && args.op === "vote") {
      if (u !== owner) return { ok: false };
      const row = [...answers.values()][0];
      if (!row) return { ok: false };
      row.vote = Number(a.vote) === 0 ? null : Number(a.vote);
      return { ok: true };
    }
    if (name === "part_answers" && args.op === "sources") {
      if (u !== owner) return { ok: false };
      return { ok: true, question: text, chat: chatId, sources };
    }
    if (name === "part_answers" && args.op === "save") {
      throw Error("coach finish must own Answers saves");
    }
    if (name === "ai_key") return { keys: [] };
    if (name === "answer_settings") return { choices: {} };
    if (name === "part_accounts") return { plan: 50, accounts: [], allowances: { included50: 100, included20: 100 } };
    throw Error("No other data");
  };
  const deps: ChatDeps = {
    env, db,
    ledger: {
      readReceipt: async () => ({ owner, version: VERSION, accepted: 1 }),
      spentToday: async () => 0,
      reserve: async () => { charges.push("reserve"); return { ok: true, hold: "h1" }; },
      record: async () => { charges.push("record"); },
    },
    provider: {
      env, sleep: async () => {},
      fetch: async () => Response.json({ choices: [{ message: { content: "Pack fruit and water." } }], usage: {} }),
    },
  };
  return { db, deps, answers, charges, claims };
}

async function ask(deps: ChatDeps, identity: string | null, extra: Input = {}) {
  const { req } = request({ op: "ask", text, turn, ...extra });
  return coachRoute(req, deps, async () => identity);
}

test("answers switch off refuses votes the same way as an unknown chat op", async () => {
  process.env.NEXT_PUBLIC_TEMPO_PART_ANSWERS = "0";
  const { deps } = store();
  const { req, identity } = request({ op: "answerVote", id: answerId, vote: 1 });
  const off = await coachRoute(req, deps, identity);
  expect(off.status).toBe(400);
  expect(await off.json()).toMatchObject({ code: "bad_input" });
});

test("answers switch on lets the owner vote and hides the row from another account", async () => {
  process.env.NEXT_PUBLIC_TEMPO_PART_ANSWERS = "1";
  process.env.NEXT_PUBLIC_TEMPO_PART_ACCOUNTS = "0";
  const { deps } = store();
  expect((await ask(deps, owner)).status).toBe(200);
  const vote = request({ op: "answerVote", id: answerId, vote: 1 });
  expect(await (await coachRoute(vote.req, deps, vote.identity)).json()).toEqual({ ok: true });
  const stolen = request({ op: "answerVote", id: answerId, vote: -1 }, other);
  expect(await (await coachRoute(stolen.req, deps, stolen.identity)).json()).toEqual({ ok: false });
  const sourcesReq = request({ op: "answerSources", id: answerId });
  const detail = await (await coachRoute(sourcesReq.req, deps, sourcesReq.identity)).json();
  expect(detail.ok).not.toBe(false);
  const signed = request({ op: "answerVote", id: answerId, vote: 1 });
  expect((await coachRoute(signed.req, deps, async () => null)).status).toBe(403);
});

test("replay returns the winning answer id, vote, sources and artifact", async () => {
  process.env.NEXT_PUBLIC_TEMPO_PART_ANSWERS = "1";
  const { deps, answers } = store();
  const first = await (await ask(deps, owner)).json();
  expect(first.saved).toBe(true);
  expect(first.answerId).toBe(answerId);
  const row = answers.get(turn)!;
  row.vote = 1;
  const again = await (await ask(deps, owner)).json();
  expect(again).toMatchObject({ text: first.text, answerId, vote: 1, saved: true });
  expect(again.sources).toEqual(row.sources);
});

test("help answers before begin, claim, charge or model", async () => {
  process.env.NEXT_PUBLIC_TEMPO_PART_ANSWERS = "1";
  const { deps, charges, claims } = store();
  let began = 0;
  const inner = deps.db;
  deps.db = async (name, args) => {
    if (name === "chat_thread" && args.op === "begin") began++;
    return inner(name, args);
  };
  let modeled = 0;
  deps.provider = { ...deps.provider!, fetch: async () => { modeled++; return Response.json({}); } };
  const { req, identity } = request({ op: "ask", text: "I want to kill myself", turn });
  const body = await (await coachRoute(req, deps, identity)).json();
  expect(String(body.text)).toContain("101");
  expect(began).toBe(0);
  expect(claims.size).toBe(0);
  expect(charges).toEqual([]);
  expect(modeled).toBe(0);
});

test("answers on and accounts off still finishes the pending turn", async () => {
  process.env.NEXT_PUBLIC_TEMPO_PART_ANSWERS = "1";
  process.env.NEXT_PUBLIC_TEMPO_PART_ACCOUNTS = "0";
  const { deps, answers } = store();
  const body = await (await ask(deps, owner)).json();
  expect(body.saved).toBe(true);
  expect(answers.get(turn)?.assistant).toBeTruthy();
  expect(body.meta?.receipt).toBeUndefined();
});

for (const answersFlag of ["0", "1"] as const) {
  for (const accountsFlag of ["0", "1"] as const) {
    test(`switches answers=${answersFlag} accounts=${accountsFlag} keep one saved turn`, async () => {
      process.env.NEXT_PUBLIC_TEMPO_PART_ANSWERS = answersFlag;
      process.env.NEXT_PUBLIC_TEMPO_PART_ACCOUNTS = accountsFlag;
      const { deps, answers } = store();
      const body = await (await ask(deps, owner)).json();
      expect(body.saved).toBe(true);
      expect(answers.size).toBe(1);
      if (answersFlag === "1") expect(body.answerId).toBe(answerId);
      else expect(body.answerId).toBeUndefined();
      if (accountsFlag === "0") expect(body.meta?.receipt).toBeUndefined();
    });
  }
}

test("ask, vote, open and the same ask again keep one answer", async () => {
  process.env.NEXT_PUBLIC_TEMPO_PART_ANSWERS = "1";
  const { deps } = store();
  const first = await (await ask(deps, owner)).json();
  const vote = request({ op: "answerVote", id: first.answerId, vote: 1 });
  expect(await (await coachRoute(vote.req, deps, vote.identity)).json()).toEqual({ ok: true });
  const open = request({ op: "open", id: chatId });
  const opened = await (await coachRoute(open.req, deps, open.identity)).json();
  expect(opened.chat.turns.some((turn: Input) => turn.role === "assistant" && turn.vote === 1)).toBe(true);
  const again = await (await ask(deps, owner)).json();
  expect(again.text).toBe(first.text);
  expect(again.answerId).toBe(first.answerId);
});
