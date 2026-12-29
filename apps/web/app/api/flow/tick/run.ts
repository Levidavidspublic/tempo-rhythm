import { rpc, type Rpc } from "@/lib/server/ops/connect";
import { executor } from "@/lib/server/ops/executor";
import { jobsTick } from "@/lib/server/ops/flow/jobs";
import { reachTick, SERVER } from "@/lib/server/ops/flow/reach";
import { updatesTick } from "@/lib/server/ops/flow/updates";

type Work = (now: number) => Promise<unknown>;

type Areas = { reach: Work; jobs: Work; updates: Work };

/** Wakes the three areas with the same moment. One that fails does not stop the others. */
export async function runTick(
  now: number,
  work: Areas = { reach: reachTick, jobs: jobsTick, updates: updatesTick },
  db: Rpc = rpc
) {
  // Retire connections even when nobody uses Executor. Keep the public tick reply unchanged.
  const reminders = process.env.NEXT_PUBLIC_TEMPO_PART_REMINDERS === "1"
    ? import("@/lib/server/ops/parts/reminders").then(m => m.reminderTick(now, db)).then(() => true, () => false)
    : Promise.resolve(true);
  const cleanup = executor(SERVER, db).cleanup();
  const [reach, jobs, updates] = await Promise.all(
    [work.reach, work.jobs, work.updates].map((step) =>
      step(now).then(
        () => "ok" as const,
        () => "failed" as const
      )
    )
  );
  await cleanup;
  return { ok: (await reminders) && [reach, jobs, updates].every((answer) => answer === "ok"), reach, jobs, updates };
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
