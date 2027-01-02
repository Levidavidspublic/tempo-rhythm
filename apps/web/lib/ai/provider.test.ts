import { describe, expect, mock, test } from "bun:test";
import { DAY_UNREAD, dayLine, FACTS_PREFIX, nowLine, withFreshClock } from "./now";
import { fakeEmbed } from "./fake-provider";
import { findFakeTag, FAKE_DEFAULT_REPLY } from "./fake-replies";
import { costOf, FALLBACK_PER_1K, priceFor } from "./prices";
import {
  buildChatBody,
  chat,
  embed,
  INTENSITIES,
  plainError,
  ProviderError,
  type ChatInput,
  type ProviderDeps,
} from "./provider";

const KEY = "test-only-not-a-real-key";

function okReply(text = "hello", tin = 10, tout = 5): Response {
  return new Response(
    JSON.stringify({ choices: [{ message: { content: text } }], usage: { prompt_tokens: tin, completion_tokens: tout } }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

function deps(
  env: Record<string, string | undefined>,
  replies: Array<() => Response | Promise<Response>>,
): ProviderDeps & { calls: { url: string; body: Record<string, unknown> }[]; sleeps: number[] } {
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  const sleeps: number[] = [];
  let i = 0;
  return {
    env,
    calls,
    sleeps,
    fetch: async (url, init) => {
      calls.push({ url, body: JSON.parse(String(init.body)) as Record<string, unknown> });
      const next = replies[Math.min(i, replies.length - 1)];
      i++;
      if (!next) throw new Error("no reply set");
      return next();
    },
    sleep: async (ms) => {
      sleeps.push(ms);
    },
  };
}

const base: ChatInput = {
  userId: "user-a",
  model: "some-model",
  intensity: "fast",
  messages: [{ role: "user", content: "hi" }],
};

describe("fake provider", () => {
  test("AI_PROVIDER=fake never calls fetch", async () => {
    const spy = mock(async () => okReply());
    const out = await chat(base, { env: { AI_PROVIDER: "fake", DEEPINFRA_API_KEY: KEY }, fetch: spy, sleep: async () => {} });
    expect(spy).toHaveBeenCalledTimes(0);
    expect(out.provider).toBe("fake");
    expect(out.costUsd).toBe(0);
    expect(out.text).toBe(FAKE_DEFAULT_REPLY);
  });

  test("a [[tool:…]] tag picks a canned reply", async () => {
    const out = await chat(
      { ...base, messages: [{ role: "system", content: "Break it down [[tool:breakdown]]" }, ...base.messages] },
      { env: { AI_PROVIDER: "fake" }, fetch: mock(async () => okReply()), sleep: async () => {} },
    );
    expect(JSON.parse(out.text).first_tiny_step).toBe("Open the document");
  });

  test("findFakeTag reads only system messages", () => {
    expect(findFakeTag([{ role: "user", content: "[[skill:plan-job]]" }])).toBeNull();
    expect(findFakeTag([{ role: "system", content: "x [[skill:plan-job]]" }])).toBe("skill:plan-job");
  });

  test("embed() in fake mode returns 1,024 numbers per text, same text same vector", async () => {
    const spy = mock(async () => okReply());
    const v = await embed(["one", "two", "one"], { env: { AI_PROVIDER: "fake" }, fetch: spy, sleep: async () => {} });
    expect(spy).toHaveBeenCalledTimes(0);
    expect(v).toHaveLength(3);
    for (const row of v) expect(row).toHaveLength(1024);
    expect(v[0]).toEqual(v[2] as number[]);
    expect(v[0]).not.toEqual(v[1] as number[]);
    const norm = Math.sqrt((v[0] as number[]).reduce((s, n) => s + n * n, 0));
    expect(norm).toBeCloseTo(1, 6);
    expect(fakeEmbed([])).toEqual([]);
  });
});

describe("intensity", () => {
  test("fast / think / super set the documented request fields", () => {
    const expected = {
      fast: { reasoning_effort: "low", max_tokens: 1800 },
      think: { reasoning_effort: "medium", max_tokens: 2000 },
      super: { reasoning_effort: "high", max_tokens: 8000 },
    } as const;
    for (const intensity of INTENSITIES) {
      const body = buildChatBody({ ...base, intensity }, "m", true);
      expect(body.reasoning_effort).toBe(expected[intensity].reasoning_effort);
      expect(body.max_tokens).toBe(expected[intensity].max_tokens);
      expect(body.model).toBe("m");
    }
  });

  test("the live call sends the intensity fields and reports intensityApplied", async () => {
    const d = deps({ DEEPINFRA_API_KEY: KEY }, [() => okReply()]);
    const out = await chat({ ...base, intensity: "think" }, d);
    expect(d.calls[0]?.url).toBe("https://api.deepinfra.com/v1/openai/chat/completions");
    expect(d.calls[0]?.body.reasoning_effort).toBe("medium");
    expect(d.calls[0]?.body.max_tokens).toBe(2000);
    expect(out.intensityApplied).toBe(true);
    expect(out.provider).toBe("deepinfra");
    expect(out.byok).toBe(false);
  });

  test("an unsupported field is dropped and intensityApplied=false is returned", async () => {
    const d = deps({ DEEPINFRA_API_KEY: KEY }, [
      () => new Response('{"error":"unknown field reasoning_effort"}', { status: 400 }),
      () => okReply("plain answer"),
    ]);
    const out = await chat({ ...base, intensity: "super" }, d);
    expect(d.calls).toHaveLength(2);
    expect(d.calls[0]?.body.reasoning_effort).toBe("high");
    expect("reasoning_effort" in (d.calls[1]?.body ?? {})).toBe(false);
    expect(out.text).toBe("plain answer");
    expect(out.intensityApplied).toBe(false);
  });
});

describe("retry and errors", () => {
  test("429 retries once after 500 ms, then throws a typed error", async () => {
    const d = deps({ DEEPINFRA_API_KEY: KEY }, [() => new Response("busy", { status: 429 })]);
    const err = await chat(base, d).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect((err as ProviderError).code).toBe("rate_limited");
    expect(d.calls).toHaveLength(2);
    expect(d.sleeps).toEqual([500]);
    expect(plainError(err)).toBe("The AI service is busy. Try again in a minute.");
  });

  test("429 then 200 succeeds on the retry", async () => {
    const d = deps({ DEEPINFRA_API_KEY: KEY }, [() => new Response("busy", { status: 429 }), () => okReply("second")]);
    const out = await chat(base, d);
    expect(out.text).toBe("second");
    expect(d.calls).toHaveLength(2);
  });

  test("a down built-in provider fails over to the next one", async () => {
    const d = deps({ DEEPINFRA_API_KEY: KEY, TOGETHER_API_KEY: KEY }, [
      () => new Response("down", { status: 503 }),
      () => new Response("down", { status: 503 }),
      () => okReply("from together"),
    ]);
    const out = await chat(base, d);
    expect(out.provider).toBe("together");
    expect(d.calls[2]?.url).toBe("https://api.together.xyz/v1/chat/completions");
  });

  test("no model or no key gives a plain no_provider error", async () => {
    const noModel = await chat({ ...base, model: undefined }, deps({ DEEPINFRA_API_KEY: KEY }, [() => okReply()])).catch((e: unknown) => e);
    expect((noModel as ProviderError).code).toBe("no_provider");
    const noKey = await chat(base, deps({}, [() => okReply()])).catch((e: unknown) => e);
    expect((noKey as ProviderError).code).toBe("no_provider");
  });

  test("errors never carry the key or the response body", async () => {
    const d = deps({ DEEPINFRA_API_KEY: KEY }, [() => new Response(`bad key ${KEY}`, { status: 401 })]);
    const err = (await chat(base, d).catch((e: unknown) => e)) as ProviderError;
    expect(err.code).toBe("auth");
    expect(err.message.includes(KEY)).toBe(false);
    expect(d.calls).toHaveLength(1);
  });

  test("a BYOK endpoint is used first, marked byok, and costs Amit nothing", async () => {
    const d = deps({ DEEPINFRA_API_KEY: KEY }, [() => okReply("mine", 1000, 1000)]);
    d.resolveUserEndpoint = async (userId, model) =>
      userId === "user-a" && model === "some-model"
        ? { provider: "custom", baseUrl: "https://llm.example.com/v1", apiKey: "user-key", byok: true }
        : null;
    const out = await chat(base, d);
    expect(d.calls[0]?.url).toBe("https://llm.example.com/v1/chat/completions");
    expect(out.byok).toBe(true);
    expect(out.costUsd).toBe(0);
  });
});

describe("an endpoint with its own sender", () => {
  const own = { provider: "custom", baseUrl: "https://llm.example.com/v1", apiKey: "user-key" };

  test("each custom send gets a fresh clock and drops stale day facts on retry", async () => {
    const before = Date.UTC(2026, 11, 1, 23, 59);
    const after = before + 120_000;
    const d = deps({}, []);
    const custom = deps({}, [() => new Response("busy", { status: 429 }), () => okReply()]);
    d.resolveUserEndpoint = async () => ({ ...own, byok: true, send: custom.fetch });
    const facts = FACTS_PREFIX + "\n" + dayLine(before, "UTC");
    const messages = [{ role: "system" as const, content: facts }, ...base.messages];
    await chat({ ...base, messages }, withFreshClock(d, () => nowLine(custom.calls.length ? after : before, "UTC")));
    expect(d.calls).toHaveLength(0);
    expect(custom.calls.map(c => c.body.messages)).toEqual([before, after].map(ms => [
      { role: "system", content: ms === before ? facts : DAY_UNREAD },
      { role: "system", content: nowLine(ms, "UTC") },
      ...base.messages,
    ]));
  });

  test("answers through it, with the same request, and never through the normal one", async () => {
    const d = deps({ DEEPINFRA_API_KEY: KEY }, [() => okReply("normal")]);
    const sent: { url: string; init: RequestInit }[] = [];
    const send = async (url: string, init: RequestInit) => {
      sent.push({ url, init });
      return sent.length === 1 ? new Response("busy", { status: 503 }) : okReply("own");
    };
    d.resolveUserEndpoint = async () => ({ ...own, byok: true, send });
    const out = await chat(base, d);
    expect(out).toMatchObject({ text: "own", byok: true, costUsd: 0 });
    expect(d.calls).toHaveLength(0);
    // Tried again once, through the same sender.
    expect(sent.map((s) => s.url)).toEqual(Array(2).fill("https://llm.example.com/v1/chat/completions"));
    expect(sent[0]?.init).toMatchObject({ method: "POST", redirect: "error", headers: { authorization: "Bearer user-key" } });
    expect(sent[0]?.init.signal).toBeInstanceOf(AbortSignal);
  });

  test("when it fails, the answer fails and nothing goes out another way", async () => {
    const d = deps({ DEEPINFRA_API_KEY: KEY }, [() => okReply("normal")]);
    d.resolveUserEndpoint = async () => ({ ...own, byok: true, send: () => Promise.reject(new TypeError("no")) });
    expect(((await chat(base, d).catch((e: unknown) => e)) as ProviderError).code).toBe("unavailable");
    expect(d.calls).toHaveLength(0);
  });

  test("a stop reaches it", async () => {
    const d = deps({}, []);
    const stop = new AbortController();
    const send = (_: string, init: RequestInit) =>
      new Promise<Response>((_ok, no) => {
        init.signal?.addEventListener("abort", () => no(init.signal?.reason));
        stop.abort();
      });
    d.resolveUserEndpoint = async () => ({ ...own, byok: true, send });
    expect(((await chat({ ...base, signal: stop.signal }, d).catch((e: unknown) => e)) as Error).name).toBe("AbortError");
  });

  test("a key of Tempo's own never uses it, so the budget guard sees every send", async () => {
    const d = deps({}, [() => okReply("normal")]);
    const send = mock(async () => okReply("own"));
    d.resolveUserEndpoint = async () => ({ ...own, byok: false, send });
    expect((await chat(base, d)).text).toBe("normal");
    expect(send).not.toHaveBeenCalled();
  });
});

describe("prices", () => {
  test("an unknown model uses the fallback price and is flagged", () => {
    const p = priceFor("no-such-model");
    expect(p.known).toBe(false);
    expect(p.inPer1k).toBe(FALLBACK_PER_1K);
    expect(costOf("no-such-model", 1000, 1000)).toBe(0.004);
    expect(priceFor("fake").known).toBe(true);
  });

  test("DeepSeek V4.1 Flash is booked at its checked price", () => {
    const model = "deepseek-ai/DeepSeek-V4.1-Flash-1214";
    expect(priceFor(model)).toEqual({ inPer1k: 0.0002, outPer1k: 0.0006, known: true, reasoning: true });
    expect(costOf(model, 1_000_000, 1_000_000)).toBe(0.8);
  });
});

describe("stopped, slow and half answers", () => {
  const live = { DEEPINFRA_API_KEY: KEY };
  test("stopped before it begins, or in the wait before a second try, nothing more is sent", async () => {
    const early = deps(live, [() => okReply()]);
    await expect(chat({ ...base, signal: AbortSignal.abort() }, early)).rejects.toMatchObject({ name: "AbortError" });
    expect(early.calls).toHaveLength(0);
    const stop = new AbortController();
    const later = deps(live, [() => new Response("", { status: 429 })]);
    later.sleep = async () => stop.abort();
    await expect(chat({ ...base, signal: stop.signal }, later)).rejects.toMatchObject({ name: "AbortError" });
    expect(later.calls).toHaveLength(1);
  });
  test("a stop in the middle of the answer is a stop, and broken words are a broken answer", async () => {
    const stop = new AbortController();
    const half = deps(live, []);
    half.fetch = async (_url, init) => new Response(new ReadableStream({ start: (out) => { init.signal?.addEventListener("abort", () => out.error(new DOMException("stopped", "AbortError"))); setTimeout(() => stop.abort(), 5); } }));
    await expect(chat({ ...base, signal: stop.signal }, half)).rejects.toMatchObject({ name: "AbortError" });
    await expect(chat(base, deps(live, [() => new Response("not json")]))).rejects.toMatchObject({ code: "bad_response" });
  });
  test("half a count is no count", async () => {
    const answer = (usage: unknown) => () => Response.json({ choices: [{ message: { content: "ok" } }], usage });
    for (const usage of [{ prompt_tokens: 1000 }, { completion_tokens: 9 }, { prompt_tokens: 1000, completion_tokens: null }, {}])
      expect(await chat(base, deps(live, [answer(usage)]))).toMatchObject({ tokensIn: 0, tokensOut: 0 });
    expect(await chat(base, deps(live, [answer({ prompt_tokens: 1000, completion_tokens: 0 })]))).toMatchObject({ tokensIn: 1000, tokensOut: 0 });
  });
  test("a follow-up goes to the provider that gave the answer, or to nobody", async () => {
    const once = { provider: "openai", intensityApplied: true };
    const moved = deps(live, [() => okReply()]);
    await expect(chat({ ...base, once }, moved)).rejects.toMatchObject({ code: "no_provider" });
    const own = { provider: "openai", baseUrl: "https://api.openai.com/v1", apiKey: KEY, byok: true };
    await expect(chat({ ...base, once: { ...once, provider: "deepinfra" } }, { ...moved, resolveUserEndpoint: async () => own })).rejects.toMatchObject({ code: "no_provider" });
    expect(moved.calls).toHaveLength(0);
    expect(await chat({ ...base, once }, { ...moved, resolveUserEndpoint: async () => own })).toMatchObject({ provider: "openai", byok: true });
    expect(await chat({ ...base, once: { ...once, provider: "deepinfra" } }, moved)).toMatchObject({ provider: "deepinfra" });
  });
  test("what is only for Tempo itself does not go out", () => {
    expect(buildChatBody({ ...base, messages: [{ role: "user", content: "hi", own: "hi" }] }, "m", false).messages).toEqual([{ role: "user", content: "hi" }]);
  });
  test("a model named like a part of every object has the price of an unknown one", () => {
    for (const model of ["constructor", "toString", "__proto__"]) {
      expect(priceFor(model)).toEqual({ inPer1k: FALLBACK_PER_1K, outPer1k: FALLBACK_PER_1K, known: false, reasoning: true });
      expect(costOf(model, 1000, 1000)).toBe(0.004);
    }
  });
});

test("a streamed answer uses a byte budget and closes early when full", async () => {
  const chunk = new Uint8Array(64 * 1024).fill(32);
  for (const status of [200, 400]) {
    let chunks = 0;
    let closed = false;
    const stream = new ReadableStream({
      pull(controller) {
        if (++chunks <= 84) controller.enqueue(chunk);
        else controller.close();
      },
      cancel() { closed = true; },
    });
    const input = { ...base, once: { provider: "deepinfra", intensityApplied: true } };
    const local = deps({ DEEPINFRA_API_KEY: KEY }, [() => new Response(stream, { status })]);
    await expect(chat(input, local)).rejects.toMatchObject({ code: status === 200 ? "bad_response" : "bad_request" });
    expect(closed).toBe(true);
    expect(chunks).toBeLessThan(status === 200 ? 84 : 4);
    expect(local.calls).toHaveLength(1);
  }
}, 2000);

test("a reply preserves words across byte boundaries", async () => {
  const bytes = new TextEncoder().encode(await okReply("שלום").text());
  const reply = new ReadableStream({ start(out) {
    for (const byte of bytes) out.enqueue(Uint8Array.of(byte));
    out.close();
  } });
  expect((await chat(base, deps({ DEEPINFRA_API_KEY: KEY }, [() => new Response(reply)]))).text).toBe("שלום");
}, 2000);

test("invalid token counts discard the entire usage pair", async () => {
  for (const n of [-1, 0.5, false]) {
    const reply = () => Response.json({ choices: [{ message: { content: "ok" } }], usage: { prompt_tokens: n, completion_tokens: 2 } });
    expect(await chat(base, deps({ DEEPINFRA_API_KEY: KEY }, [reply]))).toMatchObject({ tokensIn: 0, tokensOut: 0 });
  }
});

test("embedding coordinates must be finite numbers", async () => {
  const reply = () => Response.json({ data: [{ embedding: Array(1024).fill(null) }] });
  await expect(embed(["one"], deps({ DEEPINFRA_API_KEY: KEY }, [reply]))).rejects.toMatchObject({ code: "bad_response" });
});

test("embedding indices must cover each input exactly once", async () => {
  const vector = (index: unknown, n = 0) => ({ index, embedding: Array.from({ length: 1024 }, (_, i) => Number(i === n)) });
  const read = (data: unknown[]) => embed(["one", "two"], deps({ DEEPINFRA_API_KEY: KEY }, [() => Response.json({ data })]));
  for (const indices of [[1, 1], [0, 0], [0, 2], [-1, 1], [0, 0.5], [0, "1"], [undefined, 1], [null, 1]]) {
    await expect(read(indices.map(vector))).rejects.toMatchObject({ code: "bad_response" });
  }
  await expect(read([null, vector(1)])).rejects.toMatchObject({ code: "bad_response" });
  const ordered = await read([vector(1, 1), vector(0)]);
  expect(ordered.map(v => v.slice(0, 2))).toEqual([[1, 0], [0, 1]]);
});

test("valid indices do not excuse invalid embedding coordinates", async () => {
  const reply = () => Response.json({ data: [{ index: 0, embedding: Array(1024).fill(null) }] });
  await expect(embed(["one"], deps({ DEEPINFRA_API_KEY: KEY }, [reply]))).rejects.toMatchObject({ code: "bad_response" });
});
