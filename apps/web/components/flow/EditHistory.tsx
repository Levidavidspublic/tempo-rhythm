import { useState } from "react";
import { callFlow } from "@/lib/insforge/flow/operations";
import { Button, useFlow } from "./ui";

type Version = {
  id: string;
  kind: "tasks" | "notes" | "goals" | "habits" | "calendar_events";
  changed: string;
  words: {
    title?: string; name?: string; description?: string; body?: string;
    unit?: string; after_label?: string; checklist?: { text: string }[];
  };
};
const names = { tasks: "Task", notes: "Page", goals: "Goal", habits: "Habit", calendar_events: "Event" };

export function EditHistory() {
  const { mock, run } = useFlow();
  const [items, set] = useState<Version[]>();
  const [error, failed] = useState(false);
  const [busy, loading] = useState(false);
  const [older, more] = useState(false);
  if (mock) return null;
  async function load(before?: string) {
    loading(true);
    failed(false);
    try {
      const result = await callFlow<{ items: Version[] }>("pages", "versions", { before });
      set(previous => before ? [...(previous ?? []), ...result.items] : result.items);
      more(result.items.length === 10);
    } catch { failed(true); }
    finally { loading(false); }
  }
  return (
    <details onToggle={event => { if (event.currentTarget.open) void load(); }}>
      <summary>Edit history</summary>
      <p>Earlier text from pages, tasks, events, habits and goals. Restoring text also keeps a copy of the current words.</p>
      {items?.map(({ id, changed, kind, words }) => (
        <article className="paper" key={id}>
          <small>{names[kind]} · {new Date(changed).toLocaleString()}</small>
          <h3 dir="auto">{words.title ?? words.name}</h3>
          <p dir="auto" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
            {[words.description, words.body, words.unit, words.after_label, ...((words.checklist ?? []).map(step => step.text))].filter(Boolean).join("\n")}
          </p>
          <Button onClick={() => run(() => callFlow("pages", "restore_version", { id }), () => void load())}>
            {kind === "notes" ? "Restore as a new page" : "Restore these words"}
          </Button>
        </article>
      ))}
      {busy && <output>Loading earlier text…</output>}
      {error && <p role="alert">Couldn’t load earlier text. Close and reopen history to try again.</p>}
      {items?.length === 0 && <p>No earlier text yet.</p>}
      {older && <Button disabled={busy} onClick={() => void load(items?.at(-1)?.id)}>Show older edits</Button>}
    </details>
  );
}
