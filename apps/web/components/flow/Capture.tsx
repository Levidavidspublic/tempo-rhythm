import { Spoken } from "@/components/ear/Ear";
import { dictation } from "@/lib/ear/on";
import { MapKit } from "../parts/map/Door";
import { Hold, MessagesDoor } from "../parts/messages/Door";
import { Suspense, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useVoice } from "@/lib/guide/voice";
import { TaskReview, useReviewHelp } from "./TaskReview";
import { invalidPlan, planItems, replan, type ReviewRow } from "./task-review";
import { fail, type Proposal as CardData, uuid } from "@/lib/insforge/flow/contract";
import { Checkbox } from "@/components/ui/checkbox";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import { Label } from "@/components/ui/label";
import { shift, validDay } from "@/lib/insforge/flow/dates";
import { callFlow, openPerson } from "@/lib/insforge/flow/operations";
import { Drafts, type SessionDrafts } from "./Pages";
import { Help, ReplyHelp, useHelpGate } from "@/components/coach-crisis/Help";
import { ProposalCard } from "./ProposalCard";
import { Area, Button, Loading, To, useFlow } from "./ui";
import { HelpDoor } from "@/components/coach-crisis/HelpDoor";

type Proposal = CardData & { answeredBy?: string };

export type CaptureDraft = {
  text: string;
  rows: ReviewRow[];
  reviewing?: boolean;
  keep: boolean;
  noteId: string;
  saved: boolean;
  planDay: string;
  edits?: Record<string, Record<string, string>>;
};

const MAX_TEXT = 20000;

function keepDraft(drafts: SessionDrafts, draft: CaptureDraft) {
  drafts.capture = draft.text || draft.rows.length || Object.keys(draft.edits ?? {}).length ? draft : undefined;
  drafts.flush();
}

const longDate = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" });

/** The day a task is for, in words. The card itself does not show it. */
export function dayWords({ kind, payload }: Proposal, today: string) {
  if (kind !== "task" || payload.taskId) return null;
  const { doOn } = payload;
  if (typeof doOn !== "string" || !validDay(doOn)) return "No day yet";
  if (doOn === today) return "For today";
  return doOn === shift(today, 1) ? "For tomorrow" : `For ${longDate.format(new Date(doOn))}`;
}

/** Cards that are already here keep their place and their newest state. New ones go under them. */
export function addCards(shown: Proposal[], more: Proposal[]) {
  return [...shown, ...more.filter((p) => !shown.some((s) => s.id === p.id))];
}

/** What to show after coming back: cards that wait, and accepted ones that can still be undone. Oldest first. */
export function openCards(waiting: Proposal[], undoable: Proposal[], now: number) {
  // A decision made between the two answers is only in one of them. A decided card never waits again.
  const newest = new Map(waiting.map((p) => [p.id, p]));
  for (const p of undoable) if (p.status !== "pending" || !newest.has(p.id)) newest.set(p.id, p);
  return [...newest.values()]
    .filter((p) => p.status === "pending" || (p.status === "accepted" && (p.undoUntil ?? 0) > now))
    .sort((a, b) => a.createdAt - b.createdAt);
}

/** The plain note on a card that is already an open task or a waiting card. */
export function alreadyNote(title: string) {
  return `You already have this: ${title}`;
}

/** A matching card starts unticked. Every other new card starts ticked. */
export function startsTicked(id: string, already: Record<string, string>) {
  return !already[id];
}

/** Accept all saves only the cards the person left ticked. */
export function tickedToSave(ids: string[], ticks: Record<string, boolean>) {
  return ids.filter((id) => ticks[id]);
}

const twiceLead = "You wrote this twice. ";
const holdSort = "First save or cancel the card you are changing.";
const staleSort = "This card changed while you were editing. Your words are still here.";

/** The list takes the first sentence off a repeated card. Accept must show the same words. */
export function shownProposal(p: Proposal): Proposal {
  return p.why?.startsWith(twiceLead) ? { ...p, why: p.why.slice(twiceLead.length) } : p;
}

