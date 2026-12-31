import { type MouseEvent, type ReactNode, type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Help, ReplyHelp, useHelpGate, type Warning } from "@/components/coach-crisis/Help";
import { capabilities, type PlanStep } from "@/lib/harness/planner";
import type { Proposal } from "@/lib/insforge/flow/contract";
import { callFlow } from "@/lib/insforge/flow/operations";
import { ProposalCard } from "./ProposalCard";
import { TooLong } from "./TooLong";
import { Area, Button, Form, Select, To } from "./ui";

function Finished({ steps }: { steps: PlanStep[] }) {
  const [shown, show] = useState(false);
  return (
    <>
      <Button className="link" aria-expanded={shown} onClick={() => show(!shown)}>
        {steps.length} · Finished
      </Button>
      {shown && <ol>{steps.map((step, i) => <li key={i}><bdi>{words(step)}</bdi></li>)}</ol>}
    </>
  );
}

/** What a team adds to a job. The team's own job has `team`, an agent's job has the rest. */
export type TeamJob = {
  answers?: Record<string, { label: string }>;
  team?: boolean;
  parent?: string;
  agent?: { n: number; handle: string; name: string; role: string };
  /** The number of the one step that waits for a yes, and whether it waits now. */
  asks?: number | null;
  asking?: boolean;
};
export function JobSources({ answers }: Pick<TeamJob, "answers">) {
  if (!answers) return null;
  const stages = ["plan", ...Object.keys(answers).filter(key => /^\d+$/.test(key)), "draft"];
  return <>{stages.map(stage => answers[stage] && (
    <div key={stage} className="answer-label">
      {stage === "plan" ? "Plan" : stage === "draft" ? "Draft" : "Step " + stage} · <bdi>{answers[stage].label}</bdi>
    </div>
  ))}</>;
}

type Job = TeamJob & {
  id: string;
  goal: string;
  status: "waiting" | "running" | "stopped" | "paused" | "done";
  version: number;
  plan: PlanStep[];
  completed: number;
  limitation?: string | null;
  pauseReason?: string | null;
  deferred?: boolean;
};
type Room = { id: string; title: string; ready: boolean; agents: { name: string; role: string }[] };

/** The state of the team where the two agents do not say it themselves. */
const teamWords = {
  waiting: "Waiting for your yes",
  running: "Putting both parts together",
  stopped: "Not started",
  paused: "Paused",
  done: "Draft complete",
};
const agentWords = { waiting: "Not started", running: "Working", stopped: "Stopped", paused: "Paused", done: "Finished" };
const stateOf = (part: Job) => (part.asking ? "Needs your yes" : agentWords[part.status]);
const words = (step?: PlanStep) => (typeof step === "string" ? step : step?.text);

/**
 * The start of a job and of a team. Help stands in front of the form, and nothing is sent while it does.
 * With `limits`, a field name and its number of characters, the form is also read while somebody types or pastes.
 * Those fields have no maxLength: the browser would cut the end of a paste before anybody reads it.
 */
export function HelpFirst({ goal: name = "goal", limits, className, children }: { goal?: string; limits?: Record<string, number>; className?: string; children: ReactNode }) {
  const gate = useHelpGate();
  const returnTo = useRef<HTMLElement | null>(null);
  const [help, setHelp] = useState<Warning>();
  const [typing, setTyping] = useState(false);
  const [long, setLong] = useState<[string, number]>();
  function read(form: HTMLFormElement) {
    const data = new FormData(form);
    const goal = String(data.get(name));
    const doneWhen = String(data.get("doneWhen") ?? "");
    const over = Object.entries(limits ?? {})
      .map(([key, limit]): [string, number] => [String(data.get(key) ?? ""), limit])
      .find(([text, limit]) => text.length > limit);
    returnTo.current = form.querySelector("input:focus, textarea:focus") ?? form.querySelector("textarea");
    return { warning: gate.read(doneWhen, [goal], goal) ?? undefined, over };
  }
  return (
    <section
      className={className}
      onInput={(event) => {
        gate.reset();
        const form = limits && (event.target as HTMLElement).closest("form");
        const { warning, over } = form ? read(form) : {};
        setTyping(true);
        setHelp(warning);
        setLong(over);
      }}
      onSubmitCapture={(event) => {
        if (!(event.target instanceof HTMLFormElement)) return;
        const { warning, over } = read(event.target);
        setLong(over);
        if (!warning && !over) return;
        event.preventDefault();
        event.stopPropagation();
        setTyping(false);
        setHelp(warning);
      }}
    >
      {long && <TooLong text={long[0]} limit={long[1]} />}
      {help && <Help typing={typing} hint={help.hint} close={() => { gate.close(help); setHelp(undefined); returnTo.current?.focus(); }} />}
      {children}
    </section>
  );
}

