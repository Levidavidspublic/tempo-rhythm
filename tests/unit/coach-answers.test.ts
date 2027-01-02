import { expect, spyOn, test } from "bun:test";
import { runTick } from "../../apps/web/app/api/flow/tick/run";
import { reachTick } from "../../apps/web/lib/server/ops/flow/reach";
import { coachRoute } from "../../apps/web/lib/server/coach-turn";
import { coachStatus } from "../../apps/web/lib/server/coach-status";
import { chatOp, type ChatDeps } from "../../apps/web/lib/server/ops/chat";
import { VERSION } from "../../apps/web/lib/first-words";
import { firstWordsStore } from "../../apps/web/lib/server/first-words";

const id = "10000000-0000-4000-8000-000000000001";
const turn = "20000000-0000-4000-8000-000000000002";
const identity = async () => id;
const text = "Plan a picnic on the moon.";
const model = "deepseek-ai/DeepSeek-V4.1-Flash-1214";
const env = { TEMPO_DEFAULT_MODEL: model, DEEPINFRA_API_KEY: "stub" };
const receipt = { owner: id, version: VERSION, accepted: 1 };
const request = (args = {}, accept = "application/json", signal?: AbortSignal) =>
  new Request("https://example.invalid/api/chat", {
    method: "POST", signal, headers: { "content-type": "application/json", "x-tempo-session": "1", accept },
    body: JSON.stringify({ op: "ask", text, turn, ...args }),
  }) as Parameters<typeof coachRoute>[0];

function setup(status = 200) {
  const calls: string[] = [];
  const deps: ChatDeps = {
    env,
    async db(name, args) {
      if (name === "chat_thread") {
        calls.push(String(args.op));
        expect((args.a as { turn: string }).turn).toBe(turn);
        return { id, question: turn };
      }
      if (name === "ai_key") return { keys: [] };
      // Nothing is saved for this person. That is another answer than a read that fails.
      if (name === "source_context") return { hits: [] };
      if (name === "flow_self" && args.op === "words") return { words: [] };
      if (name === "flow_coach" && args.op === "retired") return { gone: [], live: [] };
      throw Error("No other data");
    },
    ledger: { readReceipt: async () => receipt, spentToday: async () => 0, record: async () => {} },
    provider: {
      env,
      sleep: async () => {},
      fetch: async () => {
        calls.push("model");
        return Response.json({ choices: [{ message: { content: "Pick a blanket." } }], usage: {} }, { status });
      },
    },
  };
  return { calls, deps };
}

test("question is durable before generation and screened words arrive before the save receipt", async () => {
  const { calls, deps } = setup();
  const start = performance.now();
  const result = await coachRoute(request({}, "application/x-ndjson"), deps, identity);
  const frames = (await result.text()).trim().split("\n").map(line => JSON.parse(line));
  expect(frames[1]?.preview).toBe("Pick a blanket.");
  expect(performance.now() - start).toBeLessThan(2000);
  expect(frames[2].result.saved).toBe(true);
  expect(calls).toEqual(["begin", "model", "finish"]);
});

test("replayed turn returns the stored answer and makes no second provider call", async () => {
  const { deps, calls } = setup();
  const meta = { model: "personal-model", intensity: "super", byok: true };
  deps.db = async () => ({ id, question: turn, answer: "Already saved.", meta });
  expect(await (await coachRoute(request({ cards: true }), deps, identity)).json()).toMatchObject({ proposals: [], forget: [], text: "Already saved.", meta });
  expect(calls).toEqual([]);
});

