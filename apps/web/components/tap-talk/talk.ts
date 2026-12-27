import { conversationRoute, crisis } from "../../lib/ai/crisis";
import { BULLET, endsAt, sentencesOf } from "../../lib/ai/sentences";

type Emit = (text: string, boundary?: "unit" | "fragment") => void;
export interface Ports {
  onTiming?(event: "captureEnd" | "modelStart" | "firstSentence" | "playing", time: number): void;
  /** True only for this owner with current voice and AI consent and available budget. */
  approved(): boolean;
  capture(signal: AbortSignal, listening: () => void): Promise<Uint8Array>;
  transcribe(pcm: Uint8Array, signal: AbortSignal): Promise<string | null>;
  history(): readonly string[];
  help(transcript: string): void;
  /** Same typed path. Emit only complete sentences after all output checks. */
  checkedReply(text: string, emit: Emit, signal: AbortSignal): Promise<void>;
  player: { speak(sentence: string): void; stop(): void };
}

export interface VoiceState {
  mood: "idle" | "listening" | "thinking" | "talking" | "happy" | "resting";
  phase: "idle" | "permission" | "listening" | "thinking" | "reply" | "type";
  transcript: string;
  reply: string;
  display: string;
  question: boolean;
  preference?: string;
}

const initial: VoiceState = { mood: "idle", phase: "idle", transcript: "", reply: "", display: "", question: false };
export type Talk = ReturnType<typeof createTalk>;

/** One instance shared by both modes for this owner only. No persistent drafts. */
export function createTalk(ports: Ports) {
  let state = initial;
  let active: AbortController | undefined;
  let replyDone = false;
  let playing = false;
  let drained = false;
  function stamp(name: Parameters<NonNullable<Ports["onTiming"]>>[0]) {
    ports.onTiming?.(name, performance.now());
  }
  let disposed = false;
  let asked = false;
  const listeners = new Set<() => void>();
  function update(patch: Partial<VoiceState>) {
    state = { ...state, ...patch };
    for (const fn of listeners) fn();
  }
  function stop() {
    active?.abort();
    active = undefined;
    ports.player.stop();
    update({ phase: "idle", mood: "resting" });
  }
  function firstUse() {
    if (disposed || asked) return;
    asked = true;
    update({ question: true });
  }
  async function tap() {
    if (disposed) return;
    stop();
    const turn = new AbortController();
    active = turn;
    replyDone = playing = drained = false;
    const { signal } = turn;
    function current() {
      if (signal.aborted) return false;
      if (!ports.approved()) {
        asked = false;
        state = initial;
        throw Error();
      }
      return true;
    }
    try {
      if (!current()) return;
      update({ phase: "permission", mood: "idle" });
      const pcm = await ports.capture(signal, () => {
        if (!signal.aborted) update({ phase: "listening", mood: "listening" });
      });
      const clear = () => pcm.fill(0);
      let text: string | undefined;
      try {
        if (!current()) return;
        stamp("captureEnd");
        signal.addEventListener("abort", clear, { once: true });
        update({ phase: "thinking", mood: "thinking" });
        text = (await ports.transcribe(pcm, signal))?.trim();
      } finally {
        clear();
        signal.removeEventListener("abort", clear);
      }
      if (!current()) return;
      if (!text || text.length > 8000) throw Error();
      update({ transcript: text, reply: "", display: "" });
      const history = ports.history();
      if (crisis(text, history)) {
        stop();
        ports.help(text);
        return;
      }
      const { own } = conversationRoute(text, history);
      let accepting = true;
      function speak(sentence: string, newLine = false) {
        if (!accepting || !current() || !sentence.trim()) return;
        if (!state.reply) stamp("firstSentence");
        drained = false;
        update({
          phase: "reply",
          mood: state.mood === "talking" ? "talking" : "thinking",
          reply: [state.reply, sentence].filter(Boolean).join(" "),
          display: [state.display, sentence].filter(Boolean).join(newLine ? "\n" : " "),
        });
        if (current()) ports.player.speak(sentence);
      }
      if (own) {
        for (const sentence of sentencesOf(own)) speak(sentence.text);
        if (current()) update({ reply: own, display: own });
      } else {
        let line = "";
        let sent = 0;
        let newLine = false;
        let total = 0;
        // Keep the entire current line. Slicing off a spoken prefix changes
        // whether a later number is interpreted as a leading list marker.
        function drain(final: boolean) {
          const parts = sentencesOf(line);
          const list = !!BULLET.exec(line)?.[0].trim();
          // The last part can still grow into a decimal, abbreviation, or
          // punctuation cluster. Only commit it on a known boundary.
          const limit = final ? parts.length : parts.length - 1;
          while (sent < limit && current()) {
            speak(parts[sent].text, sent === 0 && (newLine || list));
            sent++;
          }
          if (final) {
            newLine = list || line.trimEnd().endsWith(":");
            line = "";
            sent = 0;
          }
        }
        stamp("modelStart");
        await ports.checkedReply(text, (chunk, boundary) => {
          if (!accepting || !current() || !chunk) return;
          total += chunk.length;
          if (total > 8000) throw Error();
          // Legacy callbacks use leading whitespace for continuations.
          if (line && (boundary === "unit" || (!boundary && !/^\s/.test(chunk)))) drain(true);
          const lines = chunk.split(/\r\n?|\n/);
          for (const [index, piece] of lines.entries()) {
            if (index) {
              drain(true);
              newLine = true;
            }
            line += piece;
          }
          if (!line) return;
          const legacyEnd = !boundary && /[.!?]["”’)]?$/.test(line) &&
            (!line.endsWith(".") || endsAt(line, line.length - 1));
          drain(boundary === "unit" || legacyEnd);
        }, signal);
        if (current()) drain(true);
      }
      accepting = false;
      if (!current()) return;
      if (!state.reply) throw Error();
      replyDone = true;
      if (drained) update({ phase: "idle" });
      firstUse();
    } catch {
      if (!signal.aborted) {
        stop();
        update({ phase: "type" });
      }
    }
  }
  return {
    tap, stop, firstUse,
    /** Bind only the active turn's player. Scheduling audio is not playback. */
    playback(event: "queued" | "playing" | "idle" | "unavailable") {
      if (!active || active.signal.aborted || (!replyDone && state.phase !== "reply")) return;
      if (event === "queued") {
        drained = false;
        if (state.mood !== "talking") update({ phase: "reply", mood: "thinking" });
        return;
      }
      if (event === "playing" && !playing) {
        playing = true;
        stamp("playing");
      }
      drained = event !== "playing";
      update({ phase: drained && replyDone ? "idle" : "reply", mood: event === "playing" ? "talking" : event === "idle" ? "idle" : "resting" });
    },
    /** Host calls this only after a confirmed write succeeds. */
    confirmedDone() {
      if (!disposed && active && replyDone && state.mood === "idle") update({ mood: "happy" });
    },
    getSnapshot: () => state,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => { listeners.delete(fn); };
    },
    choose(value: string) {
      if (state.question && value.trim()) {
        update({ question: false, preference: value === "Skip" ? undefined : value.trim() });
      }
    },
    dispose() {
      disposed = true;
      stop();
      state = initial;
      asked = false;
      update({});
      listeners.clear();
    },
  };
}
