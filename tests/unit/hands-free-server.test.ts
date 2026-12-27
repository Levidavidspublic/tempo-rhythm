import { expect, test } from "bun:test";
import { createVoice, type VoicePorts } from "../../apps/web/lib/server/ops/voice";

const session = { owner: "one", zone: "UTC", approved: true, live: true, consent: true };
const active = { status: "active", id: "call", ttlMs: 45000 } as const;

function setup(overrides: Partial<VoicePorts> = {}) {
  const events: string[] = [];
  const voice = createVoice({
    session: async () => session,
    rpc: async (_, a) => {
      events.push([a.u, a.op, a.thread, a.lease].join("/"));
      return active;
    },
    reserve: async (_, usage) => {
      events.push(usage.kind);
      return async (spent) => { events.push(spent ? "charged" : "released"); };
    },
    ...overrides,
  });
  return { voice, events };
}

test("only approved, entitled, consenting sessions with explicit mic permission can start", async () => {
  for (const identity of [null, ...["approved", "live", "consent"].map(key => ({ ...session, [key]: false }))]) {
    const { voice, events } = setup({ session: async () => identity });
    expect((await voice.start("thread", true)).status).toBe("closed");
    expect(events).toEqual([]);
  }
  const { voice, events } = setup();
  await voice.start("thread", false);
  await voice.start("", true);
  expect(events).toEqual([]);
  expect(await voice.start("thread", true)).toEqual(active);
  expect(events).toEqual(["one/start/thread/"]);
});

test("recheck session before every turn, close an owned lease on withdrawal or exhaustion", async () => {
  const { voice, events } = setup({ session: async () => ({ ...session, consent: false }) });
  expect((await voice.renew("thread", "call")).status).toBe("closed");
  expect(events).toEqual(["one/end/thread/call"]);
  const ops: unknown[] = [];
  const limited = setup({ rpc: async (_, a) => { ops.push(a.op); return { status: "exhausted" }; } });
  expect((await limited.voice.renew("thread", "call")).status).toBe("exhausted");
  expect(ops).toEqual(["renew", "end"]);
});

test("short grant and bounded hold before any work, spend survives failure", async () => {
  const { voice, events } = setup();
  for (const ms of [0, NaN, 30001]) {
    await voice.run("thread", "call", { kind: "audio", ms }, async () => 1);
  }
  expect(events).not.toContain("audio");
  events.length = 0;
  const result = await voice.run("thread", "call", { kind: "audio", ms: 500 }, async (signal, spend) => {
    expect(signal.aborted).toBe(false);
    spend();
    return "words";
  });
  expect(result).toEqual({ status: "ok", value: "words" });
  expect(events).toEqual(["one/check/thread/call", "audio", "charged"]);
  await voice.run("thread", "call", { kind: "model" }, async (_, spend) => { spend(); throw Error(); });
  expect(events.slice(-3)).toEqual(["model", "charged", "one/end/thread/call"]);
  await voice.run("thread", "call", { kind: "playback", chars: 30 }, async () => { throw Error(); });
  expect(events.slice(-3)).toEqual(["playback", "released", "one/end/thread/call"]);
});

test("no work without a hold or on a wrong or expired grant", async () => {
  let ran = false;
  for (const override of [
    { reserve: async () => null },
    { rpc: async () => ({ ...active, id: "other" }) },
    { rpc: async () => ({ ...active, ttlMs: 0 }) },
  ]) {
    const { voice } = setup(override);
    await voice.run("thread", "call", { kind: "model" }, async () => { ran = true; });
  }
  expect(ran).toBe(false);
});

test("barge-in releases a cancelled turn without ending the next turn's lease", async () => {
  const { voice, events } = setup();
  const turn = new AbortController();
  const result = await voice.run("thread", "call", { kind: "model" }, async () => {
    turn.abort();
    return "stale";
  }, turn.signal);
  expect(result.status).toBe("closed");
  expect(events).toEqual(["one/check/thread/call", "model", "released"]);
});