/** One goal for the two agents of a room. Every goal gets a key, so sending it again never makes a second team. */
export function TeamForm({ start }: { start: (input: Record<string, unknown>) => Promise<unknown> }) {
  const [rooms, setRooms] = useState<Room[]>();
  const key = useRef("");
  useEffect(() => {
    let here = true;
    callFlow<{ rooms: Room[] }>("jobs", "team_rooms").then(
      (out) => here && setRooms(out.rooms),
      () => {}
    );
    return () => {
      here = false;
    };
  }, []);
  if (!rooms) return null;
  const ready = rooms.filter((room) => room.ready);
  return (
    <HelpFirst goal="teamGoal" limits={{ teamGoal: 500 }} className="team-form">
      <h2>One goal, two agents</h2>
      {ready.length === 0 ? (
        <>
          <p className="quiet">
            Make a room with the Coach and the Conductor, and give each a different role. Then they can share a goal.
          </p>
          <To screen="rooms" />
        </>
      ) : (
        <Form
          clear
          label="Plan it for two"
          submit={(data) => {
            key.current ||= crypto.randomUUID();
            return start({
              goal: data.get("teamGoal"),
              room: data.get("room"),
              key: key.current,
              timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            });
          }}
          after={() => {
            key.current = "";
          }}
        >
          <Area
            label="What should they work on?"
            rows={2}
            name="teamGoal"
            required
            onChange={() => {
              key.current = "";
            }}
          />
          <Select
            label="Which room?"
            name="room"
            items={Object.fromEntries(
              ready.map(({ id, title, agents }) => [id, `${title}: ${agents.map((a) => `${a.name}, ${a.role}`).join(" and ")}`])
            )}
            onChange={() => {
              key.current = "";
            }}
          />
          <p className="quiet">Each agent gets its own part. Check the plan first: nothing starts before your yes.</p>
        </Form>
      )}
    </HelpFirst>
  );
}

