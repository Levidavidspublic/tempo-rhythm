import { useEffect, useState } from "react";
import { callFlow } from "@/lib/insforge/flow/operations";
import { type Fields, fail, type Row, reason } from "@/lib/insforge/flow/contract";
import { BringIn } from "@/lib/self/BringIn";
import { callSelf, type HeldNote } from "@/lib/self/client";
import { reviewMemories } from "@/lib/self/review";
import { Area, Button, Empty, Field, Form, Select, To, useFlow, value } from "./ui";

type Source = NonNullable<Fields["memories"]["source"]>;
// The help screens (Coach.tsx) and the search below read a text through this. It is no rule for the import: there the
// database says what is the same (lib/self/review.ts).
export const normalize = (line: string) =>
  line.normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase();
/** The list in practice, which has no database: a line that is here already can't be kept a second time. */
export function candidates(raw: string, source: Source, memories: { content: string }[]) {
  const known = new Set(memories.map((m) => normalize(m.content)));
  return reviewMemories(raw, source).map((c) => {
    const key = normalize(c.content);
    const duplicate = known.has(key);
    known.add(key);
    return duplicate ? { ...c, duplicate, selected: false } : c;
  });
}
function memory(content: string, source: Source | null): Fields["memories"] {
  if (!content.trim() || content.length > 2000) fail("validation");
  return {
    content,
    source,
    sector: "general",
    salience: 1,
    decayRate: 0,
    lastAccessed: Date.now(),
    accessCount: 0,
    importedAt: source ? Date.now() : null,
  };
}
function exportLocal(rows: Row<"memories">[]) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([rows.map((r) => `- ${r.content}`).join("\n")], { type: "text/markdown" })
  );
  a.download = "tempo-memory.md";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
