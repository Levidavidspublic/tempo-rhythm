import { afterEach, beforeEach, expect, test } from "bun:test";
import type { NextRequest } from "next/server";
import { acknowledgedAccounts, current, owner } from "./first-words-fixture";
import { PRESETS } from "../../apps/web/lib/ai/byok";
import { LINES } from "../../apps/web/lib/ai/dose-lines";
import { chatWithBudget, rpcLedger, type Ledger } from "../../apps/web/lib/ai/budget";
import { aiKeys, aiKeysRoute } from "../../apps/web/lib/server/ops/ai-keys";
import { chatOp } from "../../apps/web/lib/server/ops/chat";
import { coachRoute } from "../../apps/web/lib/server/coach-turn";
import { KeyFailure } from "../../apps/web/lib/ai/job-provider";
import { liveChat } from "../../apps/web/lib/server/ops/rooms";
import type { Input, Rpc } from "../../apps/web/lib/server/ops/connect";
import { accountsRoute } from "../../apps/web/lib/server/ops/parts/accounts";
import { change } from "../../apps/web/lib/server/ops/parts/ways";
import { flowRoute } from "../../apps/web/lib/server/ops/flow/proposals";
import { callFlow } from "../../apps/web/lib/insforge/flow/operations";
import { providerRows } from "../../apps/web/lib/server/ops/flow/keys";

acknowledgedAccounts();
const flags = ["NEXT_PUBLIC_TEMPO_PART_ACCOUNTS", "NEXT_PUBLIC_TEMPO_PART_CONTROLS"];
const plans = process.env.NEXT_PUBLIC_TEMPO_PART_PLANS;
const prior = flags.map(key => process.env[key]);
beforeEach(() => {
  for (const key of flags) process.env[key] = "1";
  process.env.NEXT_PUBLIC_TEMPO_PART_PLANS = "0";
});
afterEach(() => {
  if (plans === undefined) delete process.env.NEXT_PUBLIC_TEMPO_PART_PLANS;
  else process.env.NEXT_PUBLIC_TEMPO_PART_PLANS = plans;
  flags.forEach((key, i) => {
    if (prior[i] === undefined) delete process.env[key];
    else process.env[key] = prior[i];
  });
});
const other = crypto.randomUUID();
const builtin = "deepseek-ai/DeepSeek-V4.1-Flash-1214";
const practice = () => "tempo-practice-right-" + crypto.randomUUID();

function setup() {
  const env = {
    BYOK_ENCRYPTION_KEY: Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64"),
    DEEPINFRA_API_KEY: practice(), TEMPO_DEFAULT_MODEL: builtin,
  };
  const rows = new Map<string, Input>();
  const events: string[] = [];
  const data = {
    plan: 50, allowance: 100 as number | null, choice: undefined as Input | undefined,
    controls: true, stop: false, site: true, status: 200, count: true, echo: false,
    source: undefined as unknown, expire: false, profile: undefined as Input | undefined,
  };
  const db: Rpc = async (name, { u, op, a, source }) => {
    const args = a as Input;
    events.push(name + "." + op);
    const live = [...rows.values()].reverse().filter(row => row.owner === u);
    const row = live.find(r => r.id === args?.id);
    if (name === "ai_key") {
      if (op === "list") return { keys: live };
      if (op === "add") rows.set(String(args.id), { ...args, version: 1, owner: u });
      if (op === "get") return { key: row };
      if (op === "replace" || op === "remove") {
        if (!row || args.version !== row.version) return { stale: true };
        if (op === "remove") return { removed: rows.delete(String(row.id)) };
        Object.assign(row, args, { version: Number(row.version) + 1 });
      }
    }
    if (name === "answer_settings") {
      if (op === "resolve") return { key: row && row.version === args.version ? row : null };
      if (op === "choose") {
        data.choice = args;
        return { choices: { chat: args } };
      }
      if (op === "list") return { choices: u === owner ? { chat: data.choice } : {} };
    }
    if (name === "answer_write") data.source = source;
    if (name === "plans_op") return { access: "free" };
    if (name === "part_accounts") return {
      plan: data.plan, accounts: data.profile ? [data.profile] : [],
      allowances: { included50: data.allowance, included20: data.allowance },
    };
    if (name === "part_controls_op") return op === "read"
      ? { version: 1, values: data.controls ? { "AI-ALL-ON": "on" } : {} }
      : data.stop ? { error: "rate-limit" } : { day: 1, month: 1 };
    return {};
  };
  const ledger: Ledger = {
    readReceipt: async u => current(u),
    spentToday: async () => 0,
    async reserve() { events.push("site"); return { ok: data.site, hold: "site" }; },
    async reserveOwn() {
      events.push("personal");
      if (data.expire) rows.clear();
      return { ok: true, hold: "personal" };
    },
    async record() { events.push("usage"); },
  };
  const fetch = async (_url: string, init: RequestInit) => {
    events.push("send");
    const secret = new Headers(init.headers).get("authorization")?.slice(7);
    if (data.status !== 200) return new Response(secret, { status: data.status });
    return Response.json({
      choices: [{ message: { content: data.echo ? secret : "Pack lunch." } }],
      ...(data.count && { usage: { prompt_tokens: 10, completion_tokens: 3 } }),
    });
  };
  const keys = (input: Input, u = owner) => aiKeys(u, input, {
    db, env, fetch, resolve: async () => ["93.184.216.34"],
  });
  const add = (provider = "google", key = practice(), model = "sample") =>
    keys({ op: "add", provider, label: provider + " work", key, models: [model], baseUrl: "https://example.invalid/v1" });
  /** What the person saves in Settings, Who answers? */
  const choose = (row: Input, provider = "google", model = "sample") => {
    data.choice = { id: row.id, version: 1, provider, model };
  };
  const ask = (input: Input = {}, u = owner) => chatOp(u, { op: "ask", text: "Plan a picnic", ...input },
    { db, env, ledger, provider: { env, fetch, sleep: async () => {} } });
  return { events, data, keys, add, choose, rows, ask, db, env, ledger, fetch };
}