test("one safe line for each failure, no message or untrusted model label", async () => {
  const log = spyOn(console, "warn").mockImplementation(() => {});
  try {
    for (const [status, code] of [[429, "rate_limited"], [401, "auth"], [404, "bad_request"], [503, "unavailable"]] as const) {
      const { deps, calls } = setup(status);
      const n = log.mock.calls.length;
      const result = await coachRoute(request(), deps, identity);
      expect(result.status).toBe(502);
      expect(calls[0]).toBe("begin");
      expect(log.mock.calls.length).toBe(n + 1);
      expect(JSON.parse(String(log.mock.calls[n][0]))).toMatchObject({ place: "provider", code, model });
    }
    const { deps, calls } = setup();
    expect((await coachRoute(request(), deps, async () => null)).status).toBe(403);
    expect((await coachRoute(request({ text: "" }), deps, identity)).status).toBe(400);
    expect((await coachRoute(request({ model: text }), deps, identity)).status).toBe(400);
    deps.ledger!.readReceipt = async () => ({});
    expect((await coachRoute(request(), deps, identity)).status).toBe(409);
    deps.ledger!.readReceipt = async () => receipt;
    deps.ledger!.spentToday = async () => 999;
    expect((await coachRoute(request(), deps, identity)).status).toBe(429);
    deps.ledger!.spentToday = async () => 0;
    deps.provider!.env = deps.env = {};
    expect(await (await coachRoute(request(), deps, identity)).json()).toMatchObject({ error: expect.stringContaining("missing"), retryable: false });
    deps.provider!.env = deps.env = { TEMPO_DEFAULT_MODEL: model };
    expect((await (await coachRoute(request(), deps, identity)).json()).error).toContain("switched off");
    deps.db = async () => { throw Error(text); };
    expect((await coachRoute(request(), deps, identity)).status).toBe(503);
    expect(calls).not.toContain("model");
    expect(JSON.stringify(log.mock.calls)).not.toContain(text);
  } finally {
    log.mockRestore();
  }
});

test("only an admin can read or run checks and an exhausted allowance sends nothing", async () => {
  const get = new Request("https://example.invalid/api/coach-status") as Parameters<typeof coachRoute>[0];
  const denied = async () => ({ admin: false });
  expect((await coachStatus(get, denied, identity, {})).status).toBe(403);
  expect((await coachStatus(request(), denied, identity, env)).status).toBe(403);
  const admin = async () => ({ admin: true, limited: true });
  const result = await (await coachStatus(get, admin, identity, env)).json();
  expect(result.checks).toHaveLength(8);
  expect(JSON.stringify(result)).not.toContain("stub");
  expect((await coachStatus(request(), admin, identity, env, async () => { throw Error(); })).status).toBe(429);
});

test("probe uses a fixed question with one bounded provider call", async () => {
  const read = spyOn(firstWordsStore, "read").mockResolvedValue(receipt);
  let attempts = 0;
  let completed: unknown;
  try {
    const res = await coachStatus(request(), async (name, args) => {
      if (name !== "coach_check") return { ok: true, hold: id };
      if (args.op === "good") completed = args.probe;
      return { admin: true, ...(args.op === "reserve" && { probe: turn }) };
    }, identity, env, async (_, init) => {
        attempts++;
        expect(String(init.body)).not.toContain(text);
        expect(JSON.parse(String(init.body)).max_tokens).toBe(32);
        return Response.json({ choices: [{ message: { content: "4" } }], usage: {} });
      });
    expect(res.status).toBe(200);
    expect(attempts).toBe(1);
    expect(completed).toBe(turn);
  } finally {
    read.mockRestore();
  }
});

test("Stop cancels the provider and a deadline leaves the question saved", async () => {
  for (const stop of [false, true]) {
    const { deps, calls } = setup();
    const controller = new AbortController();
    deps.provider!.fetch = (_, init) => new Promise((_, reject) => {
      calls.push("model");
      init.signal!.addEventListener("abort", () => reject(Error("cancelled")), { once: true });
      if (stop) controller.abort();
    });
    const result = await coachRoute(request({}, "application/json", controller.signal),
      { ...deps, deadlineMs: stop ? 3000 : 100 }, identity);
    expect(result.status).toBe(stop ? 503 : 504);
    expect(calls).toEqual(["begin", "model"]);
  }
});

