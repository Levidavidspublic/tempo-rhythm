"use client";

import { WritingInput } from "@/components/coach-crisis/WritingField";
import { useContext, useRef, useState } from "react";
import { Help, useHelpGate, type Warning } from "@/components/coach-crisis/Help";
import { Drafts } from "@/components/flow/Pages";
import { callFlow } from "@/lib/insforge/flow/operations";
import type { Library } from "@/lib/dashboards/definition";
import { labels } from "@/lib/dashboards/words";
import { Button, To, useFlow } from "@/components/flow/ui";
import { fail } from "@/lib/insforge/flow/contract";
import { groups, shelf } from "@/lib/parts/addons/catalog";
import { decode, encode, fileLimit, fromPage, group, line, plain, ready, saved, template, type Piece, type Step } from "@/lib/parts/addons/piece";
import { boardFor, cardsFor, coachDraft, copyFor, type Destination } from "@/lib/parts/addons/use";
import "./shelf.css";

type Draft = { piece: Piece; name: string; id?: string };
type Mode = "browse" | "mine" | "make" | "preview" | "edit" | "share" | "remove";

// Unfinished prompts can still be blank or contain an address. Only the editor
// accepts those strings. Submission always runs the strict file decoder.
function restore(body: string): Piece | null {
  try {
    const raw = JSON.parse(body);
    const safe = decode(encode({ ...raw, steps: raw.steps.map((n: Step) => typeof n === "string" ? 0 : n) }));
    return safe && { ...safe, steps: raw.steps };
  } catch {
    return null;
  }
}

