"use client";

import { type ReactNode, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { emptyTime, readPause, reconcile, sameChanges, type FormTime, type Pause } from "@/lib/week/draft";
import { calendar, shift } from "@/lib/insforge/flow/dates";
import { reason } from "@/lib/insforge/flow/contract";
import { words } from "@/lib/time/words";
import { clashes, days, helpFor, preview, type Busy, type Draft, type Source } from "@/lib/week/plan";
import { Drafts } from "../flow/Pages";
import { callFlow } from "@/lib/insforge/flow/operations";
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

function callWeek<T = Record<string, unknown>>(op: string, input: Record<string, unknown>) {
  const send = (url: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    headers.set("x-tempo-zone", Intl.DateTimeFormat().resolvedOptions().timeZone);
    return fetch(url, { ...init, headers });
  };
  return callFlow<T>("week", op, input, Object.assign(send, { preconnect: fetch.preconnect }));
}

// Keep the scrolling region, including its hit targets, above the workspace dock.
// A bottom spacer alone would still let buttons pass behind it while scrolling.
function WeekBody({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [bottom, reserve] = useState(0);
  useLayoutEffect(() => {
    const dock = ref.current?.closest(".tf")?.querySelector<HTMLElement>(".dock");
    if (!dock) return;
    const measure = () => reserve(dock.offsetHeight);
    const observer = new ResizeObserver(measure);
    observer.observe(dock);
    measure();
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref} data-week-scroll="" className="min-h-0 overflow-y-auto overscroll-contain"
      style={{ marginBlockEnd: bottom }}>
      {children}
    </div>
  );
}

export function WeekButton() {
  const { uid, reload } = useFlow();
  const session = useContext(Drafts);
  const key = "week:" + uid;
  const [open, show] = useState(false);
  const [source, setSource] = useState<Source>();
  const [previous, remember] = useState<string>();
  const [step, go] = useState(0);
  const [draft, setDraft] = useState(initial);
  const [form, fill] = useState(emptyTime);
  const [cursor, setCursor] = useState(0);
  const [order, sort] = useState<string[]>([]);
  const [editing, edit] = useState(false);
  const [pending, wait] = useState(false);
  const [error, warn] = useState("");
  const saved = source?.saved;
  const [elsewhere, markElsewhere] = useState(false);
  const conflict = source && draft.extra.some(item => source.busy.some(b => clashes(b, item)));

  // The shared tab store handles owner changes, expiry, sign-out and unload warnings.
  useEffect(() => {
    // A competing save must not overwrite this tab's earlier decisions.
    if (!session || !source || elsewhere) return;
    if (!saved && (step > 0 || draft.extra.length || form.adding)) {
      const pause: Pause = { first: source.first, zone: source.zone, previous, step, draft, cursor, editing, form, order };
      session.pages.set(key, { title: "", body: JSON.stringify(pause), inline: "", base: { title: "", body: "" } });
    } else session.pages.delete(key);
    session.flush();
  }, [session, key, source, saved, elsewhere, previous, step, draft, cursor, editing, form, order]);

  async function run(action: () => Promise<void>) {
    wait(true);
    warn("");
    try {
      await action();
    } catch (e) {
      warn(saved && reason(e) === "stale" ? "A task or time changed after you accepted. Undo would overwrite that change." :
        "We couldn’t check the week. Try again.");
    } finally {
      wait(false);
    }
  }

  async function refresh(fresh = false, attempted?: NonNullable<Source["saved"]>["plan"]) {
    const pause = readPause(session?.pages.get(key)?.body);
    const data = await callWeek<Source>("week.open", { first: pause?.first });
    const accepted = !fresh && data.saved && data.saved.id !== pause?.previous;
    const matched = attempted && data.saved && sameChanges(attempted, data.saved.plan);
    const other = !!(accepted && pause && !matched);
    const resume = pause && !accepted ? reconcile(pause, data) : undefined;
    markElsewhere(other);
    remember(data.saved?.id);
    setSource(accepted ? data : { ...data, saved: null });
    setDraft(resume?.draft ?? initial);
    fill(resume?.form ?? emptyTime);
    setCursor(resume?.cursor ?? 0);
    sort(resume?.order ?? data.tasks.map(t => t.id));
    edit(!fresh && !!resume?.editing);
    const overlap = resume?.draft.extra.some(item => data.busy.some(b => clashes(b, item)));
    go(accepted ? 5 : overlap || (fresh && resume) ? 2 : resume?.step ?? 0);
    return accepted ? "saved" : overlap ? "overlap" : "draft";
  }
  function load(fresh = false) {
    void run(async () => { await refresh(fresh); });
  }
  async function accept(current: Source, shown: NonNullable<Source["saved"]>["plan"]) {
    try {
      const result = await callWeek<NonNullable<Source["saved"]>>("week.accept", { draft, first: current.first, shown });
      setSource({ ...current, saved: result });
      go(5);
    } catch (error) {
      // A response can go missing after the transaction commits. Read before offering a retry.
      const result = await refresh(false, reason(error) === "stale" ? undefined : shown).catch(() => "offline");
      if (result === "overlap") return;
      if (result !== "saved") {
        warn(reason(error) === "stale" ? "The week changed. Check the times before accepting again." :
          "We couldn’t confirm the save. Your choices are here. Try Accept again.");
        return;
      }
    }
    reload?.();
  }
  async function undo(id: string) {
    try {
      await callWeek("week.undo", { id });
    } catch (error) {
      // If the reply was lost, verify the state before describing a later edit.
      const current = await callWeek<Source>("week.open", { first: source?.first });
      if (current.saved) throw error;
    }
    if (elsewhere) {
      await refresh(true);
    } else reject();
    reload?.();
  }
  function reject() {
    session?.pages.delete(key);
    session?.flush();
    show(false);
    setSource(undefined);
    warn("");
  }
  function begin(pace: Draft["pace"]) {
    setDraft({ ...initial, pace, extra: draft.extra });
    setCursor(0);
    go(1);
  }
  function choose(action: "keep" | "later" | "drop") {
    if (!source) return;
    if (action !== "later")
      setDraft({ ...draft, [action]: [...draft[action], order[cursor]] });
    setCursor(cursor + 1);
    if (cursor + 1 === order.length) go(2);
  }
  function back() {
    const id = order[cursor - 1];
    setDraft({ ...draft, keep: draft.keep.filter(v => v !== id), drop: draft.drop.filter(v => v !== id) });
    setCursor(cursor - 1);
    go(1);
  }
  const task = source?.tasks.find(t => t.id === order[cursor]);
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
          <WeekBody key={pending ? "waiting" : step}>
          {pending ? <output>Checking your week…</output> : error && !source ? (
            <div role="alert">
              <p>{error}</p>
              <Button onClick={() => load()}>Open week again</Button>
            </div>
          ) : source && (
            <div className="stack" key={step}>
              {step === 2 && conflict ? (
                <p role="alert">A fixed time now overlaps. Remove it or choose another time.</p>
              ) : error && <p role="alert">{error}</p>}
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
                  <Fixed form={form} fill={fill} source={source} draft={draft} change={setDraft} next={conflict ? undefined : () => go(3)} />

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
                  {elsewhere && <output>This week was accepted in another tab. Choose Start a new plan to return to your draft.</output>}
                  <p>{first ? `Tomorrow, spend five minutes getting ready for “${first.title}”.` :
                    "Tomorrow, take a moment to check your calendar."}</p>
                  <div className="line">
                    <Button onClick={() => show(false)}>Done</Button>
                    <Button onClick={() => void run(() => undo(saved.id))}>Undo</Button>
                    <Button onClick={() => load(true)}>Start a new plan</Button>
                  </div>
                </>
              )}
              {(step === 4 || step === 5) && plan && (
                  <div className="stack">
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
                            <Button className="primary" onClick={() => void run(() => accept(source, plan))}>Accept</Button>
                            <Button onClick={() => edit(true)}>Edit</Button>
                            <Button onClick={reject}>Reject</Button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
              )}
              {(step === 1 || step === 2) && cursor > 0 && <Button onClick={back}>Back</Button>}
              {step > 0 && step < 4 && <Button onClick={() => go(0)}>Start again</Button>}
            </div>
          )}
          </WeekBody>
        </Sheet>
      )}
    </>
  );
}

function Fixed({ source, draft, change, next, form, fill }: {
  next?: () => void; source: Source; draft: Draft; change: (draft: Draft) => void;
  form: FormTime; fill: (form: FormTime) => void;
}) {
  const { adding, title, from, to } = form;
  const day = form.day || source.first;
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

      warn("");
      fill(emptyTime);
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
          <Field label="What’s missing?" value={title} maxLength={200} onChange={e => fill({ ...form, title: e.target.value })} />
          <Select label="Day" items={Object.fromEntries(dates.map(d => [d, w.day(d)]))} value={day} onChange={e => fill({ ...form, day: e.target.value })} />
          <Field type="time" label="Start" value={from} onChange={e => fill({ ...form, from: e.target.value })} />
          <Field type="time" label="Finish" value={to} onChange={e => fill({ ...form, to: e.target.value })} />
          {error && <p role="alert">{error}</p>}
          <Button onClick={include}>Add to preview</Button>
          <Button onClick={() => fill(emptyTime)}>Cancel</Button>
        </>
      ) : (
        <div className="line">
          <Button onClick={() => fill({ ...form, adding: true })}>Add a fixed time</Button>
          {next && <Button onClick={next}>See priorities</Button>}
        </div>
      )}
    </>
  );
}