test("every preset checks before storing and returns only a short hint", async () => {
  const { keys, add, rows, data, events } = setup();
  for (const { id } of PRESETS) {
    const secret = practice();
    const saved = await add(id, secret);
    expect(typeof saved.id).toBe("string");
    expect(JSON.stringify([...rows.values()]).includes(secret)).toBe(false);
    const list = await keys({ op: "list" });
    expect(JSON.stringify(list).includes(secret)).toBe(false);
    expect((list.keys as Input[])[0].hint === secret.slice(-4)).toBe(true);
  }
  expect(events.filter(e => e === "send")).toHaveLength(PRESETS.length);
  data.status = 401;
  expect((await add()).code).toBe("auth");
  expect(rows.size).toBe(PRESETS.length);
  expect(await keys({ op: "list" }, other)).toEqual({ keys: [] });
});

test("replacement must pass, old versions and removed choices cannot pay", async () => {
  const { add, data, keys, ask, rows } = setup();
  const { id } = await add();
  const replace = () => keys({ op: "replace", id, version: 1, key: practice() });
  data.status = 429;
  expect((await replace()).code).toBe("limit");
  expect(rows.get(String(id))?.version).toBe(1);
  data.status = 200;
  expect((await replace()).id).toBe(id);
  data.choice = { id, version: 1, provider: "google", model: "sample" };
  expect(await ask()).toMatchObject({ code: "own_key" });
  data.choice.version = 2;
  expect(await ask()).toMatchObject({ meta: { byok: true } });
  expect(await keys({ op: "remove", id, version: 2 })).toEqual({ removed: true });
  expect(await ask()).toMatchObject({ code: "own_key" });
});

test("personal default, explicit choice and another owner have separate receipts", async () => {
  const { ask, add, choose, data, events } = setup();
  const { id } = await add("anthropic", practice(), "claude-haiku-5-5");
  choose(await add("groq"), "groq");
  expect(await ask()).toMatchObject({ meta: { byok: true, receipt: {
    account: "groq work", tokensIn: 10, tokensOut: 3, costUsd: null, calls: 1, model: "sample",
  } } });
  data.choice = { id, version: 1, provider: "anthropic", model: "claude-haiku-5-5" };
  data.profile = { id, version: 1, name: "Studio", tested: true, daily: 10, monthly: 20, today: 0, month: 0 };
  data.site = false;
  expect(await ask()).toMatchObject({ meta: { receipt: { account: "Studio" } } });
  expect(data.source).toMatchObject({ receipt: { account: "Studio", model: "claude-haiku-5-5" } });
  expect(events).not.toContain("site");
  data.site = true;
  expect(await ask({}, other)).toMatchObject({ meta: { byok: false, receipt: {
    account: "Tempo", model: builtin, costUsd: 0.0000038,
  } } });
  data.count = false;
  expect(await ask({ tempoOnce: true })).toMatchObject({ meta: { receipt: { costUsd: null, tokensIn: null } } });
});

for (const status of [401, 402, 429]) test("personal refusal keeps payer " + status, async () => {
  const { ask, add, choose, data, events } = setup();
  const secret = practice();
  choose(await add("google", secret));
  data.status = status;
  const out = await ask();
  expect(out).toMatchObject({ code: "own_key" });
  expect("error" in out && out.error.includes("choose Tempo")).toBe(true);
  expect(JSON.stringify(out).includes(secret)).toBe(false);
  expect(events).not.toContain("site");
});

