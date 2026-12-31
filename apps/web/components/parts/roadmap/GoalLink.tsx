"use client";

import { useEffect, useRef, useState } from "react";
import { Help, useHelpGate } from "../../coach-crisis/Help";
import { Area, Button, Field, useFlow, type View } from "../../flow/ui";
import {
  blank,
  examples,
  path,
  phrases,
  type Command,
  type Path,
  type Snapshot,
} from "../../../lib/parts/roadmap/model";
import { roadmapFallback } from "../../../lib/self/discard";

type Flow = Pick<View, "uid" | "client" | "create" | "run" | "go">;
type Send = (command: Command) => Promise<Snapshot>;

const post: Send = async (command) => {
  const response = await fetch("/api/roadmap", {
    method: "POST",
    headers: { "content-type": "application/json", "x-tempo-session": "1" },
    cache: "no-store",
    redirect: "error",
    body: JSON.stringify(command),
  });
  if (!response.ok) throw response.status;
  return response.json();
};

function suggested(goal: string): Path {
  const start = "Just starting";
  const [first, second, last] = examples.coach(goal, start);
  return {
    goal,
    start,
    stations: [
      first,
      second,
      blank("Check in", "Write down what worked and what got in the way."),
      blank("Try again", "Choose one change and try it."),
      last,
    ],
  };
}

function same(a: Path, b: Path) {
  const parsed = path.safeParse(b);
  return parsed.success && JSON.stringify(path.parse(a)) === JSON.stringify(parsed.data);
}

type Choice = "open" | "replace" | "newTask" | "replaceAndNewTask";

export async function preview(flow: Flow, id: string, title: string, send: Send = post) {
  const { uid } = flow;
  const key = `tempo:roadmap:goal:${uid}:${id}`;
  const retry = key + ":unfinished";
  function saved(snapshot: Snapshot) {
    if (snapshot.uid !== uid) throw 403;
    const item = snapshot.items.find((entry) => entry.id === id);
    if (item && item.kind !== "path") throw 409;
    return item;
  }
  let existing = saved(await send({ op: "mine" }));
  let raw = roadmapFallback.get(key);
  if (!raw) {
    try {
      raw = sessionStorage.getItem(key) ?? undefined;
    } catch {
      // The first edit will warn if storage is still unavailable.
    }
  }
  let local: Path | undefined = raw ? JSON.parse(raw) : undefined;
  const value = existing?.content ?? local ?? suggested(title);
  function keep(next: Path) {
    local = next;
    const words = JSON.stringify(next);
    try {
      sessionStorage.setItem(key, words);
      roadmapFallback.delete(key);
      return true;
    } catch {
      roadmapFallback.set(key, words);
      return false;
    }
  }
  let pending = false;
  const retryId = roadmapFallback.get(retry);
  const unfinished = !existing || retryId === id || retryId === existing.revision;
  return {
    value,
    local: existing && local && !same(existing.content, local) ? local : undefined,
    volatile: roadmapFallback.has(key),
    get saved() {
      return existing?.content;
    },
    get confirmed() {
      return !!existing;
    },
    keep,
    confirm(next: Path, failed: (error: unknown) => void, choice: Choice = "open") {
      if (pending) return;
      const replace = choice === "replace" || choice === "replaceAndNewTask";
      const newTask = choice === "newTask" || choice === "replaceAndNewTask";
      let target: string | undefined;
      let previous: Path | undefined;
      flow.run(
        async () => {
          pending = true;
          try {
            const content = path.parse(next);
            const tasks = await flow.client.list(uid, "tasks");
            // The original task uses the goal ID. A replacement uses a fresh
            // path revision, so it can be found again even after a rename.
            // Keep a backlink on replacements across later path revisions.
            const backlink = "First step for /goals/" + id;
            const task =
              tasks.find((row) => row._id === id) ??
              tasks.find((row) => row._id === existing?.revision) ??
              tasks.find((row) => row.description === backlink);
            if (existing && !task && !unfinished && !newTask) {
              pending = false;
              failed("deleted");
              return;
            }
            if (!existing || replace || (newTask && !task)) {
              const revision = existing?.revision;
              if (replace) previous = existing?.content;
              const result = await send({
                op: "save",
                uid,
                id,
                kind: "path",
                content,
                revision,
              }).catch((error) => {
                if (error !== 409) throw error;
                return send({ op: "mine" });
              });
              existing = saved(result);
            }
            if (!existing || !same(existing.content, content)) throw 409;
            if (task) {
              target = task._id;
              return;
            }
            const taskId = newTask || retryId === existing.revision ? existing.revision : id;
            roadmapFallback.set(retry, taskId);
            target = await flow.create(
              "tasks",
              {
                title: content.stations[0].step,
                ...(taskId === id ? {} : { description: backlink }),
                priority: "medium",
                status: "todo",
              },
              taskId
            );
          } catch (error) {
            pending = false;
            failed(error);
            throw error;
          }
        },
        () => {
          if (!target) return;
          roadmapFallback.delete(retry);
          // Opening the saved path never discards a different tab draft.
          if (previous && !same(previous, next)) keep(previous);
          else if (!local || same(next, local)) {
            roadmapFallback.delete(key);
            try {
              sessionStorage.removeItem(key);
            } catch {
              // The confirmed path is now available from the account.
            }
          }
          flow.go("tasks", target);
        }
      );
    },
  };
}

