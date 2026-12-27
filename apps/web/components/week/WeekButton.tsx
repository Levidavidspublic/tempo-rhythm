"use client";

import { useContext, useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { calendar, shift } from "@/lib/insforge/flow/dates";
import { reason } from "@/lib/insforge/flow/contract";
import { words } from "@/lib/time/words";
import { clashes, days, helpFor, preview, type Busy, type Draft, type Source } from "@/lib/week/plan";
import { Drafts, type SessionDrafts } from "../flow/Pages";
import { callToday } from "../flow/Plan";
import { Button, Empty, Field, Select, Sheet, useFlow } from "../flow/ui";

const initial: Draft = { pace: "normal", keep: [], drop: [], moves: {}, extra: [] };
const questions = [
  "How full should this week be?",
  "What is left over?",
  "What is already fixed?",
  "What matters this week?",
  "Spread things out",
  "A small start for tomorrow",
];

// The workspace holds this object through navigation and releases it on sign-out.
// Keep the choices out of its serialized pages and out of the database.
type Pause = { uid: string; source: Source; step: number; draft: Draft; cursor: number; editing: boolean };
const paused = new WeakMap<SessionDrafts, Pause>();

export function WeekButton() {
  const { uid, reload } = useFlow();
  const session = useContext(Drafts);
  const held = session && paused.get(session);
  const resume = held && held.uid === uid &&
    shift(held.source.first, 6) >= shift(calendar(held.source.zone).date(), 1) ? held : undefined;
  const [open, show] = useState(false);
  const [source, setSource] = useState<Source | undefined>(resume?.source);
  const [step, go] = useState(resume?.step ?? 0);
  const [draft, setDraft] = useState(resume?.draft ?? initial);
  const [cursor, setCursor] = useState(resume?.cursor ?? 0);
  const [editing, edit] = useState(resume?.editing ?? false);
  const [pending, wait] = useState(false);
  const [error, warn] = useState("");
  const saved = source?.saved;

  useEffect(() => {
    if (!session) return;
    if (source && !source.saved && step > 0) {
      paused.set(session, { uid, source, step, draft, cursor, editing });
    } else {
      paused.delete(session);
    }
  }, [session, uid, source, step, draft, cursor, editing]);

  async function run(action: () => Promise<void>) {
    wait(true);
    warn("");
    try {
      await action();
    } catch (e) {
      warn(reason(e) === "stale" ? "The week changed. Open it again to see what’s there." :
        "We couldn’t check the week. Try again.");
    } finally {
      wait(false);
    }
  }
  function load(fresh = false) {
    void run(async () => {
      const data = await callToday<Source>("week.open", {});
      setSource(fresh ? { ...data, saved: null } : data);
      setDraft(initial);
      setCursor(0);
      edit(false);
      go(!fresh && data.saved ? 5 : 0);
    });
  }
  function reject() {
    show(false);
    setSource(undefined);
    warn("");
  }
  function begin(pace: Draft["pace"]) {
    setDraft({ ...initial, pace });
    setCursor(0);
    go(1);
  }
  function choose(action: "keep" | "later" | "drop") {
    if (!source) return;
    if (action !== "later")
      setDraft({ ...draft, [action]: [...draft[action], source.tasks[cursor].id] });
    if (cursor + 1 === source.tasks.length) go(2);
    else setCursor(cursor + 1);
  }
  const task = source?.tasks[cursor];
  const plan = saved?.plan ?? (source && step >= 3 ? preview(source, draft, Date.now()) : null);
  const w = words(source?.zone ?? "UTC");
  const dates = source ? days(source.first) : [];
  const tomorrow = shift(calendar(source?.zone ?? "UTC").date(), 1);
  const first = plan?.blocks.find(b => b.day === tomorrow);
  return (
    <>
      <Button onClick={() => { show(true); if ((!source || saved) && !pending) load(); }}>Plan my week</Button>
      {open && (
        <Sheet close={() => show(false)} label="Plan my week">
          {pending ? <output>Checking your week…</output> : error ? (
            <div role="alert">
              <p>{error}</p>
              <Button onClick={() => load()}>Open week again</Button>
            </div>
          ) : source && (
            <div className="stack" key={step}>
              <h2 aria-live="polite">{questions[step]}</h2>
              {step === 0 && (
                <>
                  <p>From {w.day(source.first)} through {w.day(dates[6])}. You can pause and come back.</p>
                  {source.lightFrom && <p>We’ll leave extra room after a hard day.</p>}
                  <div className="line">
                    <Button onClick={() => begin("light")}>Light</Button>
                    <Button onClick={() => begin("normal")}>Normal</Button>
                    <Button onClick={() => begin("full")}>Full</Button>
                  </div>
                  {source.help.map(text => <p key={text}>{text}</p>)}
                </>
              )}
              {step === 1 && (task ? (
                <>
                  <p aria-live="polite">{task.title}</p>
                  <div className="line">
                    <Button onClick={() => choose("keep")}>This week</Button>
                    <Button onClick={() => choose("later")}>Later</Button>
                    <Button onClick={() => choose("drop")}>Let it go</Button>
                  </div>
                  <p>Later keeps it open. Let it go cancels it when you accept.</p>
                </>
              ) : <Empty action={{ label: "See my calendar", onClick: () => go(2) }}>No open tasks to sort.</Empty>)}
              {step === 2 && (
                <>
                  <Fixed source={source} draft={draft} change={setDraft} next={() => go(3)} />

                </>
              )}
              {step === 3 && plan && (
                <>
                  {plan.priorities.map(t => <p key={t.id}><strong>{t.title}</strong><br />{t.reason}</p>)}
                  {!plan.priorities.length && <p>Leave the week open. You can still add a fixed time.</p>}
                  <div className="line">
                    <Button onClick={() => go(4)}>See the week</Button>
                    <Button onClick={() => go(2)}>Back</Button>
                  </div>
                </>
              )}
              {step === 5 && saved && (
                <>
                  <p>{first ? `Tomorrow, spend five minutes getting ready for “${first.title}”.` :
                    "Tomorrow, take a moment to check your calendar."}</p>
                  <div className="line">
                    <Button onClick={() => show(false)}>Done</Button>
                    <Button onClick={() => void run(async () => {
                      await callToday("week.undo", { id: saved.id });
                      reject();
                      reload?.();
                    })}>Undo</Button>
                    <Button onClick={() => load(true)}>Start a new plan</Button>
                  </div>
                </>
              )}
              {(step === 4 || step === 5) && plan && (
                <Card>
                  <CardContent><div className="stack">
                    <h3>{step === 4 ? "Your preview" : "Your accepted week"}</h3>
                    {step === 4 && <p>Nothing changes until you accept. Evenings stay free of new tasks.</p>}
                    {step === 5 && plan.priorities.map(t => <p key={t.id}>{t.title} · {t.reason}</p>)}
                    {plan.blocks.map(b => (
                      <div key={b.id}>
                        <strong>{b.title}</strong>
                        <p>{w.range(b.start, b.end)}</p>
                        {editing && <Select label={"Move " + b.title} value={b.day}
                          items={Object.fromEntries(dates.map(d => [d, w.day(d)]))}
                          onChange={e => setDraft({ ...draft, moves: { ...draft.moves, [b.id]: e.target.value } })} />}
                      </div>
                    ))}
                    {plan.extra.map(b => <p key={b.start}>Add {b.title} · {w.range(b.start, b.end)}</p>)}
                    {plan.later.map((title, i) => <p key={i}>No room yet. Keep open · {title}</p>)}
                    {plan.released.map((title, i) => <p key={i}>Let go · {title}</p>)}
                    {step === 4 && (
                      <div className="line">
                        {editing ? (
                          <>
                            <Button onClick={() => edit(false)}>Review</Button>
                            <Button onClick={() => setDraft({ ...draft, moves: {} })}>Reset moves</Button>
                            <Button onClick={() => { edit(false); go(2); }}>Edit fixed times</Button>
                            <Button onClick={() => { edit(false); go(0); }}>Start again</Button>
                          </>
                        ) : (
                          <>
                            <Button className="primary" onClick={() => void run(async () => {
                              const result = await callToday<NonNullable<Source["saved"]>>("week.accept", { draft, first: source.first, shown: plan });
                              if (session) paused.delete(session);
                              setSource({ ...source, saved: result });
                              go(5);
                              reload?.();
                            })}>Accept</Button>
                            <Button onClick={() => edit(true)}>Edit</Button>
                            <Button onClick={reject}>Reject</Button>
                          </>
                        )}
                      </div>
                    )}
                  </div></CardContent>
                </Card>
              )}
              {step > 0 && step < 4 && <Button onClick={() => go(0)}>Start again</Button>}
            </div>
          )}
        </Sheet>
      )}
    </>
  );
}

function Fixed({ source, draft, change, next }: { next: () => void; source: Source; draft: Draft; change: (draft: Draft) => void }) {
  const [adding, add] = useState(false);
  const [title, name] = useState("");
  const [day, choose] = useState(source.first);
  const [from, start] = useState("09:00");
  const [to, end] = useState("10:00");
  const [error, warn] = useState("");
  const cal = calendar(source.zone);
  const w = words(source.zone);
  const dates = days(source.first);
  const busy = [...source.busy, ...draft.extra];
  function include() {
    const help = helpFor(title);
    if (help) return warn(help);
    try {
      const item: Busy = { title: title.trim(), start: cal.at(day, from), end: cal.at(day, to) };
      if (!item.title || item.end <= item.start) return warn("Add a name and a finish after the start.");
      if (busy.some(b => clashes(b, item))) return warn("That time is taken. Try another time.");
      change({ ...draft, extra: [...draft.extra, item] });
      name("");
      warn("");
      add(false);
    } catch {
      warn("Choose a time on this day.");
    }
  }
  return (
    <>
      {dates.map(d => {
        const lo = cal.startOfDay(d), hi = cal.startOfDay(shift(d, 1));
        const events = busy.filter(b => b.start < hi && b.end > lo);
        return (
          <div key={d}>
            <strong>{w.day(d)}</strong>
            {!events.length && " · Free"}
            {events.map((b, i) => (
              <p key={i}>{b.title} · {b.start <= lo && b.end >= hi ? "All day" : w.range(b.start, b.end)}
                {draft.extra.includes(b) && <Button onClick={() => change({ ...draft, extra: draft.extra.filter(x => x !== b) })}>Remove</Button>}
              </p>
            ))}
          </div>
        );
      })}
      {adding ? (
        <>
          <Field label="What’s missing?" value={title} maxLength={200} onChange={e => name(e.target.value)} />
          <Select label="Day" items={Object.fromEntries(dates.map(d => [d, w.day(d)]))} value={day} onChange={e => choose(e.target.value)} />
          <Field type="time" label="Start" value={from} onChange={e => start(e.target.value)} />
          <Field type="time" label="Finish" value={to} onChange={e => end(e.target.value)} />
          {error && <p role="alert">{error}</p>}
          <Button onClick={include}>Add to preview</Button>
          <Button onClick={() => add(false)}>Cancel</Button>
        </>
      ) : (
        <div className="line">
          <Button onClick={() => add(true)}>Add a fixed time</Button>
          <Button onClick={next}>See priorities</Button>
        </div>
      )}
    </>
  );
}
