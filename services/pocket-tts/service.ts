export type Voice = "one" | "two";
export type Input = { voice: Voice; text: string };
const presets = { one: "caro_davy", two: "peter_yearsley" } as const;
export type Engine = (
  input: Input & { preset: (typeof presets)[Voice] },
  signal: AbortSignal
) => AsyncGenerator<Uint8Array>;

export function validText(text: unknown): text is string {
  return (
    typeof text === "string" &&
    text.length <= 480 &&
    /[a-z]/i.test(text) &&
    /^[\p{Script=Latin}\p{M}0-9 .,!?'"’“”‘()[\]:;%$+&—–…-]+$/u.test(text) &&
    !/(?:\b(?:file|data|https?|blob|ftp):|\b[a-z0-9-]+\.[a-z]{2,}\b)/i.test(text)
  );
}

export function parseInput(value: unknown): Input {
  if (!value || typeof value !== "object" || Object.keys(value).length !== 2)
    throw new Error("Invalid input");
  const { voice, text } = value as Input;
  if ((voice !== "one" && voice !== "two") || !validText(text)) throw new Error("Invalid input");
  return { voice, text };
}

// No production adapter is registered. Slots are not voice assets.
export function createService(engine?: Engine) {
  let active = 0;
  return {
    open(value: unknown, signal: AbortSignal) {
      const input = parseInput(value);
      signal.throwIfAborted();
      if (!engine) return null;
      if (active >= 2) throw new Error("Busy");
      const run = new AbortController();
      const iterator = frames(engine({ ...input, preset: presets[input.voice] }, run.signal));
      active++;
      let closed = false;
      const timer = setTimeout(abort, 35000);
      let sink: ReadableStreamDefaultController<Uint8Array>;
      async function finish() {
        if (closed) return;
        closed = true;
        clearTimeout(timer);
        signal.removeEventListener("abort", abort);
        run.abort();
        try {
          await iterator.return(undefined);
        } finally {
          active--;
        }
      }
      function abort() {
        sink.error(new Error("Stopped"));
        void finish();
      }
      return new ReadableStream<Uint8Array>(
        {
          start(controller) {
            sink = controller;
            signal.addEventListener("abort", abort, { once: true });
          },
          async pull(controller) {
            try {
              const frame = await iterator.next();
              if (closed) return;
              if (!frame.done) return controller.enqueue(frame.value);
              controller.close();
            } catch {
              controller.error(new Error("Speech unavailable"));
            }
            await finish();
          },
          cancel: finish,
        },
        { highWaterMark: 0 }
      );
    },
  };
}

async function* frames(source: AsyncGenerator<Uint8Array>) {
  let remaining = 30 * 48000;
  for await (const chunk of source) {
    remaining -= chunk.length;
    if (!chunk.length || chunk.length % 2 || chunk.length > 48000 || remaining < 0)
      throw new Error("Invalid PCM");
    for (let offset = 0; offset < chunk.length; offset += 1920)
      yield chunk.slice(offset, offset + 1920);
  }
}
