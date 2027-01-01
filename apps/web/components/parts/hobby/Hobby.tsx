"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { Help } from "@/components/coach-crisis/Help";
import { Card } from "@/components/ui/card";
import { reason, uuid } from "@/lib/insforge/flow/contract";
import {
  amounts, type Ask, type Entry, examples, generalPlan, habitName, MAX_ANSWER, MAX_SUBJECT, MAX_SYLLABUS, nextItem, noAsk,
  type Saved, toSaved, type WeekAnswer, weekOver,
} from "@/lib/parts/hobby/model";
import { addTask } from "@/lib/projects/store";
import { extractSource, MAX_UPLOAD_BYTES } from "@/lib/sources/extract";
import { HelpFirst } from "../../flow/HelpFirst";
import { Area, Button, Empty, Loading, useFlow } from "../../flow/ui";
import { askPath, type Draft, keepDraft, nextWeek, readDraft, readPaths, removePath, savePath } from "./client";
import { PathCard } from "./PathCard";
import { WeekQuestion } from "./Week";
import "./hobby.css";

const LIMIT = "Today’s AI limit is used up. Your words are still here. Try again tomorrow, or begin with a plain general path.";
const DOWN = "The coach did not answer. Your words are still here. Try again, or begin with a plain general path.";
const nobody = { goal: "00000000-0000-0000-0000-000000000000", habit: "00000000-0000-0000-0000-000000000000", task: "00000000-0000-0000-0000-000000000000" };

export default function Hobby() {
  const { uid, mock } = useFlow();
  if (mock) return <Empty>Starting something new is off in practice.</Empty>;
  return <div className="hobby"><Page key={uid} /></div>;
}

/** A whole list pasted into the first field is a syllabus, and its first line is the name. */
function sorted(ask: Ask): Ask {
  const text = ask.subject.trim();
  const lines = text.split("\n").filter((l) => l.trim());
  if (ask.syllabus.trim() || (text.length <= MAX_SUBJECT && lines.length < 4)) return { ...ask, subject: text };
  return { ...ask, subject: lines[0].trim().slice(0, 100), syllabus: text };
}

// Include long quotes for reading. A tick only changes completion, never the stored step text.
function withSources(path: Saved): Saved {
  const sources = path.hobby.sources;
  if (!sources) return path;
  return {
    ...path,
    stations: path.stations.map((station, i) => sources[i]
      ? { ...station, step: station.step + (process.env.NEXT_PUBLIC_TEMPO_PART_NEWLOOK === "1" && /[א-ת]/.test(path.hobby.subject) ? "\nמהרשימה שלך — " : "\nFrom your list: ") + sources[i] }
      : station),
  };
}

function Waiting({ hebrew }: { hebrew: boolean }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 20_000);
    return () => clearTimeout(timer);
  }, []);
  return (
    <output lang={hebrew ? "he" : "en"} dir="auto" aria-live="polite" aria-atomic="true">
      {slow
        ? hebrew ? "עדיין מכינים את התשובה שלך." : "Still working on your answer."
        : hebrew ? "מכינים את המסלול שלך. זה יכול לקחת דקה." : "Making your path. It can take a minute."}
    </output>
  );
}