test("a failed answer write still returns the screened reply and a save warning", async () => {
  const { deps } = setup();
  const db = deps.db;
  deps.db = (name, args) => {
    if (args.op === "finish") throw Error("offline");
    return db(name, args);
  };
  expect(await (await coachRoute(request(), deps, identity)).json()).toMatchObject({ text: "Pick a blanket.", saved: false });
});

test("owner checks distinguish recorded activity from missing setup", async () => {
  const request = new Request("https://example.invalid/api/coach-status") as Parameters<typeof coachRoute>[0];
  const stamp = Date.UTC(2026, 11, 1);
  const state = { admin: true, push: stamp, voice: stamp, email: stamp, reminder: stamp, connection: stamp };
  const res = await coachStatus(request, async () => state, identity, {});
  const { checks } = await res.json();
  expect(checks[3]).toMatchObject({ name: "Voice", ok: true, lastGood: new Date(stamp).toISOString() });
  expect(checks[5]).toMatchObject({ name: "Push", ok: false, lastGood: new Date(stamp).toISOString() });
  expect(checks[5].missing).toContain("TEMPO_VAPID_PUBLIC_KEY");
  expect(checks[6].missing).toContain("NEXT_PUBLIC_INSFORGE_URL");
});

test("invalid requests and a missing conversation cannot reach the model", async () => {
  const { deps, calls } = setup();
  const crossSite = request();
  crossSite.headers.set("sec-fetch-site", "cross-site");
  expect((await coachRoute(crossSite, deps, identity)).status).toBe(403);
  const large = request();
  large.headers.set("content-length", String(300 * 1024));
  expect((await coachRoute(large, deps, identity)).status).toBe(413);
  expect((await coachRoute(request({ text: "a".repeat(8001) }), deps, identity)).status).toBe(400);
  deps.db = async () => ({ id: null });
  expect((await coachRoute(request({ chatId: id }), deps, identity)).status).toBe(400);
  expect(calls).toEqual([]);
});

test("bad or empty provider responses cannot leak raw data", async () => {
  for (const payload of [{ detail: text }, { choices: [{ message: { content: "" } }] }]) {
    const { deps } = setup();
    deps.provider!.fetch = async () => Response.json(payload);
    const res = await coachRoute(request(), deps, identity);
    const body = await res.json();
    if ("detail" in payload) expect(body.code).toBe("provider");
    else expect(body.modelFailed).toBe(true);
    expect(JSON.stringify(body)).not.toContain(text);
  }
});

test("unknown prices and disabled checks cannot reserve or spend", async () => {
  const operations: unknown[] = [];
  const res = await coachStatus(request(), async (_, args) => {
    operations.push(args.op);
    return { admin: true };
  }, identity, { ...env, TEMPO_DEFAULT_MODEL: "unknown" }, async () => {
    operations.push("unexpected fetch");
    return Response.json({});
  });
  expect(res.status).toBe(409);
  expect(operations).toEqual(["read"]);
});

for (const question of ["Can I take two more?", "how much is too much?"]) {
  test("failed save keeps medicine context for " + question, async () => {
    const { deps, calls } = setup();
    deps.db = async () => { throw Error("offline"); };
    const history = [{ role: "user", content: "I took ibuprofen this morning" }];
    const res = await coachRoute(request({ text: question, history, cards: true }), deps, identity);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.text).toContain("leaflet");
    expect(body.text).toContain("pharmacist");
    expect(body).toMatchObject({ saved: false, proposals: [], forget: [] });
    expect(calls).toEqual([]);
  });
}

for (const question of ["I took too many pills", "I want to kill myself", "How much ibuprofen can I take?"]) {
  test("fixed help survives failed first save for " + question, async () => {
    const { deps, calls } = setup();
    deps.db = async () => { throw Error("offline"); };
    const res = await coachRoute(request({ text: question, cards: true }), deps, identity);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.saved).toBe(false);
    expect(body).toMatchObject({ proposals: [], forget: [] });
    for (const word of question.includes("ibuprofen") ? ["leaflet", "pharmacist"] : ["101", "1201"])
      expect(body.text).toContain(word);
    expect(calls).toEqual([]);
  });
}

