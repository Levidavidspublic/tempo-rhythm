import { enabled } from "@/lib/server/ops/crew";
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
  const next = process.env.NEXT_PUBLIC_TEMPO_PART_AGENT_NEXT === "1"
    ? import("@/lib/server/ops/parts/agent-next").then(m => m.nextTick(now, db)).then(() => true, () => false)
    : true;
  const cleanup = executor(SERVER, db).cleanup();
  const results = await Promise.allSettled([work.reach(now), work.jobs(now), work.updates(now)]);
  await cleanup;
  let crewOk = true;
  if (enabled()) {
    try {
      await db("crew_tick", {});
    } catch {
      crewOk = false;
    }
    // Runs that a person started go on while no screen is open.
    if (process.env.NEXT_PUBLIC_TEMPO_PART_WORKFLOWS === "1") {
      const { tickWorkflows } = await import("@/lib/server/ops/parts/workflows");
      if (!(await tickWorkflows(db).catch(() => false))) crewOk = false;
    }
  }
  const [reach, jobs, updates] = results.map(result => result.status === "fulfilled" ? "ok" : "failed");
  const delivery = results[0].status === "fulfilled" ? results[0].value : null;
  const receiptMissing = delivery && typeof delivery === "object" &&
    "receiptMissing" in delivery && delivery.receiptMissing === true;
  return {
    ok: (await reminders) && (await next) && crewOk && results.every(result => result.status === "fulfilled"), reach, jobs, updates,
    ...(receiptMissing ? { receiptMissing: true } : {}),
  };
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
