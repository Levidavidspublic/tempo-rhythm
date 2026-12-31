"use client";

import { WritingInput } from "@/components/coach-crisis/WritingField";
import { useContext, useEffect, useRef, useState } from "react";
import type { Help, useHelpGate } from "@/components/coach-crisis/Help";
import type { HelpFirst } from "@/components/flow/JobTeam";
import { Drafts, usePlannerText } from "@/components/flow/Pages";
import { Button, To, useFlow } from "@/components/flow/ui";
import { matches, model, path, proof, subjects } from "@/lib/parts/tutor/lesson";
import { board, face, notebook, speaker, type Step } from "@/lib/parts/tutor/ports";
import styles from "./tutor.module.css";

type Phase = "choose" | "familiar" | "probe" | "teach" | "try" | "next" | "done";
type Attempt = { id: string; step: Step; answer: string };
type Aid = "short" | "example" | "hint";

function focusHeading(node: HTMLHeadingElement | null) {
  node?.focus();
}

type HelpParts = {
  Help: typeof Help;
  HelpFirst: typeof HelpFirst;
  useHelpGate: typeof useHelpGate;
};

export default function Tutor({ Help, useHelpGate }: HelpParts) {
  const { rows, create, remove, mock, reload } = useFlow();
  const gate = useHelpGate();
  const [choice, choose] = useState(subjects[0]);
  const [minutes, setMinutes] = useState(5);
  const [phase, show] = useState<Phase>("choose");
  const [steps, plan] = useState<Step[]>([]);
  const [index, move] = useState(0);
  const [known, familiar] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const drafts = useContext(Drafts);
  const draft = usePlannerText("tutor", "", "", { answer: "", saved: "" });
  const { answer, saved } = draft.fields;
  // Single-line inputs cannot contain a newline. Keep older clears recoverable too.
  const backups = saved ? saved.split("\n") : [];
  function write(value: string) {
    gate.reset();
    draft.change({ answer: value });
  }
  function keep(text: string, value = "") {
    gate.reset();
    draft.change({ answer: value, saved: [...backups, text].join("\n") });
  }
  const [aid, assist] = useState<Aid>();
  const [rest, pause] = useState(false);
  const [deadline, end] = useState(0);
  const [now, tick] = useState(0);
  const [busy, saving] = useState(false);
  const [error, report] = useState("");
  const [attempts, record] = useState<Attempt[]>([]);
  const [cards, mark] = useState(new Map<Step, string>());

  const note = rows.notes.find(n => n._id === choice);
  const source = note ? { title: note.title, text: note.body } : choice === "garden" ? notebook : undefined;
  const topic = source?.title ?? choice;
  const step = steps[index];
  const last = attempts.at(-1);
  const active = phase !== "choose" && phase !== "done";
  const expired = active && now >= deadline;
  const warning = gate.read(answer, attempts.map(a => a.answer), source && topic + "\n" + source.text);
  const editing = phase === "probe" || phase === "try";
  const finished = expired || phase === "done";
  const passed = attempts.filter(a => matches(a.step, a.answer));
  const next = steps[index + Number(passed.some(a => a.step === step))];
  const remaining = Math.max(0, Math.ceil((deadline - now) / 1000));
  const history = rows.notes.filter(n => n.title === "Tutor · " + topic && !gate.read(n.body));
  const teaching = phase === "teach" || phase === "try" || phase === "next";
  const reading = aid ? step[aid] : step?.explain;

  const blocked = !!warning;
  useEffect(() => {
    if (!active || expired || blocked) return;
    tick(Date.now());
    const timer = setInterval(() => tick(Date.now()), 500);
    return () => clearInterval(timer);
  }, [active, expired, blocked]);
  useEffect(() => {
    if (!blocked && !busy && editing && !rest && !finished) field.current?.focus();
  }, [busy, editing, rest, finished, blocked]);
  useEffect(() => {
    if (blocked || rest || finished) window.speechSynthesis?.cancel();
  }, [blocked, rest, finished]);
  useEffect(() => () => window.speechSynthesis?.cancel(), []);

  function start() {
    const lesson = model(topic, source);
    if (!lesson.length) return report("Choose a note with a short sentence of two or more words.");
    const time = Date.now();
    tick(time);
    end(time + minutes * 60000);
    plan(lesson);
    show("familiar");
    report("");
  }
  function reset() {
    if (attempts.length) reload?.();
    show("choose");
    plan([]);
    move(0);
    pause(false);
    assist(undefined);
    record([]);
    mark(new Map());
    report("");
    gate.reset();
  }
  async function save(change: () => Promise<void>) {
    if (busy || warning) return;
    saving(true);
    report("");
    try { await change(); }
    catch { report("Could not confirm the save. Check Pages or Study before trying again."); }
    finally { saving(false); }
  }
  function submit() {
    if (Date.now() >= deadline) return tick(Date.now());
    if (phase === "probe") {
      plan(path(steps, known, answer));
      keep(answer);
      show("teach");
      return;
    }
    if (!answer.trim()) return;
    void save(async () => {
      const submitted = drafts?.pages.get("form:tutor");
      const id = await create("notes", proof(topic, step, answer, steps[index + 1]));
      record([...attempts, { id, step, answer }]);
      if (matches(step, answer)) {
        assist(undefined);
        show("next");
      } else {
        assist(last?.step === step && aid === "hint" ? "example" : "hint");
      }
      if (drafts?.pages.get("form:tutor") === submitted) write("");
    });
  }
  function advance() {
    if (!next) return show("done");
    move(index + 1);
    assist(undefined);
    show("teach");
  }
  const title = finished ? expired ? "Time is up" : "What you practised"
    : rest ? "Take a breath" : phase === "choose" ? "What shall we learn?"
    : phase === "familiar" ? "Have you tried this before?"
    : phase === "probe" ? "What do you remember?"
    : phase === "next" ? "That fits." : phase === "try" ? "Your turn" : step.title;
  const recover = !answer && saved && <Button onClick={() => {
    gate.reset();
    draft.change({ answer: backups.at(-1)!, saved: backups.slice(0,-1).join("\n") });
  }}>Undo clear</Button>;
  const help = warning && <Help typing hint={warning.hint} close={() => gate.close(warning)}
    clear={() => {
      if (answer) keep(answer);
      else if (phase === "choose") { gate.reset(); choose(subjects[0]); }
    }} />;

  return <section className={styles.lesson} aria-label="Live tutor">
    <div className={styles.kicker}>
      <span>{face(rest)} · {phase === "choose" ? "On this device" : <bdi>{topic}</bdi>}</span>
      {active && !expired && !warning && <span role="timer" dir="ltr">{Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2,"0")}</span>}
    </div>
    {!editing && help}
    {!warning && <h2 tabIndex={-1} key={phase + title} ref={focusHeading}>{title}</h2>}
    <fieldset disabled={busy}>
      {phase === "choose" ? <>
        {answer && <label>Unsent answer<WritingInput autoComplete="off" dir="auto" value={answer} maxLength={300}
          onChange={event => write(event.target.value)} /></label>}
        {!warning && recover}
        <label>Subject or source
          <select value={choice} onChange={e => { gate.reset(); choose(e.target.value); report(""); }}>
            {subjects.map(s => <option key={s}>{s}</option>)}
            <option value="garden">{notebook.title} · example</option>
            {rows.notes.map(n => <option key={n._id} value={n._id}>Note · {n.title}</option>)}
          </select>
        </label>
        {!warning && <>
          <label>Time to learn
            <select value={minutes} onChange={e => setMinutes(Number(e.target.value))}>
              {[1,5,10,15,20].map(m => <option key={m} value={m}>{m} min</option>)}
            </select>
          </label>
          <p>{source ? "Practise words from the first short sentences." : "Built-in lesson · No source"}</p>
          <p>{mock ? "Practice only. Changes stay here." : "Each practice answer goes into your Pages."}</p>
          <Button className="primary" onClick={start}>Start lesson</Button>
          {!!history.length && <details><summary>Past answers</summary>
            {history.map(n => <p key={n._id} dir="auto">{n.body}</p>)}</details>}
        </>}
      </> : warning ? null
        : finished ? <>
          {passed.length > 0 && <p>Practised · {passed.map(a => a.step.title).join(", ")}</p>}
          {answer && <p>Unsent answer · <bdi>{answer}</bdi></p>}
          {!attempts.length && <p>No practice answers yet.</p>}
          {attempts.map(a => <p key={a.id}><bdi>{a.step.question}</bdi> · You said <bdi>{a.answer}</bdi><br/>
            {matches(a.step,a.answer) ? "You found it" : "Try again when ready"} · <bdi>{a.step.place ?? "No source"}</bdi></p>)}
          <p>Next time · {next?.title ?? "Repeat the cards"}</p>
          {next && <p dir="auto">{next.question} · {next.place ?? "No source"}</p>}
          {[...new Set(attempts.map(a => a.step))].map(s => <Button key={s.title} onClick={() => save(async () => {
            const updated = new Map(cards);
            const id = updated.get(s);
            if (id) { await remove("flow_items", id); updated.delete(s); }
            else updated.set(s, await create("flow_items", { kind:"card", enabled:true, title:s.question, body:s.answer + "\n" + (s.place ?? "No source") }));
            mark(updated);
          })}>{cards.has(s) ? "Undo card" : "Save card"} · {s.title}</Button>)}
          {!!cards.size && <To screen="study" />}
          <Button className="primary" onClick={reset}>Choose another lesson</Button>
        </> : rest ? <>
          <p>Your place is here. Time keeps going.</p>
          <Button className="primary" onClick={() => pause(false)}>Come back</Button>
        </> : <>
          <p dir="auto">{step.place ?? "No source"}</p>
          {phase === "familiar" && <div className={styles.actions}>
            {[false,true].map(value => <Button key={String(value)} onClick={() => { familiar(value); show("probe"); }}>{value ? "Yes" : "This is new"}</Button>)}
          </div>}
          {teaching && <>
            <details><summary>Step {index+1} of {steps.length} · My path</summary>
              <ol>{steps.map(s => <li key={s.title}>{s.title}</li>)}</ol>
            </details>
            {last?.step === step && <output key={last.id}>You said <bdi>{last.answer}</bdi>. {phase === "try" && "Let’s try another way."}</output>}
            {(phase !== "try" || aid) && <p dir="auto" aria-live="polite">{reading}</p>}
            <div className={styles.board} dir={source ? "auto" : "ltr"}>{board(step.board)}</div>
            {phase === "teach" && <Button className="primary" onClick={() => { assist(undefined); show("try"); }}>Let me try</Button>}
            {phase === "next" && <Button className="primary" onClick={advance}>{next ? "Next step" : "See what I learned"}</Button>}
            {last?.step === step && <Button onClick={() => save(async () => {
              const beforeUndo = drafts?.pages.get("form:tutor");
              await remove("notes",last.id);
              record(attempts.slice(0,-1));
              if (drafts?.pages.get("form:tutor") !== beforeUndo) return;
              if (answer) keep(last.answer, answer);
              else write(last.answer);
              show("try");
              assist(undefined);
            })}>Undo answer</Button>}
          </>}
        </>}
      {editing && !rest && (!finished || warning) && <>
        {help}
        <form onSubmit={event => { event.preventDefault(); if (!warning && !busy) submit(); }}>
          <label><bdi>{step.question}</bdi>
            <WritingInput ref={field} autoComplete="off" dir="auto" name="goal" value={answer} maxLength={300} required
              onChange={event => write(event.target.value)} />
          </label>
          {!warning && <div className={styles.actions}>
            <Button type="submit" className="primary">{phase === "probe" ? "Make my path" : "Check my answer"}</Button>
            {phase === "probe" && <Button onClick={() => show("teach")}>Teach me from the start</Button>}
            {recover}
          </div>}
        </form>
      </>}
      {active && !warning && !finished && !rest &&
          <div className={styles.actions}>
            {teaching && <>
              <Button onClick={() => assist("short")}>Say it shorter</Button>
              <Button onClick={() => assist("example")}>Give me an example</Button>
              <Button onClick={() => assist("hint")}>I am lost</Button>
              {!source && <Button onClick={() => {
                try { speaker(reading); } catch { report("No local voice is available."); }
              }}>Read aloud</Button>}
            </>}
            <Button onClick={() => pause(true)}>Break</Button>
            <Button className="link" onClick={() => show("done")}>Finish now</Button>
          </div>}
    </fieldset>
    {busy && <output>Saving…</output>}
    {error && !warning && <p role="alert">{error}</p>}
  </section>;
}
