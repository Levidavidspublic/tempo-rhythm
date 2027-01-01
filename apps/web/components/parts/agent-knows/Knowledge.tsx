import { useEffect, useMemo, useRef, useState } from "react";
import { AnswerText, Help } from "../../coach-crisis/Help";
import { WritingArea } from "../../coach-crisis/WritingField";
import { Button, useFlow } from "../../flow/ui";
import { findDanger } from "../../../lib/ai/help-scan";
import { conversationRoute } from "../../../lib/ai/crisis";
import { onlyMe } from "../../../lib/parts/agent-knows/privacy";

type Line = {
  id: string; created_at: number; updated_at: number; content: string;
  visibility: string; suggested_by: string | null; coach: boolean; imported: boolean;
};
type Book = {
  owner: string; lines: Line[]; next: string | null;
  links: { id: string; name: string; yes: boolean }[];
  suggestions: { id: string; name: string; words: string }[];
};
type Draft = { words: string; private: boolean; requestId: string; id?: string; version?: number };
const blank = (): Draft => ({ words: "", private: true, requestId: crypto.randomUUID() });
function from(row: Line) {
  if (row.suggested_by) return "From " + row.suggested_by;
  if (row.coach) return "From Coach, " + new Date(row.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "long" });
  return row.imported ? "You imported this" : "You wrote this";
}
const privateLine = (row: Line) => row.visibility !== "linked" || onlyMe(row.content);
const label = (row: Line) => from(row) + (privateLine(row) ? " · Only you" : " · Allowed agents");

async function ask(uid: string, command: object) {
  const response = await fetch("/api/agent-link/knows", {
    method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000),
    headers: { "content-type": "application/json", "x-tempo-session": "1", "x-tempo-owner": uid },
    body: JSON.stringify(command),
  });
  if (!response.ok) throw Error(String(response.status));
  const result = await response.json() as Book;
  if (result.owner !== uid) throw Error("403");
  return result;
}

export default function Knowledge() {
  const { uid, mock } = useFlow();
  return mock ? null : <Editor key={uid} uid={uid} />;
}

