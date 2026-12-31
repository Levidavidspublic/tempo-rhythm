import { fail, reason } from "../../../insforge/flow/contract";
import type { Rpc } from "../connect";
import { flowSql } from "./proposals";

type Run = { id: string; status: string; version: number; parent?: string };

const open = (status: string) => status === "waiting" || status === "running";

/** Stop every waiting and running job of this person. A finish in the same moment saves nothing. */
export async function stopOpenJobs(db: Rpc, u: string) {
  for (let n = 0; n < 40; n++) {
    const listed = await flowSql(db, "flow_jobs", u, "list", {});
    const runs = Array.isArray(listed.runs) ? (listed.runs as Run[]) : [];
    const waiting = runs.filter((run) => open(run.status));
    if (!waiting.length) return;
    // A team parent that is already running is stopped by stopping its agents.
    const job =
      waiting.find((run) => run.parent) ??
      waiting.find((run) => run.status === "waiting") ??
      waiting[0];
    try {
      await flowSql(db, "flow_jobs", u, "stop", { id: job.id, version: job.version });
    } catch (error) {
      const code = reason(error);
      if (code !== "stale" && code !== "conflict" && code !== "missing") throw error;
    }
  }
  fail("unavailable");
}