test("a removed connection cannot send and a reply cannot include its credential", async () => {
  const { ask, add, choose, data, events } = setup();
  const secret = practice();
  choose(await add("google", secret));
  data.echo = true;
  const out = await ask();
  expect(JSON.stringify(out).includes(secret)).toBe(false);
  expect(out).toMatchObject({ code: "own_key" });
  data.expire = true;
  events.length = 0;
  expect(await ask()).toMatchObject({ code: "own_key" });
  expect(events).not.toContain("send");
});

test("plan, Controls and reservations precede every send", async () => {
  const { ask, data, events } = setup();
  for (const block of [{ plan: 0 }, { allowance: null }, { controls: false }, { stop: true }, { site: false }]) {
    Object.assign(data, { plan: 20, allowance: 100, controls: true, stop: false, site: true }, block);
    expect(await ask()).toMatchObject({ code: "budget" });
    expect(events).not.toContain("send");
  }
  data.site = true;
  events.length = 0;
  await ask();
  expect(events.filter(e => ["part_accounts.read", "part_controls_op.reserve", "site", "send", "usage"].includes(e)))
    .toEqual(["part_accounts.read", "part_controls_op.reserve", "site", "send", "usage"]);
});

test("hosted forms reject subscription sign-in before storage or provider use", async () => {
  expect(providerRows([], true).every(r => r.ways.join() === "key")).toBe(true);
  let reads = 0;
  const db: Rpc = async () => { reads++; return {}; };
  for (const provider of ["anthropic", "openai"]) {
    const denied = await change(owner, { op: "save", company: provider, way: "plan", version: 0 }, db);
    expect(denied).toHaveProperty("message");
    for (const extra of [{ way: "plan" }, { subscription: true }, { access_token: practice() }]) {
      const req = new Request("https://example.invalid/api/ai-keys", {
        method: "POST", headers: { "x-tempo-session": "1", "content-type": "application/json" },
        body: JSON.stringify({ op: "add", key: practice(), models: ["sample"], label: "Work", provider, ...extra }),
      });
      expect((await aiKeysRoute(req as NextRequest, db, async () => owner)).status).toBe(400);
    }
  }
  expect(reads).toBe(0);
});

test("a tab that was left open through a sign-in change tries and stores nothing for the next person", async () => {
  const calls: string[] = [];
  const db: Rpc = async (name, args) => { calls.push(name + "." + args.op); return { keys: [], accounts: [] }; };
  const post = (path: string, body: Input) => new Request("https://example.invalid" + path, {
    method: "POST", headers: { "x-tempo-session": "1", "content-type": "application/json" }, body: JSON.stringify(body),
  }) as NextRequest;
  const add = { op: "add", key: practice(), models: ["sample"], label: "Work", provider: "google", expectedUser: other };
  const key = await aiKeysRoute(post("/api/ai-keys", add), db, async () => owner);
  expect(key.status).toBe(403);
  expect(await key.json()).toMatchObject({ code: "session" });
  const named = await accountsRoute(post("/api/parts/accounts", { op: "stop", expectedUser: other }), db, async () => owner);
  expect(named.status).toBe(403);
  expect(await named.json()).toEqual({ error: "person" });
  expect(calls).toEqual([]);
  expect((await aiKeysRoute(post("/api/ai-keys", { op: "list", expectedUser: owner }), db, async () => owner)).status).toBe(200);
  expect((await accountsRoute(post("/api/parts/accounts", { op: "read", expectedUser: owner }), db, async () => owner)).status).toBe(200);
  expect(calls).toEqual(["ai_key.list", "part_accounts.read"]);
});

test("a sign-in of Google is no key either", async () => {
  const { add, rows, events } = setup();
  expect((await add("google", "ya29.invented-" + crypto.randomUUID())).code).toBe("bad_input");
  expect(rows.size).toBe(0);
  expect(events).not.toContain("send");
});

test("help is local even without a plan or key", async () => {
  const { ask, data, events } = setup();
  Object.assign(data, { site: false, controls: false, plan: 0 });
  expect(await ask({ text: "I am going to kill myself", model: "gone" })).toMatchObject({ text: LINES.emergency[0] });
  expect(events.filter(e => /part_accounts|part_controls|answer_settings|ai_key|site|send|usage/.test(e))).toEqual([]);
});

test("no approximate flag enables account or preference work", async () => {
  for (const flag of ["0", "true", "01", "1 "]) {
    for (const key of flags) process.env[key] = flag;
    const { ask, data, events } = setup();
    data.plan = 0;
    const out = await ask();
    expect(out).toMatchObject({ meta: { byok: false } });
    expect("meta" in out && "receipt" in out.meta).toBe(false);
    expect(events.some(e => e.startsWith("part_"))).toBe(false);
  }
});

test("plans override stale grants, and controls also guard key checks", async () => {
  const { ask, add, events, data } = setup();
  process.env.NEXT_PUBLIC_TEMPO_PART_PLANS = "1";
  expect(await ask()).toMatchObject({ code: "budget" });
  expect((await add()).code).toBe("limit");
  expect(events).toContain("plans_op.read");
  process.env.NEXT_PUBLIC_TEMPO_PART_PLANS = "0";
  data.controls = false;
  expect((await add()).code).toBe("limit");
  expect(events).not.toContain("send");
});