function Editor({ uid }: { uid: string }) {
  const key = "tempo:tasks:agent-knows:" + uid;
  const [book, show] = useState<Book>();
  const [draft, setDraft] = useState<Draft>(blank);
  const [message, tell] = useState("");
  const [busy, wait] = useState(false);
  const [fragile, warn] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const locked = useRef(false);
  const danger = useMemo(() => findDanger(draft.words), [draft.words]);
  const medicine = useMemo(() => !danger && draft.words && conversationRoute(draft.words, []).own, [danger, draft.words]);
  const forced = useMemo(() => onlyMe(draft.words), [draft.words]);

  function change(next: Draft) {
    setDraft(next);
    tell("");
    try {
      if (next.words || next.id) sessionStorage.setItem(key, JSON.stringify(next));
      else sessionStorage.removeItem(key);
      warn(false);
    } catch { warn(true); }
  }
  useEffect(() => {
    let current = true;
    ask(uid, { op: "list" }).then(data => {
      if (!current) return;
      show(data);
      try {
        const saved = sessionStorage.getItem(key);
        if (saved) setDraft(JSON.parse(saved));
      } catch { warn(true); }
    }).catch(error => {
      if (current) tell(error.message === "403" ? "Sign in with your Pro account to open these lines." : "Could not open your lines. Reopen this page to try again.");
    });
    return () => { current = false; };
  }, [key, uid]);

  async function act(command: object, saving = false) {
    if (locked.current || !book) return;
    locked.current = true;
    wait(true);
    tell("");
    try {
      if (!navigator.onLine) throw Error("offline");
      await ask(uid, command);
      if (saving) change(blank());
      try {
        show(await ask(uid, { op: "list" }));
        tell("Done.");
      } catch { tell("Saved. Reopen this page for the latest list."); }
    } catch (error) {
      if (error instanceof Error && error.message === "403") {
        show(undefined);
        tell("Check your account and reopen this page.");
      } else tell("Could not confirm the change. Your draft is still here.");
    } finally { wait(false); locked.current = false; }
  }

  async function more(download: boolean) {
    if (locked.current || !book) return;
    locked.current = true;
    wait(true);
    try {
      let { lines, next } = download ? await ask(uid, { op: "list" }) : book;
      while (next) {
        const page = await ask(uid, { op: "list", after: next });
        lines = lines.concat(page.lines);
        next = page.next;
        if (!download) break;
      }
      if (!download) return show({ ...book, lines, next });
      const link = document.createElement("a");
      const text = lines.map(row => label(row) + "\n" + row.content).join("\n\n");
      link.href = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
      link.download = "my-agent-memory.txt";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    } catch { tell("Could not read all the lines. Try again."); }
    finally { wait(false); locked.current = false; }
  }

  if (!book) return <output>{message || "Opening your lines…"}</output>;
  return <section className="stack" style={{ overflowWrap: "anywhere" }}>
    <h2>What my agents know</h2>
    <p>A new line is only for you until you share it. Only agents you allow can read shared lines. Tempo notices many health words and keeps those lines with you, but not every one.</p>
    <fieldset disabled={busy} className="stack" style={{ minWidth: 0 }}>
      <div data-help-first="" className="stack">
        {danger && <Help typing />}
        {medicine && <p><AnswerText text={medicine} /></p>}
        <label htmlFor="agent-memory-line">{draft.id ? "Change your line" : "New line"}</label>
        <WritingArea id="agent-memory-line" ref={field} rows={3} dir="auto" style={{ width: "100%" }} value={draft.words}
          onChange={e => change({ ...draft, words: e.target.value })} />
        {fragile && <p role="alert">This browser cannot keep your draft after a reload.</p>}
        {forced ? <p>Only you</p> : <label><input type="checkbox" checked={draft.private}
          onChange={e => change({ ...draft, private: e.target.checked })} /> Private · Only you</label>}
        {draft.words.length > 2000 && <p>Use up to 2,000 characters per line.</p>}
        <div className="row">
          <Button className="primary" onClick={() => {
            if (!draft.words.trim()) return tell("Write a line first.");
            if (draft.words.length <= 2000) void act({ ...draft, op: draft.id ? "edit" : "add" }, true);
          }}>{forced || draft.private ? "Save for me" : "Save line"}</Button>
          {(draft.id || draft.words) && <Button onClick={() => change(blank())}>Discard draft</Button>}
        </div>
      </div>
      <output>{message}</output>
      <details>
        <summary>Who can read shared lines? ({book.links.filter(l => l.yes).length} allowed)</summary>
        {!book.links.length && <p>No agents connected.</p>}
        {book.links.map(link => <div key={link.id} className="row">
          <Button aria-pressed={link.yes} onClick={() => act({ op: "allow", id: link.id, yes: !link.yes })}>
            {link.name} · {link.id.slice(0, 6)} · {link.yes ? "Yes" : "No"}
          </Button>
        </div>)}
      </details>
      {!!book.suggestions.length && <section className="stack">
        <h3>Suggestions</h3>
        {book.suggestions.map(s => <article key={s.id}>
          <small>From {s.name} · Waiting for you</small>
          <p dir="auto">{s.words}</p>
          <div className="row">
            <Button onClick={() => act({ op: "keep", id: s.id, words: s.words, requestId: crypto.randomUUID() })}>Keep</Button>
            <Button onClick={() => act({ op: "dismiss", id: s.id })}>Dismiss</Button>
          </div>
        </article>)}
      </section>}
      <h3>Saved lines</h3>
      {!book.lines.length && <p>No saved lines yet.</p>}
      {book.lines.map(row => <article key={row.id}>
        <small>{label(row)}</small>
        <p dir="auto" style={{ whiteSpace: "pre-wrap" }}>{row.content}</p>
        <div className="row">
          <Button onClick={() => {
            if (draft.words || draft.id) return tell("Save or discard your draft first.");
            change({ ...blank(), words: row.content, id: row.id, version: row.updated_at, private: privateLine(row) });
            field.current?.focus();
          }}>Change</Button>
          <Button onClick={() => {
            if (confirm("Delete this line for you and all agents?"))
              void act({ op: "delete", id: row.id, version: row.updated_at });
          }}>Delete</Button>
        </div>
      </article>)}
      {book.next && <Button onClick={() => more(false)}>Show 20 more</Button>}
      {!!book.lines.length && <Button onClick={() => more(true)}>Download all lines as text</Button>}
    </fieldset>
  </section>;
}
