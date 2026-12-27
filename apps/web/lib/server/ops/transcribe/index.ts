type Session = { owner: string; ai: boolean; microphone: boolean; external: boolean };
type Decoder = { decode: (pcm: Uint8Array, signal: AbortSignal) => Promise<string> };
type Settlement = (started: boolean) => Promise<void>;

export interface Dependencies {
  /** Server context only. Re-read on every transition, including after a hold. */
  session(): Session | null;
  /** Atomically hold this person's daily milliseconds and the full rounded cost. */
  reserve(owner: string, ms: number, engine: "parakeet" | "whisper"): Promise<Settlement | null>;
  local?: Decoder & { licensed: boolean; measured: boolean };
  /** Requires approved retention, format, pricing and rounding. No default provider. */
  whisper?: Decoder & { verified: boolean };
}

/** RAM-ONLY. One instance per server. Input ownership transfers to this function. */
export function createTranscriber(deps: Dependencies) {
  const active = new Set<string>();
  return async (pcm: Uint8Array, signal: AbortSignal): Promise<string | null> => {
    let locked: string | undefined;
    const clear = () => pcm.fill(0);
    signal.addEventListener("abort", clear, { once: true });
    try {
      if (!pcm.length || pcm.length > 960000 || pcm.length % 2) return null;
      const owner = deps.session()?.owner;
      if (!owner?.trim() || active.has(owner) || active.size >= 2) return null;
      const engine = deps.local ? "parakeet" : "whisper";
      const decoder = deps.local ?? deps.whisper;
      const allowed = () => {
        const session = deps.session();
        return !signal.aborted && session?.owner === owner && session.ai === true &&
          session.microphone === true && (engine === "parakeet"
            ? deps.local === decoder && deps.local?.licensed === true && deps.local.measured === true
            : deps.whisper === decoder && deps.whisper?.verified === true && session.external === true);
      };
      if (!decoder || !allowed()) return null;
      active.add(owner);
      locked = owner;
      const settle = await deps.reserve(owner, Math.ceil(pcm.length / 32), engine);
      if (!settle) return null;
      let started = false;
      let text = "";
      try {
        if (!allowed()) return null;
        started = true;
        text = (await decoder.decode(pcm, signal)).trim();
      } finally {
        clear();
        await settle(started);
      }
      return allowed() && text && text.length <= 8000 ? text : null;
    } catch {
      return null;
    } finally {
      signal.removeEventListener("abort", clear);
      clear();
      if (locked) active.delete(locked);
    }
  };
}