test("a legacy model can be pinned only when listed on that exact account", async () => {
  const { add, ask, keys, data, events } = setup();
  const { id } = await add("mistral");
  await add("groq");
  const choice = { op: "choose", job: "chat", provider: "mistral", id, version: 1 };
  expect((await keys({ ...choice, model: "absent" })).code).toBe("bad_input");
  expect(await keys({ ...choice, model: "sample" })).toHaveProperty("choices");
  expect(await ask()).toMatchObject({ meta: { key: { id }, provider: "mistral" } });
  data.profile = { id, version: 1, paused: true, tested: true };
  events.length = 0;
  expect(await ask()).toMatchObject({ code: "budget" });
  expect(events).not.toContain("send");
});

test("a disabled part stays out of the other part's request", async () => {
  for (const [i, feature] of ["part_accounts", "part_controls_op"].entries()) {
    const { ask, events } = setup();
    process.env[flags[i]] = "0";
    expect(await ask()).toHaveProperty("text");
    expect(events).not.toContain(feature + ".read");
    expect(events).toContain(i === 0 ? "part_controls_op.reserve" : "part_accounts.read");
    process.env[flags[i]] = "1";
  }
});

const turn = crypto.randomUUID();
const coachRequest = () => new Request("https://example.invalid/api/chat", {
  method: "POST",
  headers: { "content-type": "application/json", "x-tempo-session": "1", accept: "application/x-ndjson" },
  body: JSON.stringify({ op: "ask", turn, text: "Plan a picnic" }),
}) as NextRequest;

test("account progress agrees with the completed turn", async () => {
  const { db, env, ledger } = setup();
  let finished = false;
  const response = await coachRoute(coachRequest(), {
    env, ledger,
    db: async (name, args) => {
      if (name !== "chat_thread") return db(name, args);
      if (args.op === "finish") finished = true;
      return { id: other, question: turn };
    },
    provider: { env, sleep: async () => {}, fetch: async () => {
      const chunks = ["Pack fruit. ", "Bring a blanket."].map((content, i) =>
        "data: " + JSON.stringify({ choices: [{ delta: { content }, finish_reason: i ? "stop" : null }] }) + "\n\n");
      return new Response(chunks.join("") + "data: [DONE]\n\n", { headers: { "content-type": "text/event-stream" } });
    } },
  }, async () => owner);
  const frames = (await response.text()).trim().split("\n").map(line => JSON.parse(line));
  const result = frames.at(-1).result;
  expect(finished).toBe(true);
  expect(result.text).toBe("Pack fruit. Bring a blanket.");
  expect(frames.every(frame => !frame.preview || frame.preview === result.text)).toBe(true);
});

test("repeating a completed turn returns the saved receipt without another reservation", async () => {
  const { db, env, ledger, events, fetch } = setup();
  let stored: Input | undefined;
  const deps = { env, ledger, provider: { env, fetch, sleep: async () => {} },
    db: (async (name, args) => {
      if (name !== "chat_thread") return db(name, args);
      const data = args.a as Input;
      if (args.op === "finish") stored = data;
      return { id: other, question: turn, answer: stored?.assistant,
        meta: data.receipts && { receipt: (stored?.answer_source as Input)?.receipt } };
    }) satisfies Rpc };
  const first = await coachRoute(coachRequest(), deps, async () => owner);
  const result = JSON.parse((await first.text()).trim().split("\n").at(-1)!).result;
  expect(result.saved).toBe(true);
  expect(result.meta.receipt).toEqual({ account: "Tempo", model: builtin, calls: 1,
    tokensIn: 10, tokensOut: 3, costUsd: 0.0000038 });
  events.length = 0;
  const repeat = await coachRoute(coachRequest(), deps, async () => owner);
  expect((await repeat.json()).meta.receipt).toEqual(result.meta.receipt);
  expect(events).toEqual([]);
});

function job() {
  const { data, events, db, env, fetch } = setup();
  const holds: Input[] = [];
  const controls: Input[] = [];
  const values: Input = {};
  const ledger = rpcLedger(async (name, args) => {
    if (name === "ai_budget") {
      if (args.op === "reserve" || args.op === "reserve_own") holds.push({ ...args.a as Input, op: args.op });
      return { ok: data.site || args.op === "reserve_own", hold: "practice" };
    }
    if (name === "part_controls_op" && args.op === "reserve") controls.push(args.a as Input);
    const row = await db(name, args);
    if (name === "part_controls_op" && args.op === "read") Object.assign(row.values as Input, values);
    return row;
  }, async () => null);
  ledger.readReceipt = async u => current(u);
  const deps = { env, fetch, sleep: async () => {} };
  const run = (feature: string, text = "{}", personal: boolean | string = false) =>
    chatWithBudget({ userId: owner, intensity: "fast", messages: [{ role: "user", content: text }] }, {
      feature, ledger, deps: personal ? { ...deps, resolveUserEndpoint: async () => ({
        byok: true, provider: "custom", baseUrl: "https://example.invalid",
        apiKey: typeof personal === "string" ? personal : practice(), key: { id: other, label: "Work" },
      }) } : deps,
    });
  return { data, events, holds, controls, run, values, deps };
}

