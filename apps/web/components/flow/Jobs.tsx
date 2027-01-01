import { useCallback, useEffect, useRef, useState } from "react";
import { CrewJournal } from "./CrewJournal";
import { ReplyHelp } from "@/components/coach-crisis/Help";
import { type Proposal, reason } from "@/lib/insforge/flow/contract";
import { capabilities, type PlanStep } from "@/lib/harness/planner";
import { callFlow, openPerson } from "@/lib/insforge/flow/operations";
import { Mentioned } from "../parts/links/Door";
import { HelpFirst } from "./HelpFirst";
import { JobSources, JobTeam, TeamForm, type TeamJob } from "./JobTeam";
import { usePlannerText } from "./Pages";
import { ProposalCard } from "./ProposalCard";
import { Area, Button, Empty, Field, Form, Loading, Problem, useFlow } from "./ui";

const labels = {
  waiting: "Waiting for your yes",
  running: "Working in the background",
  stopped: "Stopped",
  paused: "Paused",
  done: "Draft complete",
};
type Job = TeamJob & {
  id: string;
  goal: string;
  doneWhen: string | null;
  status: keyof typeof labels;
  version: number;
  plan: PlanStep[];
  limitation?: string | null;
  completed: number;
  pauseReason?: string;
  deferred?: boolean;
};

type Row = Pick<Job, "id" | "status" | "parent" | "asking">;

export function orderedJobs<T extends Row>(jobs: T[], pending: ReadonlySet<string | null>) {
  const asks = new Set(jobs.filter((job) => job.asking).map((job) => job.parent));
  const rank = ({ id, status }: Row) => {
    if (asks.has(id) || status === "waiting" || pending.has(id)) return 0;
    return status === "running" || status === "paused" ? 1 : 2;
  };
  return jobs.filter((job) => !job.parent).sort((a, b) => rank(a) - rank(b));
}

export function JobSteps({ plan, status, completed }: Pick<Job, "plan" | "status" | "completed">) {
  const [open, setOpen] = useState(false);
  const words = (step: PlanStep) => (typeof step === "string" ? step : step.text);
  const running = status === "running";
  const next = completed + Number(running);
  const count = `${completed} of ${plan.length} ${plan.length === 1 ? "step" : "steps"} finished`;
  const list = (start: number, end: number) => (
    <ol start={start + 1}>
      {plan.slice(start, end).map((step, index) => (
        <li key={index}>
          <bdi>{words(step)}</bdi>
        </li>
      ))}
    </ol>
  );
  return (
    <>
      {running && (
        <p>
          {plan[completed] ? (
            <>
              <strong>
                Step {next} of {plan.length}
              </strong>{" "}
              · <bdi>{words(plan[completed])}</bdi>
            </>
          ) : (
            "Checking the draft"
          )}
        </p>
      )}
      {next < plan.length && list(next, plan.length)}
      {status !== "waiting" &&
        (completed ? (
          <>
            <Button className="link" aria-expanded={open} onClick={() => setOpen(!open)}>
              {open ? "Hide" : "Show"} · {count}
            </Button>
            {open && list(0, completed)}
          </>
        ) : (
          <p className="quiet">{count}</p>
        ))}
    </>
  );
}

/** The jobs, with the one that another screen chose. It can be older than the list, or gone. */
export async function withChosen<T extends { id: string }>(
  jobs: T[],
  id: string,
  get: (id: string) => Promise<T>
) {
  if (!id || jobs.some((job) => job.id === id)) return { jobs, gone: false };
  try {
    return { jobs: [...jobs, await get(id)], gone: false };
  } catch (error) {
    if (reason(error) !== "missing") throw error;
    return { jobs, gone: true };
  }
}

export function Jobs() {
  const { uid, mock } = useFlow();
  const crew = process.env.NEXT_PUBLIC_TEMPO_CREW === "1";
  return (
    <>
      {!mock && crew && <CrewJournal key={"history-" + uid} />}
      <JobList key={uid} />
    </>
  );
}

