import { LINES, holdsMark } from "../../../ai/dose-lines";
import { parseInput, type Input } from "../../../../../../services/pocket-tts/service";

export type Approved = {
  owner: string;
  revision: string;
  lang: string;
  checked: boolean;
  kind: "answer" | "note" | keyof typeof LINES;
  sentences: readonly string[];
};

type Ports = {
  resolve(owner: string, id: string): Promise<Approved | null>;
  consent(owner: string, mode: "private" | "browser"): Promise<boolean>;
  reserve(
    owner: string,
    maxMs: number
  ): Promise<null | ((spentMs: number) => void | Promise<void>)>;
  open(input: Input, signal: AbortSignal): Promise<ReadableStream<Uint8Array> | null>;
};
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const empty = (status: number) => new Response(null, { status, headers });

// Construct once per web process. The ledger also enforces cross-process daily limits.
// The route supplies the authenticated owner separately from the untrusted body.
export function createReader(ports: Ports) {
  const calls = new Map<string, number[]>();
  const active = new Set<string>();
  return async (owner: string, body: unknown, signal: AbortSignal): Promise<Response> => {
    if (
      !owner ||
      !body ||
      typeof body !== "object" ||
      Object.keys(body).length !== 5 ||
      signal.aborted
    )
      return empty(403);
    const { id, revision, index, sentence, voice } = body as Record<string, unknown>;
    if (
      typeof id !== "string" ||
      !id ||
      id.length > 160 ||
      typeof revision !== "string" ||
      !revision ||
      typeof index !== "number" ||
      !Number.isSafeInteger(index) ||
      index < 0
    )
      return empty(403);
    if (typeof sentence !== "string" || sentence.length > 480 || holdsMark(sentence))
      return empty(403);
    let input: Input;
    try {
      // Compare the original below. Only this pronunciation goes to synthesis.
      const text = sentence
        .replace(/\bNode\.js\b/gi, "Node JS")
        .replace(/\bfile:\s+/gi, "file, ")
        .replace(/([a-z0-9])\/(?=[a-z0-9])/gi, "$1 slash ")
        .replace(/€/g, " euros ")
        .replace(/°/g, " degrees")
        .replace(/#/g, "number ")
        .replace(/[\r\n\t]+/g, " ")
        .replace(/(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\u200d|\ufe0f)/gu, "");
      input = parseInput({ voice, text });
    } catch {
      return empty(403);
    }
    const doc = await ports.resolve(owner, id);
    if (
      !doc ||
      !doc.checked ||
      doc.lang !== "en" ||
      doc.owner !== owner ||
      doc.revision !== revision ||
      holdsMark(input.text)
    )
      return empty(403);
    const expected =
      doc.kind === "answer" || doc.kind === "note"
        ? doc.sentences[index]
        : index === 0
          ? LINES[doc.kind]?.[0]
          : undefined;
    if (sentence !== expected) return empty(403);
    const useWorker = await ports.consent(owner, "private");
    if (!useWorker && !(await ports.consent(owner, "browser"))) return empty(403);

    const now = performance.now();
    for (const [key, times] of calls) if (times[times.length - 1] <= now - 60000) calls.delete(key);
    const recent = (calls.get(owner) ?? []).filter((t) => t > now - 60000);
    if (active.has(owner) || recent.length >= 30 || (!recent.length && calls.size >= 4096))
      return empty(429);
    calls.set(owner, [...recent, now]);
    active.add(owner);
    const run = new AbortController();
    const timer = setTimeout(() => run.abort(), 35000);
    const cancel = () => run.abort();
    signal.addEventListener("abort", cancel, { once: true });
    let settle: Awaited<ReturnType<Ports["reserve"]>> = null;
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    let bytes = 0;
    let done = false;
    async function finish(browser = false) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      run.abort();
      active.delete(owner);
      await reader?.cancel().catch(() => {});
      await settle?.(browser ? 30000 : Math.ceil(bytes / 48));
    }
    try {
      settle = await ports.reserve(owner, 30000);
      if (!settle || signal.aborted || run.signal.aborted) {
        await finish();
        return empty(403);
      }
      const stream = useWorker ? await ports.open(input, run.signal) : null;
      if (!stream) {
        const allowed = (await ports.consent(owner, "browser")) && !run.signal.aborted;
        await finish(allowed);
        return empty(allowed ? 204 : 403);
      }
      reader = stream.getReader();
      run.signal.throwIfAborted();
      const audio = new ReadableStream<Uint8Array>(
        {
          start(controller) {
            run.signal.addEventListener(
              "abort",
              () => {
                if (done) return;
                controller.error(new Error("Stopped"));
                void finish();
              },
              { once: true }
            );
          },
          async pull(controller) {
            try {
              const next = await reader!.read();
              if (done) return;
              if (next.done) controller.close();
              else {
                if (!next.value.length || bytes + next.value.length > 1440000) throw new Error();
                bytes += next.value.length;
                controller.enqueue(next.value);
                return;
              }
            } catch {
              controller.error(new Error("Playback ended"));
            }
            await finish();
          },
          cancel: () => finish(),
        },
        { highWaterMark: 0 }
      );
      return new Response(audio, { headers: { ...headers, "Content-Type": "audio/pcm" } });
    } catch {
      await finish();
      return empty(503);
    }
  };
}