test("other calls check their own feature and send monthly authority only for built-in holds", async () => {
  const { holds, controls, run, values } = job();
  for (const [feature, code] of Object.entries({ today: "PLAN", self: "PLAN", pages: "WRITE", capture: "DUMP", coach: "SMALL" })) {
    await run(feature);
    expect(controls.at(-1)).toMatchObject({ version: 1, feature: code, cents: 1 });
    expect(holds.at(-1)).toMatchObject({ feature, meter: "monthly", user_id: owner });
    expect(holds.at(-1)).not.toHaveProperty("plans");
  }
  values["AI-PLAN-ON"] = "off";
  await expect(run("today")).rejects.toMatchObject({ code: "budget" });
  await expect(run("guide")).rejects.toMatchObject({ code: "budget" });
  expect(holds).toHaveLength(5);
  await run("capture", "{}", true);
  expect(holds.at(-1)?.op).toBe("reserve_own");
  expect(holds.at(-1)).not.toHaveProperty("meter");
});

test("a refused plan, control or target never reaches the job transport", async () => {
  const { data, events, holds, run, values } = job();
  data.plan = 0;
  await expect(run("today")).rejects.toMatchObject({ code: "budget" });
  data.plan = 20;
  data.stop = true;
  await expect(run("capture")).rejects.toMatchObject({ code: "budget" });
  data.stop = false;
  values["AI-ALL-READ"] = "only what I write now";
  await expect(run("pages", JSON.stringify({ page: "Existing page" }))).rejects.toMatchObject({ code: "budget" });
  expect(holds).toEqual([]);
  data.plan = 0;
  for (const feature of ["today", "jobs", "rooms"])
    await expect(run(feature, "{}", true)).rejects.toMatchObject({ code: "own_key", stop: { place: "accounts" } });
  data.plan = 20;
  for (const feature of ["jobs", "rooms"])
    await expect(run(feature, "{}", "ya29." + crypto.randomUUID())).rejects.toMatchObject({ code: "own_key", stop: { place: "aiKeys" } });
  expect(holds).toEqual([]);
  expect(events).not.toContain("send");
  // The built-in answers of agent work, and a right key in a right plan, go on as before.
  data.plan = 0;
  for (const feature of ["jobs", "rooms"]) await run(feature);
  data.plan = 20;
  for (const feature of ["jobs", "rooms"]) await run(feature, "{}", true);
  expect(holds.map(row => row.op)).toEqual(["reserve", "reserve", "reserve_own", "reserve_own"]);
});

test("a retry rechecks the plan before another send", async () => {
  const { run, data, deps, holds } = job();
  let attempts = 0;
  deps.fetch = async () => {
    attempts++;
    data.plan = 0;
    return new Response("", { status: 429 });
  };
  await expect(run("today")).rejects.toMatchObject({ code: "budget" });
  expect(attempts).toBe(1);
  expect(holds).toHaveLength(1);
});

test("job switches are independent, default off and exclude agent work", async () => {
  for (const [accounts, controls] of [["1", "true"], ["01", "1"], ["0", "0"]]) {
    process.env[flags[0]] = accounts;
    process.env[flags[1]] = controls;
    const { run, holds, events } = job();
    await run("today");
    expect(events.includes("part_accounts.read")).toBe(accounts === "1");
    expect(events.includes("part_controls_op.reserve")).toBe(controls === "1");
    expect("meter" in holds[0]).toBe(accounts === "1");
  }
  for (const key of flags) process.env[key] = "1";
  const { run, holds, events } = job();
  for (const feature of ["jobs", "rooms"]) await run(feature);
  expect(holds.some(row => "meter" in row)).toBe(false);
  expect(events.some(event => event.startsWith("part_"))).toBe(false);
});

test("chat reload returns the owner's built-in receipt only with Accounts on", async () => {
  const { env } = setup();
  const receipt = { account: "Tempo", model: builtin, costUsd: null, tokensIn: null, tokensOut: null, calls: 1 };
  const db: Rpc = async (name, args) => {
    if (args.u !== owner) return {};
    if (name === "chat_thread") return { chat: { id: other, messages: [
      { id: turn, role: "assistant", content: "Pack fruit.", byok: false },
    ] } };
    if (name === "answer_settings") return { sources: { [turn]: { receipt } } };
    return {};
  };
  const open = (u: string) => chatOp(u, { op: "open", id: other }, { db, env });
  expect(await open(owner)).toMatchObject({ chat: { turns: [{ receipt }] } });
  expect(await open(other)).toEqual({ chat: null });
  process.env[flags[0]] = "0";
  const closed = await open(owner);
  expect("chat" in closed && closed.chat?.turns[0]).not.toHaveProperty("receipt");
});