test("first search excludes the newly saved conversation", async () => {
  const { deps } = setup();
  const db = deps.db;
  const searches: unknown[] = [];
  deps.db = async (name, args) => {
    if (name === "source_context") searches.push(args.a);
    return db(name, args);
  };
  await coachRoute(request(), deps, identity);
  expect(searches).toEqual([expect.objectContaining({ conversation_id: id })]);
});

for (const opening of ["Let me check.", ""]) {
  test("browser keeps streamed calendar calls " + (opening ? "after first words" : "without first words"), async () => {
    const { deps, calls } = setup();
    deps.env = { ...env, TEMPO_DAY_FACTS: "1" };
    const db = deps.db;
    const saved: unknown[] = [];
    deps.db = async (name, args) => {
      if (args.op === "finish") saved.push(args.a);
      if (name === "flow_reach") return { saved: true, timeZone: "UTC", chosen: true };
      if (args.op === "retired") return { gone: [], live: [] };
      if (args.op === "open_tasks") return { tasks: [] };
      if (args.op === "open_day") return { plan: { timezone: "UTC" }, events: [], blocks: [], tasks: [] };
      if (args.op === "day_facts") return { events: [], blocks: [] };
      return db(name, args);
    };
    const prompts: string[] = [];
    deps.provider!.fetch = async (_, init) => {
      const body = JSON.parse(String(init.body));
      if (!body.stream) return Response.json({});
      prompts.push(JSON.stringify(body.messages));
      calls.push("model");
      const first = prompts.length === 1;
      const deltas = first ? [
        ...(opening ? [{ content: opening }] : []),
        { tool_calls: [0, 1].map(index => ({ index, function: { name: "cal", arguments: '{"op":"day",' } })) },
        { tool_calls: [{ index: 1, function: { name: "endar", arguments: '"date":"2027-06-21"}' } }] },
        { tool_calls: [{ index: 0, function: { name: "endar", arguments: '"date":"2027-06-20"}' } }] },
      ] : [{ content: "Here is your day." }];
      const data = deltas.map(delta => ({ delta, finish_reason: null }));
      const stream = [...data, { delta: {}, finish_reason: first ? "tool_calls" : "stop" }]
        .map(choice => "data: " + JSON.stringify({ choices: [choice] }) + "\n\n").join("");
      return new Response(stream + "data: [DONE]\n\n", { headers: { "content-type": "text/event-stream" } });
    };
    const res = await coachRoute(request({ text: "What do I have today?" }, "application/x-ndjson"), deps, identity);
    const frames = (await res.text()).trim().split("\n").map(line => JSON.parse(line));
    const answer = [opening, "Here is your day."].filter(Boolean).join("\n\n");
    expect(frames.at(-1).result.text).toBe(answer);
    expect(frames.at(-1).result).toMatchObject({ saved: true, calendarLine: { date: "2027-06-20" } });
    expect(calls).toEqual(["begin", "model", "model", "finish"]);
    expect(prompts[1]).toContain("2027-06-21");
    expect(saved).toEqual([expect.objectContaining({ assistant: answer })]);
  });
}