function JobList() {
  // "Who is doing what" opens this screen with one job's id.
  const { run, id: chosen, uid } = useFlow();
  // Unsent words stay in this tab for this person. A reload brings them back and sends nothing.
  const draft = usePlannerText("job:" + uid, "", "", { doneWhen: "" });
  const [jobs, setJobs] = useState<Job[]>();
  const [cards, setCards] = useState<Proposal[]>([]);
  const [gone, setGone] = useState(false);
  const [offline, setOffline] = useState(false);
  const target = useRef<HTMLElement>(null);
  const forms = useRef<HTMLDivElement>(null);
  const created = useRef("");
  const shown = useRef("");
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    const current = ++generation.current;
    try {
      const { runs: all } = await callFlow<{ runs: Job[] }>("jobs", "list");
      const { jobs: runs, gone } = await withChosen(
        all,
        chosen,
        async (id) => (await callFlow<{ run: Job }>("jobs", "get", { id })).run
      );
      const { proposals } = runs.some((item) => item.status === "done")
        ? await callFlow<{ proposals: Proposal[] }>("jobs", "proposals.list", {
            from: { area: "jobs" },
          })
        : { proposals: [] };
      if (current !== generation.current) return;
      setJobs(runs);
      setCards(proposals);
      setGone(gone);
      setOffline(false);
    } catch {
      if (current === generation.current) setOffline(true);
    }
  }, [chosen]);

  useEffect(() => {
    void refresh();
    window.addEventListener("focus", refresh);
    return () => {
      generation.current++;
      window.removeEventListener("focus", refresh);
    };
  }, [refresh]);

  // Once for each choice, so a later refresh never moves the page.
  useEffect(() => {
    if (!jobs || !chosen || shown.current === chosen || !target.current) return;
    shown.current = chosen;
    target.current.focus({ preventScroll: true });
    target.current.scrollIntoView({ block: "start" });
  }, [jobs, chosen]);

  useEffect(() => {
    if (!created.current || !jobs?.some(({ id }) => id === created.current)) return;
    const job = document.getElementById(`plan-${created.current}`);
    if (!job) return;
    created.current = "";
    (job.querySelector<HTMLElement>("h2[tabindex]") ?? job).focus({ preventScroll: true });
    job.scrollIntoView({ block: "start" });
  }, [jobs]);

  const working = jobs?.some((item) => item.status === "running");
  useEffect(() => {
    if (!working) return;
    const timer = window.setInterval(refresh, 10000);
    return () => window.clearInterval(timer);
  }, [working, refresh]);

  async function change(op: string, input: Record<string, unknown>, status?: Job["status"]) {
    const person = openPerson();
    try {
      const send = (data: Record<string, unknown>) => callFlow<{ run: Job }>("jobs", op, data, undefined, undefined, person);
      const { run: updated } = await send(input).catch(async (error) => {
        if (op !== "stop" || reason(error) !== "stale") throw error;
        const fresh = await callFlow<{ run: Job }>("jobs", "get", { id: input.id }, undefined, undefined, person);
        // A decline must never stop a plan approved in another tab.
        if (fresh.run.status !== status) return fresh;
        return send({ id: input.id, version: fresh.run.version });
      });
      generation.current++;
      if (op === "start") created.current = updated.id;
      setJobs((items) => [updated, ...(items ?? []).filter((j) => j.id !== updated.id)]);
    } finally {
      await refresh();
    }
  }

  const pending = new Set(cards.filter((card) => card.status === "pending").map((card) => card.from.id));
  return (
    <>
      {gone && (
        <section className="job" ref={target} tabIndex={-1} aria-label="The job you chose">
          <p>This job no longer exists..</p>
        </section>
      )}
      {offline && (
        <Problem action={{ label: "Try again", onClick: refresh }}>
          I couldn’t refresh your jobs.
        </Problem>
      )}
      {!offline && !jobs && <Loading retry={refresh}>Looking for your jobs…</Loading>}
      <div className="jobs-layout">
        <div className="stack">
          {jobs?.length === 0 && <Empty>Describe a job to see a plan before any work starts.</Empty>}
          {!!jobs?.length && (
            <div className="jobs-jump">
              <Button className="link" onClick={() => forms.current?.querySelector("textarea")?.focus()}>
                Plan a new job
              </Button>
            </div>
          )}
          {jobs &&
            orderedJobs(jobs, pending).map((job) => {
              if (job.team)
                return (
                  <JobTeam
                    key={job.id}
                    job={job}
                    jobs={jobs}
                    cards={cards}
                    chosen={chosen}
                    target={target}
                    refresh={() => void refresh()}
                    act={(op, { id, version, status }, more) =>
                      run(() => change(op, { id, version, ...more }, status))
                    }
                  />
                );
              const { id, version, status, plan, completed } = job;
              // Older plans only saved the specific warning.
              const detail = job.limitation?.startsWith(capabilities)
                ? job.limitation.slice(capabilities.length).trim()
                : job.limitation;
              const act = (op: string) => run(() => change(op, { id, version }, status));
              return (
                <section
                  className="job"
                  key={id}
                  id={`plan-${id}`}
                  aria-label={job.goal}
                  data-chosen={id === chosen || undefined}
                  ref={id === chosen ? target : undefined}
                  tabIndex={-1}
                >
                  <div>
                    <output className="job-state">{labels[status]}</output>
                    {status === "paused" && (
                      <output>
                        <bdi>{job.pauseReason || "I couldn’t finish this job."}</bdi>{" "}
                        {completed === plan.length && "Resume to check the saved answers again."}
                      </output>
                    )}
                    <h2 dir="auto">{job.goal}</h2>
                    {job.doneWhen && <p dir="auto">{job.doneWhen}</p>}
                  </div>
                  {status === "waiting" && <p className="quiet">{capabilities}</p>}
                  {detail && <p>{detail}</p>}
                  {status !== "done" && <JobSteps plan={plan} completed={completed} status={status} />}
                  {status === "waiting" && (
                    <div className="line">
                      <Button className="primary" onClick={() => act("approve")}>
                        Approve plan
                      </Button>
                      <Button onClick={() => act("stop")}>Not now</Button>
                    </div>
                  )}
                  {status === "running" && <Button onClick={() => act("stop")}>Stop</Button>}
                  {status === "paused" && job.pauseReason?.startsWith("Your key: ") && (
                    <Button onClick={() => act("resume_tempo")}>Use Tempo this time</Button>
                  )}
                  {(status === "stopped" || status === "paused") && (
                    <Button onClick={() => act("resume")}>
                      {job.deferred ? "Review plan" : "Resume"}
                    </Button>
                  )}
                  {cards
                    .filter((card) => card.from.id === id)
                    .map((card) => (
                      <div key={card.id}>
                        <ProposalCard proposal={card} area="jobs" onChange={() => void refresh()} />
                        <ReplyHelp text={String(card.payload.body ?? "")} />
                      </div>
                    ))}
                  {status === "done" && <JobSteps plan={plan} completed={completed} status={status} />}
                  <Mentioned kind="run" id={id} />
                  <JobSources answers={job.answers} />
                </section>
              );
            })}
        </div>
        <div ref={forms} className="stack">
          <HelpFirst goal={draft.title.value} doneWhen={draft.fields.doneWhen} limits={[500, 1000]}>
            <Form
              after={draft.clear}
              label="Plan this job"
              submit={(data) =>
                change("start", {
                  goal: data.get("goal"),
                  doneWhen: data.get("doneWhen") || undefined,
                  timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
                })
              }
            >
              <Area
                label="What can I work on?"
                rows={2}
                name="goal"
                required
                value={draft.title.value}
                onChange={(e) => draft.writeTitle(e.target.value, {})}
                placeholder="Draft a checklist for the garden"
              />
              <Field label="What would feel complete? (optional)" name="doneWhen" {...draft.field("doneWhen")} />
              {draft.notice}
              <p className="quiet">
                After you approve, I can draft a page from your chats and sources, even with this tab
                closed.
              </p>
            </Form>
          </HelpFirst>
          <TeamForm start={(input) => change("start", input)} />
        </div>
      </div>
    </>
  );
}
