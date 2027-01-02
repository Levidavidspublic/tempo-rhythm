"use client";
import { Checkbox } from "@/components/ui/checkbox";
// OpenUI component library for chat answers (contract P11; universal chat spec §4).
// Three plain components: Checklist, Card and Table. They only show text; none of them links out
// or changes anything on the server. Ticks on a checklist live on this screen only.
// Programs come from the answer (lib/openui/chat-artifact.ts) and are checked with
// `artifactDrawable` before they are drawn.
import { createLibrary, createParser, defineComponent } from "@openuidev/react-lang";
import { ReviewChecklist } from "../checklist";
import { useContext, useId, useState } from "react";
import { z } from "zod/v4";

export const MAX_ITEMS = 30;
export const MAX_COLUMNS = 6;
export const MAX_ROWS = 30;

const box = {
  border: "1px solid var(--tp-line)",
  borderRadius: "var(--tp-radius-md, 12px)",
  padding: "var(--tp-space-3, 12px)",
  maxWidth: "100%",
  minWidth: 0,
} as const;

function checklistDirection(text: string) {
  const words = text.match(/\p{L}[\p{L}\p{M}]*/gu) ?? [];
  const rtl = words.filter(word => /^[\p{Script=Hebrew}\p{Script=Arabic}]/u.test(word)).length;
  if (rtl * 2 === words.length) return "auto";
  return rtl * 2 > words.length ? "rtl" : "ltr";
}

function ChecklistView({ title, items }: { title: string; items: readonly string[] }) {
  const titleId = useId();
  const list = items.slice(0, MAX_ITEMS);
  const [done, setDone] = useState<boolean[]>(() => list.map(() => false));
  const review = useContext(ReviewChecklist);
  const selected = list.filter((_, i) => done[i]);
  const count = selected.length;
  return (
    <section
      className="tp-chat-card"
      data-component="ChatChecklist"
      dir={checklistDirection([title, ...list].join(" "))}
      aria-labelledby={titleId}
      style={box}
    >
      <p style={{ display: "flex", gap: 8, justifyContent: "space-between", margin: 0 }}>
        <strong id={titleId} dir="auto" style={{ overflowWrap: "anywhere" }}>
          {title}
        </strong>
        <span dir="ltr" className="tp-muted tp-small tp-num">
          {count}/{list.length}
        </span>
      </p>
      <ul style={{ listStyle: "none", margin: "var(--tp-space-2, 8px) 0 0", padding: 0 }}>
        {list.map((item, i) => (
          <li key={`${i}-${item}`} style={{ marginTop: 4 }}>
            <label
              htmlFor={`${titleId}-item-${i}`}
              style={{
                display: "flex",
                gap: 8,
                alignItems: "flex-start",
                minHeight: 44,
                cursor: "pointer",
              }}
            >
              <Checkbox
                id={`${titleId}-item-${i}`}
                checked={done[i] ?? false}
                onCheckedChange={(checked) => {
                  const on = checked === true;
                  setDone((all) => all.map((v, j) => (j === i ? on : v)));
                }}
                style={{ marginTop: 4, flex: "none" }}
              />
              <span
                dir="auto"
                style={{
                  overflowWrap: "anywhere",
                  textDecoration: done[i] ? "line-through" : undefined,
                }}
              >
                {item}
              </span>
            </label>
          </li>
        ))}
      </ul>
      {review && count > 0 && (
        selected.some(item => !item.trim())
          ? <output>One selected task is empty. Nothing saved.</output>
          : <button type="button" className="link" onClick={() => review(selected)}>
              Review {count} {count === 1 ? "task" : "tasks"}
            </button>
      )}
    </section>
  );
}

const Checklist = defineComponent({
  name: "Checklist",
  description: "A short list of steps the person can tick off.",
  props: z.object({ title: z.string(), items: z.array(z.string()) }),
  component: ({ props }) => <ChecklistView title={props.title} items={props.items} />,
});

const Card = defineComponent({
  name: "Card",
  description: "A small card with a title and a few lines of text.",
  props: z.object({ title: z.string(), body: z.string() }),
  component: ({ props }) => (
    <section className="tp-chat-card" data-component="ChatCard" style={box}>
      <strong dir="auto" style={{ overflowWrap: "anywhere" }}>
        {props.title}
      </strong>
      <p dir="auto" style={{ whiteSpace: "pre-wrap", margin: "var(--tp-space-2, 8px) 0 0" }}>
        {props.body}
      </p>
    </section>
  ),
});

const Table = defineComponent({
  name: "Table",
  description: "A small table: a title, column names and rows of text.",
  props: z.object({
    title: z.string(),
    columns: z.array(z.string()),
    rows: z.array(z.array(z.string())),
  }),
  component: ({ props }) => {
    const columns = props.columns.slice(0, MAX_COLUMNS);
    const rows = props.rows.slice(0, MAX_ROWS);
    return (
      <section className="tp-chat-card" data-component="ChatTable" style={box}>
        <div style={{ overflowX: "auto", maxWidth: "100%" }}>
          <table style={{ borderCollapse: "collapse", width: "100%" }}>
            <caption dir="auto" style={{ textAlign: "start", fontWeight: 600 }}>
              {props.title}
            </caption>
            <thead>
              <tr>
                {columns.map((c, i) => (
                  <th
                    key={`${i}-${c}`}
                    scope="col"
                    dir="auto"
                    style={{ textAlign: "start", padding: 4 }}
                  >
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, r) => (
                <tr key={`r${r}`}>
                  {columns.map((_, c) => (
                    <td key={`c${c}`} dir="auto" style={{ padding: 4, overflowWrap: "anywhere" }}>
                      {row[c] ?? ""}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    );
  },
});

export const chatOpenUiLibrary = createLibrary({
  components: [Checklist, Card, Table],
  root: "Card",
});

const parser = createParser(chatOpenUiLibrary.toJSONSchema(), chatOpenUiLibrary.root);

/** True only when OpenUI's own parser reads the whole program with no errors. */
export function artifactDrawable(program: string): boolean {
  try {
    const result = parser.parse(program);
    return (
      result.root !== null &&
      !result.meta.incomplete &&
      result.meta.errors.length === 0 &&
      result.meta.unresolved.length === 0
    );
  } catch {
    return false;
  }
}
