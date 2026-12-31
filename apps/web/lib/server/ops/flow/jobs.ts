import { answerRequest, KeyFailure } from "../../../ai/job-provider";
import { crewStep, type CrewWork } from "./morning";
import "../../../ai/fakes/jobs";
import { mergeJob, planJob, workStep } from "../../../harness/coach";
import { fail, reason } from "../../../insforge/flow/contract";
import { joinTeam, startTeam, type TeamWork, teamStep } from "../../../harness/team";
import { enabled } from "../crew";
import { stoppedWords } from "../crew-limits";
import { type Rpc, rpc } from "../connect";
import { type AreaHandler, flowSql } from "./proposals";
import { stopOpenJobs } from "./stop-all";

export const jobs: AreaHandler = async ({ u, op, input, db }) => {
  // Underscore operations are private to the authenticated scheduler.
  if (op.startsWith("_")) return fail("validation");
  if (op === "resume_tempo") return flowSql(db, "answer_settings", u, op, { id: input.id, version: input.version });
  if (op === "stopAll") {
    let crewFailed = false;
    if (enabled()) {
      const stopped = await db("crew", { u, h: null, op: "stopAll", a: { op: "stopAll" } });
      crewFailed = typeof stopped.status === "number" && stopped.status >= 400 && stopped.status !== 403;
    }
    const out = await stopOpenJobs(db, u);
    if (crewFailed) fail("unavailable");
    const jobs = typeof out.jobs === "number" ? out.jobs : 0;
    return { stopped: true, jobs, message: stoppedWords(jobs) };
  }
  if (op === "start" && input.room !== undefined) return startTeam(db, u, input);
  const args = op === "start" ? await planJob(db, u, input) : input;
  return flowSql(db, "flow_jobs", u, op, args);
};

async function advance(db: Rpc, work: TeamWork) {
  const { owner, id, lease } = work;
  const results = [...work.results];
  let message = "I couldn’t finish this step. Resume to try again.";
  try {
    if ((work as CrewWork).crewBrief) {
      if (process.env.NEXT_PUBLIC_TEMPO_CREW !== "1") return;
      return await crewStep(db, work);
    }
    if (results.length < work.plan.length) {
      const result = await (work.agent || work.parts ? teamStep(db, work) : workStep(db, work));
      await flowSql(db, "flow_jobs", owner, "_save", { id, lease, result });
      results.push(result);
      // A local merge must not inherit the previous step's key.
      const request = answerRequest.getStore();
      if (request) request.source = undefined;
      // An agent of a team makes no draft of its own. The team's own job joins the parts.
      if (results.length < work.plan.length || work.agent) return;
    }
    message = "I couldn’t finish checking the draft. Your answers are saved.";
    const review = await (work.parts ? joinTeam(db, work) : mergeJob(db, { ...work, results }));
    if (review.reason) {
      message = review.reason;
      return fail("unavailable");
    }
    message = "I couldn’t save the draft for review. Your answers are saved.";
    await flowSql(db, "flow_jobs", owner, "_finish", { id, lease, body: review.body });
  } catch (error) {
    if (error instanceof KeyFailure) message = "Your key: " + error.message;
    // A concurrent stop invalidates this lease, including after a resume.
    if (reason(error) === "stale") return;
    try {
      await flowSql(db, "flow_jobs", owner, "_pause", { id, lease, reason: error instanceof SyntaxError ? "I couldn’t read the draft response." : message });
    } catch (lost) {
      // The run went with its owner's account, or with a reset. There is nothing left to pause.
      if (reason(lost) === "missing") return;
      throw lost;
    }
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
  const results = await Promise.allSettled((work as TeamWork[]).map((item) =>
    answerRequest.run({ tempo: false, work: { id: item.id, lease: item.lease } }, () => advance(db, item))));
  if (results.some((r) => r.status === "rejected")) fail("unavailable");
}
