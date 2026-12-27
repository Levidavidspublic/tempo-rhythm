import { expect, test } from "bun:test";
import { createVoice, type VoicePorts } from "../../apps/web/lib/server/ops/voice";

const session = { owner: "one", zone: "UTC", approved: true, live: true, consent: true, budget: "available" as const };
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

test("return the final-window marker and the owner-only restart status", async () => {
  const final = { ...active, ttlMs: 15000, limitReachedAtExpiry: true };
  const { voice } = setup({ rpc: async (_, a) => a.op === "available" ? { status: "busy" } : final });
  expect(await voice.renew("thread", "call")).toEqual(final);
  expect(await voice.available("thread")).toEqual({ status: "busy" });
});

test("decline just the long playback unit and ignore a cancelled hold refusal", async () => {
  const turn = new AbortController();
  const { voice, events } = setup({ reserve: async () => { turn.abort(); return null; } });
  const long = await voice.run("thread", "call", { kind: "playback", chars: 320 }, async () => 1);
  expect(long.status).toBe("skipped");
  const cancelled = await voice.run("thread", "call", { kind: "model" }, async () => 1, turn.signal);
  expect(cancelled.status).toBe("closed");
  expect(events.filter(e => e.includes("/end/"))).toEqual([]);
});

test("fresh checks let work cross the original grant without extending it themselves", async () => {
  let checks = 0;
  let time = 0;
  const timers = new Map<() => void, number>();
  const { voice } = setup({
    now: () => time,
    after: (ms, fn) => { timers.set(fn, time + ms); return () => { timers.delete(fn); }; },
    rpc: async (_, args) => {
      expect(args.op).toBe("check");
      checks++;
      return active;
    },
  });
  const result = await voice.run("thread", "call", { kind: "model" }, async signal => {
    for (let n = 0; n < 4; n++) {
      const [fn, at] = [...timers].sort((a,b) => a[1] - b[1])[0];
      time = at;
      timers.delete(fn);
      await fn();
    }
    expect(signal.aborted).toBe(false);
    return "answer";
  });
  expect(checks).toBeGreaterThan(1);
  expect(time).toBeGreaterThan(45000);
  expect(result).toEqual({ status: "ok", value: "answer" });
  expect(timers.size).toBe(0);
});

test("a missing renewal or hung model aborts work and settles the hold", async () => {
  for (const limit of [45000, 600000]) {
    const timers = new Map<number, () => void>();
    const started = Promise.withResolvers<AbortSignal>();
    const { voice, events } = setup({
      now: () => 0,
      after: (ms, fn) => { timers.set(ms, fn); return () => { timers.delete(ms); }; },
    });
    const running = voice.run("thread", "call", { kind: "model" }, async signal => {
      started.resolve(signal);
      return new Promise(() => {});
    });
    const signal = await started.promise;
    timers.get(limit)!();
    expect((await running).status).toBe("closed");
    expect(signal.aborted).toBe(true);
    expect(events.slice(-2)).toEqual(["released", "one/end/thread/call"]);
    expect(timers.size).toBe(0);
  }
});

test("late lease checks cannot rearm a finished operation", async () => {
  const timers = new Map<number, () => void>();
  const delayed = Promise.withResolvers<typeof active>();
  const entered = Promise.withResolvers<void>();
  let checks = 0;
  let checking: void | Promise<void>;
  const { voice } = setup({
    now: () => 0,
    after: (ms, fn) => { timers.set(ms, fn); return () => { timers.delete(ms); }; },
    rpc: async () => {
      if (++checks === 1) return active;
      entered.resolve();
      return delayed.promise;
    },
  });
  await voice.run("thread", "call", { kind: "model" }, async () => {
    checking = timers.get(15000)!();
    await entered.promise;
  });
  delayed.resolve(active);
  await checking!;
  expect(timers.size).toBe(0);
});

test("even short active windows can be refreshed, and withdrawn consent releases the lease", async () => {
  const timers = new Map<number, () => void>();
  let time = 0;
  let consent = true;
  const ops: unknown[] = [];
  const { voice } = setup({
    now: () => time,
    after: (ms, fn) => { timers.set(ms, fn); return () => { timers.delete(ms); }; },
    session: async () => ({ ...session, consent }),
    rpc: async (_, a) => { ops.push(a.op); return { ...active, ttlMs: 100 }; },
  });
  const result = await voice.run("thread", "call", { kind: "model" }, async () => {
    time = 50;
    await timers.get(50)!();
    time = 110;
    return "new window";
  });
  expect(result).toEqual({ status: "ok", value: "new window" });
  consent = false;
  await voice.run("thread", "call", { kind: "model" }, async () => "unused");
  expect(ops).toEqual(["check", "check", "end"]);
});

