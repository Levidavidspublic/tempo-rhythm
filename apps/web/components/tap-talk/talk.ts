import { conversationRoute, crisis } from "../../lib/ai/crisis";
import { sentencesOf } from "../../lib/ai/sentences";

export interface Ports {
  /** True only for this owner with current voice and AI consent and available budget. */
  approved(): boolean;
  capture(signal: AbortSignal, listening: () => void): Promise<Uint8Array>;
  transcribe(pcm: Uint8Array, signal: AbortSignal): Promise<string | null>;
  history(): readonly string[];
  help(transcript: string): void;
  /** Same typed path. Emit only complete sentences after all output checks. */
  checkedReply(text: string, emit: (sentence: string) => void, signal: AbortSignal): Promise<void>;
  player: { speak(sentence: string): void; stop(): void };
}

export interface VoiceState {
  phase: "idle" | "permission" | "listening" | "thinking" | "reply" | "type";
  transcript: string;
  reply: string;
  question: boolean;
  preference?: string;
}

const initial: VoiceState = { phase: "idle", transcript: "", reply: "", question: false };
export type Talk = ReturnType<typeof createTalk>;

/** One instance shared by both modes for this owner only. No persistent drafts. */
export function createTalk(ports: Ports) {
  let state = initial;
  let active: AbortController | undefined;
  let disposed = false;
  let asked = false;
  const listeners = new Set<() => void>();
  function update(patch: Partial<VoiceState>) {
    state = { ...state, ...patch };
    listeners.forEach(fn => fn());
  }
  function stop() {
    active?.abort();
    active = undefined;
    ports.player.stop();
    update({ phase: "idle" });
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
    const { signal } = turn;
    function current() {
      if (signal.aborted) return false;
      if (!ports.approved()) throw Error();
      return true;
    }
    try {
      if (!current()) return;
      update({ phase: "permission" });
      const pcm = await ports.capture(signal, () => {
        if (!signal.aborted) update({ phase: "listening" });
      });
      const clear = () => pcm.fill(0);
      let text: string | undefined;
      try {
        if (!current()) return;
        signal.addEventListener("abort", clear, { once: true });
        update({ phase: "thinking" });
        text = (await ports.transcribe(pcm, signal))?.trim();
      } finally {
        clear();
        signal.removeEventListener("abort", clear);
      }
      if (!current()) return;
      if (!text || text.length > 8000) throw Error();
      update({ transcript: text, reply: "" });
      const history = ports.history();
      if (crisis(text, history)) {
        stop();
        ports.help(text);
        return;
      }
      const { own } = conversationRoute(text, history);
      let accepting = true;
      function emit(sentence: string) {
        if (!accepting || !current() || !sentence.trim()) return;
        update({ phase: "reply", reply: [state.reply, sentence].filter(Boolean).join(" ") });
        if (current()) ports.player.speak(sentence);
      }
      if (own) {
        for (const sentence of sentencesOf(own)) emit(sentence.text);
        if (current()) update({ reply: own });
      } else {
        await ports.checkedReply(text, emit, signal);
      }
      accepting = false;
      if (!current()) return;
      if (!state.reply) throw Error();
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
