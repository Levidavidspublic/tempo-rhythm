import { useRef, useState } from "react";
import {
  artifact,
  checked,
  proposedView,
  views,
  type Saved,
} from "../../lib/dashboards/definition";
import { callFlow } from "../../lib/insforge/flow/operations";
import { Button } from "./ui";

function parseBlock(text: string) {
  if (text.length > 8192) return null;
  try {
    const value = JSON.parse(text);
    const view = proposedView(value);
    // The catalog schema has five distinct keys, including two in settings.
    // Reject duplicate members that JSON.parse would silently overwrite.
    if (!view || text.match(/"\s*:/g)?.length !== 5) return null;
    return { view, value };
  } catch {
    return null;
  }
}

function focusField(node: HTMLTextAreaElement | null) {
  node?.focus();
}

export function ArtifactEditor({ board }: { board: Saved }) {
  const [saved, update] = useState(board);
  const [draft, set] = useState<{ index: number; text: string; remove: boolean }>();
  const [busy, wait] = useState(false);
  const [failed, warn] = useState(false);
  const summary = useRef<HTMLElement>(null);
  const { blocks } = saved.definition;
  const entries = blocks.flatMap((block, index) =>
    block.settings.view ? [{ index, name: views[block.settings.view][0] }] : [],
  );
  function begin(index: number, remove = false) {
    warn(false);
    set({ index, remove, text: JSON.stringify(blocks[index] ?? artifact("line"), null, 2) });
  }
  function finish() {
    set(undefined);
    warn(false);
    summary.current?.focus();
  }
  const parsed = draft && parseBlock(draft.text);
  const creating = draft?.index === blocks.length;
  async function save() {
    if (!draft || !parsed || busy) return;
    const next = blocks.slice();
    if (draft.remove) next.splice(draft.index, 1);
    else next[draft.index] = parsed.value;
    const definition = checked({ ...saved.definition, blocks: next });
    if (!definition) return warn(true);
    wait(true);
    warn(false);
    try {
      const row = await callFlow<Saved>("dashboards", "save", {
        id: saved.id,
        version: saved.version,
        definition,
      });
      if (row.id !== saved.id || row.version !== saved.version + 1 || !checked(row.definition))
        throw Error();
      update(row);
      finish();
    } catch {
      warn(true);
    } finally {
      wait(false);
    }
  }
  return (
    <details className="artifact-editor">
      <summary ref={summary}>Manage artifacts</summary>
      <p>{saved.definition.name}</p>
      {saved.version !== board.version && (
        <output className="block">
          Saved. Reopen Dashboards to refresh the display above. Session controls will reset.
        </output>
      )}
      {!draft ? (
        <>
          {!entries.length && <output className="block">No artifacts on this dashboard yet.</output>}
          {entries.map(({ index, name }) => (
            <div className="flex flex-wrap items-center gap-2" key={index}>
              <strong className="mr-auto">
                {index + 1}. {name}
              </strong>
              <Button
                aria-label={`Edit ${name} at position ${index + 1}`}
                onClick={() => begin(index)}
              >
                Edit
              </Button>
              {blocks.length > 1 && (
                <Button
                  aria-label={`Delete ${name} at position ${index + 1}`}
                  onClick={() => begin(index, true)}
                >
                  Delete
                </Button>
              )}
            </div>
          ))}
          {blocks.length < 12 ? (
            <Button onClick={() => begin(blocks.length)}>Add artifact from JSON</Button>
          ) : (
            <p>All 12 positions are in use.</p>
          )}
          {blocks.length === 1 && <p>Keep at least one block on this dashboard.</p>}
        </>
      ) : (
        <>
          {draft.remove ? (
            <p role="alert">
              Remove {parsed && views[parsed.view][0]} from this dashboard? Your source data stays
              in place.
            </p>
          ) : (
            <label>
              Artifact JSON
              <textarea
                ref={focusField}
                value={draft.text}
                spellCheck={false}
                readOnly={busy}
                aria-invalid={!parsed}
                onChange={(e) => {
                  warn(false);
                  set({ ...draft, text: e.target.value });
                }}
              />
            </label>
          )}
          {!parsed ? (
            <p role="alert">
              Use one JSON block with a matching view, kind and source, and a limit from 1 to 12.
            </p>
          ) : (
            !draft.remove && (
              <output className="block">
                {creating ? "Add" : "Replace with"} {views[parsed.view][0]}
              </output>
            )
          )}
          {failed && (
            <p role="alert">
              Couldn’t confirm the save. Your draft is here. Check the dashboard version before
              retrying.
            </p>
          )}
          {busy && <output className="block">Saving artifact…</output>}
          <div className="flex flex-wrap gap-2">
            {parsed && (
              <Button disabled={busy} onClick={save}>
                {draft.remove ? "Confirm deletion" : "Save artifact"}
              </Button>
            )}
            <Button disabled={busy} onClick={finish}>
              Cancel
            </Button>
          </div>
        </>
      )}
    </details>
  );
}
