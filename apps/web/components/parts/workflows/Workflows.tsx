"use client";

import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { emergencyAnswer } from "../../../lib/ai/crisis";
import type { Command, Run, Step, View, Workflow } from "../../../lib/parts/workflows/contract";
import {
  closing, holdWords, money, refusals, runWords, settled, startLine, stateMarks, stateWords, took,
} from "../../../lib/parts/workflows/rules";
import {
  type Draft, draftOf, edited, finished, type Kept, keep, kept as restore, newDraft, Refused, send as request, type Send,
} from "../../../lib/parts/workflows/store";
import { AnswerText, Help, ReplyHelp, useHelpGate } from "../../coach-crisis/Help";
import { Button } from "../../flow/ui";
import { Editor } from "./Editor";
import "./workflows.css";

const ScheduleControl = process.env.NEXT_PUBLIC_TEMPO_PART_AGENT_WHEN === "1"
  ? lazy(() => import("./Schedule")) : null;

const when = (time: string) =>
  new Date(time).toLocaleString("en", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** The database keeps the fields of a step in its own order. */
const flat = ({ words, agent, cents, ask }: Step) => [words, agent, cents, ask];

function Steps({ run, answers }: { run: Run; answers: boolean }) {
  return (
    <ol className="wf-steps">
      {run.steps.map((step) => (
        <li key={step.n} data-state={step.state} aria-current={step.state === "working" || step.state === "yes" ? "step" : undefined}>
          <span className="wf-state">
            <span aria-hidden="true">{stateMarks[step.state]}</span> {stateWords[step.state]}
          </span>
          <span><bdi>{step.words}</bdi></span>
          <small><bdi>{step.agent}</bdi></small>
          {answers && step.answer && (
            <details>
              <summary>Result of step {step.n}</summary>
              <p>From <bdi>{step.agent}</bdi>. Check it before you rely on it.</p>
              <p dir="auto" className="wf-answer"><AnswerText text={step.answer} /></p>
              <ReplyHelp text={step.answer} />
            </details>
          )}
        </li>
      ))}
    </ol>
  );
}

export default function Workflows({ uid, send = request }: { uid: string; send?: Send }) {
  const [view, show] = useState<View>();
  const [mine, setMine] = useState<Kept>(() => restore(uid));
  const [editing, edit] = useState(() => !!restore(uid).draft);
  const [away, leave] = useState(false);
  const [busy, lock] = useState(false);
  const [notice, say] = useState("");
  const [problem, warn] = useState("");
  const [volatile, lose] = useState(false);
  const [undo, remember] = useState<Command>();
  const [opened, open] = useState<Record<string, Run>>({});
  const [advice, advise] = useState("");
  const gate = useHelpGate();
  const heading = useRef<HTMLHeadingElement>(null);
  const drawn = useRef(editing);
  const turn = useRef(0);
  const working = useRef(false);
  const live = useRef(true);
  const store = useRef(mine);

  const put = useCallback((next: Kept) => {
    store.current = next;
    setMine(next);
    lose(!keep(uid, next));
  }, [uid]);

  /** One answer of the server. A tap that has arrived is over, and the next one gets a new id. */
  const take = useCallback((next: View) => {
    const here = new Set([...next.runs, ...next.workflows].map(({ id }) => id));
    const taps = Object.fromEntries(Object.entries(store.current.taps).filter(([, id]) => !here.has(id)));
    if (Object.keys(taps).length !== Object.keys(store.current.taps).length) put({ ...store.current, taps });
    show(next);
  }, [put]);

  const fail = useCallback((error: unknown) => {
    const refused = error instanceof Refused ? error : new Refused("unavailable", refusals.unavailable);
    if (refused.code === "help") return advise(refused.message);
    if (refused.code === "session" || refused.code === "approval") {
      // Nothing of this person stays on the screen of the next one.
      show(undefined);
      leave(true);
    }
    warn(refused.message);
  }, []);

  const load = useCallback(async () => {
    if (working.current) return;
    const n = ++turn.current;
    try {
      const next = await send({ op: "list" });
      if (n !== turn.current || !live.current || !("workflows" in next)) return;
      if (next.uid !== uid) return fail(new Refused("session", refusals.session));
      take(next);
      warn((old) => (old === refusals.unavailable ? "" : old));
    } catch (error) {
      if (n === turn.current && live.current) fail(error);
    }
  }, [send, uid, take, fail]);

  useEffect(() => {
    live.current = true;
    void load();
    const again = () => void load();
    window.addEventListener("online", again);
    return () => {
      live.current = false;
      turn.current++;
      window.removeEventListener("online", again);
    };
  }, [load]);
  const running = !!view?.runs.some(({ state }) => state === "working") ||
    Object.values(view?.schedules ?? {}).some(({ due }) => !!due) || Object.values(view?.events ?? {}).some((event) => event.on);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => {
      if (!document.hidden) void load();
    }, 10_000);
    return () => clearInterval(timer);
  }, [running, load]);
  useLayoutEffect(() => {
    // A person who opens or leaves the editor lands on its heading. The first drawing moves nothing.
    if (drawn.current !== editing) heading.current?.focus();
    drawn.current = editing;
  }, [editing]);

  /** One press at a time. The ref counts, because two clicks can come before the next drawing. */
  async function act(command: Command, done: string | ((next: View) => string), back?: (next: View) => Command | undefined) {
    if (working.current) return false;
    working.current = true;
    turn.current++;
    lock(true);
    warn("");
    say("");
    advise("");
    let old = false;
    try {
      const next = await send(command);
      if (!live.current || !("workflows" in next)) return false;
      if (next.uid !== uid) throw new Refused("session", refusals.session);
      take(next);
      remember(back?.(next));
      say(typeof done === "function" ? done(next) : done);
      return true;
    } catch (error) {
      if (live.current) fail(error);
      old = error instanceof Refused && ["stale", "missing"].includes(error.code);
      return false;
    } finally {
      working.current = false;
      if (live.current) {
        lock(false);
        if (old) void load();
      }
    }
  }
  /** The id of a tap stays the same until the server has answered it, also after a reload. */
  function tap(key: string) {
    const id = store.current.taps[key] ?? crypto.randomUUID();
    put({ ...store.current, taps: { ...store.current.taps, [key]: id } });
    return id;
  }

  const draft = mine.draft;
  const words = draft ? [draft.name, ...draft.steps.flatMap((step) => [step.words, step.cents])] : [];
  const typed = words.filter((line) => line.trim());
  const closed = !!draft?.closed && draft.closed === closing(draft.name, draft.steps);
  const read = editing && typed.length
    ? [...typed, typed.join("\n"), typed.join(" ")].map((line) => gate.read(line)).filter((risk) => !!risk)
    : [];
  const risk = read.find(({ hint }) => !hint) ?? (closed ? undefined : read[0]);
  const urgent = !!advice && emergencyAnswer(advice);

  function change(next: Draft) {
    advise("");
    warn("");
    put({ ...store.current, draft: next });
  }
  function begin(next?: Draft) {
    if (next) put({ ...store.current, draft: next });
    say("");
    warn("");
    edit(true);
  }
  function finish() {
    edit(false);
    advise("");
  }
  async function save() {
    if (!draft || risk) return heading.current?.scrollIntoView({ block: "start" });
    const whole = finished(draft);
    if (!whole) return warn(refusals.validation);
    const old = view?.workflows.find(({ id }) => id === draft.id);
    const saved = await act(
      { op: "save", uid, id: draft.id, version: draft.version, tap: draft.tap, ...whole, ...(closed && { closed: draft.closed }) },
      "Saved.",
      (next) => {
        const now = next.workflows.find(({ id }) => id === draft.id);
        if (!now) return;
        return old && draft.version
          ? { op: "save", uid, id: old.id, version: now.version, tap: crypto.randomUUID(), name: old.name, steps: old.steps, closed: closing(old.name, old.steps) }
          : { op: "away", uid, id: now.id, version: now.version };
      }
    );
    if (!saved) return;
    // Words typed while it was being saved are not the saved ones.
    if (store.current.draft?.tap === draft.tap) {
      put({ ...store.current, draft: undefined });
      finish();
    } else if (store.current.draft) {
      put({ ...store.current, draft: { ...store.current.draft, version: draft.version + 1 } });
    }
  }
  function start(workflow: Workflow) {
    const key = "start:" + workflow.id;
    void act({ op: "start", uid, id: workflow.id, version: workflow.version, tap: tap(key) }, "Started.");
  }
  function putAway(workflow: Workflow) {
    void act({ op: "away", uid, id: workflow.id, version: workflow.version }, "Put away.", (next) => {
      const now = next.workflows.find(({ id }) => id === workflow.id);
      return now && { op: "restore", uid, id: now.id, version: now.version };
    });
  }
  function copy(workflow: Workflow) {
    const id = tap("copy:" + workflow.id);
    void act({ op: "copy", uid, id, from: workflow.id }, "Copied.", (next) => {
      const now = next.workflows.find((one) => one.id === id);
      return now && { op: "away", uid, id: now.id, version: now.version };
    });
  }
  async function results(run: Run) {
    warn("");
    try {
      const out = await send({ op: "run", uid, id: run.id });
      if (live.current && "run" in out) open((all) => ({ ...all, [run.id]: out.run }));
    } catch (error) {
      if (live.current) fail(error);
    }
  }

  const active = view?.runs.filter(({ state }) => state === "working") ?? [];
  const past = view?.runs.filter(({ state }) => state !== "working") ?? [];
  const list = view?.workflows.filter((one) => !one.away) ?? [];
  const gone = view?.workflows.filter((one) => one.away) ?? [];
  const latest = draft && view?.workflows.find(({ id }) => id === draft.id);
  // The save arrived and only its answer was lost. Saving again is the same save.
  const same = latest && JSON.stringify([latest.name, latest.steps.map(flat)]) ===
    JSON.stringify([draft.name.trim(), settled(finished(draft)?.steps ?? []).map(flat)]);
  const known = draft && list.find(({ id }) => id === draft.id);

  return (
    <section className="tempo-workflows" lang="en" aria-label="Workflows">
      <h2 ref={heading} tabIndex={-1}>
        {editing && draft && !away ? (draft.version ? "Change workflow" : "New workflow") : "Workflows"}
      </h2>
      {editing && !away && risk && (
        <Help
          typing
          hint={risk.hint}
          close={() => {
            if (draft && risk.hint) change({ ...draft, closed: closing(draft.name, draft.steps) });
          }}
        />
      )}
      {advice && (urgent && !risk
        ? <Help close={() => advise("")} hint="If this is about something else, use other words." />
        : !urgent && <p role="alert" className="wf-answer"><AnswerText text={advice} /></p>)}
      {editing && draft && (view?.schedules?.[draft.id]?.due || view?.events?.[draft.id]?.on) && <p>Saving changes turns off this schedule.</p>}
      <output>{busy ? "One moment…" : notice}</output>
      {!busy && undo && !editing && (
        <Button onClick={() => void act(undo, "Undone.")}>Undo</Button>
      )}
      {problem && (
        <div role="alert" className="wf-problem">
          <p>{problem}</p>
          {away ? <Button onClick={() => location.reload()}>Reload</Button> : !view && (
            <Button onClick={() => { warn(""); void load(); }}>Try again</Button>
          )}
        </div>
      )}
      {volatile && <p role="alert">This tab can’t keep your words through a reload. Save them, or copy them first.</p>}
      {editing && draft && !away && latest && latest.version !== draft.version && !same && !busy && (
        <div className="wf-problem">
          <p>There is a newer version of this workflow: <bdi>{latest.name}</bdi>, {latest.steps.length} steps.</p>
          {latest.away ? (
            <Button onClick={() => change({ ...draft, id: crypto.randomUUID(), version: 0, tap: crypto.randomUUID() })}>Keep mine as a new one</Button>
          ) : (
            <>
              <Button onClick={() => { change(edited(draft, { version: latest.version })); }}>Use my words</Button>
              <Button onClick={() => { change(draftOf(latest)); }}>Use the newer one</Button>
            </>
          )}
        </div>
      )}

      {away ? null : editing && draft ? (
        <Editor
          draft={draft}
          agents={view?.agents ?? []}
          busy={busy}
          set={change}
          save={() => void save()}
          close={finish}
          discard={() => { put({ ...store.current, draft: undefined }); finish(); }}
        />
      ) : (
        <>
          {!view && !problem && <output>Opening workflows…</output>}
          {active.map((run) => {
            const step = run.steps.find(({ state }) => state === "yes");
            const before = step && run.steps[step.n - 2]?.answer;
            return (
              <article key={run.id} className="wf-run" aria-label={`Running: ${run.name}`}>
                <h3><bdi>{run.name}</bdi></h3>
                <p>Started {when(run.startedAt)}{run.hold && <> · {holdWords[run.hold]}</>}</p>
                {step && (
                  <div className="wf-yes">
                    <p>
                      <strong>Step {step.n} needs your yes.</strong> <bdi>{step.agent}</bdi> will do this
                      {step.cents ? ` for at most ${money(step.cents)}` : ""}: <bdi>{step.words}</bdi>
                    </p>
                    {before && <p>It gets the result of step {step.n - 1}. You can read it below first.</p>}
                    <Button
                      className={active[0] === run ? "primary" : ""}
                      disabled={busy}
                      onClick={() => void act({ op: "yes", uid, id: run.id, n: step.n }, (next) => {
                        const now = next.runs.find(({ id }) => id === run.id);
                        return now?.state === "stopped"
                          ? "Stopped. What was finished is still here."
                          : "Step " + step.n + " goes on.";
                      })}
                    >
                      Yes, do step {step.n}
                    </Button>
                  </div>
                )}
                <Steps run={run} answers />
                <Button disabled={busy} aria-label={`Stop ${run.name}`} onClick={() => void act({ op: "stop", uid, id: run.id }, "Stopped. What was finished is still here.")}>
                  Stop
                </Button>
              </article>
            );
          })}
          {view && !view.crew && <p>{refusals.crew}</p>}
          {view && !view.plan && <p>{refusals.plan} <a href="/plans">See the plans</a></p>}
          {view && !list.length && <p>A workflow is a short list of steps that you start with one tap. You have none yet.</p>}
          {draft && <Button onClick={() => begin()}>Go on with {draft.name.trim() ? <bdi>{draft.name}</bdi> : "your unsaved workflow"}</Button>}
          {list.map((workflow) => {
            const state = view?.schedules?.[workflow.id];
            const on = active.some((run) => run.workflow === workflow.id);
            const lost = workflow.steps.some(({ agent }) => agent && !view?.agents.some(({ id }) => id === agent));
            const stop = on ? "It is running now." : lost ? refusals.agent : "";
            return (
              <article key={workflow.id}>
                <h3><bdi>{workflow.name}</bdi></h3>
                <details>
                  <summary>Steps</summary>
                  <ol>{workflow.steps.map((step, i) => <li key={i}><bdi>{step.words}</bdi>{step.ask && " · Asks you first"}</li>)}</ol>
                </details>
                <p>{stop || startLine(workflow.steps, view?.agents ?? [], view?.cap ?? 0)}</p>
                {ScheduleControl && state && view?.crew && (
                  <Suspense fallback={null}>
                    <ScheduleControl key={workflow.version + "-" + state.revision} workflow={workflow} state={state}
                      event={view.events?.[workflow.id]}
                      arm={(event) => act({ op: "event", uid, id: workflow.id, version: workflow.version,
                        revision: state.revision, event }, "Start when this happens is on.")}
                      zone={view.zone} allowed={view.plan && !lost} busy={busy}
                      save={(schedule) => act({ op: "schedule", uid, id: workflow.id, version: workflow.version,
                        revision: state.revision, schedule }, schedule ? "Schedule on." : "Schedule off.")} />
                  </Suspense>
                )}
                <div className="wf-row">
                  {!stop && view?.plan && view.crew && (
                    <Button
                      className={!active.length && list[0] === workflow ? "primary" : ""}
                      disabled={busy}
                      aria-label={`Start ${workflow.name}`}
                      onClick={() => start(workflow)}
                    >
                      Start
                    </Button>
                  )}
                  {/* Unsaved words are never replaced by opening something else. */}
                  <Button
                    disabled={busy || (!!draft && known !== workflow)}
                    disabledReason={draft && known !== workflow ? "Finish your unsaved workflow first." : undefined}
                    aria-label={`Change ${workflow.name}`}
                    onClick={() => begin(known === workflow ? undefined : draftOf(workflow))}
                  >
                    Change
                  </Button>
                  <Button disabled={busy} aria-label={`Copy ${workflow.name}`} onClick={() => copy(workflow)}>Copy</Button>
                  {!on && <Button disabled={busy} aria-label={`Put away ${workflow.name}`} onClick={() => putAway(workflow)}>Put away</Button>}
                </div>
              </article>
            );
          })}
          {view && !draft && <Button className={list.length ? "" : "primary"} disabled={busy} onClick={() => begin(newDraft())}>New workflow</Button>}
          {list.length > 0 && (
            <details>
              <summary>About cost and limits</summary>
              <p>
                Tempo counts the most each step may cost before it begins, and nothing begins above your daily limit.
                An outside agent is told its amount. Its own company may charge you by its own rules.
              </p>
              <p>A step that gets no answer within 7 days ends as failed.</p>
            </details>
          )}
          {past.length > 0 && (
            <details>
              <summary>Last runs</summary>
              {past.map((run) => (
                <article key={run.id}>
                  <h3><bdi>{run.name}</bdi></h3>
                  <p>
                    <span aria-hidden="true">{stateMarks[run.state]}</span> {runWords[run.state]} · {when(run.startedAt)} · took {took(run)} · {run.cents ? `at most ${money(run.cents)}` : "no extra cost"}
                  </p>
                  {opened[run.id]
                    ? <Steps run={opened[run.id]} answers />
                    : <Button aria-label={`Show the steps of ${run.name}, ${when(run.startedAt)}`} onClick={() => void results(run)}>Show the steps</Button>}
                </article>
              ))}
            </details>
          )}
          {gone.length > 0 && (
            <details>
              <summary>Put away</summary>
              {gone.map((workflow) => (
                <div key={workflow.id} className="wf-row">
                  <bdi>{workflow.name}</bdi>
                  <Button disabled={busy} aria-label={`Bring back ${workflow.name}`} onClick={() => void act({ op: "restore", uid, id: workflow.id, version: workflow.version }, "Back in your list.")}>
                    Bring back
                  </Button>
                </div>
              ))}
            </details>
          )}
        </>
      )}
    </section>
  );
}
