"use client";

import { useContext, useEffect, useRef, useState } from "react";
import { Help, useHelpGate } from "../../coach-crisis/Help";
import { Drafts, usePlannerText } from "../../flow/Pages";
import { elapsed, useEndedSessions } from "../../flow/Life";
import { TooLong } from "../../flow/TooLong";
import { Button, To, useFlow } from "../../flow/ui";
import { callFlow } from "@/lib/insforge/flow/operations";
import { fail, uuid, type Row } from "@/lib/insforge/flow/contract";
import { begin, entry, phase, restoreJournal, resume, type Session } from "@/lib/parts/focus/session";
import { Metronome, SmallWindow, softAir, Sound, type CalmSound, type Face } from "./Companion";
import "./focus.css";

type Note = Row<"notes">;
type Saved = { note: Note; session: Session; ended?: boolean };
type Undo = Saved & { editor?: "note" | "smaller" | "stop"; fields?: Record<string, string> };
type Ports = { face?: Face; sound?: CalmSound };

function useNow(active: boolean) {
  const [now, set] = useState(Date.now);
  useEffect(() => {
    if (!active) return;
    const wake = () => set(Date.now());
    wake();
    const id = setInterval(wake, 1000);
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("pageshow", wake);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("pageshow", wake);
    };
  }, [active]);
  return now;
}

function clock(ms: number) {
  const seconds = Math.ceil(ms / 1000);
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}

function PendingFields({ draft }: { draft: ReturnType<typeof usePlannerText> }) {
  // Keep the input mounted even when someone clears it to type a replacement.
  const [initial] = useState(draft.fields);
  return <>
    {initial.smaller && <><label>My next step<input autoComplete="off" dir="auto" {...draft.field("smaller")} /></label><TooLong text={draft.fields.smaller} limit={240} /></>}
    {initial.note && <><label>Remember this<input autoComplete="off" dir="auto" {...draft.field("note")} /></label><TooLong text={draft.fields.note} limit={240} /></>}
  </>;
}

