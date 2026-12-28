// Fake room adapter (contract P13): canned replies for tests. Never calls a model or the network.

import type { Envelope, Reply, RoomAdapter } from "../rooms";
import type { RoomAgent } from "../rooms-db";

export type FakeCall = { env: Envelope; signal: AbortSignal; agent: RoomAgent; startedAt: number };

export type FakeScript = {
  /** Reply per agent handle. A string becomes a final reply. */
  replies?: Record<string, string | Reply>;
  /** Handles that never answer by themselves (they wait for Stop or the timeout). */
  hang?: readonly string[];
  /** Wait this long before answering (ms). */
  delayMs?: number;
};

export type FakeAdapter = RoomAdapter & {
  calls: FakeCall[];
  /** Calls whose signal was aborted (Stop or timeout). */
  aborted: FakeCall[];
  stopped: string[];
};

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const t = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(t);
        reject(signal.reason);
      },
      { once: true }
    );
  });

export function fakeAdapter(script: FakeScript = {}): FakeAdapter {
  const calls: FakeCall[] = [];
  const aborted: FakeCall[] = [];
  const stopped: string[] = [];
  return {
    kind: "fake",
    calls,
    aborted,
    stopped,
    async send(env, { signal, agent }) {
      const call = { env, signal, agent, startedAt: Date.now() };
      calls.push(call);
      signal.addEventListener("abort", () => aborted.push(call), { once: true });
      if (script.hang?.includes(env.to)) {
        await new Promise<never>((_, reject) =>
          signal.addEventListener("abort", () => reject(signal.reason), { once: true })
        );
      }
      if (script.delayMs) await wait(script.delayMs, signal);
      const canned = script.replies?.[env.to];
      if (typeof canned === "string") return { kind: "final", text: canned };
      if (canned) return canned;
      return { kind: "final", text: `@${env.to} got it: ${env.text.slice(0, 80)}` };
    },
    async stop(roomId) {
      stopped.push(roomId);
    },
  };
}