type Preview = Awaited<ReturnType<typeof preview>>;

/** Place inside Life's Flow provider, outside its form. Pass the saved goal's _id only. */
export default function GoalLink({ goalId }: { goalId: string }) {
  const flow = useFlow();
  const goal = flow.rows.goals.find((row) => row._id === goalId);
  if (process.env.NEXT_PUBLIC_TEMPO_PART_ROADMAP !== "1" || !goal) return null;
  return <Link key={flow.uid + ":" + goalId} flow={flow} id={goalId} title={goal.title} />;
}

function Link({ flow, id, title }: { flow: Flow; id: string; title: string }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Preview>();
  const [failed, setFailed] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const generation = useRef(0);
  useEffect(
    () => () => {
      generation.current++;
    },
    []
  );
  function close() {
    generation.current++;
    setOpen(false);
    setDraft(undefined);
    trigger.current?.focus();
  }
  async function show() {
    const current = ++generation.current;
    setOpen(true);
    setFailed(false);
    try {
      const result = await preview(flow, id, title);
      if (current === generation.current) setDraft(result);
    } catch {
      if (current === generation.current) setFailed(true);
    }
  }
  return (
    <>
      <Button ref={trigger} aria-expanded={open} onClick={open ? close : show}>
        {open ? "Close path" : "Preview goal path"}
      </Button>
      {open &&
        (failed ? (
          <p role="alert">Could not open this path. Check your account and try again.</p>
        ) : draft ? (
          <Editor draft={draft} close={close} />
        ) : (
          <output>Opening…</output>
        ))}
    </>
  );
}

function focusHeading(node: HTMLElement | null) {
  node?.focus();
}

