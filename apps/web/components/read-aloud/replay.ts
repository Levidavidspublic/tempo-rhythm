type Source = {
  owner: string;
  id: string;
  revision: string;
  voice: "one" | "two";
  version: string;
};
export type Replay = {
  session: ReturnType<typeof createReplaySession>;
  source: Source;
  sentences: readonly string[];
  authorize: (sentence: string, index: number, signal: AbortSignal) => Promise<boolean>;
};
type Clip = { id: string; revision: string; audio: Uint8Array[][]; bytes: number };
const maximum = 8 * 1024 * 1024;

// One browser session per authenticated owner. No persistence or capture input.
export function createReplaySession(owner: string, limit = maximum) {
  const capacity = Math.min(maximum, Number.isSafeInteger(limit) ? limit : 0);
  const clips = new Map<string, Clip>();
  let disposed = false;
  let active: { id: string; stop: () => void } | undefined;
  let used = 0;
  function drop(key: string) {
    const clip = clips.get(key);
    if (!clip) return;
    used -= clip.bytes;
    clips.delete(key);
  }
  function forget(id: string) {
    if (active?.id === id) active.stop();
    for (const [key, clip] of clips) if (clip.id === id) drop(key);
  }
  function clear() {
    active?.stop();
    clips.clear();
    used = 0;
  }
  return {
    forget,
    clear,
    dispose() {
      disposed = true;
      clear();
    },
    begin({ source, sentences, authorize }: Replay, stop: () => void) {
      const { id, revision, voice, version } = source;
      if (
        disposed ||
        !owner ||
        source.owner !== owner ||
        !id ||
        !revision ||
        !version ||
        !["one", "two"].includes(voice) ||
        !sentences.length ||
        sentences.length > 30 ||
        sentences.some((s) => !s || s.length > 480)
      )
        throw Error("Invalid playback session");
      active?.stop();
      for (const [old, clip] of clips) if (clip.id === id && clip.revision !== revision) drop(old);
      const expected = [...sentences];
      const key = JSON.stringify([owner, id, revision, voice, version, expected]);
      const hit = clips.get(key);
      const run = { id, stop };
      active = run;
      const audio: Uint8Array[][] = [];
      let index = 0,
        bytes = 0,
        chunks = 0,
        keep = true;
      function discard() {
        keep = false;
        audio.length = 0;
      }
      return {
        async next(sentence: string, signal: AbortSignal) {
          const i = index++;
          if (active !== run || expected[i] !== sentence) throw Error("Source changed");
          if (!hit) {
            audio.push([]);
            return null;
          }
          if (!(await authorize(sentence, i, signal)) || active !== run || signal.aborted) {
            if (active === run) drop(key);
            throw Error("Replay unavailable");
          }
          const frames = hit.audio[i];
          let n = 0;
          return new Response(
            new ReadableStream<Uint8Array>({
              pull(c) {
                if (n === frames.length) c.close();
                else c.enqueue(frames[n++].slice());
              },
            }),
            { headers: { "Content-Type": "audio/pcm" } }
          );
        },
        record(frame: Uint8Array) {
          if (hit || !keep || active !== run) return;
          bytes += frame.byteLength;
          if (bytes > capacity || ++chunks > 8192) return discard();
          while (used + bytes > capacity && clips.size) drop(clips.keys().next().value!);
          audio[index - 1].push(frame.slice());
        },
        finish(complete: boolean) {
          if (active !== run) return;
          active = undefined;
          if (hit) return;
          if (!complete || !keep || index !== expected.length || audio.some((a) => !a.length))
            return discard();
          while (clips.size >= 16) drop(clips.keys().next().value!);
          clips.set(key, { id, revision, audio, bytes });
          used += bytes;
        },
      };
    },
  };
}
