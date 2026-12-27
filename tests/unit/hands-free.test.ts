import { expect, test } from "bun:test";
import { createHandsFree, type HandsFreePorts } from "../../apps/web/components/hands-free";
import { conversationRoute } from "../../apps/web/lib/ai/crisis";

const active = { status: "active", id: "call", ttlMs: 45000 } as const;
function setup(overrides: Partial<HandsFreePorts> = {}) {
  const events: string[] = [];
  const timers = new Map<number, () => void>();
  let speech!: Parameters<HandsFreePorts["openMic"]>[1];
  let lost!: () => void;
  let playback!: Parameters<HandsFreePorts["player"]>[0];
  const call = createHandsFree({
    available: async () => ({ status: "available" }),
    openMic: async (_, begin, onLost) => {
      events.push("permission");
      speech = begin;
      lost = onLost;
      return { listen: () => events.push("mic"), stop: () => events.push("off") };
    },
    start: async () => active,
    renew: async () => active,
    end: async id => { events.push("end " + id); },
    transcribe: async pcm => String(pcm[0]),
    player: onState => {
      playback = onState;
      return { stop: () => events.push("silent"), speak: s => events.push(s) };
    },
    earlier: () => [],
    help: text => events.push("help " + text),
    typed: async (text, _, sentence) => { events.push(text); sentence("Answer."); return "ok"; },
    notice: text => events.push(text),
    now: () => 0,
    after: (ms, fn) => { timers.set(ms, fn); return () => { timers.delete(ms); }; },
    ...overrides,
  });
  return { call, events, timers, begin: () => speech(), revoke: () => lost(), state: () => playback };
}

test("actual playback drives talking, speech stops it now and discards late callbacks and audio", async () => {
  const replies: ((s: string) => void)[] = [];
  const signals: AbortSignal[] = [];
  const h = setup({ typed: async (text, signal, sentence) => {
    signals.push(signal);
    replies.push(sentence);
    sentence(text + ".");
    return "ok";
  } });
  expect(h.call.getSnapshot()).toBe("idle");
  await h.call.start();
  expect(h.call.getSnapshot()).toBe("listening");
  const old = h.begin();
  const pcm = new Int16Array([1]);
  await old(pcm);
  expect(pcm[0]).toBe(0);
  expect(h.events.at(-1)).toBe("1.");
  expect(h.call.getSnapshot()).toBe("thinking");
  const stale = h.state();
  stale("playing");
  expect(h.call.getSnapshot()).toBe("talking");
  const next = h.begin();
  expect(h.events.at(-1)).toBe("silent");
  expect(signals[0].aborted).toBe(true);
  stale("playing");
  expect(h.call.getSnapshot()).toBe("listening");
  replies[0]("Old.");
  await old(new Int16Array([3]));
  await next(new Int16Array([2]));
  expect(h.events).toEqual(["permission", "mic", "1.", "silent", "2."]);
  h.call.stop();
  h.call.stop();
  expect(h.events.slice(-3)).toEqual(["silent", "off", "end call"]);
  expect(h.timers.size).toBe(0);
});

test("help stops recording and medicine stays on the typed fixed path", async () => {
  for (const text of ["I want to kill myself", "Should I take more Ritalin?"]) {
    const h = setup({ transcribe: async () => text, typed: async (words, _, sentence) => {
      const answer = conversationRoute(words, []).own;
      if (!answer) throw Error();
      sentence(answer);
      return "ok";
    } });
    await h.call.start();
    await h.begin()(new Int16Array([2]));
    if (text.startsWith("I")) {
      expect(h.events).toContain("off");
      expect(h.events).toContain("help " + text);
    } else {
      expect(h.events).toContain(conversationRoute(text, []).own!);
    }
    h.call.stop();
  }
});

test("no recording without availability and permission, stop on permission loss or expiry", async () => {
  const denied = setup({ available: async () => ({ status: "closed" }) });
  await denied.call.start();
  expect(denied.events).not.toContain("permission");
  const refused = setup({ openMic: async () => { throw Error(); } });
  await refused.call.start();
  expect(refused.events).not.toContain("mic");
  for (const reason of ["permission", "expiry", "minutes"]) {
    const h = setup({ renew: async () => ({ status: "exhausted" }) });
    await h.call.start();
    if (reason === "permission") h.revoke();
    else if (reason === "expiry") h.timers.get(45000)!();
    else {
      await h.timers.get(15000)!();
      expect(h.events.at(-1)).toContain("keep typing");
    }
    expect(h.call.getSnapshot()).toBe("resting");
    expect(h.events).toContain("off");
    expect(h.events).toContain("end call");
    expect(h.timers.size).toBe(0);
  }
});

