"use client";

import { Spoken } from "@/components/ear/Ear";
import { dictation } from "@/lib/ear/on";
import { useContext, useEffect, useRef, useState } from "react";
import { failure, Safety, useSafety } from "./Safety";
import { Drafts, Pages, type SessionDrafts } from "../../flow/Pages";
import { Area, Button, Field, useFlow } from "../../flow/ui";
import { heldDrafts } from "@/lib/self/morning";
import { useVoice } from "@/lib/guide/voice";
import { reason } from "@/lib/insforge/flow/contract";
import { calendar, shift, validDay, week } from "@/lib/insforge/flow/dates";
import { callFlow } from "@/lib/insforge/flow/operations";
import { blank, question, reflect, type Entry, type Words } from "@/lib/parts/journal/model";
import { Patterns } from "./Patterns";
import "./journal.css";

// Use the same verified account, tab expiry and leave guard as page drafts.
// Never restore Coach permission from browser storage.
const pending = new WeakMap<SessionDrafts, Map<string, Entry>>();
const prefix = "tempo:journal:";
function entryDrafts(owner: SessionDrafts | null) {
  const current = owner && pending.get(owner);
  if (current) return current;
  const cache = new Map<string, Entry>();
  for (const [scope, draft] of owner?.pages ?? []) {
    if (!scope.startsWith(prefix)) continue;
    const key = scope.slice(prefix.length);
    const kind = key.startsWith("week") ? "week" : "day";
    const day = key.slice(kind.length);
    const revision = Number(draft.inline);
    if (key !== kind + day || !validDay(day) || !Number.isSafeInteger(revision)) continue;
    const { mood = "", helped = "", next = "", skipped, ...sources } = draft.fields ?? {};
    cache.set(key, { kind, day, revision, words: {
      body: draft.body, mood, helped, next, skipped: skipped === "true", coach: false, sources: Object.values(sources),
    } });
  }
  return cache;
}

export default function Journal() {
  const { day, mock, uid } = useFlow();
  const [mode, show] = useState("day");
  const [date, choose] = useState(day);
  const owner = useContext(Drafts);
  const [cache] = useState(() => entryDrafts(owner));
  useEffect(() => { if (owner) pending.set(owner, cache); }, [owner, cache]);
  if (mock) return <Pages />;
  return <section className="journal-kit">
    <nav aria-label="Journal">
      {Object.entries({ day: "Write", week: "Look back with me", templates: "Page templates", old: "Earlier notes" })
        .map(([key, label]) => <Button className="link" key={key} aria-pressed={mode === key}
          onClick={() => show(key)}>{label}</Button>)}
    </nav>
    {cache.size > 0 && <aside aria-label="Unsaved journal drafts">
      {[...cache.values()].filter(e => e.kind !== mode || e.day !== (mode === "week" ? week(date) : date))
        .map(e => <Button className="link" key={e.kind + e.day} onClick={() => {
          choose(e.day);
          show(e.kind);
        }}>Unsaved {e.kind} · {e.day}</Button>)}
    </aside>}
    {mode === "old" ? <><p>These are ordinary pages. Choose Write for a private entry.</p><Pages /></>
      : mode === "templates" ? <Patterns />
      : <>
        <div className="j-line">
          <Field label="Choose a day" type="date" max={day} value={date} onChange={e => {
            const next = e.target.value;
            if (validDay(next) && next <= day) choose(next);
          }} />
          {date !== day && <Button onClick={() => choose(day)}>Today</Button>}
        </div>
        <Reader key={uid + mode + date} date={date} weekly={mode === "week"} cache={cache} />
      </>}
  </section>;
}

