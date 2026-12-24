import { useState } from "react";
import { callFlow } from "@/lib/insforge/flow/operations";
import { type Fields, fail, type Row, reason, uuid } from "@/lib/insforge/flow/contract";
import { Area, Button, Empty, Field, Form, Select, To, useFlow, value } from "./ui";

type Source = NonNullable<Fields["memories"]["source"]>;
export const normalize = (line: string) =>
  line.normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase();
export function candidates(raw: string, source: Source, memories: { content: string }[]) {
  const known = new Set(memories.map((m) => normalize(m.content)));
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((content) => {
      const key = normalize(content),
        duplicate = known.has(key);
      known.add(key);
      return {
        id: uuid(),
        content,
        source,
        duplicate,
        selected: !duplicate && content.length <= 2000,
      };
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
export function Memories() {
  const {
    rows,
    mock,
    screen,
    create,
    remove,
    run,
    update,
    memoryReview: review,
    setMemoryReview: show,
  } = useFlow();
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
  if (screen === "importMemory")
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
        <To screen="importMemory" />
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
      {!filtered.length && <Empty />}
      {filtered.map((m) => (
        <section key={m._id}>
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
