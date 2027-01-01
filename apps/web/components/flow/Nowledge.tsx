import { useState } from "react";
import { Button, Field, To } from "./ui";
import { requestConnection } from "./Connections";

type Result = { matches?: { text: string; source: string }[]; saved?: boolean; canSave: boolean };
export function useNowledge() {
  const [query, edit] = useState("");
  const [result, set] = useState<Result>();
  const [busy, lock] = useState(false);
  const [error, warn] = useState(false);
  const [review, ask] = useState("");
  async function run(op: "search" | "save") {
    lock(true);
    warn(false);
    try {
      set(
        await requestConnection<Result>("memory", {
          op,
          text: review || query,
          approved: op === "save",
        })
      );
    } catch {
      warn(true);
      set(undefined);
    } finally {
      lock(false);
      ask("");
    }
  }
  return (
    <section className="paper stack">
      <h2>Nowledge Mem</h2>
      <Field
        label="Look up a memory through Executor"
        value={query}
        maxLength={2000}
        disabled={busy || !!review}
        onChange={(e) => {
          edit(e.target.value);
          set(undefined);
        }}
      />
      <div className="line">
        <Button disabled={busy || !query.trim() || !!review} onClick={() => void run("search")}>
          Look up
        </Button>
        <To screen="integrations">Connections</To>
      </div>
      {busy && <output>Checking Nowledge…</output>}
      {error && <p role="alert">Couldn’t reach this tool. Check your Executor connection.</p>}
      {result?.matches?.map((m) => (
        <blockquote key={m.source + m.text}>
          <p dir="auto">{m.text}</p>
          <cite>Nowledge Mem · {m.source}</cite>
        </blockquote>
      ))}
      {result?.matches?.length === 0 && <p>No matching memories.</p>}
      {!busy && result?.canSave === false && (
        <p className="quiet">
          Coach can’t save to Nowledge yet. A save tool must be available in Executor.
        </p>
      )}
      {result?.saved && <output>Saved in Nowledge Mem.</output>}
      {result?.canSave && !result.saved && !review && (
        <Button onClick={() => ask(query)}>Save this text</Button>
      )}
      {review && (
        <section className="set-card">
          <h3>Save to Nowledge Mem through Executor?</h3>
          <p>{review}</p>
          <Button disabled={busy} onClick={() => void run("save")}>
            Yes
          </Button>
          <Button disabled={busy} onClick={() => ask("")}>
            Not now
          </Button>
        </section>
      )}
    </section>
  );
}