export default function Focus({ face: Face = Metronome, sound = softAir }: Ports) {
  const { rows, cal, client, uid, mock, create, update, run, focus, setFocus, device } = useFlow();
  const ended = useEndedSessions();
  const drafts = useContext(Drafts);
  const [saved, save] = useState<Saved | undefined>(() => {
    for (const note of rows.notes.slice().sort((a, b) => b.updatedAt - a.updatedAt)) {
      const session = restoreJournal(note);
      if (!session) continue;
      if (!ended.has(session.timer.startedAt)) return { note, session };
      // Keep unfinished writing available for wrap-up without restarting the clock.
      if (drafts?.pages.has("form:beside:" + note._id)) return { note, session, ended: true };
    }
  });
  const [undo, remember] = useState<Undo>();
  const [finished, finish] = useState(false);
  const setup = usePlannerText("work-beside-me", "", "", { step: "" });
  const goal = setup.title.value;
  const step = setup.fields.step;
  const [quiet, hush] = useState(false);
  const [minutes, duration] = useState("25");
  const [every, pace] = useState(10);
  const draft = usePlannerText("beside:" + (saved?.note._id ?? "new"), "", "", { smaller: "", note: "", result: "" });
  const { smaller, note: memo, result } = draft.fields;
  const current = saved?.session;
  const gate = useHelpGate();

  function withDrafts(session: Session) {
    return {
      ...session,
      steps: smaller ? [...session.steps, smaller] : session.steps,
      notes: memo ? [...session.notes, memo] : session.notes,
    };
  }

  function readSession(session: Session, text: string) {
    return gate.read(text, [], [session.goal, ...session.steps, ...session.notes].join("\n"));
  }

  const [mode, show] = useState<"normal" | "smaller" | "stop" | "return" | "note">(() => {
    if (saved?.ended) return "stop";
    // Reopen all contributing fields together if the first draft would hide help.
    if (current && [memo, smaller, result].filter(Boolean).length > 1 &&
        readSession(withDrafts(current), result)) return "stop";
    return memo ? "note" : smaller ? "smaller" : result ? "stop" : "normal";
  });
  const [attempt, renew] = useState(uuid);
  const completed = useRef("");
  const now = useNow(!!current && !finished && !saved?.ended);
  const editing = mode === "smaller" || mode === "note";
  const conflict = focus && focus.startedAt !== current?.timer.startedAt;
  const live = current && focus && !conflict ? { ...current, timer: focus } : current;
  const timing = live && phase(live, elapsed(live.timer, now));
  const ending = (timing?.state === "end" && !editing) || mode === "stop";
  const text = mode === "note" ? memo : mode === "smaller" ? smaller : result;
  const warning = current
    ? readSession(ending ? withDrafts(current) : current, text)
    : gate.read(step, [], goal);
  const checking = timing?.state === "check";
  const paused = timing?.state === "break";
  const stage = finished ? "saved" : ending ? "end" : mode !== "normal" ? mode : timing?.state ?? "start";
  const heading = useRef<HTMLHeadingElement>(null);
  const prior = useRef(stage);
  useEffect(() => {
    if (prior.current !== stage && !warning) heading.current?.focus();
    prior.current = stage;
  }, [stage, warning]);

  useEffect(() => {
    if (current && !focus && !finished && !warning && !saved?.ended) setFocus({ ...current.timer, beside: true });
  }, [current, focus, finished, warning, saved?.ended, setFocus]);

  function start() {
    if (warning || !goal.trim() || !step.trim() || goal.length > 120 || step.length > 240) return;
    const s = begin(goal, step, Number(minutes), every, quiet, Date.now());
    const date = cal.date();
    const note = { title: "Work beside me · " + date, date, pageType: "journal" as const, body: entry(s) };
    run(() => create("notes", note, attempt), () => {
      save({ session: s, note: { ...note, _id: attempt, createdAt: s.timer.startedAt, updatedAt: s.timer.startedAt } });
      setup.clear();
      setFocus({ ...s.timer, beside: true });
    });
  }

  function write(next: Session, action: "done" | "undo" | "change" = "change") {
    if (!saved || warning || conflict) return;
    const { note } = saved;
    const done = action === "done";
    const body = done ? entry(withDrafts(next), result) : entry(next);
    run(async () => {
      const latest = (await client.list(uid, "notes")).find(n => n._id === note._id);
      if (!latest || latest.title !== note.title || latest.body !== note.body) return fail("stale");
      if (mock) return update("notes", note._id, { body });
      return callFlow("pages", "save_tasks", {
        noteId: note._id, title: note.title, body, before: note.body, ...cal.onlyDay(cal.date()),
      });
    }, () => {
      const editor = done ? "stop" : editing ? mode : undefined;
      remember(action === "undo" ? undefined : {
        ...saved, session: live ?? saved.session, editor,
        fields: done ? draft.fields : editing ? { [mode]: draft.fields[mode] } : undefined,
      });
      save({ ...saved, session: next, note: { ...note, body } });
      finish(done);
      if (!saved.ended) setFocus(done ? undefined : { ...next.timer, beside: true });
      show("normal");
      if (action === "undo") {
        if (undo?.fields) draft.change(undo.fields);
        show(undo?.editor ?? "normal");
      } else if (done) {
        completed.current = result;
        draft.clear();
      } else if (editing) draft.change({ [mode]: "" });
    });
  }

  function content() {
    if (conflict) return <><h2>Another timer is open</h2><To screen="tracking">Open current timer</To></>;
    if (finished) return <>
      <h2 ref={heading} tabIndex={-1}>Saved in your journal</h2>
      <p dir="auto">{completed.current}</p>
      <To screen="journal">Open journal</To>
      <Button onClick={() => {
        save(undefined); remember(undefined); finish(false); renew(uuid());
        completed.current = ""; draft.clear();
      }}>Start another session</Button>
    </>;
    if (!live || !timing) return <form onSubmit={e => { e.preventDefault(); start(); }}>
      <Face still looking={false} />
      {setup.notice}
      <label dir="auto">What will you work on?
        <input autoComplete="off" dir="auto" required {...setup.title} />
      </label>
      <TooLong text={goal} limit={120} />
      <label>One tiny first step
        <input autoComplete="off" dir="auto" required placeholder="Open the book" {...setup.field("step")} />
      </label>
      <TooLong text={step} limit={240} />
      <div className="beside-row">
        <label>Minutes<input autoComplete="off" type="number" min="1" max="480" required value={minutes} onChange={e => duration(e.target.value)} /></label>
        {!quiet && <label>Check in<select value={every} onChange={e => pace(Number(e.target.value))}>
          {[1, 5, 10, 15, 30].map(n => <option key={n} value={n}>Every {n} min</option>)}
        </select></label>}
      </div>
      <label className="beside-toggle"><input type="checkbox" checked={quiet} onChange={e => hush(e.target.checked)} />
        Quiet · no movement or questions</label>
      <p>Saved in your journal as you go.</p>
      <Button className="primary" type="submit">Start together</Button>
    </form>;

    const last = live.steps[live.steps.length - 1];
    const lastNote = live.notes[live.notes.length - 1];
    const message = ending ? "Time to wrap up" : paused ? "On a break" : checking ? "Still on it?" : last;
    const go = () => write(resume(live, Date.now(), timing.slot));
    const quietNow = live.quiet || paused || ending || !!warning;
    const still = quietNow || device.reducedMotion;
    return <>
      <Face still={still} looking={checking} />
      {!warning && <p dir="auto">{live.goal}</p>}
      {!saved?.ended && <strong className="beside-clock" role="timer" dir="ltr">{clock(timing.remaining)}</strong>}
      <h2 ref={heading} tabIndex={-1} aria-live="polite" dir="auto">
        {ending ? "Time to wrap up" : mode === "return" ? "Welcome back" : mode === "smaller" ? "One smaller step" : mode === "note" ? "A note for later" : message}
      </h2>
      {!warning && (mode === "return" || ending || checking || paused) && <p dir="auto">{last}</p>}
      {!warning && lastNote && (mode === "return" || ending) && <p dir="auto">{lastNote}</p>}
      {ending ? <form onSubmit={e => { e.preventDefault(); if (result.trim() && result.length <= 500 && smaller.length <= 240 && memo.length <= 240) write(live, "done"); }}>
        <PendingFields draft={draft} />
        <label>What I did<input autoComplete="off" required dir="auto" {...draft.field("result")} /></label><TooLong text={result} limit={500} />
        <Button type="submit" className="primary">Save to my day</Button>
        {!saved?.ended && timing.state !== "end" && <Button onClick={() => show("normal")}>Go back</Button>}
      </form> : editing ? <form onSubmit={e => {
        e.preventDefault();
        if (text.length > 240) return;
        if (mode === "note" && memo.trim()) write({ ...live, notes: [...live.notes, memo] });
        else if (mode === "smaller" && smaller.trim()) write({ ...resume(live, Date.now(), timing.slot), steps: [...live.steps, smaller] });
      }}>
        <label>{mode === "note" ? "Remember this" : "My next step"}<input autoComplete="off" required dir="auto" {...draft.field(mode)} /></label><TooLong text={text} limit={240} />
        <Button className="primary" type="submit">{mode === "note" ? "Save note" : "Use this step"}</Button>
        <Button onClick={() => show("normal")}>Go back</Button>
      </form> : <>
        <div className="beside-row">
          {(checking || paused || mode === "return") && <Button className="primary" onClick={go}>Go on</Button>}
          {mode !== "return" && <Button dir="auto" onClick={() => show("return")}>Where was I?</Button>}
          <Button onClick={() => show("smaller")}>Smaller step</Button>
          {!paused && <Button onClick={() => write({ ...live, timer: { ...live.timer, pausedAt: Date.now() } })}>Take a break</Button>}
          <Button onClick={() => show("stop")}>Stop for today</Button>
        </div>
        <div className="beside-row">
          <Button onClick={() => show("note")}>Leave a note</Button>
          <Button aria-pressed={live.quiet} onClick={() => write({ ...live, quiet: !live.quiet, answered: timing.slot })}>
            {live.quiet ? "Turn quiet off" : "Quiet mode"}
          </Button>
          {!quietNow && <Sound sound={sound} />}
        </div>
      </>}
      {!saved?.ended && !warning && <SmallWindow Face={Face} still={still} looking={checking} time={clock(timing.remaining)} message={message} />}
    </>;
  }

  return <section className="beside" onInput={gate.reset}>
    {warning && <Help typing hint={warning.hint} close={warning.hint ? () => gate.close(warning) : undefined} />}
    <div className="beside-body" data-help={!!warning}>
      {content()}
      {undo && !conflict && (!undo.editor || finished || !draft.fields[undo.editor]) && <Button className="link" onClick={() => write(undo.session, "undo")}>Undo</Button>}
    </div>
  </section>;
}