test("cancel while reserving releases a later hold once, never dispatches", async () => {
  const pending = Promise.withResolvers<(spent: boolean) => Promise<void>>();
  const turn = new AbortController();
  const settled: boolean[] = [];
  const { voice, events } = setup({ reserve: async () => { turn.abort(); return pending.promise; } });
  await voice.run("thread", "call", { kind: "model" }, async () => { events.push("dispatch"); }, turn.signal);
  const released = Promise.withResolvers<void>();
  pending.resolve(async spent => { settled.push(spent); released.resolve(); });
  await released.promise;
  expect(settled).toEqual([false]);
  expect(events).toEqual(["one/check/thread/call"]);
});

test("budget exhaustion differs from entitlement or missing approval at every entry", async () => {
  const { voice, events } = setup({ session: async () => ({ ...session, budget: "exhausted" }) });
  expect(await voice.available("thread")).toEqual({ status: "exhausted" });
  expect(await voice.start("thread", true)).toEqual({ status: "exhausted" });
  expect(await voice.renew("thread", "call")).toEqual({ status: "exhausted" });
  const result = await voice.run("thread", "call", { kind: "audio", ms: 30000 }, async () => "unused");
  expect(result.status).toBe("exhausted");
  expect(events).toEqual(["one/end/thread/call", "one/end/thread/call"]);
  for (const key of ["approved", "live", "consent"]) {
    const denied = setup({ session: async () => ({ ...session, [key]: false, budget: "exhausted" }) });
    expect((await denied.voice.start("thread", true)).status).toBe("closed");
  }
});

test("in-flight budget withdrawal stops the turn with the minutes status", async () => {
  let available = true;
  const timers = new Map<number, () => void>();
  const { voice, events } = setup({
    session: async () => ({ ...session, budget: available ? "available" : "exhausted" }),
    now: () => 0,
    after: (ms, fn) => { timers.set(ms, fn); return () => { timers.delete(ms); }; },
  });
  const result = await voice.run("thread", "call", { kind: "model" }, async () => {
    available = false;
    await timers.get(15000)!();
  });
  expect(result.status).toBe("exhausted");
  expect(events.slice(-2)).toEqual(["released", "one/end/thread/call"]);
  expect(timers.size).toBe(0);
});

test("one failed observation retains the original deadline, only a real grant extends it", async () => {
  for (const recovered of [true, false]) {
    const timers = new Map<number, () => void>();
    let time = 0;
    let checks = 0;
    const { voice } = setup({
      now: () => time,
      after: (ms, fn) => {
        const at = time + ms;
        timers.set(at, fn);
        return () => { timers.delete(at); };
      },
      rpc: async (_, a) => {
        if (a.op === "check" && ++checks > 1 && (checks === 2 || !recovered)) throw Error();
        return active;
      },
    });
    const fire = async (at: number) => {
      time = at;
      const task = timers.get(at)!;
      timers.delete(at);
      await task();
    };
    const seen: boolean[] = [];
    const result = await voice.run("thread", "call", { kind: "model" }, async signal => {
      await fire(15000);
      seen.push(signal.aborted, timers.has(45000));
      await fire(16000);
      seen.push(timers.has(45000));
      if (!recovered) await fire(45000);
      return "answer";
    });
    expect(seen).toEqual([false, true, !recovered]);
    expect(checks).toBe(3);
    expect(result.status).toBe(recovered ? "ok" : "closed");
    expect(timers.size).toBe(0);
  }
});

test("initial check failure and explicit denial never get transient grace", async () => {
  let ran = false;
  const { voice } = setup({ rpc: async () => { throw Error(); } });
  expect((await voice.run("thread", "call", { kind: "model" }, async () => { ran = true; })).status).toBe("closed");
  expect(ran).toBe(false);
  let refresh!: () => void;
  let checks = 0;
  const denied = setup({
    now: () => 0,
    after: (ms, fn) => { if (ms === 15000) refresh = fn; return () => {}; },
    rpc: async () => ++checks === 1 ? active : { status: "closed" },
  });
  const result = await denied.voice.run("thread", "call", { kind: "model" }, async () => {
    await refresh();
    return "stale";
  });
  expect(result.status).toBe("closed");
});