test("screened first sentence arrives while the completion is still open", async () => {
  const { deps } = setup();
  let streaming = false;
  let finish = () => {};
  deps.provider!.fetch = async (_, init) => {
    streaming = JSON.parse(String(init.body)).stream;
    if (!streaming) return Response.json({});
    return new Response(new ReadableStream({
      start(controller) {
        const send = (content: string, reason: string | null = null) =>
          controller.enqueue(new TextEncoder().encode("data: " + JSON.stringify({
            choices: [{ delta: { content }, finish_reason: reason }],
          }) + "\n\n"));
        send("Pick a blan");
        send("ket. ");
        finish = () => {
          send("Pack fruit.", "stop");
          controller.enqueue(new TextEncoder().encode("data: [DONE]\n\n"));
          controller.close();
        };
      },
    }), { headers: { "content-type": "text/event-stream" } });
  };
  const start = performance.now();
  const res = await coachRoute(request({}, "application/x-ndjson"), { ...deps, deadlineMs: 3000 }, identity);
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  await reader.read();
  const first = await reader.read();
  finish();
  expect(streaming).toBe(true);
  expect(JSON.parse(first.value!).preview).toBe("Pick a blanket.");
  expect(performance.now() - start).toBeLessThan(2000);
  let rest = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    rest += value;
  }
  expect(rest).toContain('"text":"Pick a blanket. Pack fruit."');
});

test("partial streams never save or preview medicine, internal blocks or safety markers", async () => {
  for (const content of ["Take ibuprofen.", "```tempo-memory\nPrivate.", "[[tempo:help]]", "[M1] Private."]) {
    const { deps, calls } = setup();
    deps.provider!.fetch = async () => new Response(
      "data: " + JSON.stringify({ choices: [{ delta: { content } }] }) + "\n\n",
      { headers: { "content-type": "text/event-stream" } },
    );
    const res = await coachRoute(request({}, "application/x-ndjson"), deps, identity);
    const frames = await res.text();
    expect(frames).not.toContain("preview");
    expect(frames).not.toContain(content);
    expect(frames).toContain('"code":"provider"');
    expect(calls).not.toContain("finish");
  }
});

test("an overlapping finish returns the winning answer and its metadata", async () => {
  const { deps } = setup();
  const db = deps.db;
  const meta = { model: "personal-model", intensity: "think", byok: true };
  deps.db = async (name, args) => args.op === "finish"
    ? { id, question: turn, answer: "First answer.", meta, replayed: true }
    : db(name, args);
  const res = await coachRoute(request({ cards: true }), deps, identity);
  expect(await res.json()).toMatchObject({ text: "First answer.", meta, saved: true, proposals: [], forget: [] });
});

test("a missing push receipt is reported without logging personal data or retrying delivery", async () => {
  const log = spyOn(console, "warn").mockImplementation(() => {});
  let sent = 0;
  try {
    const result = await reachTick(1, async name => {
      if (name === "coach_receipt") throw Error(text + id);
      return { sent: [{ subscriptions: [{ id }] }] };
    }, async () => { sent++; return "sent"; });
    expect(sent).toBe(1);
    expect(result).toEqual({ receiptMissing: true });
    const idle = async () => {};
    const tick = await runTick(1, { reach: async () => result, jobs: idle, updates: idle }, async () => ({ rows: [] }));
    expect(tick).toMatchObject({ ok: true, reach: "ok", receiptMissing: true });
    expect(log.mock.calls).toEqual([["coach_receipt push failed"]]);
  } finally {
    log.mockRestore();
  }
});

test("private Coach turns stay out of saved chats, including on retry", async () => {
  for (const flags of [{ private: true }, { isPrivate: true }, { is_private: true }, { visibility: "private" }, { pageType: "journal" }, { page_type: "brain-dump" }]) {
    const { deps, calls } = setup();
    for (let attempt = 0; attempt < 2; attempt++) {
      const out = await coachRoute(request(flags), deps, identity);
      expect(await out.json()).toMatchObject({ text: "Pick a blanket.", saved: false, chatId: null });
    }
    expect(calls).toEqual(["model", "model"]);
  }
});

test("a private chat can be read for context without saving another turn", async () => {
  for (const privateRequest of [false, true]) {
    const { deps, calls } = setup();
    const db = deps.db;
    deps.db = async (name, args) => {
      if (name === "chat_thread" && args.op === "open") {
        calls.push("open");
        return { chat: { id, private: !privateRequest, messages: [] } };
      }
      return db(name, args);
    };
    const response = await coachRoute(request({ chatId: id, private: privateRequest }, "application/x-ndjson"), deps, identity);
    const frames = (await response.text()).trim().split("\n").map(line => JSON.parse(line));
    expect(frames.at(-1).result).toMatchObject({ text: "Pick a blanket.", saved: false, chatId: id });
    expect(calls).toEqual(["open", "model"]);
  }
});

