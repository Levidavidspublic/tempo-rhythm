import { useId, useRef, useState } from "react";
import {
  artifact,
  checked,
  proposedView,
  views,
  type Saved,
} from "../../lib/dashboards/definition";
import { reason } from "../../lib/insforge/flow/contract";
import { callFlow } from "../../lib/insforge/flow/operations";
import { Button } from "./ui";

function parseBlock(text: string) {
  if (text.length > 8192 || new TextEncoder().encode(text).length > 8192) return null;
  try {
    const value = JSON.parse(text);
    const view = proposedView(value);
    // The catalog schema has five distinct keys, including two in settings.
    // Reject duplicate members that JSON.parse would silently overwrite.
    if (!view || text.match(/"\s*:/g)?.length !== 5) return null;
    // JSON.parse can round a fractional limit to an allowed integer.
    const tokens = text.replace(/"(?:[^"\\]|\\.)*"/g, '""');
    if (!/:\s*(?:[1-9]|1[0-2])\s*[,}]/.test(tokens)) return null;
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
  const [failure, warn] = useState("");
  const message = useId();
  const summary = useRef<HTMLElement>(null);
  const { blocks } = saved.definition;
  const entries = blocks.flatMap((block, index) =>
    block.settings.view ? [{ index, name: views[block.settings.view][0] }] : [],
  );
  function begin(index: number, remove = false) {
    warn("");
    set({ index, remove, text: JSON.stringify(blocks[index] ?? artifact("line"), null, 2) });
  }
  function finish() {
    set(undefined);
    warn("");
    summary.current?.focus();
  }
  const parsed = draft && parseBlock(draft.text);
  const creating = draft?.index === blocks.length;
  const conflict = failure === "stale";
  async function save() {
    if (!draft || !parsed || busy || conflict) return;
    const next = blocks.slice();
    if (draft.remove) next.splice(draft.index, 1);
    else next[draft.index] = parsed.value;
    const definition = checked({ ...saved.definition, blocks: next });
    if (!definition) return warn("invalid");
    wait(true);
    warn("");
    try {
      const row = await callFlow<Saved>("dashboards", "save", {
        id: saved.id,
        version: saved.version,
        definition,
      });
      const confirmed = checked(row.definition);
      if (
        row.id !== saved.id ||
        row.version !== saved.version + 1 ||
        JSON.stringify(confirmed) !== JSON.stringify(definition)
      )
        throw Error();
      update(row);
      finish();
    } catch (error) {
      warn(reason(error));
      if (summary.current?.parentElement?.hasAttribute("open")) summary.current.focus();
    } finally {
      wait(false);
    }
  }
  return (
    <details
      className="artifact-editor"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !event.currentTarget.open) return;
        event.stopPropagation();
        event.currentTarget.open = false;
        summary.current?.focus();
      }}
    >
      <summary ref={summary}>Manage artifacts{draft ? " · Draft in progress" : ""}</summary>
      <p>{saved.definition.name} · Version {saved.version}</p>
      {!draft && saved.version !== board.version && (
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
            <p role="alert" id={message}>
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
                aria-describedby={!parsed ? message : undefined}
                onChange={(e) => {
                  if (!conflict) warn("");
                  set({ ...draft, text: e.target.value });
                }}
              />
            </label>
          )}
          {!parsed ? (
            <p role="alert" id={message}>
              Use one JSON block with a matching view, kind and source, and a limit from 1 to 12.
            </p>
          ) : (
            !draft.remove && (
              <output className="block">
                {creating ? "Add" : "Replace with"} {views[parsed.view][0]}
              </output>
            )
          )}
          {failure && (
            <p role="alert">
              {conflict
                ? "This version is out of date. Keep a copy of your draft and reopen Dashboards before editing."
                : failure === "invalid"
                  ? "This dashboard exceeds the allowed size. Your draft is still here."
                  : "Couldn’t confirm the save. Your draft is here. Check the dashboard version before retrying."}
            </p>
          )}
          {busy && <output className="block">Saving artifact…</output>}
          <div className="flex flex-wrap gap-2">
            {parsed && !conflict && (
              <Button disabled={busy} aria-describedby={draft.remove ? message : undefined} onClick={save}>
                {draft.remove ? "Confirm deletion" : "Save artifact"}
              </Button>
            )}
            <Button
              ref={draft.remove ? (node) => node?.focus() : undefined}
              disabled={busy}
              onClick={finish}
            >
              Cancel
            </Button>
          </div>
        </>
      )}
    </details>
  );
}
