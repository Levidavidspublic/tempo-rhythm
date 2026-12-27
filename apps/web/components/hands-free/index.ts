import { concern } from "../../lib/ai/crisis";
import { VOICE_CLIENT_LIMITS } from "../../lib/voice-runtime";
import { MAX_VOICE_TEXT_UNITS } from "../coach/voice/voiceSession";

type Mood = "idle" | "listening" | "thinking" | "talking" | "resting";
type Grant = { status: "active"; id: string; ttlMs: number; limitReachedAtExpiry?: boolean } | { status: "closed" | "exhausted" };
type Mic = { listen(): void; stop(): void };
type Player = { speak(sentence: string): void; stop(): void };
type Finish = (pcm: Int16Array) => Promise<void>;
export type HandsFreePorts = {
  available(): Promise<{ status: "available" | "busy" | "closed" | "exhausted" }>;
  /** Request permission only. Begin capture in listen, bind track/permission loss to lost. */
  openMic(signal: AbortSignal, beginSpeech: () => Finish, lost: () => void): Promise<Mic>;
  start(): Promise<Grant>;
  renew(id: string): Promise<Grant>;
  end(id: string): Promise<void>;
  transcribe(pcm: Int16Array, id: string, signal: AbortSignal): Promise<string | { status: "exhausted" }>;
  player(onState: (state: "queued" | "playing" | "idle" | "unavailable" | "exhausted") => void, id: string): Player;
  earlier(): readonly string[];
  help(text: string): void;
  /** Same checked chat path as typing. Only complete approved sentences, proposals stay pending. */
  typed(text: string, signal: AbortSignal, sentence: (value: string) => void, id: string): Promise<"ok" | "help" | "exhausted">;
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
  let phaseTimer = () => {};

  function show(next: Mood) {
    mood = next;
    for (const listener of listeners) listener();
  }

  function stop(message?: string) {
    if (signal.aborted) return;
    life.abort();
    expiry();
    heartbeat();
    phaseTimer();
    interrupt();
    try { mic?.stop(); } finally {
      if (id) void p.end(id).catch(() => {});
      show("resting");
      if (message) p.notice(message);
    }
  }

  function bound(ms: number) {
    phaseTimer();
    phaseTimer = after(ms, () => stop(unavailable));
  }

  function listen() {
    phaseTimer();
    phaseTimer = after(VOICE_CLIENT_LIMITS.idleMs, () => stop());
    show("listening");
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
    // The sample cap is 30 s. Allow a final frame and delivery before declaring a stalled producer.
    bound(35000);
    show("listening");
    return async pcm => {
      if (finished || current.aborted) return discard(pcm);
      finished = true;
      try {
        if (!pcm.length || pcm.length > 480000) throw Error();
        bound(60000);
        show("thinking");
        const wipe = () => { pcm.fill(0); };
        current.addEventListener("abort", wipe, { once: true });
        const transcript = await p.transcribe(pcm, id, current).finally(() => {
          wipe();
          current.removeEventListener("abort", wipe);
        });
        if (current.aborted) return;
        if (typeof transcript !== "string") return stop(minutes);
        const text = transcript.trim();
        if (!text) return listen();
        if (text.length > MAX_VOICE_TEXT_UNITS) throw Error();
        if (concern(text, p.earlier())) {
          stop();
          p.help(text);
          return;
        }
        bound(600000);
        player = p.player(state => {
          if (current.aborted) return;
          if (state === "unavailable") return stop(unavailable);
          if (state === "exhausted") return stop(minutes);
          if (state === "queued") return;
          if (state === "playing") return show("talking");
          queued = false;
          if (delivered) listen();
          else show("thinking");
        }, id);
        const result = await p.typed(text, current, sentence => {
          if (current.aborted || delivered || sentence.length > 300) return;
          queued = true;
          player?.speak(sentence);
        }, id);
        delivered = true;
        if (current.aborted) return;
        if (result === "help") stop();
        else if (result === "exhausted") stop(minutes);
        else if (queued) bound(600000);
        else listen();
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
      const message = result.limitReachedAtExpiry === true ? minutes : unavailable;
      if (!Number.isInteger(ttl) || ttl <= 0 || ttl > 45000) return stop(message);
      expiry();
      expiry = after(ttl, () => stop(message));
      if (!result.limitReachedAtExpiry) heartbeat = after(15000, grant);
    } catch { stop(unavailable); }
  }

  async function start() {
    if (started || signal.aborted) return;
    started = true;
    try {
      const check = await p.available();
      if (signal.aborted) return;
      if (check.status === "busy") return stop("A call is still open. Stop it or try again in 45 seconds. You can keep typing.");
      if (check.status !== "available") return stop(check.status === "exhausted" ? minutes : unavailable);
      const opened = await p.openMic(signal, beginSpeech, () => stop(unavailable));
      if (signal.aborted) return opened.stop();
      mic = opened;
      expiry = after(15000, () => stop(unavailable));
      await grant();
      if (signal.aborted) return;
      listen();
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
