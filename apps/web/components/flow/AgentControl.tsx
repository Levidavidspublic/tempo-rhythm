import { WritingArea, WritingInput } from "@/components/coach-crisis/WritingField";
import "./areas/crew.css";
import { Morning, Steps, planUpdate, type Step } from "./Morning";
import { emergencyAnswer } from "@/lib/ai/crisis";
import { AnswerText, Help, useHelpGate } from "@/components/coach-crisis/Help";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { Mentioned } from "../parts/links/Door";
import { TooLong } from "./TooLong";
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
  correct: "changed a daily job",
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
/** The written fields, and how much of each can be sent. No field has a maxLength: that cuts a paste before anybody reads it. */
const limits = { name: 60, goal: 4000, project: 100, instructions: 2000, file: 4000, deliverable: 200 };
type Written = keyof typeof limits;
const written = Object.keys(limits) as Written[];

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
/** The page around it owns the one Stop all button. `stop` places it here, and gets the way to refresh this board. */
export function AgentControl({ stop }: { stop?: (refresh: (confirmed: boolean) => Promise<void>) => ReactNode }) {
  const { go } = useFlow();
  const [board, set] = useState<Board>();
  const gate = useHelpGate();
  const [help, showHelp] = useState<{ form: HTMLFormElement; at?: Written; typing?: boolean; advice?: string }>();
  const [texts, setTexts] = useState<Partial<Record<Written, string>>>({});
  const helped = useRef<HTMLDivElement>(null);
  // While somebody writes, the caret stays in the field. The numbers come into view beside it.
  useEffect(() => {
    if (!help) return;
    const view = window.visualViewport;
    const fit = () => {
      const first = helped.current?.querySelector("a");
      if (!first) return;
      first.scrollIntoView({ block: "center" });
      // A software keyboard can shrink just the visual viewport.
      if (view && view.height < innerHeight) {
        const { top, bottom } = first.getBoundingClientRect();
        window.scrollBy(0, (top + bottom - view.height) / 2 - view.offsetTop);
      }
    };
    fit();
    window.addEventListener("resize", fit);
    view?.addEventListener("resize", fit);
    return () => {
      window.removeEventListener("resize", fit);
      view?.removeEventListener("resize", fit);
    };
  }, [help]);
  const without = (form?: HTMLFormElement | null) => showHelp((old) => (old?.form === form ? undefined : old));
  /** Reads the whole form, before any limit, empty field or button that is off. True: it cannot be sent now. */
  function look(form: HTMLFormElement, from?: EventTarget) {
    const data = new FormData(form);
    const found: Partial<Record<Written, string>> = {};
    for (const key of written) {
      const value = data.get(key);
      if (typeof value === "string") found[key] = value;
    }
    setTexts((old) => ({ ...old, ...found }));
    const danger = written.filter((key) => found[key] && gate.read(found[key]));
    if (danger.length) {
      const here = danger.find((key) => from === form.elements.namedItem(key));
      showHelp({ form, at: here ?? danger[0], typing: !!from });
      return true;
    }
    without(form);
    const long = written.find((key) => (found[key]?.length ?? 0) > limits[key]);
    if (long && !from) form.querySelector<HTMLElement>(`[name=${long}]`)?.focus();
    return !!long;
  }
  /** Stands under a written field: the help for its words, and a text that is too long. */
  const under = (key: Written) => (
    <>
      <TooLong text={texts[key] ?? ""} limit={limits[key]} id={"crew-long-" + key} />
      {help?.at === key && assistance()}
    </>
  );
  function assistance(op?: string) {
    if (!help || (op && (help.at || help.form.querySelector<HTMLInputElement>("[name=op]")?.value !== op))) return null;
    if (help.advice && !emergencyAnswer(help.advice))
      return <p role="alert">{help.advice}</p>;
    return (
      <div ref={helped} onFocusCapture={(event) => {
        if (event.target instanceof HTMLAnchorElement)
          event.target.scrollIntoView({ block: "center" });
      }}>
        <Help typing={help.typing} close={() => {
          showHelp(undefined);
          help.form.querySelector<HTMLElement>(help.at ? `[name=${help.at}]` : "[name=goal], [name=name]")?.focus();
        }} />
      </div>
    );
  }
  const [refreshFailed, failRefresh] = useState(false);
  const [notice, say] = useState("");
  const [done, tell] = useState("");
  const stops = useRef(0);
  const told = useRef<HTMLOutputElement>(null);
  const scrollToNotice = useEffectEvent(() => {
    if (!help) told.current?.scrollIntoView({ block: "center" });
  });
  useEffect(() => {
    if (done) scrollToNotice();
  }, [done]);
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
      const size = items.reduce((n, f) => n + f.size, 0);
      // Scan even rejected files, keeping split UTF-8 characters and context across slices.
      let danger = items.some((file) => gate.read(file.name));
      const chunk = 64 * 1024;
      for (const file of items) {
        const loose = new TextDecoder();
        let tail = "";
        for (let start = 0; !danger && start < file.size; start += chunk) {
          const bytes = await file.slice(start, start + chunk).arrayBuffer();
          if (field !== attachments.current) return;
          const text = tail + loose.decode(bytes, { stream: start + chunk < file.size });
          danger = !!gate.read(text);
          tail = text.slice(-1000);
        }
      }
      if (field.form && danger) showHelp({ form: field.form, at: "file" });
      if (size > 16000) throw Error();
      const bytes = await Promise.all(items.map((f) => f.arrayBuffer()));
      if (field !== attachments.current) return;
      const decode = new TextDecoder("utf-8", { fatal: true });
      const parts = items.map((f, i) => f.name + "\n" + decode.decode(bytes[i]));
      const combined = [field.value, ...parts].filter(Boolean).join("\n");
      if (combined.length > limits.file || combined.includes("\0")) throw Error();
      field.value = combined;
      setTexts((old) => ({ ...old, file: combined }));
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
    const before = stops.current;
    working(true);
    say("");
    tell("");
    try {
      const out = await request(command);
      if (out.token) show(out.token);
      if (before === stops.current && typeof out.message === "string") tell(out.message);
      if (form && submitted === snapshot()) form.reset();
      await load();
    } catch (e) {
      if (form && e instanceof CrewAdvice) {
        showHelp((current) => current ?? { form, advice: e.message });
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
    // The browser's own check of empty fields comes after it (noValidate).
    if (look(form) || !form.reportValidity()) return;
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
        <Mentioned kind="crew" id={id} />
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
      {stop?.(async (confirmed) => {
        if (confirmed) {
          stops.current++;
          tell("");
        }
        await load();
      })}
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
            <form className="stack" noValidate onSubmit={submit} onInput={(event) => look(event.currentTarget, event.target)}>
              <input type="hidden" name="op" value="register" />
              <label>
                Agent name
                <WritingInput style={field} name="name" aria-describedby="crew-long-name" required />
              </label>
              {under("name")}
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
                    without(attachments.current?.form);
                    setTexts({ name: texts.name });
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
              <form key={project} noValidate onSubmit={submit} onInput={(event) => look(event.currentTarget, event.target)} className="stack">
                <input type="hidden" name="op" value="offer" />
                <label>
                  Project name
                  <WritingInput
                    style={field}
                    name="project"
                    aria-describedby="crew-long-project"
                    defaultValue={selected?.project}
                    required
                  />
                </label>
                {under("project")}
                <label>
                  Shared instructions
                  <WritingArea
                    style={field}
                    name="instructions"
                    aria-describedby="crew-long-instructions"
                    defaultValue={selected?.instructions}
                  />
                </label>
                {under("instructions")}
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
                    aria-describedby="crew-long-file"
                    defaultValue={selected?.file}
                  />
                </label>
                {under("file")}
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
                    aria-describedby="crew-long-goal"
                  />
                </label>
                {under("goal")}
                <label>
                  Expected result
                  <WritingInput
                    style={field}
                    required
                    name="deliverable"
                    aria-describedby="crew-long-deliverable"
                  />
                </label>
                {under("deliverable")}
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
                <output ref={told}>{done}</output>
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
