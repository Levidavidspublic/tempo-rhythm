import { concern } from "../../lib/ai/crisis";
import { VOICE_CLIENT_LIMITS } from "../../lib/voice-runtime";
import { MAX_VOICE_TEXT_UNITS } from "../coach/voice/voiceSession";

type Mood = "idle" | "listening" | "thinking" | "talking" | "resting";
type Grant = { status: "active"; id: string; ttlMs: number } | { status: "closed" | "exhausted" };
type Mic = { listen(): void; stop(): void };
type Player = { speak(sentence: string): void; stop(): void };
type Finish = (pcm: Int16Array) => Promise<void>;
export type HandsFreePorts = {
  available(): Promise<{ status: "available" | "closed" | "exhausted" }>;
  /** Request permission only. Begin capture in listen, bind track/permission loss to lost. */
  openMic(signal: AbortSignal, beginSpeech: () => Finish, lost: () => void): Promise<Mic>;
  start(): Promise<Grant>;
  renew(id: string): Promise<Grant>;
  end(id: string): Promise<void>;
  transcribe(pcm: Int16Array, id: string, signal: AbortSignal): Promise<string>;
  player(onState: (state: "playing" | "idle" | "unavailable") => void, id: string): Player;
  earlier(): readonly string[];
  help(text: string): void;
  /** Same checked chat path as typing. Only complete approved sentences, proposals stay pending. */
  typed(text: string, signal: AbortSignal, sentence: (value: string) => void, id: string): Promise<"ok" | "help">;
  notice(text: string): void;
  now?(): number;
  after?(ms: number, fn: () => void): () => void;
};

function delay(ms: number, fn: () => void) {
  const timer = setTimeout(fn, ms);
  return () => clearTimeout(timer);
}

const minutes = "That’s all the voice time for today. You can keep typing.";
const unavailable = "Voice stopped. You can keep typing.";
const discard: Finish = async pcm => { pcm.fill(0); };

/** One instance per explicit Start, bound to one signed-in person and thread. */
export function createHandsFree(p: HandsFreePorts) {
  const now = p.now ?? (() => performance.now());
  const after = p.after ?? delay;
  const listeners = new Set<() => void>();
  const life = new AbortController();
  const { signal } = life;
  let mood: Mood = "idle";
  let started = false;
  let mic: Mic | undefined;
  let id = "";
  let interrupt = () => {};
  let expiry = () => {};
  let heartbeat = () => {};
  let idle = () => {};

  function show(next: Mood) {
    mood = next;
    for (const listener of listeners) listener();
  }

  function stop(message?: string) {
    if (signal.aborted) return;
    life.abort();
    expiry();
    heartbeat();
    idle();
    interrupt();
    try { mic?.stop(); } finally {
      if (id) void p.end(id).catch(() => {});
      show("resting");
      if (message) p.notice(message);
    }
  }

  function activity() {
    idle();
    idle = after(VOICE_CLIENT_LIMITS.idleMs, () => stop());
  }

  function beginSpeech(): Finish {
    if (!id || signal.aborted) return discard;
    interrupt();
    const turn = new AbortController();
    const current = turn.signal;
    let player: Player | undefined;
    let finished = false;
    let delivered = false;
    let queued = false;
    interrupt = () => {
      turn.abort();
      try { player?.stop(); } catch { /* Continue microphone cleanup. */ }
    };
    activity();
    show("listening");
    return async pcm => {
      if (finished || current.aborted) return discard(pcm);
      finished = true;
      try {
        if (!pcm.length || pcm.length > 480000) throw Error();
        show("thinking");
        const wipe = () => { pcm.fill(0); };
        current.addEventListener("abort", wipe, { once: true });
        const text = (await p.transcribe(pcm, id, current).finally(() => {
          wipe();
          current.removeEventListener("abort", wipe);
        })).trim();
        if (current.aborted) return;
        if (!text) return show("listening");
        if (text.length > MAX_VOICE_TEXT_UNITS) throw Error();
        if (concern(text, p.earlier())) {
          stop();
          p.help(text);
          return;
        }
        player = p.player(state => {
          if (current.aborted) return;
          if (state === "unavailable") return stop(unavailable);
          show(state === "playing" ? "talking" : "listening");
        }, id);
        const result = await p.typed(text, current, sentence => {
          if (current.aborted || delivered) return;
          queued = true;
          player?.speak(sentence);
        }, id);
        delivered = true;
        if (current.aborted) return;
        if (result === "help") stop();
        else if (!queued) show("listening");
      } catch {
        pcm.fill(0);
        if (!current.aborted) stop(unavailable);
      }
    };
  }

  async function grant() {
    const before = now();
    try {
      const result = await (id ? p.renew(id) : p.start());
      if (result.status !== "active") return stop(result.status === "exhausted" ? minutes : unavailable);
      if (signal.aborted) {
        if (!id) await p.end(result.id);
        return;
      }
      if (!result.id || (id && result.id !== id)) return stop(unavailable);
      id = result.id;
      const ttl = result.ttlMs - Math.floor(now() - before);
      if (!Number.isInteger(ttl) || ttl <= 0 || ttl > 45000) return stop(unavailable);
      expiry();
      expiry = after(ttl, () => stop(unavailable));
      heartbeat = after(15000, grant);
    } catch { stop(unavailable); }
  }

  async function start() {
    if (started || signal.aborted) return;
    started = true;
    try {
      const check = await p.available();
      if (signal.aborted) return;
      if (check.status !== "available") return stop(check.status === "exhausted" ? minutes : unavailable);
      const opened = await p.openMic(signal, beginSpeech, () => stop(unavailable));
      if (signal.aborted) return opened.stop();
      mic = opened;
      expiry = after(15000, () => stop(unavailable));
      await grant();
      if (signal.aborted) return;
      activity();
      show("listening");
      mic.listen();
    } catch { stop(unavailable); }
  }

  return {
    start, stop: () => stop(),
    getSnapshot: () => mood,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}
