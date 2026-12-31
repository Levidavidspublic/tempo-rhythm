import { WritingArea, WritingInput } from "@/components/coach-crisis/WritingField";
import "./areas/crew.css";
import { Morning, Steps, planUpdate, type Step } from "./Morning";
import { emergencyAnswer } from "@/lib/ai/crisis";
import { AnswerText, Help, useHelpGate } from "@/components/coach-crisis/Help";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Button, useFlow } from "./ui";

type Agent = { id: string; kind: string; name: string; delegate: boolean };
type Brief = {
  morning?: boolean;
  goal: string;
  project?: string;
  file?: string;
  instructions?: string;
  deliverable: string;
  minutes: number;
  format: string;
  cents: number;
};
type Job = {
  id: string;
  worker: string;
  created: string;
  reading_for?: string;
  parent?: string;
  sender?: string;
  state: string;
  brief: Brief;
  answer?: string;
  due: string;
};
type Board = {
  steps?: Step[];
  nextMorning?: string;
  agents: Agent[];
  tasks: Job[];
  projects: { id: string; brief: Brief; next_run?: string }[];
  cap: number;
  reserved: number;
  events: {
    seq: number;
    actor?: string;
    action: string;
    at: string;
    task?: string;
  }[];
};
const phases: Record<string, string> = {
  review: "Needs your approval",
  working: "Working",
  waiting: "Waiting",
  return: "Review the result",
  completed: "Finished",
  failed: "Time ran out",
  canceled: "Stopped",
};
const actions: Record<string, string> = {
  approve: "approved the brief",
  offer: "proposed a job",
  finish: "submitted a result",
  release: "approved the result",
  cancel: "stopped the job",
  stopRepeat: "stopped a daily repeat",
  stopAll: "stopped all jobs and repeats",
  cap: "set the spending limit",
  register: "connected an agent",
  revoke: "disconnected an agent",
  scheduled: "prepared a repeat",
  expired: "reached the deadline",
};
const words = { whiteSpace: "pre-wrap", overflowWrap: "anywhere" } as const;
const field = {
  fontSize: "1.125rem",
  width: "100%",
  maxWidth: "100%",
  boxSizing: "border-box",
} as const;
function Draft({ answer, format }: { answer: string; format: string }) {
  const lines = answer.split("\n");
  const counts = lines.map((line) =>
    Number(line.trimEnd().match(/(?:^|\s)(\d+(?:\.\d+)?)$/)?.[1]),
  );
  const max = Math.max(1, ...counts.filter(Number.isFinite));
  const [slide, showSlide] = useState(0);
  if (emergencyAnswer(answer)) return <p dir="auto" style={words}><AnswerText text={answer} /></p>;
  return (
    <>
      {format === "document" ? (
        <p style={words}>{answer}</p>
      ) : format === "slides" ? (
        <div>
          <p>
            Slide {slide + 1} of {lines.length}
          </p>
          <h3 style={words}>{lines[slide]}</h3>
          <div className="self-tools">
            {slide > 0 && (
              <Button onClick={() => showSlide(slide - 1)}>
                Previous slide
              </Button>
            )}
            {slide < lines.length - 1 && (
              <Button onClick={() => showSlide(slide + 1)}>Next slide</Button>
            )}
          </div>
          <details>
            <summary>All slide text</summary>
            <p style={words}>{answer}</p>
          </details>
        </div>
      ) : (
        lines.map((line, i) => (
          <div key={i} style={words}>
            {line}
            {format === "chart" && Number.isFinite(counts[i]) && (
              <meter
                style={{ width: "100%" }}
                aria-label={line || "Value"}
                min={0}
                max={max}
                value={counts[i]}
              />
            )}
          </div>
        ))
      )}
      <a
        download={"draft-" + format + ".txt"}
        href={"data:text/plain;charset=utf-8," + encodeURIComponent(answer)}
      >
        Save text
      </a>
    </>
  );
}
class CrewAdvice extends Error {}

