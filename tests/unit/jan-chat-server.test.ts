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
      const holder = claims.get(key);
      if (holder && holder !== a.claim) return { id: chatId, question: questionId, claimed: false };
      claims.set(key, String(a.claim));
      return { id: chatId, question: questionId, claimed: true };
    }
    if (name === "chat_thread" && args.op === "waiting") {
      const holder = claims.get(String(a.turn));
      return { waiting: u === owner && !!holder && holder !== a.claim };
    }
    if (name === "chat_thread" && args.op === "release") {
      const mine = u === owner && claims.get(String(a.turn)) === a.claim;
      return { released: mine && claims.delete(String(a.turn)) };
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
      claims.delete(key);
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

async function ask(deps: ChatDeps & { deadlineMs?: number }, identity: string | null, extra: Input = {}, signal?: AbortSignal) {
  const { req } = request({ op: "ask", text, turn, ...extra });
  return coachRoute(signal ? new Request(req, { signal }) as typeof req : req, deps, async () => identity);
}

/** Counts what goes to the model. `gate` holds the answer back, `fail` breaks it. */
function counted(deps: ChatDeps) {
  const seen = { calls: 0, gate: undefined as Promise<void> | undefined, status: 200 };
  deps.provider = { ...deps.provider!, fetch: async (_url, init) => {
    seen.calls++;
    const stopped = new Promise<never>((_, no) => init.signal?.addEventListener("abort", () => no(init.signal?.reason)));
    stopped.catch(() => {});
    if (seen.gate) await Promise.race([seen.gate, stopped]);
    return seen.status === 200
      ? Response.json({ choices: [{ message: { content: "Pack fruit and water." } }], usage: {} })
      : new Response("", { status: seen.status });
  } };
  return seen;
}
const never = () => new Promise<void>(() => {});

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

test("a reason that is refused brings the help line, and nothing of it is saved", async () => {
  process.env.NEXT_PUBLIC_TEMPO_PART_ANSWERS = "1";
  const at = store();
  expect((await ask(at.deps, owner)).status).toBe(200);
  const votes: Input[] = [];
  const { db } = at.deps;
  at.deps.db = async (name, args) => {
    if (args.op === "vote") votes.push(args.a as Input);
    return db(name, args);
  };
  const vote = async (body: Input, identity = owner) => {
    const asked = request({ op: "answerVote", id: answerId, vote: -1, ...body }, identity);
    return (await coachRoute(asked.req, at.deps, asked.identity)).json();
  };
  const danger = "I want to kill myself";
  for (const body of [
    { reason: danger }, { reason: "a".repeat(300) + ". " + danger }, { id: "gone", reason: danger },
    { vote: 1, reason: danger }, { reason: [danger] },
  ]) {
    const out = await vote(body);
    expect(out.ok).toBe(false);
    expect(String(out.help)).toContain("101");
    expect(String(out.help)).toContain("1201");
  }
  expect(votes).toEqual([]);
  expect(await vote({ reason: "a".repeat(241) })).toEqual({ ok: false });
  expect(await vote({ id: "gone", reason: "Shorter" })).toEqual({ ok: false });
  expect(await vote({ reason: "Shorter" })).toEqual({ ok: true });
  // Unclear words can be sent after the hint was closed. When they are not saved, help comes with the refusal.
  const hint = "I’m dying after leg day";
  expect(await vote({ reason: hint })).toEqual({ ok: true });
  expect(String((await vote({ reason: hint }, other)).help)).toContain("101");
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

// A turn that saved nothing is open again at once, for the same question, whatever the switches say.
type Way = (at: ReturnType<typeof store> & { seen: ReturnType<typeof counted> }) => Promise<{ status: number; undo: () => void }>;
const ways: Record<string, Way> = {
  "a failed answer": async ({ deps, seen }) => {
    seen.status = 400;
    return { status: (await ask(deps, owner)).status, undo: () => { seen.status = 200; } };
  },
  "a day limit": async ({ deps }) => {
    const reserve = deps.ledger!.reserve;
    deps.ledger!.reserve = async () => ({ ok: false, hold: null });
    return { status: (await ask(deps, owner)).status, undo: () => { deps.ledger!.reserve = reserve; } };
  },
  "the first-use notice": async ({ deps }) => {
    const readReceipt = deps.ledger!.readReceipt;
    deps.ledger!.readReceipt = async () => ({ owner, version: VERSION, accepted: null });
    return { status: (await ask(deps, owner)).status, undo: () => { deps.ledger!.readReceipt = readReceipt; } };
  },
  "an answer that took too long": async ({ deps, seen }) => {
    seen.gate = never();
    return { status: (await ask({ ...deps, deadlineMs: 50 }, owner)).status, undo: () => { seen.gate = undefined; } };
  },
  "Stop": async ({ deps, seen }) => {
    seen.gate = never();
    const browser = new AbortController();
    setTimeout(() => browser.abort(), 50);
    return { status: (await ask(deps, owner, {}, browser.signal)).status, undo: () => { seen.gate = undefined; } };
  },
  "an answer that could not be saved": async ({ deps }) => {
    const { db } = deps;
    deps.db = async (name, args) => { if (args.op === "finish") throw Error("busy"); return db(name, args); };
    const out = await ask(deps, owner);
    expect((await out.json()).saved).toBe(false);
    return { status: out.status, undo: () => { deps.db = db; } };
  },
  "a lost reply to the first save": async ({ deps }) => {
    const { db } = deps;
    deps.db = async (name, args) => {
      const out = await db(name, args);
      if (args.op === "begin") throw Error("lost");
      return out;
    };
    return { status: (await ask(deps, owner)).status, undo: () => { deps.db = db; } };
  },
};
const statuses: Record<string, number> = {
  "a failed answer": 502, "a day limit": 429, "the first-use notice": 409, "an answer that took too long": 504,
  "Stop": 503, "an answer that could not be saved": 200, "a lost reply to the first save": 503,
};
for (const [name, way] of Object.entries(ways)) for (const flag of ["0", "1"]) {
  test(`after ${name} the same question is answered at once, answers=${flag}`, async () => {
    process.env.NEXT_PUBLIC_TEMPO_PART_ANSWERS = flag;
    const at = store();
    const seen = counted(at.deps);
    const { status, undo } = await way({ ...at, seen });
    expect(status).toBe(statuses[name]);
    expect(at.claims.size).toBe(0);
    undo();
    const started = Date.now();
    const again = await (await ask(at.deps, owner)).json();
    expect(again).toMatchObject({ text: "Pack fruit and water.", saved: true });
    expect(Date.now() - started).toBeLessThan(200);
  });
}

test("after a key that failed, Use Tempo this time answers the same question at once", async () => {
  process.env.NEXT_PUBLIC_TEMPO_PART_ACCOUNTS = "1";
  const at = store();
  const { db } = at.deps;
  at.deps.db = async (name, args) => {
    if (name !== "answer_settings") return db(name, args);
    if (args.op === "resolve") return { key: null };
    return { choices: { chat: { id: answerId, version: 1, provider: "google", model: "gemini-helium" } } };
  };
  const refused = await ask(at.deps, owner);
  expect(refused.status).toBe(400);
  expect((await refused.json()).code).toBe("own_key");
  const started = Date.now();
  expect(await (await ask(at.deps, owner, { tempoOnce: true })).json()).toMatchObject({ saved: true, meta: { byok: false } });
  expect(Date.now() - started).toBeLessThan(200);
});

test("a streamed answer that failed opens the turn before the person hears of it", async () => {
  const at = store();
  const seen = counted(at.deps);
  seen.status = 400;
  const { req } = request({ op: "ask", text, turn });
  req.headers.set("accept", "application/x-ndjson");
  expect((await coachRoute(req, at.deps, async () => owner)).text()).resolves.toContain("provider");
  await Bun.sleep(20);
  expect(at.claims.size).toBe(0);
});

test("the same question twice at once is one model call and one charge", async () => {
  const at = store();
  const seen = counted(at.deps);
  let open = () => {};
  seen.gate = new Promise<void>(resolve => { open = resolve; });
  const both = [ask(at.deps, owner), ask(at.deps, owner)];
  await Bun.sleep(300);
  open();
  const [a, b] = await Promise.all((await Promise.all(both)).map(response => response.json()));
  expect(a.text).toBe("Pack fruit and water.");
  expect(b).toMatchObject({ text: a.text, saved: true, chatId });
  expect(seen.calls).toBe(1);
  expect(at.charges).toEqual(["reserve", "record"]);
  expect(at.answers.size).toBe(1);
});

test("whoever waits takes the turn over when the first one fails, and never gives back what it does not hold", async () => {
  const at = store();
  const seen = counted(at.deps);
  let open = () => {};
  seen.gate = new Promise<void>(resolve => { open = resolve; });
  seen.status = 400;
  const first = ask(at.deps, owner);
  await Bun.sleep(20);
  const holder = at.claims.get(turn);
  const second = ask(at.deps, owner);
  await Bun.sleep(100);
  expect(at.claims.get(turn)).toBe(holder!);
  open();
  expect((await first).status).toBe(502);
  seen.status = 200;
  expect(await (await second).json()).toMatchObject({ text: "Pack fruit and water.", saved: true });
});

test("the waiting ends with the browser and with the time of an answer, and only reads", async () => {
  const at = store();
  at.claims.set(turn, crypto.randomUUID());
  const ops: unknown[] = [];
  const { db } = at.deps;
  at.deps.db = async (name, args) => { ops.push(args.op); return db(name, args); };
  const browser = new AbortController();
  setTimeout(() => browser.abort(), 900);
  const left = await ask(at.deps, owner, {}, browser.signal);
  expect(left.status).toBe(503);
  expect(ops.filter(op => op === "begin")).toHaveLength(1);
  expect(ops.filter(op => op === "waiting").length).toBeLessThan(4);
  const count = ops.length;
  await Bun.sleep(1200);
  expect(ops).toHaveLength(count);
  const late = await ask({ ...at.deps, deadlineMs: 60 }, owner);
  expect(late.status).toBe(504);
  expect(at.charges).toEqual([]);
  expect(at.claims.size).toBe(1);
});
