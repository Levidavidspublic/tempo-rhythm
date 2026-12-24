import "../../../ai/fakes/jobs";
import { planJob, type Work, workStep } from "../../../harness/coach";
import { fail, reason } from "../../../insforge/flow/contract";
import { type Rpc, rpc } from "../connect";
import { type AreaHandler, flowSql } from "./proposals";

export const jobs: AreaHandler = async ({ u, op, input, db }) => {
  // Underscore operations are private to the authenticated scheduler.
  if (op.startsWith("_")) return fail("validation");
  const args = op === "start" ? await planJob(db, u, input) : input;
  return flowSql(db, "flow_jobs", u, op, args);
};

async function advance(db: Rpc, work: Work) {
  const { owner, id, lease } = work;
  try {
    const output = await workStep(db, work);
    await flowSql(db, "flow_jobs", owner, "_save", { id, lease, ...output });
  } catch (error) {
    // A concurrent stop invalidates this lease, including after a resume.
    if (reason(error) === "stale") return;
    await flowSql(db, "flow_jobs", owner, "_pause", { id, lease });
    throw error;
  }
}

export async function jobsTick(now: number, db: Rpc = rpc): Promise<void> {
  // The isolated route tests have no database. Injected workers and the local walk use real claims.
  if (db === rpc && process.env.NODE_ENV === "test" && !process.env.NEXT_PUBLIC_INSFORGE_URL)
    return;
  // The scheduler has no user. Only the database can supply the owner for each step.
  const { work } = await flowSql(
    db,
    "flow_jobs",
    "00000000-0000-0000-0000-000000000000",
    "_claim",
    { now }
  );
  const results = await Promise.allSettled((work as Work[]).map((item) => advance(db, item)));
  if (results.some((r) => r.status === "rejected")) fail("unavailable");
}