async function request(command: object) {
  const response = await fetch("/api/connect/agents", {
    method: "POST",
    headers: { "X-Tempo-Session": "1", "Content-Type": "application/json" },
    body: JSON.stringify({ op: "crew", command }),
    cache: "no-store",
  });
  const out = await response.json();
  if (!response.ok && out.help) throw new CrewAdvice(out.help);
  if (!response.ok)
    throw Error(
      response.status === 409
        ? "Check the daily limit and current step."
        : "Check the fields and try again.",
    );
  return out;
}
export function AgentControl() {
  const { go } = useFlow();
  const [board, set] = useState<Board>();
  const gate = useHelpGate();
  const [help, showHelp] = useState<{ form: HTMLFormElement; advice?: string }>();
  function assistance(op: string) {
    if (!help || help.form.querySelector<HTMLInputElement>("[name=op]")?.value !== op) return null;
    if (help.advice && !emergencyAnswer(help.advice))
      return <p role="alert">{help.advice}</p>;
    return (
      <div onFocusCapture={(event) => {
        if (event.target instanceof HTMLAnchorElement)
          event.target.scrollIntoView({ block: "center" });
      }}>
        <Help close={() => {
          showHelp(undefined);
          help.form.querySelector<HTMLElement>("[name=goal], [name=name]")?.focus();
        }} />
      </div>
    );
  }
  const [refreshFailed, failRefresh] = useState(false);
  const [notice, say] = useState("");
  const [token, show] = useState("");
  const [project, pick] = useState("");
  const [busy, working] = useState(false);
  const turn = useRef(0);
  const attachments = useRef<HTMLTextAreaElement>(null);
  async function attach(files: FileList | null) {
    if (!files?.length) return;
    const field = attachments.current;
    if (!field) return;
    try {
      const items = Array.from(files);
      if (items.reduce((n, f) => n + f.size, 0) > 16000) throw Error();
      const decode = new TextDecoder("utf-8", { fatal: true });
      const parts = await Promise.all(
        items.map(
          async (f) => f.name + "\n" + decode.decode(await f.arrayBuffer()),
        ),
      );
      if (field !== attachments.current) return;
      const combined = [field.value, ...parts].filter(Boolean).join("\n");
      if (combined.length > 4000 || combined.includes("\0")) throw Error();
      field.value = combined;
      say("");
    } catch {
      say(
        "Choose UTF-8 text files that fit in 4,000 characters with the existing text. Nothing was replaced.",
      );
    }
  }
  const load = useCallback(async () => {
    const n = ++turn.current;
    try {
      const b = await request({ op: "list" });
      if (n === turn.current) {
        set(previous => {
          const steps = planUpdate(previous?.steps ?? [], b.steps ?? []).steps;
          return { ...b, steps };
        });
        failRefresh(false);
      }
    } catch {
      if (n === turn.current) failRefresh(true);
    }
  }, []);
  useEffect(() => {
    void load();
    const timer = setInterval(() => {
      if (!document.hidden) void load();
    }, 10000);
    return () => {
      ++turn.current;
      clearInterval(timer);
    };
  }, [load]);
  async function act(command: object, form?: HTMLFormElement) {
    if (busy) return;
    // Keep edits made while the server is accepting the submitted version.
    const snapshot = () => form && JSON.stringify(Array.from(new FormData(form)));
    const submitted = snapshot();
    working(true);
    say("");
    try {
      const out = await request(command);
      if (out.token) show(out.token);
      if (form && submitted === snapshot()) form.reset();
      await load();
    } catch (e) {
      if (form && e instanceof CrewAdvice) {
        showHelp({ form, advice: e.message });
        return;
      }
      say(
        e instanceof Error && !(e instanceof SyntaxError)
          ? e.message
          : "Nothing was confirmed. Refresh to check.",
      );
    } finally {
      working(false);
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    // Like HelpFirst, intercept before sending. Crew also forwards the project
    // and attached text, and the server blocks ambiguous drafts on every try.
    for (const key of ["name", "goal", "project", "instructions", "file", "deliverable"]) {
      const value = data[key];
      if (typeof value === "string" && value && gate.read(value)) {
        showHelp({ form });
        return;
      }
    }
    showHelp(undefined);
    if (data.op === "register")
      void act({ ...data, delegate: !!data.delegate }, form);
    if (data.op === "cap") void act({ op: "cap", cap: Number(data.cap) });
    if (data.op === "offer")
      void act(
        { ...data, minutes: Number(data.minutes), daily: !!data.daily },
        form,
      );
  }
  const name = (id?: string) =>
    id
      ? (board?.agents.find((a) => a.id === id)?.name ?? "Disconnected agent")
      : "You";
  const selected = board?.projects.find((p) => p.id === project)?.brief;
  const open =
    board?.tasks.filter((t) =>
      ["review", "working", "waiting", "return"].includes(t.state),
    ) ?? [];
  const first = open.find((t) => ["review", "return"].includes(t.state));
  function row(t: Job) {
    const { id, brief: b, state } = t;
    const child = open.find((x) => x.parent === id);
    return (
      <article
        key={id}
        style={{ borderTop: "1px solid var(--tp-line)", paddingBlock: "1rem" }}
      >
        <h3>
          {b.morning ? "Morning catch-up" : name(t.sender) + " → " + name(t.worker)}
        </h3>
        <p>
          {phases[state]}
          {child ? " for " + name(child.worker) : ""}
          {t.due !== "infinity" && " · Due " + new Date(t.due).toLocaleString("en")}
          {t.created && " · Since " + new Date(t.created).toLocaleTimeString("en")}
        </p>
        <p style={words} dir="auto">
          {b.goal}
        </p>
        <p style={words}>
          Expected result · {b.deliverable} · {b.format} · {b.cents}¢
        </p>
        {b.project && (
          <p style={words}>
            Project · {b.project}
            {"\n"}
            {b.instructions}
            {"\n"}

          </p>
        )}
        <Steps steps={(board?.steps ?? []).filter(step => step.task === id)} file={b.file} />
        <ol>
          <li>{state === "review" ? "Review the brief" : "Brief reviewed"}</li>
          <li>{t.answer ? "Draft ready" : "Prepare the draft"}</li>
          <li>
            {state === "completed" ? "Result shared" : "Review before sharing"}
          </li>
        </ol>
        {t.answer && (
          <>
            <strong>From {b.morning ? "Tempo" : name(t.worker)} · Unverified text</strong>
            <Draft answer={t.answer} format={b.format} />
          </>
        )}
        <div className="self-tools">
          {(state === "review" || state === "return") && (
            <Button
              disabled={busy}
              className={first === t ? "primary" : ""}
              onClick={() =>
                act({ op: state === "review" ? "approve" : "release", id })
              }
            >
              {state === "review"
                ? "Yes, share with " + name(t.worker)
                : t.sender
                  ? "Yes, return to " + name(t.sender)
                  : "Accept draft"}
            </Button>
          )}
          {open.includes(t) && (
            <Button disabled={busy} onClick={() => act({ op: "cancel", id })}>
              Stop this job
            </Button>
          )}
        </div>
      </article>
    );
  }
  return (
    <section className="stack crew">
      <h2>Work together</h2>
      <p>
        Agents draft work for your approval, and built-in agents use practice replies.
        When work is active or scheduled, choose “Stop all jobs and repeats” below.
      </p>
      {notice && <p role="alert">{notice}</p>}
      {refreshFailed && <p role="alert">Couldn’t refresh the agents. Try again.</p>}
      {!board ? (
        refreshFailed ? <Button onClick={() => { failRefresh(false); void load(); }}>Refresh agents</Button>
          : <output>Loading agents…</output>
      ) : (
        <>
          <Morning act={act} busy={busy} next={board.nextMorning}
            readers={board.agents.filter(a => a.kind === "outside").map(a => a.name)}
            primary={!first} active={open.some(t => t.brief.morning && t.state === "working")} />
          {token && (
            <div aria-live="polite">
              Copy this token now. It appears once.<p style={words}>{token}</p>
              <Button onClick={() => show("")}>Hide token</Button>
            </div>
          )}
          <div className="self-tools">
            <strong>
              {board.agents.length} connected · {open.length} active
            </strong>
            {(board.nextMorning || open.length > 0 || board.projects.some((p) => p.next_run)) && (
              <Button disabled={busy} onClick={() => act({ op: "stopAll" })}>
                Stop all jobs and repeats
              </Button>
            )}
          </div>
          {open.map(row)}
          <details open={!board.agents.length}>
            <summary>Connections and permissions</summary>
            {board.agents.map((a) => (
              <div key={a.id}>
                <p>
                  <strong>{a.name}</strong> · {a.kind} · Assigned work only
                  {a.delegate ? " · May propose handoffs" : ""}
                </p>
                <p>{a.id}</p>
                <Button
                  disabled={busy}
                  onClick={() => act({ op: "revoke", id: a.id })}
                >
                  Disconnect {a.name}
                </Button>
              </div>
            ))}
            <form className="stack" onSubmit={submit} onInput={() => showHelp(undefined)}>
              <input type="hidden" name="op" value="register" />
              <label>
                Agent name
                <WritingInput style={field} name="name" required maxLength={60} />
              </label>
              <label>
                Agent type
                <select name="kind" style={field}>
                  {["outside", "agents", "rooms", "jobs", "coach"].map((x) => (
                    <option key={x} value={x}>
                      {x === "outside" ? "Outside agent" : "Tempo " + x}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <input type="checkbox" name="delegate" /> Allow handoff
                proposals
              </label>
              {assistance("register")}
              <Button type="submit" disabled={busy || !!token}>
                Connect agent
              </Button>
            </form>
          </details>
          {!!board.agents.length && (
            <details>
              <summary>Projects and new jobs</summary>
              <label>
                Reuse a project
                <select
                  style={field}
                  value={project}
                  onChange={(e) => {
                    const form = attachments.current?.form;
                    if (
                      form &&
                      Array.from(form.elements).some(
                        (field) => {
                          if (field instanceof HTMLSelectElement) return field.selectedIndex > 0;
                          if (field instanceof HTMLInputElement && field.type === "checkbox")
                            return field.checked !== field.defaultChecked;
                          return (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)
                            && field.value !== field.defaultValue;
                        },
                      ) &&
                      !window.confirm(
                        "Replace your unsaved job and text with this project?",
                      )
                    )
                      return;
                    showHelp(undefined);
                    pick(e.target.value);
                  }}
                >
                  <option value="">New project</option>
                  {board.projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.brief.project}
                      {p.next_run ? " · Daily" : ""}
                    </option>
                  ))}
                </select>
              </label>
              {board.projects.filter((p) => p.next_run).map((p) => (
                <Button key={p.id} disabled={busy}
                  onClick={() => act({ op: "stopRepeat", id: p.id })}>
                  Stop repeat for {p.brief.project}
                </Button>
              ))}
              <form key={project} onSubmit={submit} onInput={() => showHelp(undefined)} className="stack">
                <input type="hidden" name="op" value="offer" />
                <label>
                  Project name
                  <WritingInput
                    style={field}
                    name="project"
                    defaultValue={selected?.project}
                    required
                    maxLength={100}
                  />
                </label>
                <label>
                  Shared instructions
                  <WritingArea
                    style={field}
                    name="instructions"
                    defaultValue={selected?.instructions}
                    maxLength={2000}
                  />
                </label>
                <label>
                  Add text files
                  <input
                    type="file"
                    multiple
                    accept=".txt,.md,.csv"
                    style={field}
                    onChange={(event) => {
                      void attach(event.target.files);
                      event.target.value = "";
                    }}
                  />
                </label>
                <label>
                  Shared text · up to 4,000 characters
                  <WritingArea
                    ref={attachments}
                    style={field}
                    name="file"
                    maxLength={4000}
                    defaultValue={selected?.file}
                  />
                </label>
                <label>
                  Assign to
                  <select style={field} name="to">
                    {board.agents.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Goal
                  <WritingArea
                    style={field}
                    required
                    name="goal"
                    maxLength={4000}
                  />
                </label>
                <label>
                  Expected result
                  <WritingInput
                    style={field}
                    required
                    name="deliverable"
                    maxLength={200}
                  />
                </label>
                <label>
                  Skill
                  <select style={field} name="format">
                    <option value="document">Write a document</option>
                    <option value="slides">One slide per line</option>
                    <option value="chart">Chart numbers at line ends</option>
                  </select>
                </label>
                <label>
                  Time limit in minutes
                  <WritingInput
                    style={field}
                    type="number"
                    name="minutes"
                    min={1}
                    max={10080}
                    required
                    defaultValue={60}
                  />
                </label>
                <label>
                  <input type="checkbox" name="daily" /> Propose again every 24
                  hours
                </label>
                {assistance("offer")}
                <Button type="submit" disabled={busy}>
                  Prepare for review
                </Button>
              </form>
              <Button onClick={() => go("settings")}>
                Manage saved skills
              </Button>
            </details>
          )}
          <details>
            <summary>
              Daily limit · {board.reserved}¢ of {board.cap}¢ reserved
            </summary>
            <form onSubmit={submit} className="stack">
              <input type="hidden" name="op" value="cap" />
              <label>
                Limit in cents · resets at midnight UTC
                <WritingInput
                  style={field}
                  type="number"
                  name="cap"
                  defaultValue={board.cap}
                  min={0}
                  max={1000000}
                  required
                />
              </label>
              <Button type="submit" disabled={busy}>
                Set limit
              </Button>
            </form>
          </details>
          <details>
            <summary>Conversation and activity</summary>
            {board.tasks.filter((t) => !open.includes(t)).map(row)}
            {board.events.map((e) => (
              <p key={e.seq}>
                {new Date(e.at).toLocaleString("en")} ·{" "}
                {["scheduled", "expired", "checkpoint", "queued", "read", "missing", "paused"].includes(e.action)
                  ? "Tempo"
                  : name(e.actor)}{" "}
                {actions[e.action] ?? e.action}{" "}
                {board.tasks.find((t) => t.id === e.task)?.brief.deliverable}
              </p>
            ))}
          </details>
        </>
      )}
    </section>
  );
}
