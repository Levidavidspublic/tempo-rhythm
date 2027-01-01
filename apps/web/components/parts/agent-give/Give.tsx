"use client";

import { useContext, useEffect, useRef, useState } from "react";
import { Help } from "../../coach-crisis/Help";
import { Button, Context, type View } from "../../flow/ui";
import type { Row } from "../../../lib/insforge/flow/contract";
import {
  assign, enabled, fromMessage, history, names, needsHelp, sourceOf, type Origin,
} from "../../../lib/parts/agent-give/give";

type Task = Row<"tasks">;
type Message = { text: string; origin: Origin; thread: string; id: string; folded?: boolean };

function allowed(view: View | null): view is View {
  return enabled(process.env.NEXT_PUBLIC_TEMPO_PART_AGENT_GIVE) && !!view?.uid &&
    !view.account.access?.isAgent && (view.mock || view.account.premium || !!view.account.access?.paid);
}

export function MessageTask(props: Message) {
  const view = useContext(Context);
  if (!allowed(view)) return null;
  // The places that show a saved reply already put the help beside it.
  if (needsHelp(props.text)) return props.origin === "tasks" ? <Help /> : null;
  return <Make key={[view.uid, props.thread, props.id].join("/")} {...props} view={view} />;
}

function Make({ text, origin, thread, id, folded, view }: Message & { view: View }) {
  const [saved, setSaved] = useState("");
  const [error, setError] = useState(false);
  const once = useRef("");
  const busy = useRef(false);
  const anchor = "give/" + thread + "/" + id;
  useEffect(() => {
    if (location.hash !== "#" + anchor) return;
    const target = document.getElementById(anchor);
    const group = target?.parentElement?.closest("details");
    if (group) group.open = true;
    target?.scrollIntoView({ block: "center" });
  }, [anchor]);
  function make() {
    const task = fromMessage(text, origin, thread, id);
    if (!task || busy.current) return;
    once.current ||= crypto.randomUUID();
    view.run(async () => {
      busy.current = true;
      try {
        await view.create("tasks", task, once.current);
        setSaved(once.current);
        setError(false);
      } catch (e) {
        setError(true);
        throw e;
      } finally {
        busy.current = false;
      }
    });
  }
  const action = saved
    ? <Button className="link" onClick={() => view.go("tasks", saved)}>Open task</Button>
    : <Button className="link" onClick={make}>Make it a task</Button>;
  return <div id={anchor}>
    {folded && !saved ? <details><summary>More</summary>{action}</details> : action}
    {error && <output>Couldn’t confirm the save. Try again.</output>}
  </div>;
}

export function Give({ task, edited }: { task: Task; edited: boolean }) {
  const view = useContext(Context);
  if (!allowed(view)) return null;
  if (needsHelp(task.title) || needsHelp(task.description ?? "")) return <Help />;
  const [latest, ...earlier] = history(task.description);
  const source = sourceOf(task.description);
  const first = task.checklist?.find(step => !step.completed);
  return <section className="stack" aria-label="Task owner" style={{ overflowWrap: "anywhere" }}>
    {source && <>
      <a href={source}>Back to message</a>
      {first && (needsHelp(first.text) ? <Help /> : <small>{first.text}</small>)}
    </>}
    <label>Who does this?{" "}
      <select value={latest?.name ?? "Me"} disabled={edited} onChange={event => {
        const name = names.find(item => item === event.target.value);
        if (!name) return;
        const description = assign(task.title, task.description, name);
        if (description) view.run(() => view.update("tasks", task._id, { description }));
      }}>
        {names.map(name => <option key={name}>{name}</option>)}
      </select>
    </label>
    <small>{edited ? "Save your edits first." : "Practice agents see only the saved title. No cost."}</small>
    {latest && <div aria-live="polite">
      <b>{latest.name}</b> · <bdi>{latest.answer}</bdi>
      {latest.name !== "Me" && <MessageTask origin="tasks" thread={task._id} id={String(earlier.length)} text={latest.answer} />}
    </div>}
    {earlier.length > 0 && <details>
      <summary>{earlier.length} earlier</summary>
      {earlier.map((turn, i) => <p key={earlier.length - i}>
        You · <bdi>{turn.title}</bdi><br />{turn.name} · <bdi>{turn.answer}</bdi>
        {turn.name !== "Me" && <MessageTask origin="tasks" thread={task._id} id={String(earlier.length - i - 1)} text={turn.answer} />}
      </p>)}
    </details>}
  </section>;
}
