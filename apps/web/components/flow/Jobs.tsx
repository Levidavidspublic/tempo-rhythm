import { useCallback, useEffect, useRef, useState } from "react";
import { type Proposal, reason } from "@/lib/insforge/flow/contract";
import { capabilities, type PlanStep } from "@/lib/harness/planner";
import { callFlow } from "@/lib/insforge/flow/operations";
import { ProposalCard } from "./ProposalCard";
import { Area, Button, Empty, Field, Form, useFlow } from "./ui";

const labels = {
  waiting: "Waiting for your yes",
  running: "Working in the background",
  stopped: "Stopped",
  paused: "Paused",
  done: "Draft complete",
};
type Job = {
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

export function Jobs() {
  const { uid } = useFlow();
  return <JobList key={uid} />;
}

function JobList() {
  const { run } = useFlow();
  const [jobs, setJobs] = useState<Job[]>();
  const [cards, setCards] = useState<Proposal[]>([]);
  const [offline, setOffline] = useState(false);
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    const current = ++generation.current;
    try {
      const { runs } = await callFlow<{ runs: Job[] }>("jobs", "list");
      const { proposals } = runs.some((item) => item.status === "done")
        ? await callFlow<{ proposals: Proposal[] }>("jobs", "proposals.list", {
            from: { area: "jobs" },
          })
        : { proposals: [] };
      if (current !== generation.current) return;
      setJobs(runs);
      setCards(proposals);
      setOffline(false);
    } catch {
      if (current === generation.current) setOffline(true);
    }
  }, []);

  useEffect(() => {
    void refresh();
    window.addEventListener("focus", refresh);
    return () => {
      generation.current++;
      window.removeEventListener("focus", refresh);
    };
  }, [refresh]);

  const working = jobs?.some((item) => item.status === "running");
  useEffect(() => {
    if (!working) return;
    const timer = window.setInterval(refresh, 10000);
    return () => window.clearInterval(timer);
  }, [working, refresh]);

  async function change(op: string, input: Record<string, unknown>, status?: Job["status"]) {
    try {
      const send = (data: Record<string, unknown>) => callFlow<{ run: Job }>("jobs", op, data);
      const { run: updated } = await send(input).catch(async (error) => {
        if (op !== "stop" || reason(error) !== "stale") throw error;
        const fresh = await callFlow<{ run: Job }>("jobs", "get", { id: input.id });
        // A decline must never stop a plan approved in another tab.
        if (fresh.run.status !== status) return fresh;
        return send({ id: input.id, version: fresh.run.version });
      });
      generation.current++;
      setJobs((items) => [updated, ...(items ?? []).filter((j) => j.id !== updated.id)]);
    } finally {
      await refresh();
    }
  }

  return (
    <>
      <section>
        <Form
          clear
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
            maxLength={500}
            placeholder="Draft a checklist for the garden"
          />
          <Field label="What would feel complete? (optional)" name="doneWhen" maxLength={1000} />
          <p className="quiet">
            Check the plan first. Once you approve, I can use your chats and sources to draft a
            page, even with this tab closed.
          </p>
        </Form>
      </section>
      {offline && (
        <section>
          <p role="alert">I couldn’t refresh your jobs.</p>
          <Button onClick={refresh}>Try again</Button>
        </section>
      )}
      {!offline && !jobs && <Empty>Looking for your jobs…</Empty>}
      {jobs?.length === 0 && <Empty>Your plans will appear here.</Empty>}
      {jobs?.map((job) => {
        const { id, version, status, plan, completed } = job;
        // Older plans only saved the specific warning.
        const detail = job.limitation?.startsWith(capabilities)
          ? job.limitation.slice(capabilities.length).trim()
          : job.limitation;
        const act = (op: string) => run(() => change(op, { id, version }, status));
        return (
          <section className="job" key={id} aria-label={job.goal}>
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
            <p>{capabilities}</p>
            {detail && <p>{detail}</p>}
            <ol>
              {plan.map((step, i) => (
                <li key={i}>
                  <bdi>{typeof step === "string" ? step : step.text}</bdi>
                  {i < completed && <strong> · Finished</strong>}
                </li>
              ))}
            </ol>
            {status !== "waiting" && (
              <p className="quiet">
                {completed} of {plan.length} {plan.length === 1 ? "step" : "steps"} finished
              </p>
            )}
            {status === "waiting" && (
              <>
                <Button className="primary" onClick={() => act("approve")}>
                  Approve plan
                </Button>
                <Button onClick={() => act("stop")}>Not now</Button>
              </>
            )}
            {status === "running" && <Button onClick={() => act("stop")}>Stop</Button>}
            {(status === "stopped" || status === "paused") && (
              <Button onClick={() => act("resume")}>
                {job.deferred ? "Review plan" : "Resume"}
              </Button>
            )}
            {cards
              .filter((card) => card.from.id === id)
              .map((card) => (
                <ProposalCard
                  key={card.id}
                  proposal={card}
                  area="jobs"
                  onChange={() => void refresh()}
                />
              ))}
          </section>
        );
      })}
    </>
  );
}
