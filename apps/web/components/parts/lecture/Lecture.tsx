"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Help, useHelpGate, type Warning } from "../../coach-crisis/Help";
import { download, listen, localLanguages } from "../../../lib/parts/lecture/listen";
import { clock, catchUp, recent, type Line } from "../../../lib/parts/lecture/notes";
import { openBook, type Book } from "../../../lib/parts/lecture/store";
import "./lecture.css";

type Review = Awaited<ReturnType<Book["read"]>>;
type History = Awaited<ReturnType<Book["list"]>>;

export default function Lecture({ owner }: { owner: string }) {
  const [languages, offer] = useState<Awaited<ReturnType<typeof localLanguages>>>();
  const [code, choose] = useState("");
  const language = languages?.find(l => l.code === code) ?? languages?.[0];
  const [book, ready] = useState<Book>();
  const [history, list] = useState<History>([]);
  const [review, show] = useState<Review>();
  const [message, say] = useState("");
  const [live, setLive] = useState(false);
  const [busy, wait] = useState(false);
  const important = useRef<HTMLButtonElement>(null);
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
    void openBook(owner, deleted => {
      if (closed) return;
      leave();
      ready(undefined);
      list([]);
      if (deleted) {
        display([]);
        show(undefined);
        play("");
      }
      failure();
    }).then(async db => {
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
  useEffect(() => {
    void localLanguages().then(offer).catch(() => offer([]));
  }, []);
  async function install() {
    if (!language || busy) return;
    wait(true);
    say("");
    try {
      await download(language.code);
      offer(await localLanguages());
    } catch { say("Could not download the language. Check your connection and free space."); }
    finally { wait(false); }
  }
  useEffect(() => { if (live) important.current?.focus(); }, [live]);
  useEffect(() => () => { if (audio) URL.revokeObjectURL(audio); }, [audio]);

  async function read(id: number, page = 0) {
    if (!book) return;
    try {
      const result = await book.read(id, page);
      if (result.sensitive) warn({ key: JSON.stringify([]) });
      show(result);
    } catch { failure(); }
  }

  async function start(data: FormData) {
    if (!book || language?.status !== "available" || !data.has("agree") || busy || live) return;
    const run = new AbortController();
    controller.current = run;
    wait(true);
    say("");
    display([]);
    let pending = false;
    recap(undefined);
    mark(undefined);
    const earlier: string[] = [];
    function stop(reason: string) {
      if (controller.current !== run) return;
      run.abort();
      setLive(false);
      say(reason);
    }
    try {
      const id = await book.start();
      current.current = id;
      list(await book.list());
      started.current = Date.now();
      const listener = await listen(language.code, data.has("sound"), event => {
        if (controller.current !== run || !event) return;
        if (event.kind === "speechStarted") {
          pending = false;
          return;
        }
        const { text } = event;
        const alert = gate.read(text, earlier, earlier.at(-1));
        const replace = pending;
        pending = event.kind === "interim";
        const line = { at: elapsed(), text, sensitive: !!alert, draft: pending };
        const saved = replace ? book.replaceDraft(id, line) : book.append(id, line);
        void saved.catch(() => stop("Could not save the last words. Keep this page open and copy them."));
        display(prev => [...(replace ? prev.slice(0, -1) : prev).filter(l => l.at >= line.at - 120), line]);
        if (!pending) {
          earlier.push(text);
          if (earlier.length > 3) earlier.shift();
        }
        if (alert) {
          warn(alert);
          stop("");
        }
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
      gate.close(warning); warn(undefined);
    }} /> : <>
      <h2>{live ? "Listening" : review ? "Lesson notes" : "Listen to a lesson"}</h2>
      {message && <p role="alert">{message}</p>}
      {live ? <>
        <div aria-live="polite" aria-relevant="additions">{lines.slice(-1).map(l =>
          <p key={l.at + l.text} dir="auto"><bdi>{clock(l.at)}</bdi> · {l.text}</p>)}</div>
        {!lines.length && <p>Words will appear here.</p>}
        <button ref={important} type="button" className="ink" onClick={flag}>That was important</button>
        {marker && <p><output>Marked.</output> <button type="button" onClick={() =>
          void book?.undo(marker).then(() => mark(undefined)).catch(failure)}>Undo mark</button></p>}
        <button type="button" onClick={() => recap(catchUp(lines, elapsed()))}>I was away for a moment</button>
        {catchup && <div aria-live="polite"><h3>Last two minutes</h3>
          {catchup.length ? catchup.map(l => <p dir="auto" key={l.at + l.text}>{l.text}</p>) : "No words yet."}</div>}
        <button type="button" disabled={busy} onClick={finish}>{busy ? "Saving…" : "Stop and see notes"}</button>
      </> : review ? <>
        <button type="button" disabled={busy} onClick={() => { controller.current = null; show(undefined); play(""); say(""); }}>Back to lessons</button>
        <h3>In brief</h3>
        {review.notes.summary.map(l => <p key={l.id} dir="auto">{l.text}</p>)}
        {!review.notes.summary.length && <p>No words saved yet.</p>}
        {!!review.notes.tasks.length && <><h3>To-dos for this lesson</h3>
          {review.notes.tasks.length === 30 && <p>Showing the first 30. Check the full text for more.</p>}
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
        {message && recent(lines, lines.at(-1)?.at ?? 0).map(l => <p key={l.at + l.text} dir="auto">{l.text}</p>)}
        <form onSubmit={e => { e.preventDefault(); void start(new FormData(e.currentTarget)); e.currentTarget.reset(); }}>
          <p>Everyone must agree before you record.</p>
          <label><input required name="agree" type="checkbox" /> Yes, everyone agrees</label>
          {language ? <>
            <label>Spoken language <select name="language" value={language.code} disabled={busy}
              onChange={e => choose(e.target.value)}>
              {languages?.map(l => <option key={l.code} value={l.code}>{l.name}</option>)}
            </select></label>
            {language.status !== "available" && <button type="button" disabled={busy} onClick={install}>
              {busy ? "Downloading…" : "Download " + language.name + " for this device"}
            </button>}
          </> : <output>{languages ? "This browser cannot listen in English or Hebrew on this device. Try desktop Chrome with on-device speech." : "Checking on-device speech…"}</output>}
          <label><input name="sound" type="checkbox" /> Keep sound for this lesson only</label>
          <p>Notes stay in this browser on this device.</p>
          <button className="ink" type="submit" disabled={!book || busy || language?.status !== "available"}>{busy && language?.status === "available" ? "Starting…" : "Start listening"}</button>
        </form>
        {!!history.length && <><h3>Saved lessons</h3>{history.map(l =>
          <button key={l.id} type="button" disabled={busy} onClick={() => {
            controller.current = null;
            say("");
            wait(true);
            void read(l.id).finally(() => wait(false));
          }}>{new Date(l.date).toLocaleString()}</button>)}</>}
      </>}
    </>}
  </section>;
}
