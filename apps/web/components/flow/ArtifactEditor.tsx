import { usePlannerText } from "./Pages";
import { useEffect, useId, useRef, useState } from "react";
import {
  artifact,
  checked,
  proposedView,
  views,
  viewNames,
  type Saved,
  type Library,
  type View,
} from "../../lib/dashboards/definition";
import { reason } from "../../lib/insforge/flow/contract";
import { callFlow } from "../../lib/insforge/flow/operations";
import { Artifact } from "./Artifacts";
import { collect, type Item } from "../../lib/dashboards/data";
import { Button, useFlow } from "./ui";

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

// Use the same owner-scoped feeds as the board. Only request the additional
// table if the selected view needs it. Never tick a task from a preview.
function Preview({ view, retry }: { view: View; retry: () => void }) {
  const { rows, client, uid, day, cal, prefs } = useFlow();
  const [items, show] = useState<Item[] | null>();
  const source = views[view][2];
  useEffect(() => {
    let live = true;
    async function read() {
      const calendar_events = source === "events" ? await client.list(uid, "calendar_events") : [];
      const flow_items = source === "cards" ? await client.list(uid, "flow_items") : [];
      if (live) show(collect(
        { ...rows, calendar_events, flow_items, agents: [], approvals: [], artifacts: [] },
        day, cal, prefs.weekStartsOn,
      )[source]);
    }
    void read().catch(() => { if (live) show(null); });
    return () => { live = false; };
  }, [source, client, uid, rows, day, cal, prefs.weekStartsOn]);
  return (
    <section aria-label="Artifact preview">
      <h3>{views[view][0]}</h3>
      <Artifact view={view} items={items ?? []} preview
        state={items === undefined ? "loading" : items === null ? "error" : "ready"} />
      {items === null && (
        <Button onClick={retry}>Retry preview</Button>
      )}
    </section>
  );
}

function focusField(node: HTMLTextAreaElement | null) {
  node?.focus();
}

