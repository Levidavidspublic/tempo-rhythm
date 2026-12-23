import { jobsTick } from "@/lib/server/ops/flow/jobs";
import { reachTick } from "@/lib/server/ops/flow/reach";

type Work = (now: number) => Promise<unknown>;

/** Wakes both areas with the same moment. One that fails does not stop the other. */
export async function runTick(now: number, work: { reach: Work; jobs: Work } = { reach: reachTick, jobs: jobsTick }) {
  const [reach, jobs] = await Promise.all(
    [work.reach, work.jobs].map((step) =>
      step(now).then(
        () => "ok" as const,
        () => "failed" as const
      )
    )
  );
  return { ok: reach === "ok" && jobs === "ok", reach, jobs };
}

/** Tests can move the clock with {"now": ms}. That works only with the fake AI provider. */
export function tickClock(
  body: string,
  env: Record<string, string | undefined> = process.env,
  now = Date.now()
) {
  if (env.AI_PROVIDER !== "fake" || !body) return now;
  try {
    const given = JSON.parse(body)?.now;
    return Number.isSafeInteger(given) && given > 0 ? (given as number) : now;
  } catch {
    return now;
  }
}
