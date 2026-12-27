import { connectPrivate } from "../../apps/web/lib/server/ops/read-aloud/connect";

export function summary(ms: number[]) {
  if (!ms.length || ms.some((t) => !Number.isFinite(t) || t < 0))
    throw new Error("Missing measurements");
  const sorted = [...ms].sort((a, b) => a - b);
  const percentile = (p: number) => sorted[Math.ceil(p * sorted.length) - 1];
  return { p50: percentile(0.5), p90: percentile(0.9) };
}

export function measure(open: ReturnType<typeof connectPrivate>, count: 1 | 2 | 3) {
  return Promise.all(
    Array.from({ length: count }, async (_, i) => {
      const start = performance.now();
      try {
        const stream = await open(
          { voice: i % 2 ? "two" : "one", text: "Take a moment to choose the next step." },
          AbortSignal.timeout(35000)
        );
        if (!stream) throw new Error("Engine unavailable");
        const reader = stream.getReader();
        let firstByteMs = -1,
          bytes = 0;
        for (;;) {
          const next = await reader.read();
          if (next.done) break;
          if (!bytes) firstByteMs = performance.now() - start;
          bytes += next.value.length;
        }
        if (!bytes) throw new Error("No sound");
        return {
          caller: i + 1,
          status: "ok",
          firstByteMs,
          totalMs: performance.now() - start,
          audioMs: bytes / 48,
        };
      } catch (error) {
        return {
          caller: i + 1,
          status:
            error instanceof Error && error.message === "Speech capacity"
              ? "refused"
              : "unavailable",
          totalMs: performance.now() - start,
          firstByteMs: -1,
          audioMs: 0,
        };
      }
    })
  );
}

if (import.meta.main) {
  const open = connectPrivate(process.argv[2]);
  for (const n of [1, 2, 3] as const) {
    const rows = await measure(open, n);
    console.log(rows);
    if (!expectedCapacity(rows.map((row) => row.status))) process.exitCode = 1;
  }
}

// Timestamps must share a monotonic clock. "spoken" is an observed first word,
// never a first network byte or a scheduled Web Audio node.
export function turnSummary(turns: readonly { end: number; sentence: number; spoken: number }[]) {
  if (turns.some((t) => t.sentence < t.end || t.spoken < t.sentence))
    throw new Error("Unordered observations");
  return {
    sentenceMs: summary(turns.map((t) => t.sentence - t.end)),
    firstWordMs: summary(turns.map((t) => t.spoken - t.end)),
  };
}

export function expectedCapacity(statuses: string[]) {
  return (
    statuses.every((s) => s === "ok") ||
    (statuses.length === 3 &&
      statuses.filter((s) => s === "ok").length === 2 &&
      statuses.includes("refused"))
  );
}