type ReadProps = { date: string; weekly: boolean; cache: Map<string, Entry> };
function Reader({ date, weekly, cache }: ReadProps) {
  const { client, uid, cal: { timeZone }, day } = useFlow();
  const [error, report] = useState("");
  const [attempt, retry] = useState(0);
  const [record, load] = useState<Entry>();
  const start = week(date);
  const key = weekly ? "week" + start : "day" + date;
  const until = shift(start, 6) < day ? shift(start, 6) : day;
  useEffect(() => {
    if (attempt > 0) report("");
    let live = true;
    async function read(): Promise<Entry> {
      const { entries } = await callFlow<{ entries: Entry[] }>("pages", "journal.read", { account: uid, day: start });
      const saved = entries.find(e => e.kind + e.day === key);
      if (saved) return saved;
      if (!weekly) return { day: date, kind: "day", revision: 0, words: blank() };
      const tasks = await client.list(uid, "tasks");
      const cal = calendar(timeZone);
      const activity = tasks.flatMap(t => t.status === "done" && t.completedAt != null
        ? [{ title: t.title, completed: cal.date(t.completedAt) }] : []);
      return { day: start, kind: "week", revision: 0, words: reflect(until, entries, activity) };
    }
    read().then(e => { if (live) load(e); }, e => { if (live) report(failure(e)); });
    return () => { live = false; };
  }, [uid, start, key, date, weekly, until, attempt, client, timeZone]);
  if (error) return <div role="alert">{error} <Button onClick={() => { report(""); retry(attempt + 1); }}>Retry</Button></div>;
  if (!record) return <output>Opening your journal…</output>;
  return <Writer initial={record} cache={cache} />;
}