function Page() {
  const { uid, day, client, run, go, create, update } = useFlow();
  const [draft, setDraft] = useState<Draft>(() => readDraft(uid) ?? { ask: noAsk, step: "subject" });
  const [paths, setPaths] = useState<Entry[]>();
  const [open, show] = useState<string | null>(null);
  const [fresh, start] = useState(() => !!readDraft(uid));
  const [busy, wait] = useState<"" | "path" | "save" | "week">("");
  const [error, fail] = useState("");
  const [offer, offerPlain] = useState(false);
  const [help, setHelp] = useState(false);
  const [note, tell] = useState("");
  const top = useRef<HTMLDivElement>(null);
  const turn = useRef(0);
  const { ask, step, plan } = draft;
  const hebrew = /[א-ת]/.test(ask.subject.trim() || ask.syllabus);
  const local = process.env.NEXT_PUBLIC_TEMPO_PART_NEWLOOK === "1" && hebrew;

  useEffect(() => {
    let live = true;
    readPaths(uid).then((items) => live && setPaths(items), () => {
      if (!live) return;
      setPaths([]);
      fail("Your saved paths could not be opened. Reload to try again.");
    });
    return () => { live = false; };
  }, [uid]);

  function change(next: Draft) {
    setDraft(next);
    keepDraft(uid, next);
  }
  const edit = (patch: Partial<Ask>) => { fail(""); offerPlain(false); change({ ...draft, ask: { ...ask, ...patch } }); };
  const up = () => requestAnimationFrame(() => { top.current?.scrollIntoView({ block: "start" }); top.current?.focus({ preventScroll: true }); });
  const to = (next: Draft) => { fail(""); offerPlain(false); change(next); up(); };

  async function make() {
    const mine = ++turn.current;
    fail("");
    offerPlain(false);
    wait("path");
    up();
    try {
      let interrupted = false;
      const out = await askPath(uid, ask, () => { interrupted = true; });
      if (mine !== turn.current) return;
      if ("help" in out) setHelp(true);
      else if ("say" in out) fail(out.say);
      else to({ ask, step: "path", plan: out.plan, general: out.general, interrupted });
    } catch (problem) {
      if (mine !== turn.current) return;
      const code = reason(problem);
      fail(code === "rate-limit" ? LIMIT : code === "validation" ? "One of the texts is too long. Make it shorter." :
        code === "session" ? "You are signed out. Sign in again in a new tab, then press the button again." :
        code === "approval" ? "Read how AI works in Tempo first, then press the button again." : DOWN);
      offerPlain(code !== "validation" && code !== "session");
    } finally {
      if (mine === turn.current) wait("");
    }
  }

  /** Takes back what was made. What the person already removed by hand is gone, and that is what Undo wants. */
  const back = (ids: Partial<Saved["hobby"]["made"]>) => Promise.all(
    ([["tasks", ids.task], ["habits", ids.habit], ["goals", ids.goal]] as const).map(async ([key, id]) => {
      if (id) await client.archive(uid, key, id, false).catch((problem) => { if (reason(problem) !== "missing") throw problem; });
    }));
  /** The screens beside this one read their rows again. */
  const refresh = () => run(async () => {});

  /** The one yes: a goal with its stages, a daily habit, today's step on Today, and the path. All of it or nothing. */
  async function yes() {
    if (!plan || busy) return;
    wait("save");
    fail("");
    const [id, habit, task] = [uuid(), uuid(), uuid()];
    const ids: Partial<Saved["hobby"]["made"]> = { habit, task };
    try {
      const writes = await Promise.allSettled([
        client.create(uid, "goals", {
          title: plan.goal, status: "active", progressPercent: 0,
          description: plan.stages.map((s, i) => `${i + 1}. ${s.title}\n${s.make}\n${local ? "מתי להמשיך —" : "Move on when:"} ${s.moveOn}`).join("\n\n"),
        }).then((goal) => { ids.goal = goal; }),
        client.create(uid, "habits", { id: habit, name: habitName(plan), cadence: "daily" }),
        // The app's own call, because a day for a new task is not part of the general one.
        addTask({ mock: false, uid, id: task, title: `${plan.today.text} (${plan.today.minutes} ${local ? "דקות" : "min"})`, doOn: day, create }),
      ]);
      const broken = writes.find((w) => w.status === "rejected");
      if (broken || !ids.goal) throw broken?.reason;
      const made = await savePath(uid, id, toSaved(ask, plan, !!draft.general, { goal: ids.goal, habit, task }, day));
      setPaths(made);
      show(id);
      start(false);
      setDraft({ ask: noAsk, step: "subject" });
      keepDraft(uid, null);
      tell(local ? "נוספו מטרה, הרגל יומי וצעד להיום." : "Made: a goal, a daily habit and one step on Today.");
    } catch {
      const clean = await back(ids).then(() => true, () => false);
      fail(clean ? "It could not be saved, so nothing was made. Your path is still here. Press Yes again."
        : "It could not be saved. Your path is still here. Look in Goals, Habits and Today for a part that stayed.");
    } finally {
      wait("");
      refresh();
      up();
    }
  }

  function failed(problem: unknown) {
    wait("");
    const code = reason(problem);
    if (code === "stale") void readPaths(uid).then(setPaths, () => {});
    fail(code === "stale" ? "This changed on your other device. Here is the newest. Press again." :
      code === "rate-limit" ? "Today’s AI limit is used up. Your week is as it was. Answer again tomorrow." :
      "It was not saved. Try again.");
  }
  function save(entry: Entry, content: Saved) {
    if (busy) return;
    wait("save");
    fail("");
    tell("");
    savePath(uid, entry.id, content, entry.revision).then((items) => {
      wait("");
      setPaths(items);
      const done = content.stations.filter((s) => s.done).length;
      if (done !== entry.content.stations.filter((s) => s.done).length)
        run(() => update("goals", content.hobby.made.goal, { progressPercent: Math.round((done / content.stations.length) * 100) })
          .catch((problem) => { if (reason(problem) !== "missing") throw problem; }));
    }, failed);
  }
  function answer(entry: Entry, word: WeekAnswer) {
    wait("week");
    fail("");
    nextWeek(uid, entry, word, day).then((items) => { wait(""); setPaths(items); tell("Next week is ready."); up(); }, failed);
  }
  async function undo(entry: Entry) {
    if (busy) return;
    wait("save");
    fail("");
    try {
      await back(entry.content.hobby.made);
      setPaths(await removePath(uid, entry));
      show(null);
      tell("All of it is taken back.");
      wait("");
    } catch (problem) {
      failed(problem);
    }
    refresh();
    up();
  }

  const head = (
    <>
      <div ref={top} tabIndex={-1} className="hobby-top" />
      {help && <Help close={() => setHelp(false)} />}
      {note && <output>{note}</output>}
      {error && <p role="alert">{error}</p>}
      {offer && !busy && (
        <Button className="h-auto min-h-11 whitespace-normal" onClick={() => to({ ask, step: "path", plan: generalPlan(ask), general: true, interrupted: true })}>Use a plain general path</Button>
      )}
    </>
  );
  if (busy === "path")
    return <>{head}<Waiting hebrew={hebrew} /><Button onClick={() => { turn.current++; wait(""); }}>{local ? "לעצור" : "Stop"}</Button></>;
  // Words that were typed before a reload stand there at once, without waiting for the saved paths.
  if (!paths && !fresh) return <>{head}<Loading /></>;
  const saved = paths ?? [];

  const entry = saved.find((p) => p.id === open) ?? (saved.length === 1 ? saved[0] : undefined);
  if (!fresh && saved.length > 0) {
    if (!entry)
      return (
        <>
          {head}
          <ul className="hobby-list">
            {saved.map((p) => <li key={p.id}><Button className="h-auto min-h-11 whitespace-normal" onClick={() => { show(p.id); up(); }}><bdi>{p.content.goal}</bdi></Button></li>)}
          </ul>
          <Button className="primary" onClick={() => { start(true); tell(""); up(); }}>Start something new</Button>
        </>
      );
    const { content } = entry;
    const he = process.env.NEXT_PUBLIC_TEMPO_PART_NEWLOOK === "1" && /[א-ת]/.test(content.hobby.subject);
    const isNew = content.hobby.began === day;
    const next = nextItem(content);
    const SavedView = he ? "section" : Fragment;
    return (
      <SavedView {...(he && { dir: "rtl", lang: "he" })}>
        {head}
        <PathCard
          value={withSources(content)}
          save={(value) => save(entry, {
            ...value,
            stations: content.stations.map((station, i) => ({ ...station, done: value.stations[i].done })),
          })}
          first={weekOver(content.hobby.week, day) ? <WeekQuestion he={he} busy={!!busy} answer={(word) => answer(entry, word)} /> : isNew ? (
            <>
              <h3>{he ? `היום, ${content.hobby.today.minutes} דקות` : `Today, ${content.hobby.today.minutes} min`}</h3>
              <p dir="auto">{content.hobby.today.text}</p>
              <Button className="primary" onClick={() => go("today")}>{he ? "לפתוח את היום" : "Open Today"}</Button>
            </>
          ) : next ? (
            <>
              <h3>{he ? `בהמשך, ${next.minutes} דקות` : `Next, ${next.minutes} min`}</h3>
              <p dir="auto">{next.text}</p>
              <p className="quiet">{he ? "אפשר להמשיך מכאן בכל זמן." : "Pick up here, whenever you are back."}</p>
            </>
          ) : <p>{he ? "סיימתם את המשימות לשבוע הזה. התרגול היומי ממשיך." : "This week’s small things are done. Your daily practice goes on."}</p>}
        />
        <div className="line">
          <Undo key={entry.id} he={he} fresh={isNew} busy={!!busy} undo={() => undo(entry)} />
          {saved.length > 1 && <Button onClick={() => { show(""); up(); }}>{he ? "כל המסלולים שלי" : "All my paths"}</Button>}
          <Button onClick={() => { start(true); tell(""); up(); }}>{he ? "להתחיל מסלול נוסף" : "Start another"}</Button>
        </div>
      </SavedView>
    );
  }

  if (step === "path" && plan) {
    const PlanView = local ? "section" : Fragment;
    return (
      <PlanView {...(local && { dir: "rtl", lang: "he" })}>
        {head}
        {draft.general && !offer && (
          <div className="line">
            <output dir="auto" lang={hebrew ? "he" : "en"}>
              {draft.interrupted && process.env.NEXT_PUBLIC_TEMPO_PART_NEWLOOK === "1"
                ? hebrew ? "התשובה לא הגיעה. הנה מסלול פשוט." : "The answer didn’t arrive. Here’s a plain path."
                : hebrew ? "התשובה לא התאימה. הנה מסלול פשוט." : "The answer didn’t fit. Here’s a plain path."}
            </output>
            <Button disabled={!!busy} disabledReason="" onClick={make}>{hebrew ? "לנסות שוב" : "Try again"}</Button>
          </div>
        )}
        <PathCard
          value={withSources(toSaved(ask, plan, !!draft.general, nobody, day))}
          syllabus={ask.syllabus}
          first={<><h3>{local ? `היום, ${plan.today.minutes} דקות` : `Today, ${plan.today.minutes} min`}</h3><p dir="auto">{plan.today.text}</p></>}
        />
        <p>{local ? "האישור יוסיף מטרה עם השלבים האלה, הרגל יומי וצעד להיום. אפשר לבטל." : "Yes makes one goal with these stages, one daily habit, and today’s step on Today. You can undo it."}</p>
        <div className="line">
          <Button className="primary" disabled={!!busy} disabledReason="" onClick={yes}>{local ? busy ? "בשמירה…" : "כן, להתחיל" : busy ? "Saving…" : "Yes, start"}</Button>
          {!draft.general && <Button disabled={!!busy} disabledReason="" onClick={make}>{local ? "לשאול שוב" : "Ask again"}</Button>}
          <Button disabled={!!busy} disabledReason="" onClick={() => to({ ...draft, step: "questions" })}>{local ? "לשנות את התשובות שלי" : "Change my answers"}</Button>
        </div>
      </PlanView>
    );
  }

  const long = [ask.can, ask.have].some((t) => t.length > MAX_ANSWER);
  if (step === "questions")
    return (
      <>
        {head}
        <HelpFirst key="questions" goal={ask.can} doneWhen={[ask.have, ask.subject, ask.syllabus].join("\n")}>
          <form onSubmit={(e) => { e.preventDefault(); if (long) fail("Keep each answer under 500 letters."); else void make(); }}>
            <h2 dir="auto">{ask.subject}</h2>
            <p>Three short questions. Skip what you like.</p>
            <Area label="What would “I can do this” look like?" rows={2} value={ask.can} onChange={(e) => edit({ can: e.target.value })} placeholder={hebrew ? "אני יכול להסביר את הצעד הראשון לחבר" : "I can explain the first step to a friend"} />
            <fieldset>
              <legend>How many minutes on a normal day?</legend>
              <div className="line">
                {amounts.map((n) => (
                  <Button key={n} aria-pressed={ask.minutes === n} className={ask.minutes === n ? "primary self-auto" : ""} onClick={() => edit({ minutes: ask.minutes === n ? null : n })}>{n} min</Button>
                ))}
              </div>
            </fieldset>
            <Area label="What do you already have, and what may it cost?" rows={2} value={ask.have} onChange={(e) => edit({ have: e.target.value })} placeholder="An oven and flour. Nothing expensive" />
            <div className="line">
              <Button type="submit" className="primary">Make my path</Button>
              <Button onClick={() => to({ ...draft, step: "subject" })}>Back</Button>
            </div>
          </form>
        </HelpFirst>
      </>
    );
  return (
    <>
      {head}
      <HelpFirst key="subject" goal={ask.subject} doneWhen={ask.syllabus} limits={[MAX_SYLLABUS, MAX_SYLLABUS]}>
        <form onSubmit={(e) => {
          e.preventDefault();
          const next = sorted(ask);
          if (!next.subject && !next.syllabus.trim()) return fail("Write or paste something first. One word is enough.");
          to({ ...draft, ask: next, step: "questions" });
        }}>
          <Area label="What do you want to get into?" rows={2} value={ask.subject} onChange={(e) => edit({ subject: e.target.value })} placeholder="One word is enough" />
          <div className="line">
            {examples.map((name) => <Button key={name} onClick={() => edit({ subject: name })}>{name}</Button>)}
          </div>
          <details open={!!ask.syllabus || undefined}>
            <summary>I have a syllabus, a book’s contents or a grading list</summary>
            <Card className="gap-3 px-4 py-4">
              <Area label="Paste it here" rows={6} value={ask.syllabus} onChange={(e) => edit({ syllabus: e.target.value })} />
              <label className="hobby-file">
                Or open a text file (.txt or .md)
                <input type="file" accept=".txt,.md,text/plain,text/markdown" onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  const out = extractSource(file.name, file.size, file.size > MAX_UPLOAD_BYTES ? new Uint8Array() : new Uint8Array(await file.arrayBuffer()));
                  if (!out.ok) return fail(out.message);
                  if (!out.text) return fail("Tempo can’t read pictures here. Paste the text.");
                  edit({ syllabus: out.text });
                }} />
              </label>
            </Card>
          </details>
          <div className="line">
            <Button type="submit" className="primary">Next</Button>
            {saved.length > 0 && <Button onClick={() => { start(false); up(); }}>My paths</Button>}
          </div>
        </form>
      </HelpFirst>
    </>
  );
}

function Undo({ he, fresh, busy, undo }: { he: boolean; fresh: boolean; busy: boolean; undo: () => void }) {
  const [sure, ask] = useState(false);
  if (fresh) return <Button disabled={busy} disabledReason="" onClick={undo}>{he ? "לבטל את הכל" : "Undo, take it all back"}</Button>;
  return sure ? (
    <>
      <Button disabled={busy} disabledReason="" className="h-auto min-h-11 whitespace-normal" onClick={undo}>{he ? "כן, להסיר את המסלול, המטרה וההרגל" : "Yes, remove the path, its goal and its habit"}</Button>
      <Button onClick={() => ask(false)}>{he ? "להשאיר" : "Keep it"}</Button>
    </>
  ) : <Button onClick={() => ask(true)}>{he ? "להסיר את המסלול" : "Remove this path"}</Button>;
}
