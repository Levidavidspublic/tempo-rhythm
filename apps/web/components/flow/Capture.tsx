import { useCallback, useContext, useEffect, useLayoutEffect, useState } from "react";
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

/** The cards from this and earlier sorting. They wait in the database, so a reload keeps them. */
function useCards(off: boolean) {
  const [cards, set] = useState<Proposal[]>([]);
  const [failed, setFailed] = useState(false);
  const add = useCallback((more: Proposal[]) => set((shown) => addCards(shown, more)), []);
  const load = useCallback(async () => {
    if (off) return;
    try {
      const from = { area: "capture", id: null };
      const out = await callFlow<{ proposals: Proposal[] }>("capture", "proposals.list", { status: "pending", from });
      add(out.proposals);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [off, add]);
  useEffect(() => void load(), [load]);
  const change = (next: Proposal) =>
    set((shown) => shown.map((p) => (p.id === next.id ? next : p)));
  return { cards, add, change, load, failed };
}

function Cards({ cards, change }: Pick<ReturnType<typeof useCards>, "cards" | "change">) {
  const { day } = useFlow();
  if (!cards.length) return null;
  const left = cards.filter((p) => p.status === "pending").length;
  return (
    <section className="capture-cards" aria-labelledby="capture-cards">
      <h2 id="capture-cards">Your cards</h2>
      <p className="quiet" role="status">
        {left
          ? `Waiting for your yes: ${left}. Only what you accept is saved.`
          : "Nothing is waiting. You went through all of them."}
      </p>
      <ul>
        {cards.map((p) => (
          <li key={p.id}>
            {dayWords(p, day) && <small>{dayWords(p, day)}</small>}
            <ProposalCard proposal={p} area="capture" onChange={change} />
          </li>
        ))}
      </ul>
      {cards.some((p) => p.status === "accepted") && <To screen="today">Go to Today</To>}
    </section>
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
  const [sorted, setSorted] = useState<{ cards: number; later: string[] }>();
  const worried = crisis(text);
  const tooLong = text.length > MAX_TEXT;
  // Not through run(): it would say "Saved", and sorting saves nothing.
  async function sort() {
    setSorting(true);
    setSorted(undefined);
    try {
      const out = await callFlow<{ proposals: Proposal[]; later: string[] }>("capture", "split", {
        text,
        timeZone: cal.timeZone,
      });
      add(out.proposals);
      setSorted({ cards: out.proposals.length, later: out.later });
    } catch (error) {
      run(() => Promise.reject(error));
    } finally {
      setSorting(false);
    }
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
          <div role="status">
            {sorting && <p>Reading your words. This can take a minute.</p>}
            {sorted && (
              <p>
                {sorted.cards
                  ? "Sorted. Your cards are below. Nothing is saved yet."
                  : "No cards this time. Your words are still here."}
              </p>
            )}
          </div>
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
              {!!sorted.cards && (
                <Button onClick={() => edit(sorted.later.join("\n"))}>Keep only these in the box</Button>
              )}
            </div>
          )}
          {!!sorted?.cards && !sorted.later.length && (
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
            <Button onClick={load}>Try again</Button>
          </p>
        )}
        <Cards cards={cards} change={change} />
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