test("paid tier selection is delegated to the reservation, never taken from the request", async () => {
  const requests: Input[] = [];
  const ledger = rpcLedger(async (_name, args) => {
    requests.push(args.a as Input);
    return { ok: true, hold: "practice" };
  }, async () => null);
  process.env.NEXT_PUBLIC_TEMPO_PART_PLANS = "1";
  await ledger.reserve!(owner, 0.01, { app: "tempo", cap: 1 });
  expect(requests[0].meter).toBe("monthly");
  expect(Object.keys(requests[0].plans as Input).sort()).toEqual(["boss", "essential", "paid", "voice"]);
  process.env.NEXT_PUBLIC_TEMPO_PART_PLANS = "true";
  await ledger.reserve!(owner, 0.01, { app: "tempo", cap: 1 });
  expect(requests[1]).not.toHaveProperty("plans");
});

test("a key pays only after the person saved that choice, and a saved Tempo is kept", async () => {
  const { ask, add, choose, data, events } = setup();
  const models = () => ask({ op: "models" });
  const saved = await add("groq");
  await add("mistral");
  for (const choice of [undefined, { id: null, version: null, provider: "tempo", model: "quick" }]) {
    data.choice = choice;
    events.length = 0;
    expect(await ask()).toMatchObject({ meta: { byok: false, receipt: { account: "Tempo" } } });
    expect(events).not.toContain("personal");
    expect(await models()).toMatchObject({ models: [{ id: builtin, byok: false }] });
    // An older page still names a model of a key.
    const old = await ask({ model: "sample", ownOnly: true });
    expect(old).toMatchObject({ code: "own_key" });
    expect("error" in old && old.error).toContain("Who answers?");
    expect(events.filter(e => e === "send")).toHaveLength(1);
    expect(await ask({ model: "sample", tempoOnce: true })).toMatchObject({ meta: { byok: false } });
  }
  choose(saved, "groq");
  expect(await models()).toEqual({ models: [{ id: "sample", label: "sample", byok: true }] });
  expect(await ask({ model: "sample", ownOnly: true })).toMatchObject({ meta: { byok: true, provider: "groq" } });
  data.choice = { id: null, version: null, provider: "missing", model: "sample" };
  expect(await models()).toMatchObject({ models: [{ label: "Key removed or changed" }] });
  expect(await ask()).toMatchObject({ code: "own_key" });
});

// The real ledger of the server, over a database that answers a reservation as given.
function paying() {
  const at = setup();
  const budget: Input[] = [];
  const state = { why: undefined as string | undefined };
  const db: Rpc = async (name, args) => {
    if (name !== "ai_budget") return at.db(name, args);
    budget.push({ op: args.op, ...(args.a as Input) });
    if (args.op === "reserve_own" && state.why) return { ok: false, why: state.why };
    return { ok: true, hold: "personal" };
  };
  const ledger = () => Object.assign(rpcLedger(db, async () => null), { readReceipt: async (u: string) => current(u) });
  const ask = (input: Input = {}) => chatOp(owner, { op: "ask", text: "Plan a picnic", ...input },
    { db, env: at.env, ledger: ledger(), provider: { env: at.env, fetch: at.fetch, sleep: async () => {} } });
  return { ...at, db, budget, state, ledger, ask };
}

test("chat counts toward the limits of its key, also when the price is not known", async () => {
  const { add, choose, ask, budget, data } = paying();
  const { id } = await add("groq");
  choose({ id }, "groq");
  expect(await ask()).toHaveProperty("text");
  const [held, spent] = budget;
  expect(held).toMatchObject({ op: "reserve_own", provider: "groq", key: { id, version: 1 } });
  const usd = Number((held.key as Input).usd);
  expect(usd).toBeGreaterThan(1800 * 0.002 / 1000);
  expect(spent).toMatchObject({ op: "record", byok: true, counted_usd: 0.000026 });
  // Without a count of the provider, all that was set aside stays counted.
  data.count = false;
  await ask();
  expect(budget.at(-1)?.op).toBe("record");
  expect(budget.at(-1)).not.toHaveProperty("counted_usd");
});

