import type { Rpc } from "../connect";

type Session = {
  owner: string;
  zone: string;
  approved: boolean;
  live: boolean;
  consent: boolean;
};
type Usage = { kind: "audio"; ms: number } | { kind: "model" } | { kind: "playback"; chars: number };
type Scope = { owner: string; thread: string; lease: string };
export type VoicePorts = {
  /** Fresh request identity. live includes entitlement and budget availability. */
  session(): Promise<Session | null>;
  rpc: Rpc;
  /** Atomically hold against call, person/day and global limits. Holds must auto-expire. */
  reserve(scope: Scope, usage: Usage, signal: AbortSignal): Promise<null | ((spent: boolean) => Promise<void>)>;
};

const closed = { status: "closed" } as const;
const exhausted = { status: "exhausted" } as const;
type Grant = { status: "active"; id: string; ttlMs: number };
type Result = Grant | typeof closed | typeof exhausted | { status: "available" };

function bounded(usage: Usage) {
  if (usage.kind === "model") return true;
  if (usage.kind === "audio") return Number.isInteger(usage.ms) && usage.ms > 0 && usage.ms <= 30000;
  return usage.kind === "playback" && Number.isInteger(usage.chars) && usage.chars > 0 && usage.chars <= 300;
}

export function createVoice(ports: VoicePorts) {
  async function end(thread: string, lease: string, session?: Session) {
    try {
      const u = session?.owner ?? (await ports.session())?.owner;
      if (u && thread && lease) await ports.rpc("hands_free", { u, op: "end", thread, lease, zone: "UTC" });
    } catch {
      // The generated expiry bounds cleanup even if the request is lost.
    }
  }

  async function request(op: "available" | "start" | "renew" | "check", thread: string,
    lease: string | null, session: Session | null): Promise<Result> {
    if (!session?.owner || !thread || ((op === "renew" || op === "check") && !lease)) return closed;
    try {
      if (session.approved === true && session.live === true && session.consent === true && session.zone) {
        const data = await ports.rpc("hands_free", { u: session.owner, op, thread, lease, zone: session.zone });
        if (op === "available" && data.status === "available") return { status: "available" };
        if (op !== "available" && data.status === "active" && typeof data.id === "string" && data.id &&
            (!lease || lease === data.id) && typeof data.ttlMs === "number" &&
            Number.isInteger(data.ttlMs) && data.ttlMs > 0 && data.ttlMs <= 45000) {
          return { status: "active", id: data.id, ttlMs: data.ttlMs };
        }
        if (lease) await end(thread, lease, session);
        return data.status === "exhausted" ? exhausted : closed;
      }
    } catch {
      // Never forward provider or database errors.
    }
    if (lease) await end(thread, lease, session);
    return closed;
  }

  const identity = () => ports.session().catch(() => null);
  return {
    available: async (thread: string) => request("available", thread, null, await identity()),
    start: async (thread: string, mic: boolean) => mic === true ? request("start", thread, null, await identity()) : closed,
    renew: async (thread: string, id: string) => request("renew", thread, id, await identity()),
    end: (thread: string, id: string) => end(thread, id),

    /** Work must honor cancellation and mark spend at dispatch, even if delivery later fails. */
    async run<T>(thread: string, lease: string, usage: Usage,
      work: (signal: AbortSignal, spend: () => void) => Promise<T>, cancel?: AbortSignal) {
      const session = await identity();
      if (!session) return closed;
      const before = performance.now();
      const grant = await request("check", thread, lease, session);
      if (grant.status !== "active") return grant;
      const controller = new AbortController();
      const signal = cancel ? AbortSignal.any([cancel, controller.signal]) : controller.signal;
      const remaining = grant.ttlMs - (performance.now() - before);
      const timer = setTimeout(() => controller.abort(), remaining);
      try {
        if (remaining <= 0 || !bounded(usage)) throw Error();
        signal.throwIfAborted();
        const settle = await ports.reserve({ owner: session.owner, thread, lease }, usage, signal);
        if (!settle) {
          await end(thread, lease, session);
          return exhausted;
        }
        let spent = false;
        try {
          signal.throwIfAborted();
          const value = await work(signal, () => { spent = true; });
          signal.throwIfAborted();
          return { status: "ok", value } as const;
        } finally {
          await settle(spent);
        }
      } catch {
        if (!cancel?.aborted || controller.signal.aborted) await end(thread, lease, session);
        return closed;
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
