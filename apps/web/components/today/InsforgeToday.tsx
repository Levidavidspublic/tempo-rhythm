"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { InsforgePlanTimeline } from "@/components/day-timeline/InsforgePlanTimeline";
import { useLocale } from "@/components/providers/LocaleProvider";
import { toDateInputValue } from "@/lib/calendar/date-math";
import getInsforgeClient from "@/lib/insforge/client";
import { useInsforgeSession } from "@/lib/insforge/session";
import { useLocalDayBounds } from "@/lib/useLocalDayBounds";

type Energy = "low" | "medium" | "high";
type Plan = { id: string; intention: string | null; energy: Energy | null; updated_at: number };
type Task = {
  id: string;
  title: string;
  status: string;
  updated_at: number;
  repeat_cfg_id: string | null;
};
type Snapshot = { plan: Plan | null; tasks: Task[] };

function database() {
  const client = getInsforgeClient();
  if (!client) throw new Error("InsForge unavailable");
  return client.database;
}

async function day(uid: string, date: string, start: number, end: number): Promise<Snapshot> {
  const db = database();
  const [plan, tasks] = await Promise.all([
    db
      .from("day_plans")
      .select("id,intention,energy,updated_at")
      .eq("user_id", uid)
      .eq("local_date", date)
      .is("deleted_at", null)
      .maybeSingle(),
    db
      .from("tasks")
      .select("id,title,status,updated_at,repeat_cfg_id")
      .eq("user_id", uid)
      .is("deleted_at", null)
      .gte("due_at", start)
      .lt("due_at", end)
      .neq("status", "cancelled")
      .order("due_at")
      .order("id"),
  ]);
  if (plan.error || tasks.error || !Array.isArray(tasks.data))
    throw new Error("Could not load day");
  return { plan: plan.data as Plan | null, tasks: tasks.data as Task[] };
}

export function InsforgeToday() {
  const session = useInsforgeSession();
  const { lang } = useLocale();
  const { startMs, endMs } = useLocalDayBounds();
  const [retry, setRetry] = useState(0);
  if (session.status !== "signedIn")
    return <output>{lang === "he" ? "בטעינה…" : "Loading your day…"}</output>;
  const date = toDateInputValue(new Date(startMs));
  return (
    <OwnerDay
      uid={session.uid}
      date={date}
      start={startMs}
      end={endMs}
      retry={() => setRetry((value) => value + 1)}
      key={JSON.stringify([session.uid, date, retry])}
    />
  );
}

