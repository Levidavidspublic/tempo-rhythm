import type { Rpc } from "../connect";
import { stoppedWords } from "../crew-limits";
import { flowSql } from "./proposals";

/** Stopping again changes nothing. So one try that is lost on the way is no lost stop. */
const twice = <T>(work: () => Promise<T>) => work().catch(work);
const count = (n: unknown) => (typeof n === "number" ? n : 0);

/**
 * Stop everything of this person: outside jobs, repeats and the morning wake first, then every open job.
 * The database ends the work of connected agents and the answers of room agents in one step with the jobs.
 * The jobs are stopped even when the outside part fails. Then "failed" says so, and nothing is called stopped.
 */
export async function stopEverything(db: Rpc, u: string, crew: boolean) {
  const outside: Record<string, unknown> = crew
    ? await twice(() => db("crew", { u, h: null, op: "stopAll", a: { op: "stopAll" } })).catch(() => ({ status: 503 }))
    : {};
  const { jobs, connected, rooms } = await twice(() =>
    process.env.NEXT_PUBLIC_TEMPO_PART_AGENT_YES === "1"
      ? flowSql(db, "part_agent_yes", u, "stopAll", { rooms: process.env.NEXT_PUBLIC_TEMPO_PART_ROOMS === "1" })
      : flowSql(db, "flow_jobs", u, "stopAll", {})
  );
  // 403: this account has no outside agents.
  const failed = typeof outside.status === "number" && outside.status !== 403 ? outside.status : undefined;
  const stopped = {
    jobs: count(jobs),
    connected: count(connected),
    rooms: count(rooms),
    outside: count(outside.jobs),
    repeats: count(outside.repeats),
    wake: outside.wake === true,
  };
  return { ...stopped, failed, message: stoppedWords(stopped) };
}