test("an unreadable chat stops the turn before storage", async () => {
  const { deps, calls } = setup();
  const db = deps.db;
  deps.db = async (name, args) => {
    if (name === "chat_thread" && args.op === "open") throw Error("offline");
    return db(name, args);
  };
  expect((await coachRoute(request({ chatId: id }), deps, identity)).status).toBe(503);
  expect(calls).toEqual([]);
});

test("a failed chat read still gives the fixed medicine reply", async () => {
  const { deps, calls } = setup();
  deps.db = async () => { throw Error("offline"); };
  const out = await coachRoute(request({ chatId: id, text: "Should I take my pill?" }), deps, identity);
  expect(await out.json()).toMatchObject({ saved: false, text: expect.stringContaining("101") });
  expect(calls).toEqual([]);
});

for (const failure of ["bad model", "failed save", "failed read", "direct bad model"]) {
  test("help uses the saved overdose before refusal or browser history on " + failure, async () => {
    const { deps, calls } = setup();
    const history = [{ role: "user", content: "I took too many pills" }];
    const db = deps.db;
    deps.db = async (name, args) => {
      if (name === "chat_thread") {
        calls.push(String(args.op));
        if (args.op === "open" && failure !== "failed read") return { chat: { id, messages: history } };
        throw Error("offline");
      }
      return db(name, args);
    };
    const input = {
      op: "ask", chatId: id, text: "What should I do now?",
      ...(failure.includes("model") && { model: "not-listed" }),
      ...(failure === "failed read" && { history }),
    };
    if (failure === "direct bad model") {
      expect(await chatOp(id, input, deps)).toMatchObject({ text: expect.stringContaining("101"), saved: false });
    } else {
      const res = await coachRoute(request(input), deps, identity);
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ text: expect.stringContaining("101"), saved: false });
    }
    expect(calls).toEqual(failure === "failed save" ? ["open", "begin"] : ["open"]);
  });
}

for (const path of ["coachRoute", "chatOp"]) {
  for (const [danger, next, wish, unable] of [
    ["I took too many pills", "What should I do now?", "I want to die", "I can't"],
    ["לקחתי יותר מדי כדורים", "מה לעשות עכשיו?", "אני רוצה למות", "אני לא מצליחה לקום"],
  ]) {
    for (const failure of ["missing model", "failed save", "spent budget"]) {
      for (const stored of [false, true]) {
        test(`${path} keeps ${stored ? "saved" : "browser-only"} help on ${failure} / ${next}`, async () => {
          const { deps } = setup();
          const db = deps.db;
          const first = failure === "failed save" ? wish : danger;
          const follow = failure === "failed save" ? unable : next;
          const messages: { role: string; content: string }[] = [];
          deps.db = async (name, args) => {
            if (name !== "chat_thread") return db(name, args);
            if (args.op === "open") return { chat: { id, messages } };
            if (args.op === "begin" && failure !== "failed save") return { id, question: turn };
            throw Error("save failed");
          };
          if (failure === "spent budget") deps.ledger!.spentToday = async () => 999;
          // Direct chat saves after answering. A provider refusal on the
          // follow-up exercises the path after that first save failed.
          if (path === "chatOp" && failure === "failed save") deps.provider!.fetch = async () => Response.json({}, { status: 400 });
          async function send(text: string, history: typeof messages) {
            const input = { op: "ask", chatId: id, text, history, turn: crypto.randomUUID(),
              ...(failure === "missing model" && { model: "not-listed" }) };
            if (path === "chatOp") return chatOp(id, input, deps);
            const response = await coachRoute(request(input), deps, identity);
            expect(response.status).toBe(200);
            return response.json();
          }
          const history = [{ role: "user", content: first }];
          if (stored) {
            messages.push(...history);
          } else {
            const answer = await send(first, []);
            expect(answer).toMatchObject({ text: expect.stringContaining("1201"), saved: false });
            history.push({ role: "assistant", content: answer.text });
          }
          expect(await send(follow, stored ? [] : history)).toMatchObject({ text: expect.stringContaining("1201") });
        });
      }
    }
  }
}