function OwnerDay({
  uid,
  date,
  start,
  end,
  retry,
}: {
  uid: string;
  date: string;
  start: number;
  end: number;
  retry: () => void;
}) {
  const { lang } = useLocale();
  const he = lang === "he";
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const [intention, setIntention] = useState("");
  const [energy, setEnergy] = useState<Energy | null>(null);
  const [title, setTitle] = useState("");
  const draftTask = useRef<{ id: string; title: string } | null>(null);
  useEffect(() => {
    let active = true;
    day(uid, date, start, end)
      .then((result) => {
        if (!active) return;
        setSnapshot(result);
        setIntention(result.plan?.intention ?? "");
        setEnergy(result.plan?.energy ?? null);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [uid, date, start, end]);
  if (failed)
    return (
      <main role="alert">
        {he ? "הטעינה נכשלה." : "Couldn’t load your day."}{" "}
        <button type="button" onClick={retry}>
          {he ? "ניסיון נוסף" : "Try again"}
        </button>
      </main>
    );
  if (!snapshot)
    return <output aria-busy="true">{he ? "היום שלך בטעינה…" : "Loading your day…"}</output>;
  const current = snapshot;
  async function run(action: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError(false);
    setReviewed(false);
    try {
      await action();
    } catch {
      setError(true);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  async function savePlan() {
    const plan = current.plan;
    const now = Math.max(Date.now(), (plan?.updated_at ?? 0) + 1);
    const changes = { intention: intention.trim() || null, energy, updated_at: now };
    const table = database().from("day_plans");
    const write = plan
      ? table
          .update(changes)
          .eq("id", plan.id)
          .eq("user_id", uid)
          .eq("updated_at", plan.updated_at)
          .is("deleted_at", null)
      : table.insert({
          ...changes,
          user_id: uid,
          local_date: date,
          status: "draft",
          created_at: now,
        });
    const result = await write.select("id,intention,energy,updated_at").single();
    if (result.error || !result.data) throw new Error("Could not save day");
    setSnapshot({ ...current, plan: result.data as Plan });
    setIntention(result.data.intention ?? "");
  }
  async function addTask() {
    const trimmed = title.trim();
    if (!trimmed) return;
    const draft =
      draftTask.current?.title === trimmed
        ? draftTask.current
        : { id: crypto.randomUUID(), title: trimmed };
    draftTask.current = draft;
    const now = Date.now();
    const result = await database()
      .from("tasks")
      .insert({
        id: draft.id,
        user_id: uid,
        title: draft.title,
        status: "todo",
        priority: "medium",
        due_at: end - 1,
        created_at: now,
        updated_at: now,
      });
    const loaded = await day(uid, date, start, end);
    if (!loaded.tasks.some((task) => task.id === draft.id))
      throw new Error(result.error ? "Task write failed" : "Task not available");
    setSnapshot({ ...current, tasks: loaded.tasks });
    draftTask.current = null;
    setTitle("");
  }
  async function toggle(task: Task) {
    const now = Math.max(Date.now(), task.updated_at + 1),
      status = task.status === "done" ? "todo" : "done";
    const result = await database()
      .from("tasks")
      .update({ status, updated_at: now, completed_at: status === "done" ? now : null })
      .eq("id", task.id)
      .eq("user_id", uid)
      .eq("updated_at", task.updated_at)
      .is("deleted_at", null)
      .is("repeat_cfg_id", null)
      .select("id,title,status,updated_at,repeat_cfg_id")
      .single();
    if (result.error || !result.data) throw new Error("Task changed");
    setSnapshot({
      ...current,
      tasks: current.tasks.map((row) => (row.id === task.id ? (result.data as Task) : row)),
    });
  }
  const next = current.tasks.find((task) => task.status !== "done");
  return (
    <main className="tp-page tp-page--wide" dir={he ? "rtl" : "ltr"}>
      <header className="tp-pagehead">
        <div>
          <p>{he ? "היום" : "Today"}</p>
          <h1 className="tp-pagehead__title">
            {new Intl.DateTimeFormat(he ? "he" : "en", {
              weekday: "long",
              day: "numeric",
              month: "long",
            }).format(start)}
          </h1>
        </div>
      </header>
      {next && (
        <section className="tp-card">
          <h2>{he ? "המשימה הבאה" : "Next task"}</h2>
          <p>
            <bdi>{next.title}</bdi>
          </p>
        </section>
      )}
      <form
        className="tp-card"
        onSubmit={(event) => {
          event.preventDefault();
          void run(savePlan);
        }}
      >
        <fieldset disabled={pending} className="tp-field">
          <label className="tp-label" htmlFor="day-intention">
            {he ? "כוונה" : "Intention"}
          </label>
          <textarea
            id="day-intention"
            dir="auto"
            className="tp-input"
            value={intention}
            onChange={(event) => setIntention(event.target.value)}
          />
          <fieldset>
            <legend>{he ? "איך האנרגיה שלך עכשיו?" : "How is your energy right now?"}</legend>
            {(["low", "medium", "high"] as const).map((value, index) => (
              <label key={value} className="tp-choice">
                <input
                  name="energy"
                  type="radio"
                  checked={energy === value}
                  onChange={() => setEnergy(value)}
                />
                {(he ? ["שקטה", "יציבה", "גבוהה"] : ["Quiet", "Steady", "Push"])[index]}
              </label>
            ))}
          </fieldset>
          <button
            className="tp-btn tp-btn--primary"
            type="submit"
            disabled={
              intention.trim() === (current.plan?.intention ?? "") &&
              energy === (current.plan?.energy ?? null)
            }
          >
            {he ? "שמירה" : "Save day"}
          </button>
        </fieldset>
      </form>
      <section className="tp-card">
        <h2>{he ? "משימות" : "Tasks"}</h2>
        {current.tasks.length ? (
          <ul>
            {current.tasks.map((task) => (
              <li key={task.id}>
                <label>
                  <input
                    type="checkbox"
                    checked={task.status === "done"}
                    disabled={pending || task.repeat_cfg_id !== null}
                    onChange={() => void run(() => toggle(task))}
                  />
                  <bdi>{task.title}</bdi>
                </label>
                {task.repeat_cfg_id && <small>{he ? "משימה חוזרת" : "Recurring task"}</small>}
              </li>
            ))}
          </ul>
        ) : (
          <p>{he ? "אין משימות להיום." : "No tasks due today."}</p>
        )}
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void run(addTask);
          }}
        >
          <label htmlFor="today-new-task">{he ? "משימה חדשה" : "New task"}</label>
          <input
            className="tp-input"
            id="today-new-task"
            dir="auto"
            value={title}
            disabled={pending}
            onChange={(event) => setTitle(event.target.value)}
          />
          <button className="tp-btn" type="submit" disabled={pending || !title.trim()}>
            {he ? "הוספת משימה" : "Add task"}
          </button>
        </form>
      </section>
      {error && (
        <div role="alert">
          {he
            ? "השמירה נכשלה. הטיוטה עדיין כאן."
            : "Could not save this version. Your draft is still here."}
          <button
            className="tp-btn"
            type="button"
            disabled={pending}
            onClick={() =>
              void run(async () => {
                const latest = await day(uid, date, start, end);
                setSnapshot(latest);
                setReviewed(true);
              })
            }
          >
            {he ? "טעינת הגרסה שנשמרה והשוואה" : "Load saved version to compare"}
          </button>
        </div>
      )}
      {reviewed && (
        <section className="tp-card" aria-live="polite">
          <h2>{he ? "הגרסה השמורה" : "Saved version"}</h2>
          <p>{current.plan?.intention ?? (he ? "ללא כוונה" : "No intention set")}</p>
          <p>
            {current.plan?.energy
              ? {
                  low: he ? "שקטה" : "Quiet",
                  medium: he ? "יציבה" : "Steady",
                  high: he ? "גבוהה" : "Push",
                }[current.plan.energy]
              : he
                ? "ללא בחירת אנרגיה"
                : "No energy selected"}
          </p>
          <button
            className="tp-btn"
            type="button"
            onClick={() => {
              setIntention(current.plan?.intention ?? "");
              setEnergy(current.plan?.energy ?? null);
              setReviewed(false);
            }}
          >
            {he ? "שימוש בגרסה השמורה" : "Use saved version"}
          </button>
        </section>
      )}
      <section className="tp-card">
        <InsforgePlanTimeline localDate={date} />
      </section>
      <Link className="tp-btn" href="/notes">
        {he ? "הדפים שלי" : "My pages"}
      </Link>
    </main>
  );
}