function Writer({ initial, cache }: { initial: Entry; cache: Map<string, Entry> }) {
  const { uid } = useFlow();
  const { day, kind } = initial;
  const weekly = kind === "week";
  const key = kind + day;
  const [saved, remember] = useState(initial);
  const [entry, set] = useState(() => cache.get(key) ?? initial);
  const [undo, back] = useState<Words>();
  const [busy, wait] = useState(false);
  const [error, report] = useState("");
  const [status, say] = useState("");
  const [conflict, compare] = useState<Entry>();
  const [reply, answer] = useState("");
  const { words: w } = entry;
  const { help, writing, flagged, open } = useSafety({
    body: w.body, mood: w.mood, helped: w.helped, next: w.next, ...Object.fromEntries(w.sources.map((s, i) => ["source" + i, s])),
  });
  const dirty = entry !== saved;
  const latest = useRef(entry);
  const owner = useContext(Drafts);
  function keep(next?: Entry) {
    if (next) cache.set(key, next);
    else cache.delete(key);
    if (!owner || heldDrafts() !== owner) return;
    if (next) {
      const { body, mood, helped, next: plan, skipped, sources } = next.words;
      owner.pages.set(prefix + key, {
        title: day, body, inline: String(next.revision), base: { title: "", body: "" },
        fields: { mood, helped, next: plan, skipped: String(skipped), ...Object.fromEntries(sources.entries()) },
      });
    } else owner.pages.delete(prefix + key);
    owner.flush();
  }
  function edit(patch: Partial<Words>) {
    for (const field of ["body", "mood", "helped", "next"] as const) {
      if (patch[field] !== undefined) { writing(field); break; }
    }
    const current = latest.current;
    const words = { ...current.words, ...patch };
    if (patch.body !== undefined || patch.mood !== undefined || patch.helped !== undefined) words.coach = false;
    const next = { ...current, words };
    latest.current = next;
    keep(next);
    set(next);
    answer("");
    say("");
    report("");
  }
  const voice = useVoice(text => edit({ body: [latest.current.words.body, text].filter(Boolean).join(" ") }));
  useEffect(() => voice.stop, [voice.stop]);
  async function save() {
    if (conflict || busy) return;
    voice.stop();
    wait(true);
    report("");
    try {
      const result = await callFlow<Entry>("pages", "journal.write", { account: uid, ...entry });
      if (cache.get(key) === entry) keep();
      back(saved.words);
      remember(result);
      latest.current = result;
      set(result);
      say(weekly ? "Week saved." : "Entry saved.");
    } catch (e) {
      report(failure(e));
      if (reason(e) === "conflict") {
        const fresh = await callFlow<{ entries: Entry[] }>("pages", "journal.read", { account: uid, day }).catch(() => null);
        compare(fresh?.entries.find(row => row.day === day && row.kind === kind));
      }
    }
    finally { wait(false); }
  }
  async function coach() {
    wait(true);
    report("");
    try {
      const result = await callFlow<{ reply: string }>("pages", "journal.coach", { account: uid, day, revision: saved.revision });
      answer(result.reply);
    } catch (e) { report(failure(e)); }
    finally { wait(false); }
  }
  return <fieldset disabled={busy} aria-busy={busy}>
    {weekly ? <>
      <h2>Week of {day}</h2>
      {!w.sources.length ? <p>No saved activity to draw from. Start with anything you remember.</p>
        : <details><summary>Where this came from</summary>
          <ul>{w.sources.map((s, i) => <li key={i} dir="auto">{s}</li>)}</ul></details>}
    </> : <>
      <h2>{w.skipped ? "A page for you" : question(day)}</h2>
      <Button className="link" onClick={() => edit({ skipped: !w.skipped })}>
        {w.skipped ? "Show question" : "Skip question"}</Button>
    </>}
    {help()}
    <Spoken><Area label={weekly ? "What I did" : "My words"} rows={5} value={w.body} onChange={e => edit({ body: e.target.value })} /></Spoken>
    {!weekly && <>
      {!dictation && <details>
        <summary>Use my voice</summary>
        <p>Your browser may send audio to its speech service. You can also use your keyboard microphone.</p>
        {voice.canTalk && <Button onClick={voice.talk}>{voice.listening ? "Stop listening" : "Start dictation"}</Button>}
        {voice.error && <p role="alert">Voice is unavailable. Check your voice settings or type here.</p>}
      </details>}
      {help("mood")}
      <Field label="Mood in words (optional)" value={w.mood} onChange={e => edit({ mood: e.target.value })} />
    </>}
    {help("helped")}
    <Field label="What helped" value={w.helped} onChange={e => edit({ helped: e.target.value })} />
    {help("next")}
    {weekly && <Area label="One thing to try" rows={2} value={w.next} onChange={e => edit({ next: e.target.value })} />}
    <Safety open={open} onSave={save}>
      {!weekly && <>
        <p>{saved.words.coach ? "Coach has access to the saved words until you turn it off and save." : "Private. Coach can’t read this entry."}</p>
        {flagged && <p>These words stay private. Coach can’t read them.</p>}
        {!flagged && !!w.body.trim() && <label className="j-line">
          <input type="checkbox" checked={w.coach} onChange={e => edit({ coach: e.target.checked })} />
          Let Coach read just these words after I save
        </label>}
        {!flagged && w.coach && !dirty && <Button onClick={coach}>Reflect with Coach (example)</Button>}
        {reply && <output dir="auto">{reply}</output>}
      </>}
      <div className="j-line">
        <Button className="primary" disabled={!!conflict} disabledReason="Choose a copy below." type="submit">{weekly ? "Save week" : "Save entry"}</Button>
        {!conflict && (dirty ? <Button onClick={() => {
          keep();
          latest.current = saved;
          set(saved);
          report("");
          say("Changes undone.");
          back(w);
        }}>Undo changes</Button> : undo && <Button onClick={() => {
          edit({ ...undo, coach: false });
          say("Previous words restored. Save to keep them.");
        }}>Restore previous words</Button>)}
      </div>
      <output>{busy ? "Working…" : status || (dirty ? "Unsaved changes" : "")}</output>
      {error && <p role="alert">{error}</p>}
      {conflict && <>
        <h3>Saved in another tab</h3>
        <p dir="auto" className="j-preview">{[conflict.words.body, conflict.words.mood, conflict.words.helped, conflict.words.next].filter(Boolean).join("\n")}</p>
        <Button onClick={() => {
          remember(conflict);
          latest.current = { ...entry, revision: conflict.revision };
          edit({ coach: false });
          compare(undefined);
          say("Check both copies. Saving replaces the other copy. Undo changes to use it instead.");
        }}>Keep editing my copy</Button>
        <Button onClick={() => {
          keep();
          back(w);
          latest.current = conflict;
          set(conflict);
          remember(conflict);
          compare(undefined);
          report("");
        }}>Use saved copy</Button>
      </>}
    </Safety>
  </fieldset>;
}
