import type { Replay } from "./replay";
type Output = { play(data: Uint8Array): Promise<void>; stop(): void };
export type PlayerOptions = {
  replay?: Replay;
  request(sentence: string, signal: AbortSignal): Promise<Response>;
  textOnly?: boolean;
  output?: () => Output;
  fallback?: (sentence: string, signal: AbortSignal) => Promise<void>;
  onState?: (state: "playing" | "idle" | "unavailable") => void;
  onGap?: (ms: number) => void;
  onTiming?: (event: "sentence" | "firstByte" | "scheduled", now: number) => void;
};

function audioOutput(): Output {
  const context = new AudioContext();
  void context.resume().catch(() => {});
  let end = 0;
  const nodes = new Set<AudioBufferSourceNode>();
  return {
    play(data) {
      const samples = new DataView(data.buffer, data.byteOffset, data.length);
      const buffer = context.createBuffer(1, data.length / 2, 24000);
      const channel = buffer.getChannelData(0);
      for (let i = 0; i < channel.length; i++) channel[i] = samples.getInt16(i * 2, true) / 32768;
      const node = context.createBufferSource();
      node.buffer = buffer;
      node.connect(context.destination);
      nodes.add(node);
      end = Math.max(context.currentTime, end);
      node.start(end);
      end += buffer.duration;
      return new Promise<void>((resolve) => {
        node.onended = () => {
          nodes.delete(node);
          node.disconnect();
          resolve();
        };
      });
    },
    stop() {
      for (const node of nodes) node.stop();
      nodes.clear();
      void context.close().catch(() => {});
    },
  };
}

async function localSpeech(text: string, signal: AbortSignal) {
  const synth = window.speechSynthesis;
  const find = () => synth.getVoices().find((v) => v.localService && /^en(-|$)/i.test(v.lang));
  const voice =
    find() ??
    (await new Promise<SpeechSynthesisVoice>((resolve, reject) => {
      const timer = setTimeout(cancel, 1200);
      function cleanup() {
        clearTimeout(timer);
        synth.removeEventListener("voiceschanged", ready);
        signal.removeEventListener("abort", cancel);
      }
      function cancel() {
        cleanup();
        reject(new Error("Local voice unavailable"));
      }
      function ready() {
        const local = find();
        if (local) {
          cleanup();
          resolve(local);
        }
      }
      synth.addEventListener("voiceschanged", ready);
      signal.addEventListener("abort", cancel, { once: true });
      ready();
    }));
  signal.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const words = new SpeechSynthesisUtterance(text);
    words.voice = voice;
    words.lang = voice.lang;
    const cancel = () => {
      synth.cancel();
      reject(new Error("Stopped"));
    };
    signal.addEventListener("abort", cancel, { once: true });
    words.onend = () => {
      signal.removeEventListener("abort", cancel);
      resolve();
    };
    words.onerror = () => {
      signal.removeEventListener("abort", cancel);
      reject(new Error("Speech unavailable"));
    };
    synth.speak(words);
  });
}

async function playStream(
  body: ReadableStream<Uint8Array>,
  output: Output,
  signal: AbortSignal,
  options: PlayerOptions,
  previousEnd?: number,
  record?: (frame: Uint8Array) => void
) {
  const reader = body.getReader();
  const cancel = () => {
    void reader.cancel().catch(() => {});
  };
  signal.addEventListener("abort", cancel, { once: true });
  const pending: Promise<void>[] = [];
  let carry: number | undefined;
  let received = 0,
    scheduled = false;
  try {
    while (!signal.aborted) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value.length) continue;
      if (!received) options.onTiming?.("firstByte", performance.now());
      received += value.length;
      if (received > 1440000) throw new Error("Too long");
      let data = value;
      if (carry !== undefined) {
        data = new Uint8Array(value.length + 1);
        data[0] = carry;
        data.set(value, 1);
      }
      carry = data.length % 2 ? data[data.length - 1] : undefined;
      const length = data.length - (data.length % 2);
      for (let i = 0; i < length; i += 1920) {
        if (pending.length === 2) await pending.shift();
        signal.throwIfAborted();
        const frame = data.subarray(i, Math.min(length, i + 1920));
        record?.(frame);
        pending.push(output.play(frame));
        if (!scheduled) {
          const now = performance.now();
          if (previousEnd !== undefined) options.onGap?.(now - previousEnd);
          options.onTiming?.("scheduled", now);
        }
        scheduled = true;
      }
    }
    if (!scheduled || carry !== undefined) throw new Error("Incomplete audio");
    await Promise.all(pending);
  } finally {
    signal.removeEventListener("abort", cancel);
    cancel();
  }
}

export function createSpeechPlayer(options: PlayerOptions) {
  const queue: string[] = [];
  let current: AbortController | undefined;
  let output: Output | undefined;
  let transaction: ReturnType<Replay["session"]["begin"]> | undefined;
  function stop() {
    transaction?.finish(false);
    transaction = undefined;
    queue.length = 0;
    const previous = current;
    current = undefined;
    previous?.abort();
    output?.stop();
    output = undefined;
    options.onState?.("idle");
  }
  async function pump(run: AbortController) {
    const { signal } = run;
    let previousEnd: number | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function fail() {
      if (current !== run) return;
      stop();
      options.onState?.("unavailable");
    }
    try {
      const replay = options.replay;
      if (replay) transaction = replay.session.begin(replay, stop);
      while (queue.length && !signal.aborted) {
        const sentence = queue.shift()!;
        timer = setTimeout(fail, 35000);
        const cached = transaction ? await transaction.next(sentence, signal) : null;
        signal.throwIfAborted();
        const response = cached ?? (await options.request(sentence, signal));
        if (signal.aborted) {
          await response.body?.cancel();
          return;
        }
        clearTimeout(timer);
        timer = setTimeout(fail, response.status === 204 ? 30000 : 35000);
        if (response.status === 205) {
          clearTimeout(timer);
          continue;
        }
        if (response.status === 204) await (options.fallback ?? localSpeech)(sentence, signal);
        else if (
          response.status === 200 &&
          response.headers.get("content-type") === "audio/pcm" &&
          response.body &&
          output
        )
          await playStream(
            response.body,
            output,
            signal,
            options,
            previousEnd,
            transaction?.record
          );
        else {
          await response.body?.cancel();
          throw new Error("Unavailable");
        }
        previousEnd = response.status === 200 ? performance.now() : undefined;
        clearTimeout(timer);
      }
      if (current === run) {
        transaction?.finish(true);
        stop();
      }
    } catch {
      fail();
    } finally {
      clearTimeout(timer);
    }
  }
  return {
    speak(sentence: string): void {
      if (options.textOnly || !sentence.trim()) return;
      if (sentence.length > 480 || queue.length >= 30) {
        stop();
        options.onState?.("unavailable");
        return;
      }
      options.onTiming?.("sentence", performance.now());
      queue.push(sentence);
      if (current) return;
      current = new AbortController();
      // Unlock during the user gesture. Browser-only speech can still work without Web Audio.
      try {
        output = (options.output ?? audioOutput)();
      } catch {
        output = undefined;
      }
      options.onState?.("playing");
      void pump(current);
    },
    stop,
  };
}
