"use client";
import { useContext, useEffect, useRef, useState } from "react";
import { Button, useFlow } from "../../flow/ui";
import { calendar } from "../../../lib/insforge/flow/dates";
import { words } from "../../../lib/parts/repeat/schedule";
import {
  type Change,
  nextTask,
  remote,
  type Store,
  type Task,
  visible,
} from "../../../lib/parts/repeat/tasks";
import { Drafts } from "../../flow/Pages";
import { useHelpGate } from "../../coach-crisis/Help";
import { Quick, Editor, type Fields } from "./Editor";
import "./repeat.css";

export default function Repeat({ close, only }: { close: () => void; only?: string }) {
  const { uid, cal, mock } = useFlow();
  const [store] = useState(() => remote(uid));
  if (mock)
    return (
      <p>
        Sign in to save repeating tasks. <Button onClick={close}>Back</Button>
      </p>
    );
  return <Workspace store={store} zone={cal.timeZone} close={close} only={only} />;
}

type Edit = { task: Task; move: boolean; initial?: Fields; source?: string };
type Pending = { line: string; active?: string; edits: Record<string, Edit> };
const scope = "repeat:tasks";
function restore(body?: string): Pending {
  if (body)
    try {
      const data = JSON.parse(body);
      if (typeof data?.line === "string" && data.edits && typeof data.edits === "object")
        return data;
    } catch {
      /* Leave a damaged tab entry out of the editor. */
    }
  return { line: "", edits: {} };
}
const keyFor = ({ task, move }: Edit) => task.id + (move ? ":move" : "");
// Reload adopts the latest version and untouched fields. Keep the person's
// draft for fields they actually changed, including an incomplete step.
function rebase(edit: Edit, latest: Task): Edit {
  const { initial, task } = edit;
  if (!initial) return { ...edit, task: latest };
  const known = new Set([...task.steps, ...initial.steps].map((step) => step.id));
  const additions = latest.steps.filter((step) => !known.has(step.id));
  return {
    ...edit,
    task: latest,
    initial: {
      ...initial,
      title: initial.title === task.title ? latest.title : initial.title,
      steps:
        JSON.stringify(initial.steps) === JSON.stringify(task.steps)
          ? latest.steps
          : [...initial.steps, ...additions],
      rule: !initial.changedRule && latest.series ? latest.series.rule : initial.rule,
    },
  };
}
type Mode = "List" | "Checklist" | "Board";
const labels = { todo: "To do", in_progress: "Doing", done: "Done" };
export function Workspace({
  store,
  zone,
  close,
  only,
}: {
  store: Store;
  zone: string;
  close: () => void;
  /** Opens this task at once. Leaving its form closes the part. */
  only?: string;
}) {
  const [rows, set] = useState<Task[]>();
  const [now, time] = useState(Date.now);
  const [mode, show] = useState<Mode>("List");
  const drafts = useContext(Drafts);
  const gate = useHelpGate();
  const [pending] = useState(() => restore(drafts?.pages.get(scope)?.body));
  const [draft, changeLine] = useState(pending.line);
  const [edit, open] = useState<Edit | undefined>(() =>
    pending.active ? pending.edits[pending.active] : undefined
  );
  function persist() {
    if (!drafts) return;
    if (!pending.line && !Object.keys(pending.edits).length) drafts.pages.delete(scope);
    else
      drafts.pages.set(scope, {
        title: "",
        body: JSON.stringify(pending),
        inline: "",
        base: { title: "", body: "" },
      });
    drafts.flush();
  }
  function writeDraft(line: string) {
    gate.reset();
    pending.line = line;
    changeLine(line);
    persist();
  }
  const [undo, remember] = useState<Change>();
  const [busy, lock] = useState(false);
  const [message, tell] = useState("");
  const [error, warn] = useState("");
  const [retry, load] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const denied = error === "403";
  useEffect(() => {
    const part = heading.current?.parentElement;
    if (error && !part?.querySelector("form [role=alert]"))
      part
        ?.querySelector("p[role=alert]")
        ?.scrollIntoView({ block: "nearest", behavior: "instant" });
  }, [error]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the list is read once for each try, not for each draw
  useEffect(() => {
    let live = true;
    if (retry) tell("Reloading…");
    const timer = setInterval(() => time(Date.now()), 30000);
    store({ op: "list" }).then(
      (data) => {
        if (live) {
          if (retry) {
            tell("Reloaded");
            const active = pending.active ? pending.edits[pending.active] : undefined;
            if (active?.task.version) {
              const latest = data.find((t) => t.id === active.task.id);
              if (latest) open(rebase(active, latest));
            }
          }
          set(data);
          warn("");
          const one = only && !retry && data.find((task) => task.id === only);
          if (one) editor({ task: visible(one, Date.now()), move: false });
        }
      },
      (e) => {
        if (live) {
          tell("");
          warn(e.message);
        }
      }
    );
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [store, retry, pending, only]);
  const tasks = rows?.map((row) => visible(row, now)) ?? [];
  function editor(next?: Edit) {
    pending.active = next && keyFor(next);
    open(next && (pending.edits[keyFor(next)] ?? next));
    persist();
    heading.current?.focus();
  }
  async function write(change: Change, note: string, back?: Change) {
    if (busy) return;
    lock(true);
    warn("");
    tell("");
    try {
      const data = await store(change);
      if (change.op === "save" || change.op === "create") {
        const saved = data.find((t) => t.id === change.task.id);
        const old = rows?.find((t) => t.id === change.task.id);
        if (!saved) throw Error("load");
        if (note !== "Undone")
          back = old
            ? { op: "save", task: { ...old, version: saved.version } }
            : { op: "undoCreate", id: saved.id, version: saved.version };
      }
      set(data);
      time(Date.now());
      remember(back);
      tell(note);
      if (edit) {
        delete pending.edits[keyFor(edit)];
        if (change.op === "create" && edit.source === draft) writeDraft("");
        if (only) {
          // Saved is saved: nothing is left that would open this editor again next time.
          pending.active = undefined;
          persist();
          return close();
        }
        editor();
      }
    } catch (e) {
      warn(e instanceof Error ? e.message : "load");
    } finally {
      lock(false);
    }
  }
  function save(task: Task, note = "Saved") {
    void write({ op: task.version ? "save" : "create", task }, note);
  }
  function reorder(a: Task, b: Task) {
    const before = tasks.map((t) => t.id);
    const order = tasks.map((t) => (t.id === a.id ? b.id : t.id === b.id ? a.id : t.id));
    void write({ op: "order", before, order }, "Order saved", {
      op: "order",
      before: order,
      order: before,
    });
  }
  function list(items: Task[]) {
    return items.map((task, i) => {
      const { id, title, series, status, steps } = task;
      const cal = calendar(series?.rule.zone ?? zone);
      const due =
        task.dueAt === null
          ? ""
          : (task.dueOn ?? cal.date(task.dueAt) + " " + cal.time(task.dueAt));
      return (
        <article key={id} aria-label={title}>
          <label>
            <input
              type="checkbox"
              checked={status === "done"}
              onChange={(e) =>
                save(
                  nextTask(task, Date.now(), e.target.checked),
                  series ? "Next task ready" : "Saved"
                )
              }
            />
            <strong dir="auto">{title}</strong>
          </label>
          {series && (
            <p>
              {words(series.rule)}
              {series.move && due ? " · Moved once" : ""}
            </p>
          )}
          {due && (
            <p dir="auto">
              Next{" "}
              <bdi>
                {due} {series?.rule.zone}
              </bdi>
            </p>
          )}
          {mode === "Checklist" &&
            steps.map((step, n) => (
              <label key={step.id}>
                <input
                  type="checkbox"
                  checked={step.completed}
                  onChange={() =>
                    save({
                      ...task,
                      steps: steps.map((s) =>
                        s === step ? { ...s, completed: !step.completed } : s
                      ),
                    })
                  }
                />
                <bdi>
                  {n + 1}. {step.text}
                </bdi>
              </label>
            ))}
          {mode === "Board" && status !== "done" && (
            <Button
              onClick={() => save({ ...task, status: status === "todo" ? "in_progress" : "todo" })}
            >
              {status === "todo" ? "Start" : "Move back"}
            </Button>
          )}
          <details>
            <summary dir="auto">
              Options for <bdi>{title}</bdi>
            </summary>
            <div>
              {i > 0 && <Button onClick={() => reorder(task, items[i - 1])}>Move up</Button>}
              {i < items.length - 1 && (
                <Button onClick={() => reorder(task, items[i + 1])}>Move down</Button>
              )}
              {series && (
                <>
                  <Button onClick={() => save(nextTask(task, Date.now(), false), "Skipped once")}>
                    Skip once
                  </Button>
                  <Button onClick={() => editor({ task, move: true })}>Move once</Button>
                </>
              )}
              <Button onClick={() => editor({ task, move: false })}>
                {series ? "Change this and later" : "Edit steps or repeat"}
              </Button>
              {series && (
                <Button
                  onClick={() =>
                    save({ ...task, series: null }, "Repeat stopped. This task stays.")
                  }
                >
                  Stop repeating
                </Button>
              )}
            </div>
          </details>
        </article>
      );
    });
  }
  return (
    <section className="repeat-part" aria-labelledby="repeat-heading">
      <h2 id="repeat-heading" tabIndex={-1} ref={heading}>
        Tasks that come back
      </h2>
      <output>
        {busy ? "Saving…" : message}
        {undo && !busy && !edit && !denied && (
          <Button onClick={() => write(undo, "Undone")}>Undo</Button>
        )}
      </output>
      {error && (
        <p role="alert">
          {denied
            ? "Sign in with an approved account."
            : error === "409"
              ? "This changed elsewhere. Reload before editing again."
              : error === "400"
                ? "Check the task and its steps."
                : "We couldn’t confirm your changes."}
          <Button onClick={() => load(retry + 1)}>Reload</Button>
        </p>
      )}
      {!rows && !error && <output>Loading tasks…</output>}
      {rows && (!denied || edit) && (
        <fieldset disabled={busy}>
          {edit ? (
            <Editor
              key={edit.task.version}
              {...edit}
              rhythm={!!only}
              gate={gate}
              zone={zone}
              save={save}
              cancel={() => {
                const fields = pending.edits[keyFor(edit)]?.initial;
                if (
                  fields &&
                  !edit.move &&
                  fields.title === edit.task.title &&
                  fields.steps === edit.task.steps &&
                  !fields.changedRule &&
                  fields.oneOff === (!!edit.task.version && !edit.task.series)
                )
                  delete pending.edits[keyFor(edit)];
                editor();
                if (only) close();
              }}
              keep={(initial) => {
                pending.edits[keyFor(edit)] = { ...edit, initial };
                persist();
              }}
            />
          ) : (
            <>
              <Quick
                gate={gate}
                line={draft}
                set={writeDraft}
                zone={zone}
                open={(task) =>
                  editor(
                    Object.values(pending.edits).find((e) => e.source === draft) ?? {
                      task,
                      move: false,
                      source: draft,
                    }
                  )
                }
              />
              {Object.values(pending.edits).map((item) => (
                <Button key={keyFor(item)} onClick={() => editor(item)}>
                  Resume draft · {item.initial?.title || item.task.title}
                </Button>
              ))}
              <fieldset className="repeat-views" aria-label="Task view">
                {(["List", "Checklist", "Board"] as const).map((m) => (
                  <Button key={m} aria-pressed={mode === m} onClick={() => show(m)}>
                    {m}
                  </Button>
                ))}
              </fieldset>
              {!tasks.length ? (
                <p>Add a task above. Only the next one will show.</p>
              ) : mode === "Board" ? (
                <div className="repeat-board">
                  {(["todo", "in_progress", "done"] as const).map((status) => {
                    const group = tasks.filter((t) => t.status === status);
                    return (
                      <section key={status}>
                        <h3>{labels[status]}</h3>
                        {group.length ? list(group) : <p>Nothing here.</p>}
                      </section>
                    );
                  })}
                </div>
              ) : (
                list(tasks)
              )}
            </>
          )}
        </fieldset>
      )}
      {!edit && <Button onClick={close}>Back to tasks</Button>}
    </section>
  );
}