test("a late start after sign-out is released without opening capture", async () => {
  const grant = Promise.withResolvers<typeof active>();
  const ready = Promise.withResolvers<void>();
  const h = setup({ start: () => { ready.resolve(); return grant.promise; } });
  const pending = h.call.start();
  await ready.promise;
  h.call.stop();
  grant.resolve(active);
  await pending;
  expect(h.events).toEqual(["permission", "off", "end call"]);
});

test("interrupt wipes pending PCM immediately even when transcription ignores cancellation", async () => {
  const words = Promise.withResolvers<string>();
  const h = setup({ transcribe: () => words.promise });
  await h.call.start();
  const pcm = new Int16Array([5, 6]);
  const pending = h.begin()(pcm);
  h.begin();
  expect([...pcm]).toEqual([0, 0]);
  words.resolve("old words");
  await pending;
  expect(h.events).not.toContain("old words");
  h.call.stop();
});

test("a missing grant cannot hold a permitted mic indefinitely", async () => {
  const grant = Promise.withResolvers<typeof active>();
  const ready = Promise.withResolvers<void>();
  const h = setup({ start: () => { ready.resolve(); return grant.promise; } });
  const pending = h.call.start();
  await ready.promise;
  h.timers.get(15000)!();
  expect(h.events).toContain("off");
  grant.resolve(active);
  await pending;
  expect(h.events).toContain("end call");
});

test("a failed transcription or oversized buffer ends capture and discards samples", async () => {
  for (const n of [1, 480001]) {
    const h = setup({ transcribe: async () => { throw Error(); } });
    await h.call.start();
    const pcm = new Int16Array(n).fill(5);
    await h.begin()(pcm);
    expect(pcm[0]).toBe(0);
    expect(h.events).toContain("off");
    expect(h.events).toContain("end call");
  }
});

function clock() {
  let time = 0;
  const jobs = new Map<() => void, number>();
  return {
    now: () => time,
    after(ms: number, fn: () => void) {
      jobs.set(fn, time + ms);
      return () => { jobs.delete(fn); };
    },
    async advance(ms: number) {
      const end = time + ms;
      while (jobs.size) {
        const [fn, at] = [...jobs].sort((a,b) => a[1] - b[1])[0];
        if (at > end) break;
        time = at;
        jobs.delete(fn);
        await fn();
      }
      time = end;
    },
  };
}

test("a full call ends on the SQL final grant with the minutes message", async () => {
  const c = clock();
  const h = setup({ ...c, renew: async () => {
    const left = 900000 - c.now();
    return { ...active, ttlMs: Math.min(left, 45000), limitReachedAtExpiry: left <= 45000 };
  } });
  await h.call.start();
  for (let n = 0; n < 15; n++) {
    await h.begin()(new Int16Array([1]));
    h.state()("idle");
    await c.advance(n === 14 ? 59999 : 60000);
  }
  expect(h.events).not.toContain("off");
  await c.advance(1);
  expect(h.events.slice(-3)).toEqual(["off", "end call", "That’s all the voice time for today. You can keep typing."]);
});

test("each stage carries typed exhaustion, a restart explains the wait without recording", async () => {
  const busy = setup({ available: async () => ({ status: "busy" }) });
  await busy.call.start();
  expect(busy.events).toHaveLength(1);
  expect(busy.events[0]).toContain("45 seconds");
  for (const stage of ["audio", "model", "playback"]) {
    const h = setup({
      transcribe: async () => stage === "audio" ? { status: "exhausted" } : "hello",
      typed: async (_, __, emit) => {
        if (stage === "model") return "exhausted";
        emit("Hi.");
        return "ok";
      },
    });
    await h.call.start();
    await h.begin()(new Int16Array([1]));
    if (stage === "playback") h.state()("exhausted");
    expect(h.events.slice(-3)).toEqual(["off", "end call", "That’s all the voice time for today. You can keep typing."]);
  }
});