export function ArtifactEditor({ board, onSaved }: { board: Saved; onSaved: (row: Saved) => void }) {
  const [saved, update] = useState(board);
  const kept = usePlannerText("artifact:" + board.id, "", "", { index: "", text: "", version: "" });
  const [draft, set] = useState(() => kept.fields.index === "" ? undefined : {
    index: Number(kept.fields.index), text: kept.fields.text, remove: false,
  });
  const [busy, wait] = useState<"save" | "check">();
  const [attempt, retry] = useState(0);
  const [preview, display] = useState<View>();
  const [notice, say] = useState("");
  const [failure, warn] = useState("");
  const message = useId();
  const summary = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!draft && board.version > saved.version) {
      update(board);
      display(undefined);
    }
  }, [board, saved.version, draft]);
  const { blocks } = saved.definition;
  const entries = blocks.flatMap((block, index) =>
    block.settings.view ? [{ index, name: views[block.settings.view][0] }] : [],
  );
  function begin(index: number, remove = false) {
    warn("");
    say("");
    display(undefined);
    set({ index, remove, text: JSON.stringify(blocks[index] ?? artifact("line"), null, 2) });
  }
  function finish() {
    kept.clear();
    set(undefined);
    display(undefined);
    say("");
    warn("");
    if (summary.current?.parentElement?.hasAttribute("open")) summary.current.focus();
  }
  const parsed = draft && parseBlock(draft.text);
  const creating = draft?.index === blocks.length;
  const restoredStale = !!kept.fields.version && Number(kept.fields.version) !== saved.version;
  const conflict = restoredStale || failure === "stale" || board.version > saved.version;
  function changeText(text: string) {
    if (!draft || busy) return;
    if (!conflict) warn("");
    kept.change({
      index: String(draft.index), text,
      version: kept.fields.version || String(saved.version),
    });
    set({ ...draft, text });
  }
  function configure(view: View, limit: number) {
    const block = artifact(view);
    block.settings.limit = limit;
    changeText(JSON.stringify(block, null, 2));
  }
  async function checkVersion() {
    if (!draft || busy || restoredStale) return;
    wait("check");
    say("");
    try {
      const { boards } = await callFlow<Library>("dashboards", "list");
      const latest = boards.find((row) => row.id === saved.id);
      if (!latest || !Number.isSafeInteger(latest.version) ||
          latest.version < Math.max(board.version, saved.version)) throw Error();
      const definition = checked(latest.definition);
      if (!definition) throw Error();
      // A position is only meaningful against the exact original definition.
      if (JSON.stringify(definition) !== JSON.stringify(checked(saved.definition))) {
        warn("stale");
        say("The saved dashboard changed. Copy your draft before reopening it.");
        return;
      }
      update({ ...latest, definition });
      onSaved({ ...latest, definition });
      if (kept.fields.version) kept.change({ version: String(latest.version) });
      warn("");
      say("The dashboard still matches. Review your draft before saving.");
    } catch {
      say("Couldn’t check the dashboard. Your draft is still here.");
    } finally {
      wait(undefined);
      if (summary.current?.parentElement?.hasAttribute("open")) summary.current.focus();
    }
  }
  async function save() {
    if (!draft || !parsed || busy || conflict) return;
    const next = blocks.slice();
    if (draft.remove) next.splice(draft.index, 1);
    else next[draft.index] = parsed.value;
    const definition = checked({ ...saved.definition, blocks: next });
    if (!definition) return warn("invalid");
    wait("save");
    say("");
    warn("");
    try {
      const row = await callFlow<Saved>("dashboards", "save", {
        id: saved.id,
        version: saved.version,
        definition,
      });
      const confirmed = checked(row.definition);
      if (
        !confirmed ||
        row.id !== saved.id ||
        row.version !== saved.version + 1 ||
        JSON.stringify(confirmed) !== JSON.stringify(definition)
      )
        throw Error();
      const nextBoard = { ...row, definition: confirmed };
      update(nextBoard);
      onSaved(nextBoard);
      finish();
      display(draft.remove ? undefined : parsed.view);
    } catch (error) {
      warn(reason(error));
      if (summary.current?.parentElement?.hasAttribute("open")) summary.current.focus();
    } finally {
      wait(undefined);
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
      {!draft ? (
        <>
          {preview && <Button onClick={() => display(undefined)}>Hide preview</Button>}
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
                readOnly={!!busy}
                aria-invalid={!parsed}
                aria-describedby={!parsed ? message : undefined}
                onChange={(e) => changeText(e.target.value)}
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
          {(failure || conflict) && (
            <p role="alert">
              {conflict
                ? "This version is out of date. Keep a copy of your draft and reopen Dashboards before editing."
                : failure === "invalid"
                  ? "This dashboard exceeds the allowed size. Your draft is still here."
                  : "Couldn’t confirm the save. Your draft is here. Check the dashboard version before retrying."}
            </p>
          )}
          {busy && <output className="block">
            {busy === "save" ? "Saving artifact…" : "Checking dashboard version…"}
          </output>}
          {notice && <output className="block">{notice}</output>}
          <div className="flex flex-wrap gap-2">
            {parsed && !conflict && (
              <Button disabled={!!busy} aria-describedby={draft.remove ? message : undefined} onClick={save}>
                {draft.remove ? "Confirm deletion" : "Save artifact"}
              </Button>
            )}
            {!restoredStale && (conflict || failure === "unavailable") && (
              <Button disabled={!!busy} onClick={checkVersion}>Check saved version</Button>
            )}
            <Button
              ref={draft.remove ? (node) => node?.focus() : undefined}
              disabled={!!busy}
              onClick={finish}
            >
              Cancel
            </Button>
            {parsed && !draft.remove && (
              <Button aria-expanded={preview === parsed.view}
                onClick={() => display(preview === parsed.view ? undefined : parsed.view)}>
                {preview === parsed.view ? "Hide preview" : "Preview artifact"}
              </Button>
            )}
          </div>
          {parsed && !draft.remove && (
            <fieldset disabled={!!busy || conflict} className="grid gap-2 min-w-0">
              <legend>Configure artifact</legend>
              <label>
                Artifact type
                <select value={parsed.view}
                  onChange={(e) => configure(e.target.value as View, parsed.value.settings.limit)}>
                  {viewNames.map((view) => <option key={view} value={view}>{views[view][0]}</option>)}
                </select>
              </label>
              <label>
                Items to show
                <select value={parsed.value.settings.limit}
                  onChange={(e) => configure(parsed.view, Number(e.target.value))}>
                  {Array.from({ length: 12 }, (_, i) => <option key={i}>{i + 1}</option>)}
                </select>
              </label>
            </fieldset>
          )}
        </>
      )}
      {preview && (!draft || parsed?.view === preview) && (
        <Preview key={preview + attempt} view={preview} retry={() => retry(attempt + 1)} />
      )}
    </details>
  );
}