export function Editor({ draft, close }: { draft: Preview; close: () => void }) {
  const [value, setValue] = useState(draft.value);
  const [alternative, setAlternative] = useState(draft.local);
  const [replace, setReplace] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const locked = draft.confirmed && !replace;
  const [volatile, setVolatile] = useState(draft.volatile);
  const [error, setError] = useState("");
  const [blocked, setBlocked] = useState(false);
  const [dismissed, dismiss] = useState(false);
  const gate = useHelpGate();
  const lines = phrases(value);
  const risks = [
    gate.read(value.goal, [value.start], value.start),
    ...lines.map((line) => gate.read(line)),
    gate.read(lines.join(" ")),
  ];
  const urgent = risks.find((risk) => risk && !risk.hint);
  const warning = urgent ?? risks.find(Boolean);
  function edit(next: Path) {
    dismiss(false);
    setBlocked(false);
    setError("");
    setVolatile(!draft.keep(next));
    setValue(next);
  }
  function yes(newTask = false) {
    if (urgent || (warning && !dismissed)) return setBlocked(true);
    if (!path.safeParse(value).success)
      return setError("Fill in the start, goal and each station name and step.");
    draft.confirm(
      value,
      (reason) => {
        if (reason === "deleted") setDeleted(true);
        else if (reason === 409 && draft.saved) {
          setAlternative(value);
          setValue(draft.saved);
          setReplace(false);
        } else if (reason === 422) setBlocked(true);
        else
          setError(
            reason === 409
              ? "The saved copy differs. Copy your edits before continuing."
              : "Could not finish. Your draft is here. Try again."
          );
      },
      newTask ? (replace ? "replaceAndNewTask" : "newTask") : replace ? "replace" : "open"
    );
  }
  if (alternative && draft.saved)
    return (
      <section
        aria-label="Choose a path"
        className="grid min-w-0 gap-4 wrap-anywhere"
        onKeyDown={(event) => {
          if (event.key === "Escape") close();
        }}
      >
        <h2 key="compare" tabIndex={-1} ref={focusHeading}>
          Which path do you want to use?
        </h2>
        <p>These copies differ. Choosing one does not save anything.</p>
        {[draft.saved, alternative].map((copy, i) => (
          <article key={i} className="grid gap-2 whitespace-pre-wrap">
            <h3>{i ? "Draft in this tab" : "Saved path"}</h3>
            <p dir="auto">{copy.start}</p>
            <p dir="auto">{copy.goal}</p>
            <ol>
              {copy.stations.map((station, index) => (
                <li key={index}>
                  <strong dir="auto">{station.title}</strong>
                  <p dir="auto">{station.step}</p>
                </li>
              ))}
            </ol>
            <Button
              onClick={() => {
                setValue(copy);
                setReplace(i === 1);
                setAlternative(undefined);
                setDeleted(false);
                dismiss(false);
                setError("");
              }}
            >
              {i ? "Edit my draft" : "Use saved path"}
            </Button>
          </article>
        ))}
        <Button onClick={close}>Close preview</Button>
      </section>
    );
  return (
    <section
      aria-label="Private goal path"
      className="grid min-w-0 gap-4 wrap-anywhere"
      onKeyDown={(event) => {
        if (event.key === "Escape") close();
      }}
    >
      <h2 tabIndex={-1} ref={focusHeading}>
        My path
      </h2>
      <p>
        {replace
          ? "Your draft. Saving replaces the saved path and keeps the previous version in this tab."
          : locked
            ? "Saved path"
            : "Only you can see this preview. Yes saves the path and creates a task for the first step."}
      </p>
      {((warning && !dismissed) || blocked) && (
        <Help
          typing={!blocked}
          hint={warning?.hint}
          close={() => {
            dismiss(true);
            setBlocked(false);
          }}
        />
      )}
      {volatile && (
        <p role="alert">This tab cannot keep edits through a reload. Copy your words first.</p>
      )}
      <fieldset className="grid min-w-0 gap-4" disabled={locked}>
        <Field
          label="Where I am"
          maxLength={500}
          value={value.start}
          onChange={(e) => edit({ ...value, start: e.target.value })}
        />
        <Field
          label="Goal"
          maxLength={240}
          value={value.goal}
          onChange={(e) => edit({ ...value, goal: e.target.value })}
        />
        {value.stations.map((station, i) => {
          function update(patch: Partial<typeof station>) {
            edit({
              ...value,
              stations: value.stations.map((s, n) => (n === i ? { ...s, ...patch } : s)),
            });
          }
          return (
            <fieldset key={i} className="grid min-w-0 gap-2">
              <legend>
                Station {i + 1} of {value.stations.length}
              </legend>
              <Field
                label="Station name"
                maxLength={240}
                value={station.title}
                onChange={(e) => update({ title: e.target.value })}
              />
              <Area
                label="Next step"
                rows={2}
                maxLength={500}
                value={station.step}
                onChange={(e) => update({ step: e.target.value })}
              />
            </fieldset>
          );
        })}
      </fieldset>
      {error && <p role="alert">{error}</p>}
      {deleted && (
        <p role="alert">
          The first task was deleted. You can make a new one from the first step or close this
          preview.
        </p>
      )}
      <Button
        key={String(deleted)}
        ref={deleted ? focusHeading : undefined}
        className="primary h-auto min-h-11 whitespace-normal motion-reduce:transition-none"
        onClick={() => yes(deleted)}
      >
        {deleted
          ? replace
            ? "Yes, replace path and make a new task"
            : "Make a new task"
          : replace
            ? "Yes, replace the saved path"
            : locked
              ? "Yes, open first task"
              : "Yes, save and open first task"}
      </Button>
      <Button onClick={close}>Close preview</Button>
    </section>
  );
}