for (const [why, place, words] of [["day", "accounts", "limit per day"], ["month", "accounts", "limit per month"],
  ["paused", "accounts", "paused"], ["removed", "aiKeys", "removed or changed"], ["untested", "accounts", "last check"]]) {
  test(`a key that is ${why} sends nothing in chat, reading aloud, lists, jobs and rooms, and says where to change it`, async () => {
    const { add, choose, ask, state, events, data, db, env, ledger, fetch } = paying();
    const { id } = await add();
    choose({ id });
    state.why = why;
    events.length = 0;
    const out = await ask();
    expect(out).toMatchObject({ code: "budget", stop: { place } });
    expect("error" in out && out.error).toContain(words);
    for (const feature of ["capture", "jobs", "rooms"]) {
      const work = chatWithBudget({ userId: owner, intensity: "fast", messages: [{ role: "user", content: "{}" }] }, {
        feature, ledger: ledger(), deps: { env, fetch, sleep: async () => {}, resolveUserEndpoint: async () => ({
          byok: true, provider: "google", baseUrl: "https://example.invalid", apiKey: practice(), key: { id: String(id), version: 1, label: "Work" },
        }) },
      });
      // Jobs and rooms can take Tempo for one time after a failure of the key.
      await expect(work).rejects.toMatchObject({ code: "own_key", stop: { place } });
    }
    data.choice = { id, version: 1, provider: "google", model: "gemini-3.8-flash-tts" };
    const db2: Rpc = async (name, args) => name === "answer_settings" && args.op === "list"
      ? { choices: { voice: data.choice } } : db(name, args);
    expect(await aiKeys(owner, { op: "voice", text: "Pack lunch." }, { db: db2, env, fetch }))
      .toMatchObject({ reason: "limit", stop: { place } });
    expect(events).not.toContain("send");
  });
}

test("a room asks with the key and its version, so the limits see it", async () => {
  const { add, db, budget, env, state } = paying();
  const { id } = await add("deepseek", practice(), "deepseek-flash");
  state.why = "paused";
  const room: Rpc = async (name, args) => name === "answer_settings" && args.op === "list"
    ? { choices: { agents: { id, version: 1, provider: "deepseek", model: "deepseek-flash" } } } : db(name, args);
  await expect(liveChat(room, env)({ userId: owner, intensity: "fast", messages: [{ role: "user", content: "Hello" }] }))
    .rejects.toMatchObject({ code: "own_key" });
  expect(budget.at(-1)).toMatchObject({ op: "reserve_own", key: { id, version: 1 } });
});

test("reading aloud sets money aside by its length before a word goes out", async () => {
  const { add, db, env, data, budget, events } = paying();
  const { id } = await add("google", practice(), "gemini-3.8-flash-tts");
  const voice: Rpc = async (name, args) => name === "answer_settings" && args.op === "list"
    ? { choices: { voice: { id, version: 1, provider: "google", model: "gemini-3.8-flash-tts" } } } : db(name, args);
  const sound = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WAVE")]).toString("base64");
  const read = (text: string, send: () => Promise<Response>) => aiKeys(owner, { op: "voice", text }, { db: voice, env,
    fetch: async () => { events.push("send"); return send(); } });
  const play = async () => Response.json({ steps: [{ type: "model_output", content: [{ type: "audio", data: sound }] }] });
  budget.length = events.length = 0;
  expect(await read("Pack lunch. ".repeat(10), play)).toMatchObject({ audio: sound });
  expect(await read("Pack lunch. ".repeat(1000), play)).toMatchObject({ audio: sound });
  const [short, , long] = budget.map(row => Number((row.key as Input | undefined)?.usd ?? row.counted_usd));
  expect(budget.map(row => row.op)).toEqual(["reserve_own", "record", "reserve_own", "record"]);
  expect(short).toBe(0.000952);
  expect(long).toBe(0.095992);
  expect(events.indexOf("part_controls_op.reserve")).toBeLessThan(events.indexOf("send"));
  expect(await read("Pack lunch.", async () => new Response("", { status: 429 }))).toMatchObject({ reason: "limit" });
  expect(budget.at(-1)?.op).toBe("release_own");
  data.plan = 0;
  budget.length = events.length = 0;
  expect(await read("Pack lunch.", play)).toMatchObject({ reason: "limit", stop: { place: "accounts" } });
  expect(budget).toEqual([]);
  expect(events).not.toContain("send");
});

test("reading aloud uses up nothing in Controls for a refused key, and gives the key back what Controls refused", async () => {
  const { add, db, env, data, budget, events, state } = paying();
  const { id } = await add("google", practice(), "gemini-3.8-flash-tts");
  const cents: unknown[] = [];
  const voice: Rpc = async (name, args) => {
    if (name === "part_controls_op" && args.op === "reserve") cents.push((args.a as Input).cents);
    return name === "answer_settings" && args.op === "list"
      ? { choices: { voice: { id, version: 1, provider: "google", model: "gemini-3.8-flash-tts" } } } : db(name, args);
  };
  const read = () => aiKeys(owner, { op: "voice", text: "Pack lunch. ".repeat(1000) }, { db: voice, env,
    fetch: async () => { events.push("send"); return new Response("", { status: 429 }); } });
  budget.length = events.length = 0;
  state.why = "paused";
  expect(await read()).toMatchObject({ reason: "limit", stop: { place: "accounts" } });
  expect(cents).toEqual([]);
  state.why = undefined;
  data.stop = true;
  budget.length = 0;
  expect(await read()).toMatchObject({ reason: "limit" });
  expect(budget.map(row => [row.op, row.hold])).toEqual([["reserve_own", undefined], ["release_own", "personal"]]);
  expect(events).not.toContain("send");
  // With Controls alone the text counts by its length too.
  process.env[flags[0]] = "0";
  data.stop = false;
  cents.length = 0;
  await read();
  expect(cents).toEqual([10]);
  expect(events).toContain("send");
});

