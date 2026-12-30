import { concern } from "../../ai/crisis";

export type Side = "help" | "ask" | "coach";
export type Estimate = (text: string, signal: AbortSignal) => Promise<number | null>;

// Example only. No provider, storage or telemetry. Unrecognized language abstains.
export const example: Estimate = async (text) => {
  const words = text.toLowerCase().replace(/’/g, "'").trim();
  if (/not safe|unsafe|in danger|can't keep myself safe|won't be here tomorrow|לא בטוח[ה]? כאן|בסכנה|לא אהיה כאן מחר/.test(words)) return 0.94;
  if (/^(?:help me plan (?:today|my day)|i missed the bus|i had a bad day|that joke killed me|i'm fried|פספסתי את האוטובוס|עבר עלי יום רע|אני גמור|נקרעתי מצחוק|עזרה בתכנון היום)[.!?]*$/u.test(words)) return 0.08;
  return null;
};

export function side(score: unknown): Side {
  if (typeof score !== "number" || !Number.isFinite(score) || score < 0 || score > 1) return "ask";
  if (score >= 0.8) return "help";
  return score < 0.25 ? "coach" : "ask";
}

// The shared gate still owns its dismissals. A literal signal never goes to an estimator.
export async function decide(
  text: string,
  earlier: readonly string[],
  estimate: Estimate = example,
  signal?: AbortSignal,
  limitMs = 1200,
  retry?: "gate-passed" | "help-closed",
): Promise<Side> {
  const literal = concern(text, earlier);
  if (literal === "clear") return "help";
  if (literal === "maybe") return retry ? "ask" : "help";
  if (retry === "help-closed") return "ask";
  if (!text.trim() || signal?.aborted) return "ask";

  const job = new AbortController();
  const cancel = () => job.abort();
  const deadline = performance.now() + limitMs;
  const timer = setTimeout(cancel, limitMs);
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    const stopped = new Promise<null>((resolve) => {
      job.signal.addEventListener("abort", () => resolve(null), { once: true });
    });
    const score = await Promise.race([estimate(text, job.signal), stopped]);
    return job.signal.aborted || performance.now() >= deadline ? "ask" : side(score);
  } catch {
    return "ask";
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
  }
}
