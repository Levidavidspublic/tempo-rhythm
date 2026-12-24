import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { fail, type Proposal, uuid } from "@/lib/insforge/flow/contract";
import { shift } from "@/lib/insforge/flow/dates";
import { callFlow } from "@/lib/insforge/flow/operations";
import { Drafts } from "./Pages";
import { crisis } from "./Personal";
import { ProposalCard } from "./ProposalCard";
import { Area, Button, Field, To, useFlow } from "./ui";

export type CaptureDraft = {
  text: string;
  rows: { id: string; sourceLine: string; title: string; decision: "keep" | "drop" }[];
  keep: boolean;
  noteId: string;
  saved: boolean;
  planDay: string;
};

const MAX_TEXT = 20000;

/** The day a task is for, in words. The card itself does not show it. */
export function dayWords({ kind, payload }: Proposal, today: string) {
  if (kind !== "task" || payload.taskId) return null;
  const { doOn } = payload;
  if (typeof doOn !== "string") return "No day yet";
  if (doOn === today) return "For today";
  return doOn === shift(today, 1) ? "For tomorrow" : `For ${doOn}`;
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
export function useCards(off: boolean, id: string | null = null) {
  const [cards, set] = useState<Proposal[]>([]);
  const [failed, setFailed] = useState(false);
  const add = useCallback((more: Proposal[]) => set((shown) => addCards(shown, more)), []);
  const turn = useRef(0);
  /** `fresh` drops the waiting cards on the screen first, because newer ones took their place. */
  const load = useCallback(async (fresh = false) => {
    if (off) return;
    const mine = ++turn.current;
    type Found = { proposals: Proposal[] };
    try {
      // One after the other: a card that is accepted between the two is then in both, never in neither.
      const waiting = await callFlow<Found>("capture", "proposals.list", { status: "pending", from: { area: "capture", id } });
      const undoable = await callFlow<Found>("capture", "undoable", { id });
      if (mine !== turn.current) return;
      const found = openCards(waiting.proposals, undoable.proposals, Date.now());
      set((shown) => addCards(fresh ? shown.filter((p) => p.status !== "pending") : shown, found));
      setFailed(false);
    } catch {
      if (mine === turn.current) setFailed(true);
    }
  }, [off, id]);
  useEffect(() => void load(), [load]);
  const change = (next: Proposal) =>
    set((shown) => shown.map((p) => (p.id === next.id ? next : p)));
  return { cards, add, change, load, failed };
}

function Cards({
  cards,
  change,
  already,
  ticks,
  onTick,
  onAcceptAll,
}: Pick<ReturnType<typeof useCards>, "cards" | "change"> & {
  already?: Record<string, string>;
  ticks?: Record<string, boolean>;
  onTick?: (id: string, on: boolean) => void;
  onAcceptAll?: () => void;
}) {
  const { day } = useFlow();
  if (!cards.length) return null;
  const left = cards.filter((p) => p.status === "pending").length;
  const noted = already ?? {};
  const chosen = ticks ?? {};
  return (
    <section className="capture-cards" aria-labelledby="capture-cards">
      <h2 id="capture-cards">Your cards</h2>
      <output className="quiet">
        {left
          ? `Waiting for your yes: ${left}. Only what you accept is saved.`
          : "Nothing is waiting. You went through all of them."}
      </output>
      {onAcceptAll && left > 0 && (
        <Button className="primary" onClick={onAcceptAll}>
          Accept all
        </Button>
      )}
      <ul>
        {cards.map((p) => (
          <li key={p.id} data-id={p.id}>
            {dayWords(p, day) && <small>{dayWords(p, day)}</small>}
            {noted[p.id] && p.status === "pending" && <p>{alreadyNote(noted[p.id])}</p>}
            {onTick && p.status === "pending" && (
              <label>
                <input
                  type="checkbox"
                  checked={chosen[p.id] ?? startsTicked(p.id, noted)}
                  onChange={(e) => onTick(p.id, e.target.checked)}
                />
                Save this
              </label>
            )}
            <ProposalCard proposal={p} area="capture" onChange={change} />
          </li>
        ))}
      </ul>
      {cards.some((p) => p.status === "accepted") && <To screen="today">Go to Today</To>}
    </section>
  );
}

function FromBefore({
  cards,
  change,
}: Pick<ReturnType<typeof useCards>, "cards" | "change">) {
  const { day } = useFlow();
  if (!cards.length) return null;
  return (
    <details className="capture-from-before">
      <summary>{`From before (${cards.length})`}</summary>
      <ul>
        {cards.map((p) => (
          <li key={p.id}>
            {dayWords(p, day) && <small>{dayWords(p, day)}</small>}
            <ProposalCard proposal={p} area="capture" onChange={change} />
          </li>
        ))}
      </ul>
    </details>
  );
}

export function Capture() {
  const { day, create, client, uid, cal, run, go, screen, mock } = useFlow();
  const drafts = useContext(Drafts);
  const [initial] = useState(() => drafts?.capture);
  const [text, set] = useState(initial?.text ?? "");
  const [rows, propose] = useState<CaptureDraft["rows"]>(initial?.rows ?? []);
  const [keep, toggle] = useState(initial?.keep ?? false);
  const [noteId, setNoteId] = useState(() => initial?.noteId ?? uuid());
  const [planDay] = useState(initial?.planDay ?? day);
  const [saved, setSaved] = useState(initial?.saved ?? false);
  useLayoutEffect(() => {
    if (!drafts) return;
    if (text || rows.length) {
      drafts.capture = { text, rows, keep, noteId, planDay, saved };
    } else {
      drafts.capture = undefined;
    }
    drafts.flush();
  }, [drafts, text, rows, keep, noteId, planDay, saved]);
  const accepted = rows.filter((r) => r.decision === "keep");
  const { cards, add, change, load, failed } = useCards(mock);
  const [sorting, setSorting] = useState(false);
  const [sorted, setSorted] = useState<{ ids: string[]; later: string[] }>();
  const [held, setHeld] = useState<string[] | null>(null);
  const [already, setAlready] = useState<Record<string, string>>({});
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const worried = crisis(text);
  const tooLong = text.length > MAX_TEXT;
  const before = fromBeforeCards(cards, held);
  const fresh = newResultCards(cards, held);
  // Not through run(): it would say "Saved", and sorting saves nothing.
  async function sort() {
    setHeld(cards.filter((p) => p.status === "pending").map((p) => p.id));
    setSorting(true);
    setSorted(undefined);
    try {
      const out = await callFlow<{
        proposals: Proposal[];
        later: string[];
        already?: { id: string; title: string }[];
      }>("capture", "split", {
        text,
        timeZone: cal.timeZone,
      });
      add(out.proposals);
      // Cards that came back as this result stay in the new list. Only ones that did not come back stay under From before.
      setHeld((was) => (was ?? []).filter((id) => !out.proposals.some((p) => p.id === id)));
      const notes = Object.fromEntries((out.already ?? []).map((row) => [row.id, row.title]));
      setAlready(notes);
      setTicks((was) => {
        const next = { ...was };
        for (const p of out.proposals) if (next[p.id] === undefined) next[p.id] = startsTicked(p.id, notes);
        return next;
      });
      setSorted({ ids: out.proposals.map((p) => p.id), later: out.later });
    } catch (error) {
      run(() => Promise.reject(error));
    } finally {
      setSorting(false);
    }
  }
  async function acceptAll() {
    const ids = tickedToSave(
      fresh.filter((p) => p.status === "pending").map((p) => p.id),
      ticks
    );
    run(async () => {
      for (const id of ids) {
        const out = await callFlow<{ proposal: Proposal }>("capture", "proposals.accept", { id });
        change(out.proposal);
      }
    });
  }
  function edit(next: string) {
    set(next);
    setSorted(undefined);
  }
  if (!rows.length)
    return (
      <>
        <section className="capture">
          <p className="quiet">Everything. Any order. Fragments are fine.</p>
          <Area
            label="What’s on your mind?"
            rows={8}
            value={text}
            readOnly={sorting}
            aria-describedby={tooLong ? "capture-long" : undefined}
            onChange={(e) => edit(e.target.value)}
          />
          {tooLong && (
            <p id="capture-long">
              This is a lot at once. Sort the first part, then the rest. {MAX_TEXT} characters fit.
            </p>
          )}
          {worried ? (
            <div role="alert">
              <h2>Help is available</h2>
              <p>
                If you are in danger or thinking of hurting yourself, contact your local emergency
                number now. Reach out to someone you trust. In Israel, call 101 for an emergency or
                1201 for emotional support.
              </p>
              <p>Your text stays here. It was not sent to the AI.</p>
            </div>
          ) : (
            !mock && (
              <Button
                className="primary"
                disabled={!text.trim() || tooLong || sorting || !!sorted}
                onClick={sort}
              >
                {sorting ? "Sorting…" : "Sort it for me"}
              </Button>
            )
          )}
          <output>
            {sorting && "Reading your words. This can take a minute."}
            {sorted && sortedWords(sorted.ids, cards)}
          </output>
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
          {!!sorted?.ids.length && !sorted.later.length && (
            <Button onClick={() => edit("")}>Clear the box</Button>
          )}
          <div className="capture-lines">
            <p className="quiet">Or split it yourself: one line, one task for today.</p>
            {screen === "dump" && (
              <label>
                <input type="checkbox" checked={keep} onChange={(e) => toggle(e.target.checked)} />
                Also keep the original as a note
              </label>
            )}
            <Button
              className={mock ? "primary" : undefined}
              disabled={!text.trim() || sorting}
              onClick={() =>
                propose(
                  text
                    .split(/\r?\n/)
                    .filter((s) => s.trim())
                    .map((sourceLine) => ({
                      id: uuid(),
                      sourceLine,
                      title: sourceLine.trim(),
                      decision: "keep",
                    }))
                )
              }
            >
              Review tasks
            </Button>
          </div>
        </section>
        {failed && (
          <p className="line">
            Couldn’t load the cards that wait for you. They are safe.
            <Button onClick={() => load()}>Try again</Button>
          </p>
        )}
        <Cards
          cards={fresh}
          change={change}
          already={already}
          ticks={ticks}
          onTick={held ? (id, on) => setTicks((was) => ({ ...was, [id]: on })) : undefined}
          onAcceptAll={held ? acceptAll : undefined}
        />
        <FromBefore cards={before} change={change} />
      </>
    );
  return (
    <section>
      <h2>{planDay === day ? "Review for today" : `Review for ${planDay}`}</h2>
      {rows.map((r, i) => (
        <div className="row proposal" key={r.id}>
          <Field
            label={String(i + 1)}
            disabled={r.decision === "drop"}
            maxLength={500}
            value={r.title}
            onChange={(e) =>
              propose(rows.map((x) => (x === r ? { ...r, title: e.target.value } : x)))
            }
          />
          <Button
            onClick={() =>
              propose(
                rows.map((x) =>
                  x === r ? { ...r, decision: x.decision === "keep" ? "drop" : "keep" } : x
                )
              )
            }
          >
            {r.decision === "keep" ? "Drop" : "Restore"}
          </Button>
        </div>
      ))}
      {saved && <output>Original note saved.</output>}
      <Button
        className="primary"
        disabled={
          !accepted.length ||
          accepted.length > 100 ||
          accepted.some((r) => !r.title.trim() || r.title.length > 500)
        }
        onClick={() =>
          run(
            async () => {
              if (keep && !saved) {
                await create(
                  "notes",
                  { title: "Brain dump", body: text, pageType: "brain-dump" },
                  noteId
                );
                setSaved(true);
              }
              const result = await client.addPlan(
                uid,
                accepted.map((r) => ({ id: r.id, title: r.title.trim(), dueAt: cal.at(planDay) }))
              );
              if (
                result.length !== accepted.length ||
                result.some((id, i) => id !== accepted[i].id)
              )
                fail("unconfirmed");
            },
            () => {
              if (drafts) {
                drafts.capture = undefined;
                drafts.flush();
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
          propose([]);
        }}
      >
        Start over
      </Button>
    </section>
  );
}