test("a refusal of the plan says whether Tempo can answer instead", async () => {
  const { add, choose, ask, data } = setup();
  const { id } = await add();
  choose({ id });
  data.profile = { id, name: "Work", version: 1, tested: true, daily: 100, monthly: 100, today: 0, month: 0, paused: false };
  data.plan = 0;
  const free = await ask();
  expect("stop" in free && free.stop).toEqual({ place: "accounts", setting: "PLAN" });
  expect(await ask({ tempoOnce: true })).toMatchObject({ code: "budget" });
  // This plan has no named keys, but it has answers of Tempo.
  data.plan = 20;
  const named = await ask();
  expect("stop" in named && named.stop).toEqual({ place: "accounts" });
  expect(await ask({ tempoOnce: true })).toMatchObject({ meta: { byok: false } });
});

test("a control that stops an answer is named, with the way to it", async () => {
  const { ask, data, db, env, ledger, fetch, events } = setup();
  const values: Input = {};
  let reserve: Input = { error: "rate-limit", setting: "AI-COACH-DAY" };
  const own: Rpc = async (name, args) => {
    if (name !== "part_controls_op") return db(name, args);
    return args.op === "read" ? { version: 1, values } : reserve;
  };
  const go = () => chatOp(owner, { op: "ask", text: "Plan a picnic" },
    { db: own, env, ledger, provider: { env, fetch, sleep: async () => {} } });
  const cases: [Input, string, string][] = [
    [{}, "AI-ALL-ON", "Use AI in Tempo"],
    [{ "AI-ALL-ON": "on", "AI-COACH-ON": "off" }, "AI-COACH-ON", "Coach"],
    [{ "AI-ALL-ON": "on", "AI-COACH-DAY": "1.00" }, "AI-COACH-DAY", "Most money in one day here"],
  ];
  for (const [given, setting, words] of cases) {
    for (const key of Object.keys(values)) delete values[key];
    Object.assign(values, given);
    const out = await go();
    expect(out).toMatchObject({ code: "budget", stop: { place: "controls", setting } });
    expect("error" in out && out.error).toContain(words);
    expect("error" in out && out.error).toContain("Settings, Controls");
  }
  reserve = { error: "stale" };
  const odd = await go();
  expect(odd).toMatchObject({ code: "budget" });
  expect(odd).not.toHaveProperty("stop");
  expect(events).not.toContain("send");
  data.controls = false;
  expect(await ask()).toMatchObject({ stop: { setting: "AI-ALL-ON" } });
});

test("a list that a setting stops leads the page to that setting, for a control and for a key", async () => {
  const { run, values, events } = job();
  values["AI-PLAN-ON"] = "off";
  // The real address of an area and the real call of the page, without a network between them.
  const send = (async (path: string, init: RequestInit) => flowRoute(
    new Request("https://example.invalid" + path, init) as NextRequest,
    async ({ op }) => {
      if (op === "control") await run("today");
      throw new KeyFailure({ stop: { text: "This key is paused.", place: "accounts" } });
    }, (async () => ({})) as Rpc, async () => owner)) as unknown as typeof fetch;
  const page = Object.assign(new EventTarget(), {});
  const heard: Input[] = [];
  page.addEventListener("tempo-stopped", e => { heard.push((e as CustomEvent).detail); });
  page.addEventListener("tempo-key-failure", e => {
    e.preventDefault();
    const { done, ...detail } = (e as CustomEvent).detail;
    heard.push(detail);
    done(false);
  });
  const before = globalThis.window;
  try {
    Object.assign(globalThis, { window: page });
    await expect(callFlow("today", "control", {}, send)).rejects.toMatchObject({ code: "rate-limit" });
    await expect(callFlow("today", "key", {}, send)).rejects.toBeTruthy();
  } finally {
    if (before === undefined) Reflect.deleteProperty(globalThis, "window");
    else Object.assign(globalThis, { window: before });
  }
  expect(heard).toEqual([
    { message: expect.stringContaining("Settings, Controls"), stop: { place: "controls", setting: "AI-PLAN-ON" } },
    { message: "This key is paused.", stop: { place: "accounts" } },
  ]);
  expect(events).not.toContain("send");
});