/** An open card form whose fields no longer match what Edit first showed. */
export function changedCardForm(root: ParentNode = document) {
  return [...root.querySelectorAll<HTMLFormElement>(".proposal-card form")].find((form) =>
    [...form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea")]
      .some((field) => field.value !== field.defaultValue)
  );
}

type CardPlace = "fresh" | "before";

/** Open cards stay in the list they were in. The others follow the latest sort. */
export function holdPlaces(
  grouped: { fresh: Proposal[]; before: Proposal[]; decided: Proposal[] },
  cards: Proposal[],
  pins: Record<string, CardPlace>
) {
  if (!Object.keys(pins).length) return grouped;
  // The result is in sort order, which can differ from the database's creation order.
  const fresh = grouped.fresh.filter((p) => pins[p.id] !== "before");
  const visible = new Set(fresh.map((p) => p.id));
  const folded = new Set(grouped.before.map((p) => p.id));
  return {
    fresh: [...fresh, ...cards.filter((p) => pins[p.id] === "fresh" && !visible.has(p.id))],
    before: cards.filter((p) => pins[p.id] === "before" || (!pins[p.id] && folded.has(p.id))),
    decided: grouped.decided.filter((p) => !pins[p.id]),
  };
}

function pinsNow() {
  const pins: Record<string, CardPlace> = {};
  for (const form of document.querySelectorAll(".capture-cards form, .capture-from-before form")) {
    const id = form.closest<HTMLElement>("li[data-id]")?.dataset.id;
    if (id) pins[id] = form.closest("details") ? "before" : "fresh";
  }
  return pins;
}

// ProposalCard owns its form. Reopen only Edit, never a decision. Its form mounts on the next mutation.
function restoreEdits(restore: Map<string, Record<string, string>>) {
  for (const row of document.querySelectorAll<HTMLElement>(".capture-cards li[data-id], .capture-from-before li[data-id]")) {
    const id = row.dataset.id!;
    const fields = restore.get(id);
    if (!fields) continue;
    const form = row.querySelector("form");
    if (!form) {
      [...row.querySelectorAll<HTMLButtonElement>(".proposal-card button")]
        .find((button) => button.textContent === "Edit")?.click();
      continue;
    }
    for (const field of form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea")) {
      if (typeof fields[field.name] === "string") field.value = fields[field.name];
    }
    restore.delete(id);
  }
}

function cardMovedOn(was: Proposal, next: Proposal) {
  return was.status !== next.status || was.title !== next.title || JSON.stringify(was.payload) !== JSON.stringify(next.payload);
}

/** Open a closed From before fold so the typed card can take the focus. */
export function showOpenCard(form: HTMLFormElement) {
  const fold = form.closest("details");
  if (fold instanceof HTMLDetailsElement) fold.open = true;
  (form.querySelector<HTMLElement>("input, textarea") ?? form).focus();
}

/** Old unanswered cards, once a new text has been sent. */
export function fromBeforeCards(cards: Proposal[], held: string[] | null) {
  if (!held) return [];
  return cards.filter((p) => p.status === "pending" && held.includes(p.id));
}

/** The new result, and anything that can still be undone. With no new text, every card as today. */
export function newResultCards(cards: Proposal[], held: string[] | null) {
  if (!held) return cards;
  return cards.filter((p) => p.status !== "pending" || !held.includes(p.id));
}

/** The entry day groups waiting cards only until a sort gives an explicit result, in its own order. */
export function groupCards(cards: Proposal[], result: string[] | null, startOfDay?: number) {
  let fresh = cards;
  if (result) {
    const byId = new Map(cards.map((p) => [p.id, p]));
    fresh = result.flatMap((id) => byId.get(id) ?? []);
  } else if (startOfDay !== undefined) {
    fresh = cards.filter((p) => p.createdAt >= startOfDay);
  }
  const visible = new Set(fresh.map((p) => p.id));
  const outside = cards.filter((p) => !visible.has(p.id));
  return {
    fresh,
    before: outside.filter((p) => p.status === "pending"),
    decided: outside.filter((p) => p.status !== "pending"),
  };
}

export function selectedCards(
  ids: string[], notes: Record<string, string>, choices: Record<string, boolean>, editing: string[]
) {
  const ticks = Object.fromEntries(ids.map((id) => [id, choices[id] ?? startsTicked(id, notes)]));
  return { ticks, save: tickedToSave(ids, ticks).filter((id) => !editing.includes(id)) };
}

type Found = { proposals: Proposal[]; already?: { id: string; title: string; twice?: boolean }[] };
const notesFor = (out: Found) => Object.fromEntries((out.already ?? []).map((row) =>
  [row.id, row.twice ? "You wrote this twice" : alreadyNote(row.title)]));

/** What the screen says after sorting. It changes with every decision about those cards. */
export function sortedWords(ids: string[], cards: Proposal[]) {
  if (!ids.length) return "No cards this time. Your words are still here.";
  const mine = cards.filter((p) => ids.includes(p.id));
  const saved = mine.filter((p) => p.status === "accepted").length;
  const decided = mine.some((p) => p.status !== "pending");
  return `Sorted. Your cards are below. ${saved ? `Saved: ${saved}.` : decided ? "Nothing is saved." : "Nothing is saved yet."}`;
}

/**
 * The cards of the brain dump (`id` null) or of one task. They are in the database, so they are still here
 * after leaving the screen or a reload, and so is Undo for as long as it works.
 */
export function useCards(off: boolean, id: string | null = null, onLoaded?: (found: Proposal[], full: boolean) => void) {
  const { cal } = useFlow();
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [cards, set] = useState<Proposal[]>([]);
  const [failed, setFailed] = useState(false);
  const add = useCallback((out: Found, entryStart?: number) => {
    set((shown) => addCards(shown, out.proposals.map(shownProposal)));
    setNotes((was) => {
      const next = { ...was };
      for (const p of out.proposals) {
        if (entryStart !== undefined && p.createdAt < entryStart) next[p.id] = alreadyNote(p.title);
        else delete next[p.id];
      }
      return { ...next, ...notesFor(out) };
    });
  }, []);
  const turn = useRef(0);
  /** `fresh` drops the waiting cards on the screen first, because newer ones took their place. */
  const load = useCallback(async (fresh = false) => {
    if (off) return;
    const mine = ++turn.current;
    try {
      // One after the other: a card that is accepted between the two is then in both, never in neither.
      const waiting = id === null
        ? await callFlow<Found>("capture", "waiting", { timeZone: cal.timeZone })
        : await callFlow<Found>("capture", "proposals.list", { status: "pending", from: { area: "capture", id } });
      const undoable = await callFlow<Found>("capture", "undoable", { id });
      if (mine !== turn.current) return;
      const found = openCards(waiting.proposals, undoable.proposals, Date.now()).map(shownProposal);
      onLoaded?.(found, waiting.proposals.length >= 200);
      set((shown) => addCards(fresh ? shown.filter((p) => p.status !== "pending") : shown, found));
      setNotes((was) => ({ ...notesFor(waiting), ...was }));
      setFailed(false);
    } catch {
      if (mine === turn.current) setFailed(true);
    }
  }, [off, id, cal.timeZone, onLoaded]);
  useEffect(() => void load(), [load]);
  const change = (next: Proposal) =>
    set((shown) => shown.map((p) => (p.id === next.id ? shownProposal(next) : p)));
  return { cards, add, change, load, failed, notes };
}

function Cards({
  cards, change, notes, hasBefore, accept, editing,
}: Pick<ReturnType<typeof useCards>, "cards" | "change" | "notes"> & {
  hasBefore: boolean;
  editing: string[];
  accept: (ids: string[]) => void;
}) {
  const { day } = useFlow();
  const [choices, choose] = useState<Record<string, boolean>>({});
  const pending = cards.filter((p) => p.status === "pending").map((p) => p.id);
  const { ticks, save } = selectedCards(pending, notes, choices, editing);
  return (
    <section className="capture-cards" aria-labelledby="capture-cards">
      <div className="capture-heading">
        <h2 id="capture-cards">Your cards</h2>
        {pending.length > 0 && (
          <Button
            disabled={!save.length}
            disabledReason={
              editing.some((id) => ticks[id])
                ? "Save or cancel the open edit first."
                : "Select a card to accept it."
            }
            aria-describedby={hasBefore ? "capture-bulk-scope" : undefined}
            onClick={() => accept(save)}
          >
            Accept {save.length}
          </Button>
        )}
      </div>
      <output className="quiet">
        {pending.length
          ? `Waiting for your yes: ${pending.length}. Only what you accept is saved.`
          : !hasBefore && "Nothing is waiting. You went through all of them."}
      </output>
      {hasBefore && pending.length > 0 && (
        <p id="capture-bulk-scope" className="quiet">Cards under “From before” stay there.</p>
      )}
      <ul>
        {cards.map((p) => (
          <li key={p.id} data-id={p.id}>
            <div className="capture-meta">
              {p.status === "pending" && (
                <Label>
                  <Checkbox
                    checked={ticks[p.id]}
                    onCheckedChange={(checked) => choose((was) => ({ ...was, [p.id]: checked === true }))}
                  />
                  Save this
                </Label>
              )}
              {dayWords(p, day) && <small>{dayWords(p, day)}</small>}
            </div>
            {p.status === "pending" && notes[p.id] && <p>{notes[p.id]}</p>}
            <ProposalCard proposal={p} area="capture" onChange={change} />
            {p.answeredBy && <div className="answer-label">{p.answeredBy}</div>}
            <ReplyHelp text={p.why} quoted />
          </li>
        ))}
      </ul>
      {!!editing.length && (
        <output>{editing.length === 1 ? "One card is still being edited." : `${editing.length} cards are still being edited.`}</output>
      )}
      {cards.some((p) => p.status === "accepted") && <To screen="today">Go to Today</To>}
    </section>
  );
}

function FromBefore({
  cards,
  change,
  notes,
  count,
}: Pick<ReturnType<typeof useCards>, "cards" | "change" | "notes"> & { count: string }) {
  const { day } = useFlow();
  if (!cards.length) return null;
  return (
    <details className="capture-from-before">
      <summary>{`From before (${count})`}</summary>
      <ul>
        {cards.map((p) => (
          <li key={p.id} data-id={p.id}>
            {notes[p.id] && <p>{notes[p.id]}</p>}
            {dayWords(p, day) && <small>{dayWords(p, day)}</small>}
            <ProposalCard proposal={p} area="capture" onChange={change} />
            {p.answeredBy && <div className="answer-label">{p.answeredBy}</div>}
            <ReplyHelp text={p.why} quoted />
          </li>
        ))}
      </ul>
    </details>
  );
}

export function Capture() {
  const [mapping, openMap] = useState(false);
  const { day, create, client, uid, cal, run, go, screen, mock } = useFlow();
  const drafts = useContext(Drafts);
  const [initial] = useState(() => drafts?.capture);
  const [text, set] = useState(initial?.text ?? "");
  const [rows, propose] = useState<ReviewRow[]>(() => initial?.rows.map(r => ({
    ...r, day: r.day ?? initial.planDay, minutes: r.minutes ?? "",
  })) ?? []);
  const [reviewing, review] = useState(!!rows.length && initial?.reviewing !== false);
  const [keep, toggle] = useState(initial?.keep ?? false);
  const [noteId, setNoteId] = useState(() => initial?.noteId ?? uuid());
  const [planDay] = useState(initial?.planDay ?? day);
  const [saved, setSaved] = useState(initial?.saved ?? false);
  const [edits, setEdits] = useState(initial?.edits ?? {});
  useLayoutEffect(() => {
    if (drafts) keepDraft(drafts, { text, rows, reviewing, keep, noteId, planDay, saved, edits });
  }, [drafts, text, rows, reviewing, keep, noteId, planDay, saved, edits]);
  const accepted = rows.filter((r) => r.decision === "keep");
  const restore = useRef(new Map(Object.entries(initial?.edits ?? {})));
  const [full, setFull] = useState(false);
  const reconcileEdits = useCallback((found: Proposal[], capped: boolean) => {
    setFull(capped);
    // Both reads succeeded. Only reconcile edits from entry, never new typing during a slow load.
    if (!restore.current.size) return;
    // At the limit, an absent card could still be waiting beyond the page.
    const status = new Map(found.map((p) => [p.id, p.status]));
    const answered = [...restore.current.keys()].filter((id) =>
      status.has(id) ? status.get(id) !== "pending" : !capped);
    for (const id of answered) restore.current.delete(id);
    if (answered.length) setEdits((was) => {
      const next = { ...was };
      for (const id of answered) delete next[id];
      return next;
    });
  }, []);
  const { cards, add, change: updateCard, load, failed, notes } = useCards(mock, null, reconcileEdits);
  // Only the current sort owns the box. Keep its words in memory for immediate Undo.
  const batch = useRef<{ text: string; ids: Set<string>; pending: Set<string> } | null>(null);
  function change(next: Proposal) {
    // The reply can outlive this screen. Clear only the edit that was actually submitted.
    const draft = drafts?.capture;
    if (drafts && draft?.edits && next.status === "accepted" && edits[next.id] && draft.edits[next.id] === edits[next.id]) {
      const remaining = { ...draft.edits };
      delete remaining[next.id];
      keepDraft(drafts, { ...draft, edits: remaining });
    }
    const current = batch.current;
    if (current?.ids.has(next.id)) {
      if (next.status === "accepted") {
        current.pending.delete(next.id);
        if (!current.pending.size) {
          const kept = drafts?.capture;
          if (drafts && kept?.noteId === noteId && kept.text === current.text) {
            keepDraft(drafts, { ...kept, text: "" });
          }
          set(words => words === current.text ? "" : words);
        }
      } else if (next.status === "undone") {
        if (!current.pending.size) set(words => words || current.text);
        current.pending.add(next.id);
      }
    }
    updateCard(next);
  }
  const [modelFailed, setModelFailed] = useState(false);
  const [sorting, setSorting] = useState(false);
  const [sorted, setSorted] = useState<{ ids: string[]; later: string[]; answeredBy?: string }>();
  const [result, setResult] = useState<string[] | null>(null);
  const [hold, setHold] = useState(false);
  const [pins, setPins] = useState<Record<string, CardPlace>>({});
  const [staleNote, setStaleNote] = useState(false);
  const staleIds = useRef(new Set<string>());
  const cardsRef = useRef(cards);
  cardsRef.current = cards;
  const [reply, setReply] = useState<string>();
  const [help, setHelp] = useState<"typing" | "closed" | "send">("typing");
  const box = useRef<HTMLTextAreaElement>(null);
  const mapBtn = useRef<HTMLButtonElement>(null);
  const mapClosed = useRef(false);
  const latest = useRef(text);
  latest.current = text;
  const heard = useRef("");
  const [field, setField] = useState<HTMLTextAreaElement | null>(null);
  const [StylePick, setStylePick] = useState<((props: { initial: Element }) => ReactNode) | null>(null);
  const [styleFailed, setStyleFailed] = useState(false);
  const gate = useHelpGate();
  const worried = gate.read(text);
  const rowHelp = useReviewHelp(reviewing ? rows : [], worried ? undefined : text);
  const tooLong = text.length > MAX_TEXT;
  const [entryStart] = useState(() => cal.startOfDay(day));
  const grouped = groupCards(cards, result, entryStart);
  const { before, fresh, decided } = holdPlaces(grouped, cards, pins);
  const beforeCount = `${before.length}${full ? " or more" : ""}`;
  useLayoutEffect(() => {
    let previous: Record<string, CardPlace> = {};
    const sync = () => {
      if (restore.current.size) restoreEdits(restore.current);
      const open = pinsNow();
      const closed = Object.keys(previous).filter((id) => !open[id]);
      if (closed.length || Object.keys(open).some((id) => previous[id] !== open[id])) {
        previous = open;
        setPins(open);
      }
      if (closed.length) setEdits((was) => {
        const next = { ...was };
        for (const id of closed) delete next[id];
        return next;
      });
      for (const id of closed) staleIds.current.delete(id);
      if (!staleIds.current.size) setStaleNote(false);
      if (!changedCardForm()) setHold(false);
    };
    const remember = (event: Event) => {
      const field = event.target;
      if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return;
      const form = field.form;
      const id = form?.closest<HTMLElement>("li[data-id]")?.dataset.id;
      if (!form || !id || !field.closest(".capture-cards, .capture-from-before")) return;
      const fields: Record<string, string> = {};
      for (const item of form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea")) {
        if (item.value !== item.defaultValue) fields[item.name] = item.value;
      }
      setEdits((was) => {
        const next = { ...was };
        if (Object.keys(fields).length) next[id] = fields;
        else delete next[id];
        return next;
      });
      if (!changedCardForm()) setHold(false);
    };
    const stopSave = (event: Event) => {
      const form = event.target;
      if (!(form instanceof HTMLFormElement)) return;
      const id = (form.closest("li") as HTMLElement | null)?.dataset.id;
      if (!id || !staleIds.current.has(id)) return;
      event.preventDefault();
      event.stopPropagation();
      setStaleNote(true);
    };
    sync();
    const observer = new MutationObserver(sync);
    // The workspace disables its fieldset while saving. Restore when it becomes usable again.
    observer.observe(document.body, { childList: true, subtree: true, attributeFilter: ["disabled"] });
    document.addEventListener("input", remember);
    document.addEventListener("submit", stopSave, true);
    return () => {
      observer.disconnect();
      document.removeEventListener("input", remember);
      document.removeEventListener("submit", stopSave, true);
    };
  }, []);
  function stopForOpenCard() {
    const form = changedCardForm();
    if (!form) {
      setHold(false);
      return false;
    }
    setHold(true);
    showOpenCard(form);
    return true;
  }
  // Keep the original independently of model output and later decisions on individual cards.
  async function saveOriginal() {
    if (!keep || saved) return;
    await create("notes", { title: "Brain dump", body: text, pageType: "brain-dump" }, noteId);
    setSaved(true);
  }
  const original = saved && (
    <div className="line">
      <output>Original saved in Pages.</output>
      <To screen="page" id={noteId}>Open original in Pages</To>
    </div>
  );
  function trySort() {
    if (worried) return setHelp("send");
    if (stopForOpenCard()) return;
    void sort();
  }
  async function sort() {
    setPins(pinsNow());
    setResult([]);
    setModelFailed(false);
    setSorting(true);
    setSorted(undefined);
    try {
      await saveOriginal();
      const out = await callFlow<Found & { later: string[]; answeredBy?: string; help?: string; modelFailed?: boolean }>("capture", "split", {
        text,
        timeZone: cal.timeZone,
      });
      setReply(out.help);
      if (out.help) return;
      if (!Array.isArray(out.later) || !Array.isArray(out.proposals)) fail("unavailable");
      setModelFailed(!!out.modelFailed);
      const held = pinsNow();
      setPins(held);
      for (const next of out.proposals) {
        const was = cardsRef.current.find((p) => p.id === next.id);
        if (was && held[next.id] && cardMovedOn(was, shownProposal(next))) staleIds.current.add(next.id);
      }
      add(out, entryStart);
      const ids = out.proposals.map((p) => p.id);
      // A partial sort or a separate task review can still contain unsaved words.
      batch.current = !out.modelFailed && !out.later.length && !rows.length && latest.current === text
        ? { text, ids: new Set(ids), pending: new Set(ids) } : null;
      setResult(ids);
      setSorted({ ids, later: out.later, answeredBy: out.answeredBy });
    } catch (error) {
      setModelFailed(true);
      run(() => Promise.reject(error));
    } finally {
      setSorting(false);
    }
  }
  function acceptAll(ids: string[]) {
    const person = openPerson();
    run(async () => {
      for (const id of ids) {
        const out = await callFlow<{ proposal: Proposal }>("capture", "proposals.accept", { id }, undefined, undefined, person);
        change(out.proposal);
      }
    });
  }
  function edit(next: string) {
    gate.reset();
    setHelp("typing");
    if (next !== text) {
      batch.current = null;
      setNoteId(uuid());
      setSaved(false);
    }
    set(next);
    if (!next) propose([]);
    setSorted(undefined);
  }
  const holdBox = (node: HTMLTextAreaElement | null) => {
    box.current = node;
    setField((was) => (was === node ? was : node));
  };
  const voice = useVoice((words) => {
    if (!words || words === heard.current) return;
    heard.current = words;
    edit([latest.current, words].filter(Boolean).join("\n"));
  });
  if (!voice.listening) heard.current = "";
  useEffect(() => voice.stop, [voice.stop]);
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_TEMPO_PART_STYLE !== "1") return;
    let live = true;
    void import("../parts/style/Selection")
      .then((mod) => {
        if (live) setStylePick(() => mod.default);
      })
      .catch(() => {
        if (live) setStyleFailed(true);
      });
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    if (!mapping && mapClosed.current) mapBtn.current?.focus();
    if (mapping) mapClosed.current = true;
  }, [mapping]);
  const showHelp = worried && help !== "closed";
  const tools = !showHelp && screen === "dump" && !mock;
  const partsOn =
    process.env.NEXT_PUBLIC_TEMPO_PART_MAP === "1" ||
    process.env.NEXT_PUBLIC_TEMPO_PART_MESSAGES === "1" ||
    process.env.NEXT_PUBLIC_TEMPO_PART_STYLE === "1";
  const dump = !reviewing ? (
      <div className="capture-layout">
        <div className="capture stack">
          <Spoken off={sorting}>
          <div data-style-host="">
          <Area
            ref={holdBox}
            label="What’s on your mind?"
            rows={cards.length || showHelp ? 5 : 12}
            placeholder="Everything. Any order. Fragments are fine."
            value={text}
            readOnly={sorting}
            aria-describedby={tooLong ? "capture-long" : undefined}
            onChange={(e) => edit(e.target.value)}
          />
          </div>
          </Spoken>
          {showHelp && (
            <Help line={worried.line} hint={worried.hint} close={() => { gate.close(worried); setHelp("closed"); box.current?.focus(); }} typing={help === "typing"}>
              <p>Your text stays here. It was not sent to the AI.</p>
              {hold && <output>{holdSort}</output>}
            </Help>
          )}
          {!dictation && (tools || voice.listening) && partsOn && voice.canTalk && (
            <Button
              disabled={sorting}
              onClick={() => {
                void voice.talk();
              }}
            >
              {voice.listening ? "Stop listening" : "Speak"}
            </Button>
          )}
          {!dictation && tools && partsOn && voice.error && <p role="alert">Voice is unavailable. You can still type.</p>}
          {MapKit && tools &&
            <Button ref={mapBtn} disabled={sorting} onClick={() => !stopForOpenCard() && openMap(true)}>Mind map and tools</Button>}
          {tools && <MessagesDoor owner={uid} draft={text} edit={edit} locked={sorting} />}
          {tools && StylePick && field && <StylePick initial={field} />}
          {tools && styleFailed && <p role="alert">Style could not open. You can still write here.</p>}
          <div className="capture-actions">
            {screen === "dump" && (
              <Label>
                <Checkbox checked={keep} disabled={sorting} onCheckedChange={(checked) => toggle(checked === true)} />
                Also keep the original as a note
              </Label>
            )}
            <Button
              className={mock ? "primary" : "text"}
              disabledReason={sorting ? "" : "Write something first."}
              disabled={!text.trim() || sorting}
              onClick={() => {
                if (stopForOpenCard()) return;
                if (worried) return setHelp("send");
                propose(replan(text, planDay, rows));
                review(true);
              }}
            >
              Review tasks
            </Button>
            {!mock && !showHelp && (
              <Button
                className={Object.keys(pins).length ? undefined : "primary"}
                disabled={!text.trim() || tooLong || sorting || !!sorted}
                disabledReason={!text.trim() ? "Write something first." : ""}
                onClick={trySort}
              >
                {sorting ? "Sorting…" : "Sort it for me"}
              </Button>
            )}
          </div>
          {original}
          <p className="quiet">Review tasks makes one task per line for today.</p>
          {tooLong && (
            <p id="capture-long">
              This is a lot at once. Sort the first part, then the rest. {MAX_TEXT} characters fit.
            </p>
          )}
          <ReplyHelp text={reply} />
          {modelFailed && <HelpDoor failure />}
          {!showHelp && hold && <output>{holdSort}</output>}
          {!showHelp && staleNote && <output>{staleSort}</output>}
          {sorting && <Loading rows={2}>Reading your words. This can take a minute.</Loading>}
          <output>{sorted && sortedWords(sorted.ids, cards)}</output>
          {sorted?.answeredBy && !cards.some(p => sorted.ids.includes(p.id) && p.answeredBy) && <output className="answer-label">{sorted.answeredBy}</output>}
          {!!sorted?.later.length && (
            <div>
              <h2>Left as it is</h2>
              <p className="quiet">These have no card. Add a word or two and sort again, if you want.</p>
              <ul>
                {sorted.later.map((line, i) => (
                  <li key={`${i} ${line}`} dir="auto">
                    {line}
                  </li>
                ))}
              </ul>
              {!!sorted.ids.length && (
                <Button onClick={() => edit(sorted.later.join("\n"))}>Keep only these in the box</Button>
              )}
            </div>
          )}
          {!!text && !!sorted?.ids.length && !sorted.later.length && (
            <Button onClick={() => edit("")}>Clear the box</Button>
          )}
        </div>
        <output className="sr-only" aria-live="polite" aria-atomic="true">
          {before.length > 0 && `Cards in From before: ${beforeCount}.`}
        </output>
        <div className="capture-results stack">
          {failed && (
            <Empty data-state="error">
              <EmptyHeader role="status">
                <EmptyDescription>Couldn’t load the cards that wait for you. They are safe.</EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button onClick={() => load()}>Try again</Button>
              </EmptyContent>
            </Empty>
          )}
          {!!fresh.length && (
            <Cards
              cards={fresh}
              change={change}
              notes={notes}
              hasBefore={!!before.length}
              accept={acceptAll}
              editing={Object.keys(pins).filter((id) => pins[id] === "fresh")}
            />
          )}
          {full && <p className="quiet">Older cards may appear as you answer these and reload.</p>}
          <FromBefore cards={before} change={change} notes={notes} count={beforeCount} />
          {!!decided.length && (
            <section>
              <h2>Earlier decisions</h2>
              {decided.map((p) => (
                <div key={p.id}>
                  <ProposalCard proposal={p} area="capture" onChange={change} />
                  {p.answeredBy && <div className="answer-label">{p.answeredBy}</div>}
                  <ReplyHelp text={p.why} quoted />
                </div>
              ))}
              {decided.some((p) => p.status === "accepted") && <To screen="today">Go to Today</To>}
            </section>
          )}
        </div>
      </div>
    ) : null;
  if (!reviewing) {
    if (MapKit && mapping && !mock && screen === "dump")
      return (
        <Hold fail={<>{dump}<p role="alert">The map could not open. You can still write here.</p></>}>
          <Suspense
            fallback={
              <>
                {dump}
                <Loading>Opening your map…</Loading>
              </>
            }
          >
            <MapKit key={uid} draft={text} write={edit} close={() => openMap(false)} />
          </Suspense>
        </Hold>
      );
    return dump;
  }
  return (
    <section>
      <h2>{planDay === day ? "Review for today" : `Review for ${longDate.format(new Date(planDay))}`}</h2>
      <TaskReview help={rowHelp} rows={rows} change={propose} capture />
      {original}
      <Button
        className="primary"
        disabled={rowHelp.blocked || !!invalidPlan(rows)}
        disabledReason={rowHelp.blocked ? "Check the task text before saving." : invalidPlan(rows)}
        onClick={() =>
          run(
            async () => {
              await saveOriginal();
              const result = await client.addPlan(
                uid,
                planItems(rows, cal)
              );
              if (
                result.length !== accepted.length ||
                result.some((id, i) => id !== accepted[i].id)
              )
                fail("unconfirmed");
            },
            () => {
              if (drafts) {
                keepDraft(drafts, {
                  text: "", rows: [], keep: false, noteId: uuid(), planDay: day, saved: false,
                  edits: drafts.capture?.edits,
                });
              }
              go("tasks");
            }
          )
        }
      >
        Add to plan ({accepted.length})
      </Button>
      <Button
        onClick={() => {
          setNoteId(uuid());
          setSaved(false);
          review(false);
        }}
      >
        Start over
      </Button>
    </section>
  );
}