function download(piece: Piece) {
  const url = URL.createObjectURL(new Blob([encode(piece)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "tempo-piece.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export default function Shelf() {
  const { rows, run, create, update, remove, failure, uid, go, client, mock } = useFlow();
  const [mode, setMode] = useState<Mode>("browse");
  const [category, choose] = useState(0);
  const [draft, setDraft] = useState<Draft>({ piece: ready(0), name: shelf[0][0] });
  const [history, remember] = useState<Draft[]>([]);
  const [error, report] = useState("");
  const [warning, warn] = useState<(Warning & { original?: Warning | null }) | null>(null);
  const [source, select] = useState("");
  const drafts = useContext(Drafts);
  const prefix = "addons:" + uid + ":";
  const draftKey = useRef("");
  const [active, focus] = useState(-1);
  const [sources, setSources] = useState<{ title: string; body: string; base: number; board?: Piece["board"] }[]>([]);
  const [base, pick] = useState(4);
  const heading = useRef<HTMLHeadingElement>(null);
  const gate = useHelpGate();
  const sourceGate = useHelpGate();
  const { piece, name, id } = draft;
  const copy = copyFor(piece);
  const board = boardFor(piece);
  const prompts = piece.steps.map(line).join("\n");
  const live = mode === "edit" ? gate.read(prompts, [], name) : null;
  const help = live && <Help typing hint={live.hint} close={() => { gate.close(live); focus(-2); }} />;
  function keep(next: Draft, past = history) {
    remember(past);
    report("");
    setDraft(next);
    if (!drafts) return;
    if (!draftKey.current) draftKey.current = prefix + crypto.randomUUID();
    drafts.pages.set(draftKey.current, {
      title: next.name, body: encode(next.piece), inline: next.id ?? "",
      base: { title: String(opened.current), body: JSON.stringify(past.map(d => d.piece.steps)) },
    });
    drafts.flush();
  }
  function finish() {
    drafts?.pages.delete(draftKey.current);
    drafts?.flush();
    draftKey.current = "";
    show("mine");
  }
  const destination: Destination = { save: item => create("flow_items", item) };
  const mine = rows.templates.flatMap(row => {
    const piece = saved(row);
    return piece ? [{ piece, name: row.name, id: row._id }] : [];
  });
  // A piece may also have been opened in the ordinary template editor.
  // Leave newer words there alone if the view is out of date.
  const opened = useRef<number | undefined>(undefined);
  async function checkCurrent(key: string) {
    const latest = (await client.list(uid, "templates")).find(row => row._id === key);
    if (!latest || !saved(latest) || latest.updatedAt !== opened.current) fail("stale");
  }
  const page = sources[Number(source)];
  async function make() {
    select("");
    show("make");
    const notes = rows.notes.map(n => ({ title: "Page · " + n.title, body: n.body, base: 4 }));
    setSources(notes);
    try {
      const items = await client.list(uid, "flow_items");
      const extra = items.filter(i => i.kind !== "module").map(i => ({
        title: (i.kind === "card" ? "Study card · " : "Routine · ") + i.title,
        base: i.kind === "card" ? 16 : 0,
        body: (i.kind === "card" ? i.title : i.body).split("\n").map(l => "- " + l).join("\n"),
      }));
      setSources([...notes, ...extra]);
      if (mock) return;
      const { boards } = await callFlow<Library>("dashboards", "list");
      setSources([...notes, ...extra, ...boards.map(({ definition: d }) => ({
        title: "Dashboard · " + d.name, body: d.blocks.map(b => "- " + labels[b.source]).join("\n"),
        base: 8, board: { layout: d.layout, blocks: d.blocks },
      }))]);
    } catch {
      report("Some sources could not load. Go back and try again.");
    }
  }
  function openCoach() {
    if (!drafts) return report("Coach drafts are unavailable here.");
    const key = `tempo:coach:${mock ? "practice" : "live"}:${uid}`;
    const old = drafts.pages.get(key);
    const body = coachDraft(piece, old?.body);
    drafts.pages.set(key, {
      title: "", inline: "", base: { title: "", body: "" }, ...old,
      body,
    });
    drafts.flush();
    // Workspace detaches the existing Coach portal instead of unmounting it.
    // Once reattached, append through its normal input path so the next key
    // and the help gate see the same text as the tab draft. A new Coach
    // already reads the complete draft on mount.
    const workspace = heading.current?.closest("[data-tempo-flow]");
    if (workspace?.querySelector(".side-coach")) {
      const observer = new MutationObserver(() => {
        const screen = workspace.getAttribute("data-screen");
        if (screen === "addons") return;
        const box = workspace.querySelector<HTMLTextAreaElement>("#flow-content [data-component=Composer] textarea");
        if (screen === "coach" && !box) return;
        observer.disconnect();
        if (screen !== "coach" || !box || drafts.pages.get(key)?.body !== body ||
          box.value !== (old?.body ?? "")) return;
        const end = box.value.length;
        box.setRangeText(body.slice(end), end, end, "end");
        box.dispatchEvent(new Event("input", { bubbles: true }));
      });
      observer.observe(workspace, { childList: true, subtree: true, attributeFilter: ["data-screen"] });
    }
    go("coach");
  }
  function sendCopy() {
    if (!copy) return;
    let key: string;
    run(async () => {
      if (copy.kind === "card") {
        for (const card of cardsFor(piece)) await destination.save(card);
      } else key = await destination.save(copy);
    }, () => {
      if (copy.kind === "card") go("study");
      else go("routine", key);
    });
  }
  function show(next: Mode) {
    report("");
    warn(null);
    setMode(next);
    requestAnimationFrame(() => heading.current?.focus());
  }
  function preview(piece: Piece, name: string = shelf[piece.base][0], id?: string) {
    if (id) {
      const alert = gate.read(piece.steps.map(line).join("\n"), [], name);
      if (alert) return warn(alert);
    }
    draftKey.current = "";
    opened.current = rows.templates.find(row => row._id === id)?.updatedAt;
    setDraft({ piece, name, id });
    remember([]);
    show("preview");
  }
  function change(steps: Step[]) {
    keep({ ...draft, piece: { ...piece, steps } }, [...history, draft]);
  }
  async function read(file: File) {
    try {
      const raw = file.size <= fileLimit ? await file.text() : "";
      const imported = decode(raw);
      const alert = gate.read(imported ? imported.steps.map(line).join("\n") : raw);
      if (alert) return warn(alert);
      if (imported) return preview(imported);
    } catch {
      // A file can become unavailable between choosing and reading it.
    }
    report("Choose a small Tempo piece file. Nothing was added.");
  }
  const title = {
    browse: "Find a piece", mine: "My pieces", make: "Make from my things",
    preview: name, edit: "Change this piece", share: "What others will get", remove: "Remove this piece?",
  };
  if (!uid || failure === "forbidden" || failure === "approval" || failure === "session")
    return <p role="alert">Sign in with an approved account to see your pieces.</p>;

  return <section className="addonShelf" aria-label="Piece shelf">
    <h2 tabIndex={-1} ref={heading} dir="auto">{title[mode]}</h2>
    {warning ? <Help hint={warning.hint} close={() => {
      gate.close(warning);
      sourceGate.close(warning.hint ? warning.original ?? null : null);
      focus(-2);
      warn(null);
    }} /> : <>
      {error && <p role="alert">{error}</p>}
      {(mode === "browse" || mode === "mine") && <>
        <div className="addonActions">
          <Button onClick={() => show(mode === "mine" ? "browse" : "mine")}>{mode === "mine" ? "Browse pieces" : "My pieces"}</Button>
          <Button onClick={make}>Make from my things</Button>
        </div>
        {Array.from(drafts?.pages ?? []).map(([key, item]) => key.startsWith(prefix) &&
          <Button key={key} onClick={() => {
            const restored = restore(item.body);
            if (!restored) return report("This draft could not open.");
            const next = { piece: restored, name: item.title, id: item.inline || undefined };
            draftKey.current = key;
            opened.current = Number(item.base.title);
            setDraft(next);
            const past: Step[][] = JSON.parse(item.base.body || "[]");
            remember(past.length ? past.map(steps => ({ ...next, piece: { ...restored, steps } })) : [next]);
            focus(-1);
            show("edit");
          }}>Continue editing · {item.title || "Untitled"}</Button>)}
        {mode === "browse" ? <>
          <label>What would help?
            <select value={category} onChange={e => choose(+e.target.value)}>
              {groups.map((label, i) => <option key={label} value={i}>{label}</option>)}
            </select>
          </label>
          <p>Pick one to see how it works.</p>
          {shelf.map(([title], i) => group(i) === groups[category] &&
            <Button key={title} onClick={() => preview(ready(i))}>{title}</Button>)}
        </> : <>
          {!mine.length && <p>Nothing here yet. Pick a piece to try.</p>}
          {mine.map(item => <Button key={item.id} onClick={() => preview(item.piece, item.name, item.id)}><bdi>{item.name}</bdi></Button>)}
        </>}
        <label>Open a piece file
          <input type="file" accept=".json,application/json" onChange={e => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void read(file);
          }} />
        </label>
      </>}
      {mode === "make" && <>
        <p>Review up to 12 headings, steps, card questions or dashboard blocks. Answers stay out. Replace any private details before sharing.</p>
        <p>You can rewrite lines with addresses, formatting or more than 120 characters before sharing.</p>
        <label>Your source<select value={source} onChange={e => {
          select(e.target.value);
          if (e.target.value) pick(sources[Number(e.target.value)].base);
        }}>
          <option value="">Choose one</option>
          {sources.map((n, i) => <option key={i} value={i} dir="auto">{n.title}</option>)}
        </select></label>
        {!sources.length && <To screen="newPage">Start a page</To>}
        {source && page && <>
          <label>Public title<select value={base} onChange={e => pick(+e.target.value)}>
            {shelf.map(([title], i) => <option key={title} value={i}>{title}</option>)}
          </select></label>
          <Button className="primary" onClick={() => {
            const next = fromPage(page.body, base);
            // Formatting can hide a signal, and extraction can omit one. Check
            // both drafts, giving emergencies priority and hints a single Close.
            const original = sourceGate.read(page.body, [], page.title);
            const displayed = (next.rewrite ?? next.steps).map(line).join("\n");
            const shown = gate.read(displayed, [], shelf[base][0]);
            const alert = original && !original.hint ? original : shown ?? original;
            if (alert) return warn({ ...alert, original });
            if (page.board && group(base) === "Dashboards") next.board = page.board;
            if (next.rewrite) {
              draftKey.current = "";
              opened.current = undefined;
              const { rewrite, ...safe } = next;
              const edit = { piece: { ...safe, steps: rewrite }, name: shelf[base][0] };
              keep(edit, [edit]);
              focus(-1);
              show("edit");
              return;
            }
            preview(next);
          }}>Preview piece</Button>
        </>}
        <Button onClick={() => show("browse")}>Back to shelf</Button>
      </>}
      {(mode === "preview" || mode === "share") && <>
        {mode === "share" && <>
          <p>Check every line for private details. Only this public title, group, prompts and any dashboard layout are shared.</p>
          <h3>{shelf[piece.base][0]}</h3>
        </>}
        <p>{group(piece.base)}</p>
        <ol>{piece.steps.map((n, i) => <li key={i}>{line(n)}</li>)}</ol>
        {board && <p>Layout · {board.layout} · {board.blocks.map(b => b.kind + " / " + labels[b.source] + " (" + b.settings.limit + ")").join(", ")}</p>}
        {mode === "share" ? <>
          <Button className="primary" onClick={() => download(piece)}>Save file</Button>
          <Button onClick={() => { remember([draft]); focus(-1); show("edit"); }}>Change</Button>
          <Button onClick={() => show("preview")}>Back to preview</Button>
        </> : <>
          <p>Use this as a fresh page each time. Write your own answers there.</p>
          {id ? <To screen="run" id={id} className="primary">Use on a page</To> :
            <Button className="primary" onClick={() => run(() => create("templates", template(piece, name)), finish)}>Add to my pieces</Button>}
          {id && copy && <Button onClick={sendCopy}>
            {copy.kind === "card" ? "Copy to study cards" : "Copy to routines"}
          </Button>}
          {id && board && !mock && <Button onClick={() => run(
            () => callFlow("dashboards", "save", { definition: board }), () => go("insights")
          )}>Save dashboard</Button>}
          {id && group(piece.base) === "Coach ways" && <Button onClick={openCoach}>Open in coach draft</Button>}
          <div className="addonActions">
            <Button onClick={() => { remember([draft]); focus(-1); show("edit"); }}>Change</Button>
            <Button onClick={() => show("share")}>Preview file</Button>
            {id && <Button onClick={() => show("remove")}>Remove</Button>}
          </div>
          <Button onClick={() => show(id ? "mine" : "browse")}>Back to shelf</Button>
        </>}
      </>}
      {mode === "edit" && <>
        {piece.steps.some(n => typeof n === "string" && !plain(n)) && !live &&
          <p>Rewrite the marked prompts or remove them. Use 1 to 120 characters without links, addresses or markup.</p>}
        <form onSubmit={e => {
          e.preventDefault();
          if (live) return warn(live);
          if (!decode(encode(piece))) return report("Use plain words in each prompt, up to 120 characters. Leave out links and addresses.");
          if (group(piece.base) === "Dashboards" && !board) return report("Keep dashboard prompts within 150 characters together.");
          if (!name.trim()) return report("Give this piece a name.");
          if (!id) return show("preview");
          run(async () => {
            await checkCurrent(id);
            await update("templates", id, template(piece, name));
          }, finish);
        }}>
          <label>Private name<WritingInput name="goal" dir="auto" maxLength={100} value={name}
            onChange={e => { focus(-1); keep({ ...draft, name: e.target.value }); }} /></label>
          {active === -1 && help}
          {piece.steps.map((n, i) => <div key={i}>
            <label>Prompt {i + 1}<WritingInput dir="auto" aria-invalid={typeof n === "string" && !plain(n)} value={line(n)} onChange={e => {
              focus(i);
              change(piece.steps.map((p, j) => i === j ? e.target.value : p));
            }} /></label>
            {active === i && help}
            {typeof n === "string" && !plain(n) && !live && <p>Rewrite prompt {i + 1}.</p>}
            {piece.steps.length > 1 && <Button onClick={() => change(piece.steps.filter((_, j) => i !== j))}>Remove prompt {i + 1}</Button>}
          </div>)}
          {piece.steps.length < 12 && <Button onClick={() => change([...piece.steps, piece.base * 3])}>Add a prompt</Button>}
          {history.length > 1 && <Button onClick={() => { keep({ ...draft, piece: history[history.length - 1].piece }, history.slice(0, -1)); }}>Undo prompt change</Button>}
          {failure && <p role="alert">Could not save. Your draft is still here.</p>}
          <Button type="submit" className="primary">{id ? "Save changes" : "See changes"}</Button>
          <Button onClick={() => { show("browse"); }}>Cancel</Button>
        </form>
      </>}
      {mode === "remove" && id && <>
        <p><bdi>{name}</bdi> will leave your templates. All pages you made with it will stay.</p>
        <Button className="primary" onClick={() => run(async () => { await checkCurrent(id); await remove("templates", id); }, () => show("mine"))}>Remove piece</Button>
        <Button onClick={() => show("preview")}>Keep piece</Button>
      </>}
    </>}
  </section>;
}
