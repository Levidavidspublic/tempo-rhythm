import { useContext, useLayoutEffect, useState } from "react";
import { fail, uuid } from "@/lib/insforge/flow/contract";
import { Drafts } from "./Pages";
import { Area, Button, Field, useFlow } from "./ui";

export type CaptureDraft = {
  text: string;
  rows: { id: string; sourceLine: string; title: string; decision: "keep" | "drop" }[];
  keep: boolean;
  noteId: string;
  saved: boolean;
  planDay: string;
};

export function Capture() {
  const { day, create, client, uid, cal, run, go, screen } = useFlow();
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
  if (!rows.length)
    return (
      <section className="capture">
        <p className="quiet">
          One thought per line. Review before adding anything.
        </p>
        <Area
          label="What’s on your mind?"
          rows={8}
          value={text}
          onChange={(e) => set(e.target.value)}
        />
        {screen === "dump" && (
          <label>
            <input type="checkbox" checked={keep} onChange={(e) => toggle(e.target.checked)} />
            Also keep the original as a note
          </label>
        )}
        <Button
          className="primary"
          disabled={!text.trim()}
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
      </section>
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
