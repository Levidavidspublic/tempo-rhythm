import { useContext, useEffect, useState } from "react";
import { heldDrafts } from "@/lib/self/morning";
import { Drafts } from "../../flow/Pages";
import { Area, Button, Field, useFlow } from "../../flow/ui";
import { uuid, type Row } from "@/lib/insforge/flow/contract";
import { independent } from "@/lib/insforge/flow/markdown";
import { callFlow } from "@/lib/insforge/flow/operations";
import { blanks, fill } from "@/lib/parts/journal/model";
import { failure, Safety, useSafety } from "./Safety";

type Pattern = {
  mode: "make" | "fill";
  name: string;
  body: string;
  answers: Record<string, string>;
  original: string;
  id: string;
};
const templateKey = "tempo:journal:template";
const active = new WeakMap<object, Pattern>();

export function Patterns() {
  const { rows, client, uid, day, cal, go, create } = useFlow();
  const drafts = useContext(Drafts);
  const stored = drafts?.pages.get(templateKey);
  const held = stored ? {
    mode: stored.base.title === "fill" ? "fill" as const : "make" as const,
    name: stored.title, body: stored.body, original: stored.base.body, answers: stored.fields, id: stored.inline,
  } : drafts && active.get(drafts);
  const [dirty, mark] = useState(!!stored);
  const [library, load] = useState<Row<"templates">[]>();
  const [mode, show] = useState<"make" | "fill">(held?.mode ?? "make");
  const [name, title] = useState(held?.name ?? "");
  const [body, write] = useState(held?.body ?? "");
  const [answers, answer] = useState<Record<string, string>>(held?.answers ?? {});
  const [busy, wait] = useState(false);
  const [error, report] = useState("");
  const [status, say] = useState("");
  const [attempt, retry] = useState(0);
  const [id, identify] = useState(() => held?.id ?? uuid());
  const [original, remember] = useState(held?.original ?? "");
  const [previous, savePrevious] = useState<Pattern>();
  useEffect(() => {
    if (!drafts || drafts !== heldDrafts()) return;
    active.set(drafts, { mode, name, body, original, answers, id });
    if (dirty) drafts.pages.set(templateKey, {
      title: name, body, inline: id, base: { title: mode, body: original }, fields: answers,
    });
    else drafts.pages.delete(templateKey);
    drafts.flush();
  }, [drafts, dirty, mode, name, body, original, answers, id]);
  function changed() {
    mark(true);
    // A previous response may have been lost. Different words need a fresh attempt.
    if (error) identify(uuid());
    report("");
    say("");
  }
  useEffect(() => {
    if (attempt > 0) report("");
    let live = true;
    client.list(uid, "templates").then(items => { if (live) load(items); }, e => { if (live) report(failure(e)); });
    return () => { live = false; };
  }, [uid, client, attempt]);
  const making = mode === "make";
  const result = making ? body : fill(body, day, name, answers);
  const { help, writing, open: showingHelp } = useSafety({ name, body: result,
    ...Object.fromEntries(Object.entries(answers).map(([k, v]) => ["blank:" + k, v])) });
  if (!library) return error ? <p role="alert">{error} <Button onClick={() => retry(attempt + 1)}>Retry</Button></p>
    : <output>Opening templates…</output>;
  const names = blanks(body);
  function open(source: string, label: string, isPage: boolean, saved = false) {
    if (dirty && !saved && !window.confirm("Discard your unsaved words and switch templates?")) return;
    mark(false);
    savePrevious({ mode, name, body, original, answers, id });
    show(isPage ? "make" : "fill");
    write(source);
    remember(source);
    title(label);
    answer({});
    identify(uuid());
    report("");
    say("");
  }
  async function submit() {
    report("");
    say("");
    if (!name.trim() || !result.trim()) return report("Give this a name and some words.");
    if (!making && names.some(key => !Object.hasOwn(answers, key) || !answers[key].trim())) return report("Fill in each blank first.");
    wait(true);
    try {
      if (making) {
        const data = { name, body, periodType: "none" as const };
        await create("templates", data, id);
        const now = Date.now();
        load(list => [{ _id: id, ...data, createdAt: now, updatedAt: now }, ...(list ?? [])]);
        open(body, name, false, true);
        savePrevious(undefined);
        say("Template saved. Fill it in to start a page.");
      } else {
        const page = await callFlow<{ noteId: string }>("pages", "from_template", {
          title: name, body: independent(result), attemptId: id, before: "", ...cal.onlyDay(day),
        });
        if (drafts && drafts === heldDrafts()) {
          active.delete(drafts);
          drafts.pages.delete(templateKey);
          drafts.flush();
        }
        go("page", page.noteId);
      }
    } catch (e) { report(failure(e)); }
    finally { wait(false); }
  }
  return <fieldset disabled={busy}>
    <h2>Page templates</h2>
    <p>These make ordinary pages. Your private journal stays separate.</p>
    <details>
      <summary>Copy a saved page</summary>
      {!rows.notes.length && <p>No saved pages yet. You can start with a blank template.</p>}
      {rows.notes.map(n => <Button className="link" key={n._id}
        onClick={() => open(n.body, n.title, true)}>{n.title}</Button>)}
    </details>
    {library.length > 0 && <details>
      <summary>Use a saved template</summary>
      {library.map(t => <Button className="link" key={t._id}
        onClick={() => open(t.body, t.name, false)}>{t.name}</Button>)}
    </details>}
    {previous && <Button onClick={() => {
      if (dirty && !window.confirm("Discard your unsaved words and undo the switch?")) return;
      mark(true);
      show(previous.mode);
      write(previous.body);
      remember(previous.original);
      title(previous.name);
      identify(previous.id);
      answer(previous.answers);
      savePrevious(undefined);
      report("");
      say("");
    }}>Undo switch</Button>}
    {help("name")}
    {!making && help()}
    <Field label={making ? "Template name" : "Page title"} maxLength={200} value={name} onChange={e => { writing("name"); changed(); title(e.target.value); }} />
    {making ? <>
      <p>Type {"{{place}}"} for a blank called place. Use a short name in English. {"{{date}}"} fills itself.</p>
      {help()}
      <Area label="Template words" value={body} onChange={e => { writing("body"); changed(); write(e.target.value); }} />
      {original !== body && <Button onClick={() => { if (window.confirm("Discard your edits to the template words?")) { writing("body"); changed(); write(original); } }}>Undo edits</Button>}
    </> : <>
      {names.map(key => <div key={key}>{help("blank:" + key)}<Field label={key} value={Object.hasOwn(answers, key) ? answers[key] : ""}
        onChange={e => { writing("blank:" + key); changed(); answer({ ...answers, [key]: e.target.value }); }} /></div>)}
      <h3>Page preview</h3>
      <p className="j-preview" dir="auto">{result}</p>
      <Button onClick={() => open("", "", true)}>New template</Button>
    </>}
    <Safety open={showingHelp} onSave={submit}>
      <Button className="primary" type="submit">{making ? "Save template" : "Start page"}</Button>
      <output>{busy ? "Saving…" : status}</output>
      {error && <p role="alert">{error}</p>}
    </Safety>
  </fieldset>;
}