/** One team: who does what, the step that waits, and the draft of both. */
export function JobTeam({
  job,
  jobs,
  cards = [],
  chosen,
  target,
  act,
  refresh = () => {},
}: {
  job: Job;
  /** Every job of the person. The two agents of this team are among them. */
  jobs: Job[];
  cards?: Proposal[];
  /** The job another screen opened. An agent of this team opens the team. */
  chosen?: string;
  target?: RefObject<HTMLElement | null>;
  act: (op: string, job: Job, more?: Record<string, unknown>) => void;
  refresh?: () => void;
}) {
  const { status } = job;
  const over = status === "done";
  const parts = jobs
    .filter((part) => part.parent === job.id)
    .sort((a, b) => (a.agent?.n ?? 0) - (b.agent?.n ?? 0));
  // While an agent has something left, and when both are stopped, the heading says what each of them does.
  const each =
    status === "running"
      ? parts.some((part) => !["done", "stopped"].includes(part.status))
      : status === "stopped" && !job.deferred;
  // Stopped while it put both parts together: no agent has anything left to resume, so the team itself goes on.
  const halted = status === "stopped" && !job.deferred && parts.length > 0 && parts.every((part) => part.status === "done");
  const title = useRef<HTMLHeadingElement>(null);
  const pressed = useRef<Element>(null);
  const press = (event: MouseEvent, ...what: Parameters<typeof act>) => {
    pressed.current = event.currentTarget.closest("li, section");
    act(...what);
  };
  // The pressed button is off while it saves, and then often gone. So the focus goes to the next button beside it,
  // or else to the goal. Who went somewhere else in the meantime stays there.
  // In the layout phase: a later effect of the drawing before a press would run after it and take the press for done.
  useLayoutEffect(() => {
    const place = pressed.current;
    if (!place || place.closest("fieldset:disabled")) return;
    pressed.current = null;
    if (document.activeElement === document.body)
      (place.querySelector<HTMLElement>("button") ?? title.current)?.focus();
  });
  const here = !!chosen && [job, ...parts].some(({ id }) => id === chosen);
  return (
    <section className="job" id={`plan-${job.id}`} aria-label={job.goal} ref={here ? target : undefined} tabIndex={here ? -1 : undefined}>
      <div>
        <output className="job-state">
          {each
            ? parts.map((part, i) => (
                <span key={part.id}>
                  {i > 0 && " · "}
                  <bdi>{part.agent?.name}</bdi>: {stateOf(part).toLowerCase()}
                </span>
              ))
            : teamWords[status]}
        </output>
        <h2 dir="auto" ref={title} tabIndex={-1}>
          {job.goal}
        </h2>
        {status === "paused" && (
          <p>
            <bdi>{job.pauseReason || "I couldn’t put both parts together yet."}</bdi>
          </p>
        )}
        {status === "stopped" && !job.deferred && (
          <p>{job.pauseReason || "Both agents are stopped, so there is no draft."} {halted ? "Try again to put them together." : "Resume one to go on."}</p>
        )}
      </div>
      {status === "waiting" && <p>{capabilities}</p>}
      <ul className="team">
        {[...parts].sort((a, b) => Number(!!b.asking) - Number(!!a.asking)).map((part) => {
          const { agent, plan, completed, asks, asking } = part;
          const name = agent?.name ?? "Agent";
          const detail = part.limitation?.replace(capabilities, "").trim();
          // Its turn has come and it works on: only a yes lets it.
          const said = part.status === "running" && asks === completed + 1;
          const open = !over && status !== "waiting" && !job.deferred;
          return (
            <li key={part.id} aria-label={name}>
              <p>
                <strong>
                  <bdi>{name}</bdi>, <bdi>{agent?.role}</bdi>
                </strong>
                <span className="quiet"> · {stateOf(part)}</span>
              </p>
              <p dir="auto">{part.goal}</p>
              {detail && <p className="quiet">{detail}</p>}
              {completed < plan.length && !asking && (
                <ol start={completed + 1}>
                  {plan.slice(completed).map((step, i) => (
                    <li key={i} aria-current={i === 0 && part.status === "running" ? "step" : undefined}>
                      <bdi>{words(step)}</bdi>
                    </li>
                  ))}
                </ol>
              )}
              {!over && asks && completed < asks && (
                <p className="team-asks">
                  {`${said ? "You said yes to" : `${name} ${asking ? "needs your yes for" : "waits for your yes before"}`} step ${asks}: ${words(plan[asks - 1])}`}
                </p>
              )}
              {part.status === "paused" && part.pauseReason && (
                <p>
                  <bdi>{part.pauseReason}</bdi>
                </p>
              )}
              {open && asking && (
                <Button className="primary" onClick={(e) => press(e, "resume", part, { step: asks })}>
                  Yes, do this step
                </Button>
              )}
              {open && !asking && part.status === "paused" && part.pauseReason?.startsWith("Your key: ") && (
                <Button onClick={(e) => press(e, "resume_tempo", part)}>Use Tempo this time</Button>
              )}
              {open && !asking && ["stopped", "paused"].includes(part.status) && (
                <Button onClick={(e) => press(e, "resume", part)}>{`Resume ${name}`}</Button>
              )}
              {open && ["running", "paused"].includes(part.status) && (
                <Button onClick={(e) => press(e, "stop", part)}>{`Stop ${name}`}</Button>
              )}
              {asking && completed + 1 < plan.length && (
                <ol start={completed + 2}>
                  {plan.slice(completed + 1).map((step, i) => <li key={i}><bdi>{words(step)}</bdi></li>)}
                </ol>
              )}
              {completed > 0 && <Finished steps={plan.slice(0, completed)} />}
              <JobSources answers={part.answers} />
            </li>
          );
        })}
      </ul>
      {status === "waiting" && (
        <div className="line">
          <Button className="primary" onClick={(e) => press(e, "approve", job)}>
            Approve plan
          </Button>
          <Button onClick={(e) => press(e, "stop", job)}>Not now</Button>
        </div>
      )}
      {status === "paused" && job.pauseReason?.startsWith("Your key: ") && (
        <Button onClick={(e) => press(e, "resume_tempo", job)}>Use Tempo this time</Button>
      )}
      {(status === "paused" || halted || (status === "stopped" && job.deferred)) && (
        <Button onClick={(e) => press(e, "resume", job)}>{job.deferred ? "Review plan" : "Try again"}</Button>
      )}
      {cards
        .filter((card) => card.from.id === job.id)
        .map((card) => (
          <div key={card.id}>
            <ProposalCard proposal={card} area="jobs" onChange={refresh} />
            <ReplyHelp text={String(card.payload.body ?? "")} />
          </div>
        ))}
      <JobSources answers={job.answers} />
    </section>
  );
}