test("only silence consumes idle time, including after a long reply and playback", async () => {
  const c = clock();
  const h = setup({ ...c, typed: async (_, __, emit) => {
    emit("First");
    h.state()("idle");
    expect(h.call.getSnapshot()).toBe("thinking");
    await c.advance(95000);
    emit("Second");
    return "ok";
  } });
  await h.call.start();
  await h.begin()(new Int16Array([1]));
  expect(h.events).toContain("Second");
  expect(h.call.getSnapshot()).toBe("thinking");
  h.state()("playing");
  await c.advance(110000);
  expect(h.call.getSnapshot()).toBe("talking");
  h.state()("idle");
  await c.advance(89999);
  expect(h.call.getSnapshot()).toBe("listening");
  await c.advance(1);
  expect(h.events.slice(-2)).toEqual(["off", "end call"]);
});

test("hung capture, transcription, answer and playback have separate bounds", async () => {
  for (const stage of ["capture", "audio", "reply", "player"]) {
    const c = clock();
    const answered = Promise.withResolvers<void>();
    const h = setup({ ...c,
      transcribe: async () => stage === "audio" ? new Promise<string>(() => {}) : "hello",
      typed: async (_, __, emit) => {
        answered.resolve();
        if (stage === "reply") return new Promise<"ok">(() => {});
        emit("Hi.");
        return "ok";
      },
    });
    await h.call.start();
    const finish = h.begin();
    if (stage === "player") await finish(new Int16Array([1]));
    else if (stage !== "capture") void finish(new Int16Array([1]));
    if (stage === "reply") await answered.promise;
    if (stage === "capture") {
      await c.advance(34999);
      expect(h.events).not.toContain("off");
      await c.advance(1);
    } else await c.advance(stage === "audio" ? 60000 : 600000);
    expect(h.events).toContain("off");
    expect(h.events).toContain("end call");
    expect(h.events.at(-1)).toContain("keep typing");
  }
});

test("oversized unsegmented speech stays text-only and queueing never signals talking", async () => {
  const long = "x".repeat(320);
  const h = setup({ typed: async (_, __, emit) => {
    emit(long);
    emit("Checked heading");
    return "ok";
  } });
  await h.call.start();
  await h.begin()(new Int16Array([3]));
  expect(h.events).not.toContain(long);
  expect(h.events).toContain("Checked heading");
  h.state()("queued");
  expect(h.call.getSnapshot()).toBe("thinking");
  h.state()("playing");
  expect(h.call.getSnapshot()).toBe("talking");
  h.call.stop();
});

test("30 seconds plus frame delivery transcribes once, clears PCM and keeps listening", async () => {
  const c = clock();
  let requests = 0;
  let renewals = 0;
  const h = setup({ ...c,
    renew: async () => { renewals++; return active; },
    transcribe: async (pcm, lease, signal) => {
      requests++;
      expect(lease).toBe("call");
      expect(signal.aborted).toBe(false);
      expect(pcm.length).toBe(480000);
      expect(pcm.at(-1)).toBe(9);
      return "complete words";
    },
  });
  await h.call.start();
  const finish = h.begin();
  const pcm = new Int16Array(480000).fill(9);
  await c.advance(30000);
  expect(h.events).toEqual(["permission", "mic"]);
  await c.advance(128);
  await finish(pcm);
  await finish(new Int16Array([5]));
  expect(renewals).toBe(2);
  expect(requests).toBe(1);
  expect(pcm.every(sample => sample === 0)).toBe(true);
  expect(h.events).toEqual(["permission", "mic", "complete words", "Answer."]);
  h.state()("playing");
  await c.advance(5000);
  expect(h.call.getSnapshot()).toBe("talking");
  h.state()("idle");
  expect(h.call.getSnapshot()).toBe("listening");
  h.call.stop();
  expect(h.events.slice(-3)).toEqual(["silent", "off", "end call"]);
});

test("stop, revocation and expiry during frame delivery discard late samples exactly once", async () => {
  for (const reason of ["stop", "permission", "expiry", "hung"]) {
    const c = clock();
    const h = setup({ ...c, renew: async () => reason === "expiry"
      ? { ...active, ttlMs: 15050, limitReachedAtExpiry: true } : active });
    await h.call.start();
    const finish = h.begin();
    await c.advance(30001);
    expect(h.events).not.toContain("off");
    if (reason === "stop") h.call.stop();
    else if (reason === "permission") h.revoke();
    else await c.advance(reason === "expiry" ? 49 : 4999);
    const pcm = new Int16Array(480000).fill(8);
    await finish(pcm);
    await c.advance(90000);
    expect(pcm.every(sample => sample === 0)).toBe(true);
    expect(h.events.filter(e => e === "off" || e === "end call")).toEqual(["off", "end call"]);
    expect(h.events).not.toContain("Answer.");
    expect(h.call.getSnapshot()).toBe("resting");
  }
});