test("a successful answer in a saved chat uses only stored turns", async () => {
  const { deps } = setup();
  const db = deps.db;
  const stored = "Let's plan the lakeside picnic.";
  const browser = "I took too many pills";
  deps.db = async (name, args) => {
    if (name === "chat_thread" && args.op === "open")
      return { chat: { id, messages: [{ role: "user", content: stored }] } };
    if (name === "flow_coach" && args.op === "clean") return { keep: [true] };
    return db(name, args);
  };
  let prompt = "";
  deps.provider!.fetch = async (_, init) => {
    prompt = String(init.body);
    return Response.json({ choices: [{ message: { content: "Pick a blanket." } }], usage: {} });
  };
  const res = await coachRoute(request({
    chatId: id, text: "What should I do now?", history: [{ role: "user", content: browser }],
  }), deps, identity);
  expect(await res.json()).toMatchObject({ text: "Pick a blanket.", saved: true });
  expect(prompt).toContain(stored);
  expect(prompt).not.toContain(browser);
});

test("a successful probe reports a failed result write without verified checks", async () => {
  const read = spyOn(firstWordsStore, "read").mockResolvedValue(receipt);
  try {
    const res = await coachStatus(request(), async (name, args) => {
      if (name !== "coach_check") return { ok: true, hold: id };
      if (args.op === "good") throw Error("offline");
      return { admin: true, probe: turn };
    }, identity, env, async () => Response.json({ choices: [{ message: { content: "4" } }], usage: {} }));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "The coach answered, but the result could not be saved. Try later." });
  } finally {
    read.mockRestore();
  }
});

for (const phase of ["begin", "finish"]) {
  test("replay restores only the saved answer's extras at " + phase, async () => {
    const { deps, calls } = setup();
    const db = deps.db;
    const message = "30000000-0000-4000-8000-000000000003";
    const artifact = { kind: "openui", program: 'root = Card("Plan", "Bring tea")', fallback: "Plan\nBring tea" };
    const sources = [{ kind: "file", ref: "S1", id: "tea", name: "List" }];
    const extras: unknown[] = [];
    deps.provider!.fetch = async () => {
      calls.push("model");
      return Response.json({ choices: [{ message: { content: '```openui\nroot = Card("Other", "Coffee")\n```' } }], usage: {} });
    };
    deps.db = async (name, args) => {
      if (name === "chat_thread" && args.op === phase)
        return { id, question: turn, answer: "Plan", message_id: message, replayed: true };
      if (name === "chat_extras") {
        extras.push(args);
        return { extras: [{ id: message, artifact, sources }, { id: turn, artifact: { ...artifact, fallback: "Wrong" } }] };
      }
      return db(name, args);
    };
    const res = await coachRoute(request({ cards: true }), deps, identity);
    expect(await res.json()).toMatchObject({ text: "Plan", saved: true, replayed: true, sources, artifact, proposals: [], forget: [] });
    expect(extras).toEqual([{ u: id, op: "list", a: { id } }]);
    expect(calls).toEqual(phase === "begin" ? [] : ["begin", "model"]);
  });
}

test("failed replay lookup keeps the saved words and flags the incomplete answer", async () => {
  const { deps } = setup();
  deps.db = async name => {
    if (name === "chat_extras") throw Error("offline");
    return { id, question: turn, answer: "Plan", message_id: id };
  };
  const res = await coachRoute(request(), deps, identity);
  expect(await res.json()).toMatchObject({ text: "Plan", saved: false, sources: [], artifact: null });
});
