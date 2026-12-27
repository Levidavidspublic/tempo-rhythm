import type { Rpc } from "../connect";

type Session = {
  owner: string;
  zone: string;
  approved: boolean;
  live: boolean;
  budget: "available" | "exhausted";
  consent: boolean;
};
type Usage = { kind: "audio"; ms: number } | { kind: "model" } | { kind: "playback"; chars: number };
type Scope = { owner: string; thread: string; lease: string };
export type VoicePorts = {
  /** Fresh request identity. live is entitlement only. Budget is a separate trusted decision. */
  session(): Promise<Session | null>;
  rpc: Rpc;
  now?(): number;
  after?(ms: number, fn: () => void): () => void;
  /** Atomically hold against call, person/day and global limits. Holds must auto-expire. */
  reserve(scope: Scope, usage: Usage, signal: AbortSignal): Promise<null | ((spent: boolean) => Promise<void>)>;
};

const closed = { status: "closed" } as const;
const exhausted = { status: "exhausted" } as const;
type Grant = { status: "active"; id: string; ttlMs: number; limitReachedAtExpiry?: true };
type Result = Grant | typeof closed | typeof exhausted | { status: "available" | "busy" };

function bounded(usage: Usage) {
  if (usage.kind === "model") return true;
  if (usage.kind === "audio") return Number.isInteger(usage.ms) && usage.ms > 0 && usage.ms <= 30000;
  return usage.kind === "playback" && Number.isInteger(usage.chars) && usage.chars > 0 && usage.chars <= 300;
}

export function createVoice(ports: VoicePorts) {
  const now = ports.now ?? (() => performance.now());
  const after = ports.after ?? ((ms, fn) => {
    const timer = setTimeout(fn, ms);
    return () => clearTimeout(timer);
  });

  async function end(thread: string, lease: string, session?: Session) {
    try {
      const u = session?.owner ?? (await ports.session())?.owner;
      if (u && thread && lease) await ports.rpc("hands_free", { u, op: "end", thread, lease, zone: "UTC" });
    } catch {
      // The generated expiry bounds cleanup even if the request is lost.
    }
  }

  async function request(op: "available" | "start" | "renew" | "check", thread: string,
    lease: string | null, session: Session | null, observing = false): Promise<Result> {
    if (!session?.owner || !thread || ((op === "renew" || op === "check") && !lease)) return closed;
    try {
      if (session.approved === true && session.live === true && session.consent === true && session.zone) {
        if (session.budget !== "available") {
          if (lease && op !== "check") await end(thread, lease, session);
          return session.budget === "exhausted" ? exhausted : closed;
        }
        const data = await ports.rpc("hands_free", { u: session.owner, op, thread, lease, zone: session.zone });
        if (op === "available" && data.status === "busy") return { status: "busy" };
        if (op === "available" && data.status === "available") return { status: "available" };
        if (op !== "available" && data.status === "active" && typeof data.id === "string" && data.id &&
            (!lease || lease === data.id) && typeof data.ttlMs === "number" &&
            Number.isInteger(data.ttlMs) && data.ttlMs > 0 && data.ttlMs <= 45000) {
          return { status: "active", id: data.id, ttlMs: data.ttlMs,
            ...(data.limitReachedAtExpiry === true && { limitReachedAtExpiry: true as const }) };
        }
        if (lease && op !== "check") await end(thread, lease, session);
        return data.status === "exhausted" ? exhausted : closed;
      }
    } catch {
      // Only a background observation may retain an already authorized window.
      if (observing) throw Error();
    }
    if (lease && op !== "check") await end(thread, lease, session);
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
      if (usage.kind === "playback" && usage.chars > 300) return { status: "skipped" } as const;
      const before = now();
      const grant = await request("check", thread, lease, session);
      if (grant.status !== "active") {
        if (!cancel?.aborted) await end(thread, lease, session);
        return grant;
      }
      const controller = new AbortController();
      const signal = cancel ? AbortSignal.any([cancel, controller.signal]) : controller.signal;
      let expiry = () => {};
      let refresh = () => {};
      let limited = false;
      let finished = false;
      const timeout = after(usage.kind === "model" ? 600000 : 60000, () => controller.abort());
      // A check only observes renewals from the browser. Keep the current
      // deadline armed until a fresh grant for this exact owner arrives.
      function watch(current: Grant, sent: number) {
        const left = current.ttlMs - (now() - sent);
        expiry();
        const expire = () => {
          limited = current.limitReachedAtExpiry === true;
          controller.abort();
        };
        if (left <= 0) return expire();
        expiry = after(left, expire);
        if (current.limitReachedAtExpiry || left < 2) return;
        async function observe(retry: boolean) {
          const fresh = await identity();
          if (finished || signal.aborted) return;
          if (fresh?.owner !== session?.owner) return controller.abort();
          const start = now();
          const next = await request("check", thread, lease, fresh, true).catch(() => null);
          if (finished || signal.aborted) return;
          if (!next) {
            if (retry && sent + current.ttlMs - now() > 1000) refresh = after(1000, () => observe(false));
            return;
          }
          if (next.status !== "active") {
            limited = next.status === "exhausted";
            return controller.abort();
          }
          watch(next, start);
        }
        refresh = after(Math.min(15000, left / 2), () => observe(true));
      }
      try {
        if (!bounded(usage)) throw Error();
        watch(grant, before);
        signal.throwIfAborted();
        const stopped = new Promise<never>((_, reject) => {
          signal.addEventListener("abort", () => reject(Error()), { once: true });
        });
        const pending = ports.reserve({ owner: session.owner, thread, lease }, usage, signal);
        const settle = await Promise.race([pending, stopped]).catch(error => {
          // A slow ledger may grant a hold after cancellation.
          void pending.then(late => late?.(false)).catch(() => {});
          throw error;
        });
        if (!settle) {
          if (signal.aborted) return closed;
          await end(thread, lease, session);
          return exhausted;
        }
        let spent = false;
        try {
          signal.throwIfAborted();
          const value = await Promise.race([work(signal, () => { spent = true; }), stopped]);
          signal.throwIfAborted();
          return { status: "ok", value } as const;
        } finally {
          await Promise.race([settle(spent), stopped]);
        }
      } catch {
        if (!cancel?.aborted) await end(thread, lease, session);
        return limited ? exhausted : closed;
      } finally {
        finished = true;
        expiry();
        refresh();
        timeout();
      }
    },
  };
}