/** A line that the coach's guard holds back says so, with what took the place of the old fact it repeats. */
export function HeldBack({ note }: { note: HeldNote }) {
  return (
    <p className="self-held">
      The coach doesn’t use this line.{" "}
      {note.old === null ? (
        "It repeats something you changed or forgot."
      ) : (
        <>
          It repeats “<bdi>{note.old}</bdi>”, which you{" "}
          {note.now === null ? "asked to forget" : <>changed to “<bdi>{note.now}</bdi>”</>}.
        </>
      )}{" "}
      Correct it here to use it again.
    </p>
  );
}
function useHeld() {
  const { mock, screen, rows } = useFlow();
  const [state, set] = useState<{ held: HeldNote[]; unknown: boolean }>({ held: [], unknown: false });
  useEffect(() => {
    if (mock || screen !== "memory" || !rows.memories) return;
    let live = true;
    callSelf<typeof state>("held").then(
      (out) => live && set(out),
      () => live && set({ held: [], unknown: true })
    );
    return () => {
      live = false;
    };
  }, [mock, screen, rows.memories]);
  return state;
}
/** Practice has no server: one box, one memory on each line, saved row by row in the browser. */
function PracticeImport() {
  const { rows, create, run, memoryReview: review, setMemoryReview: show } = useFlow();
  const [count, report] = useState("");
  return (
    <>
      <To screen="memory" />
      <output>{count}</output>
      {!review.length ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            show(
              candidates(
                value(data, "sourceText"),
                value(data, "source") as Source,
                rows.memories
              )
            );
            e.currentTarget.reset();
          }}
        >
          <Select
            label="Source"
            name="source"
            items={{
              chatgpt: "ChatGPT",
              claude: "Claude",
              grok: "Grok",
              other: "Other",
            }}
          />
          <Area required label="One memory per line" name="sourceText" />
          <Button className="primary" type="submit">
            Review
          </Button>
        </form>
      ) : (
        <>
          {review.map((item) => (
            <label key={item.id}>
              <input
                type="checkbox"
                disabled={item.duplicate || item.content.length > 2000}
                checked={item.selected}
                onChange={() =>
                  show(review.map((x) => (x === item ? { ...x, selected: !x.selected } : x)))
                }
              />
              <bdi>{item.content}</bdi> · {item.source}{" "}
              {item.duplicate
                ? "(duplicate)"
                : item.content.length > 2000
                  ? "(too long)"
                  : ""}
            </label>
          ))}
          <Button
            className="primary"
            disabled={!review.some((x) => x.selected)}
            onClick={() =>
              run(async () => {
                const selected = review.filter((x) => x.selected);
                let done = 0;
                try {
                  for (const item of selected) {
                    // A reload after an unconfirmed write may already contain this ID.
                    const saved = rows.memories.find((row) => row._id === item.id);
                    if (saved) {
                      if (saved.content !== item.content || saved.source !== item.source)
                        fail("conflict");
                    } else {
                      await create("memories", memory(item.content, item.source), item.id);
                    }
                    done++;
                    show((current) => current.filter((entry) => entry.id !== item.id));
                  }
                  show([]);
                } finally {
                  report(`Completed ${done} / ${selected.length}`);
                }
              })
            }
          >
            Keep selected
          </Button>
          <Button onClick={() => show([])}>Discard</Button>
        </>
      )}
    </>
  );
}
export function Memories() {
  const {
    rows,
    mock,
    screen,
    create,
    remove,
    run,
    update,
  } = useFlow();
  const { held, unknown } = useHeld();
  const [q, set] = useState("");
  const [count, report] = useState("");
  async function batch<T>(items: T[], action: (x: T) => Promise<unknown>) {
    let done = 0;
    try {
      for (const item of items) {
        try {
          await action(item);
          done++;
        } catch (e) {
          if (["session", "approval", "forbidden", "unconfirmed", "rate-limit"].includes(reason(e)))
            throw e;
        }
      }
    } finally {
      report(`${"Completed " + done} / ${items.length}`);
    }
  }
  if (screen === "importMemory") return mock ? <PracticeImport /> : <BringIn />;
  // Practice has no server. There an edit changes the row, and no history is kept.
  const remember = (content: string, old?: Row<"memories">) => {
    if (!mock) return callFlow("coach", "remember", { content, ...(old ? { replaces: old._id } : {}) });
    return old ? update("memories", old._id, { content }) : create("memories", memory(content, null));
  };
  const filtered = rows.memories.filter((m) => normalize(m.content).includes(normalize(q)));
  return (
    <>
      <p className="quiet">
        This is what Tempo knows about you. The coach uses it in every chat. Correct a line when it changes, or forget it.
      </p>
      <Form
        clear
        className="line"
        label="Remember"
        submit={(d) => remember(value(d, "content"))}
      >
        <Field required maxLength={2000} name="content" label="New memory" />
      </Form>
      <div className="line">
        <To screen="importMemory">Bring in memories, words and skills</To>
        <Button onClick={() => exportLocal(rows.memories)}>
          Export Markdown
        </Button>
        <Button
          disabled={!rows.memories.length}
          onClick={() => {
            if (confirm("Forget all memories?"))
              run(() => batch(rows.memories, (m) => remove("memories", m._id)));
          }}
        >
          Forget all
        </Button>
      </div>
      <output>{count}</output>
      <Field
        type="search"
        label="Search"
        value={q}
        onChange={(e) => set(e.target.value)}
      />
      {unknown && <p role="alert">I couldn’t check which lines the coach uses. Reload to try again.</p>}
      {!filtered.length && <Empty />}
      {filtered.map((m) => (
        <section key={m._id}>
          {held.filter((note) => note.id === m._id).map((note) => (
            <HeldBack key={note.id} note={note} />
          ))}
          <Form
            primary={false}
            label="Save correction"
            submit={(d) => remember(value(d, "text"), m)}
          >
            <Area
              label="Memory"
              required
              name="text"
              rows={2}
              maxLength={2000}
              defaultValue={m.content}
            />
          </Form>
          <Button
            onClick={() => {
              if (confirm("Forget this memory?"))
                run(() => remove("memories", m._id));
            }}
          >
            Forget
          </Button>
        </section>
      ))}
    </>
  );
}
