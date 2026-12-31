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

// Goal, path and first task live in separate tables. Reusing the goal UUID
// makes both inserts safe to resume, even after losing a response.
export async function preview(flow: Flow, id: string, title: string, send: Send = post) {
  const { uid } = flow;
  const key = `tempo:roadmap:goal:${uid}:${id}`;
  function saved(snapshot: Snapshot) {
    if (snapshot.uid !== uid) throw 403;
    const item = snapshot.items.find((entry) => entry.id === id);
    if (!item) return;
    if (item.kind !== "path") throw 409;
    return item.content;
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
  const value: Path = raw ? JSON.parse(raw) : (existing ?? suggested(title));
  let pending = false;
  return {
    value,
    volatile: roadmapFallback.has(key),
    get confirmed() {
      return !!existing;
    },
    keep(next: Path) {
      const words = JSON.stringify(next);
      try {
        sessionStorage.setItem(key, words);
        roadmapFallback.delete(key);
        return true;
      } catch {
        roadmapFallback.set(key, words);
        return false;
      }
    },
    confirm(next: Path, failed: (error: unknown) => void) {
      if (pending) return;
      flow.run(
        async () => {
          pending = true;
          try {
            const content = path.parse(next);
            if (!existing) {
              const result = await send({ op: "save", uid, id, kind: "path", content }).catch(
                (error) => {
                  if (error !== 409) throw error;
                  return send({ op: "mine" });
                }
              );
              existing = saved(result);
            }
            // Database JSON object order can differ from the editor's.
            if (!existing || JSON.stringify(path.parse(existing)) !== JSON.stringify(content))
              throw 409;
            const title = content.stations[0].step;
            const task = (await flow.client.list(uid, "tasks")).find((row) => row._id === id);
            if (!task)
              await flow.create("tasks", { title, priority: "medium", status: "todo" }, id);
            else if (task.title !== title) throw 409;
          } catch (error) {
            pending = false;
            failed(error);
            throw error;
          }
        },
        () => {
          roadmapFallback.delete(key);
          try {
            sessionStorage.removeItem(key);
          } catch {
            // The confirmed path is now available from the account.
          }
          flow.go("tasks", id);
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

function focusHeading(node: HTMLHeadingElement | null) {
  node?.focus();
}

function Editor({ draft, close }: { draft: Preview; close: () => void }) {
  const [value, setValue] = useState(draft.value);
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
  function yes() {
    if (urgent || (warning && !dismissed)) return setBlocked(true);
    if (!path.safeParse(value).success)
      return setError("Fill in the start, goal and each station name and step.");
    draft.confirm(value, (reason) => {
      if (reason === 422) setBlocked(true);
      else
        setError(
          reason === 409
            ? "The saved copy differs. Copy your edits before continuing."
            : "Could not finish. Your draft is here. Try again."
        );
    });
  }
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
        {draft.confirmed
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
      <fieldset className="grid min-w-0 gap-4" disabled={draft.confirmed}>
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
      <Button
        className="primary h-auto min-h-11 whitespace-normal motion-reduce:transition-none"
        onClick={yes}
      >
        {draft.confirmed ? "Yes, open first task" : "Yes, save and open first task"}
      </Button>
      <Button onClick={close}>Close preview</Button>
    </section>
  );
}
