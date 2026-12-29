"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Help, useHelpGate, type Warning } from "../../coach-crisis/Help";
import { listen } from "../../../lib/parts/lecture/listen";
import { clock, recent, type Line } from "../../../lib/parts/lecture/notes";
import { openBook, type Book } from "../../../lib/parts/lecture/store";
import "./lecture.css";

type Review = Awaited<ReturnType<Book["read"]>>;
type History = Awaited<ReturnType<Book["list"]>>;

export default function Lecture({ owner }: { owner: string }) {
  const [book, ready] = useState<Book>();
  const [history, list] = useState<History>([]);
  const [review, show] = useState<Review>();
  const [message, say] = useState("");
  const [live, setLive] = useState(false);
  const [busy, wait] = useState(false);
  const [preview, draft] = useState("");
  const [lines, display] = useState<Line[]>([]);
  const [catchup, recap] = useState<Line[]>();
  const [marker, mark] = useState<number>();
  const [warning, warn] = useState<Warning>();
  const [audio, play] = useState("");
  const gate = useHelpGate();
  const controller = useRef<AbortController | null>(null);
  const current = useRef(0);
  const drained = useRef<Promise<void>>(Promise.resolve());
  const started = useRef(0);
  const elapsed = () => Math.floor((Date.now() - started.current) / 1000);
  const failure = useCallback(() => say("Could not save on this device. Check browser storage and free space."), []);

  useEffect(() => {
    let closed = false;
    let connection: Book | undefined;
    function leave() { controller.current?.abort(); setLive(false); }
    window.addEventListener("pagehide", leave);
    void openBook(owner).then(async db => {
      if (closed) return db.close();
      connection = db;
      list(await db.list());
      ready(db);
    }).catch(failure);
    return () => {
      closed = true;
      controller.current?.abort();
      connection?.close();
      window.removeEventListener("pagehide", leave);
    };
  }, [owner, failure]);
  useEffect(() => () => { if (audio) URL.revokeObjectURL(audio); }, [audio]);

  async function read(id: number, page = 0) {
    if (!book) return;
    try {
      const result = await book.read(id, page);
      if (result.sensitive) warn({ key: "saved" });
      show(result);
    } catch { failure(); }
  }

  async function start(data: FormData) {
    if (!book || !data.has("agree") || busy || live) return;
    const run = new AbortController();
    controller.current = run;
    wait(true);
    say("");
    display([]);
    draft("");
    recap(undefined);
    mark(undefined);
    const earlier: string[] = [];
    function stop(reason: string) {
      run.abort();
      setLive(false);
      say(reason);
    }
    try {
      const id = await book.start();
      current.current = id;
      list(await book.list());
      started.current = Date.now();
      const listener = await listen(String(data.get("language")), data.has("sound"), event => {
        if (controller.current !== run || !event || event.kind === "speechStarted") return;
        const { text } = event;
        const alert = gate.read(text, earlier, earlier.at(-1));
        if (alert) {
          warn(alert);
          stop("");
        }
        if (event.kind === "interim") return draft(text);
        draft("");
        earlier.push(text);
        if (earlier.length > 3) earlier.shift();
        const line = { at: elapsed(), text, sensitive: !!alert };
        display(prev => [...prev.slice(-2), line]);
        void book.append(id, line).catch(() => stop("Could not save the last words. Keep this page open and copy them."));
      }, blob => book.audio(id, blob), stop, run.signal);
      drained.current = listener.done;
      setLive(!run.signal.aborted);
    } catch {
      if (!run.signal.aborted) say("Check microphone access and storage. Use a browser with on-device speech and the language installed.");
    } finally { wait(false); }
  }

  async function finish() {
    controller.current?.abort();
    wait(true);
    await drained.current;
    await read(current.current);
    setLive(false);
    wait(false);
  }
  async function flag() {
    if (!book) return;
    try { mark(await book.append(current.current, { at: elapsed(), text: "", mark: true })); }
    catch { failure(); }
  }
  const task = (row: Review["lines"][number]) => {
    if (!book || !review) return;
    void book.approve(review.lesson, row).then(() => read(review.lesson, review.page)).catch(failure);
  };
  return <section className="lecture" aria-label="Listen to a lesson">
    {warning ? <Help hint={warning.hint} close={() => {
      gate.close(warning); warn(undefined); display([]); draft("");
    }} /> : <>
      <h2>{live ? "Listening" : review ? "Lesson notes" : "Listen to a lesson"}</h2>
      {message && <p role="alert">{message}</p>}
      {live ? <>
        <div aria-live="polite" aria-relevant="additions">{lines.slice(-1).map(l =>
          <p key={l.at + l.text} dir="auto"><bdi>{clock(l.at)}</bdi> · {l.text}</p>)}</div>
        <p dir="auto">{preview || (!lines.length && "Words will appear here.")}</p>
        <button type="button" className="ink" onClick={flag}>That was important</button>
        {marker && <p><output>Marked.</output> <button type="button" onClick={() =>
          void book?.undo(marker).then(() => mark(undefined)).catch(failure)}>Undo mark</button></p>}
        <button type="button" onClick={() => recap(recent(lines, elapsed()))}>I was away for a moment</button>
        {catchup && <div aria-live="polite"><h3>Last two minutes</h3>
          {catchup.length ? catchup.map(l => <p dir="auto" key={l.at + l.text}>{l.text}</p>) : "No words yet."}</div>}
        <button type="button" disabled={busy} onClick={finish}>{busy ? "Saving…" : "Stop and see notes"}</button>
      </> : review ? <>
        <button type="button" onClick={() => { show(undefined); play(""); say(""); }}>Back to lessons</button>
        <h3>In brief</h3>
        {review.notes.summary.map(l => <p key={l.id} dir="auto">{l.text}</p>)}
        {!review.notes.summary.length && <p>No words saved yet.</p>}
        {!!review.notes.tasks.length && <><h3>To-dos for this lesson</h3>
          {review.notes.tasks.map(l => <div key={l.id}><p dir="auto">{l.text}</p>
            <button type="button" onClick={() => task(l)}>{l.yes ? "Added · Undo" : "Yes, add this"}</button></div>)}</>}
        {!!review.notes.words.length && <><h3>Words to learn</h3>
          <p dir="auto">{review.notes.words.join(" · ")}</p>
          <h3>Try to remember</h3>
          {review.notes.words.slice(0, 3).map(word => <p key={word}>How would you explain “<bdi>{word}</bdi>”?</p>)}</>}
        <details><summary>Text with times</summary>
          {review.lines.map(l => <p key={l.id} dir="auto"><bdi>{clock(l.at)}</bdi> · {l.mark ? "★ Important" : l.text}</p>)}
          {review.page > 0 && <button type="button" onClick={() => read(review.lesson, review.page - 1)}>Earlier</button>}
          {(review.page + 1) * 40 < review.count && <button type="button" onClick={() => read(review.lesson, review.page + 1)}>Later</button>}
        </details>
        {audio ? <audio controls src={audio}><track kind="captions" /></audio> :
          <button type="button" onClick={() => void book?.sound(review.lesson).then(blob =>
            blob ? play(URL.createObjectURL(blob)) : say("No sound saved for this lesson.")).catch(failure)}>Check for saved sound</button>}
      </> : <>
        {message && lines.map(l => <p key={l.at + l.text} dir="auto">{l.text}</p>)}
        <form onSubmit={e => { e.preventDefault(); void start(new FormData(e.currentTarget)); e.currentTarget.reset(); }}>
          <p>Everyone must agree before you record.</p>
          <label><input required name="agree" type="checkbox" /> Yes, everyone agrees</label>
          <label>Spoken language <select name="language"><option value="en-US">English</option><option value="he-IL">עברית</option></select></label>
          <label><input name="sound" type="checkbox" /> Keep sound for this lesson only</label>
          <p>Notes stay in this browser on this device.</p>
          <button className="ink" type="submit" disabled={!book || busy}>{busy ? "Starting…" : "Start listening"}</button>
        </form>
        {!!history.length && <><h3>Saved lessons</h3>{history.map(l =>
          <button key={l.id} type="button" onClick={() => { say(""); void read(l.id); }}>{new Date(l.date).toLocaleString()}</button>)}</>}
      </>}
    </>}
  </section>;
}
