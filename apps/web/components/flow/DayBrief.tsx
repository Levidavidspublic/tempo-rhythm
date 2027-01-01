import { useState } from "react";
import { open } from "@/lib/today/order";
import { Button, type Held, Sheet, useFlow } from "./ui";

export function DayBrief({ select, hold }: { select: (id: string) => void; hold?: Held }) {
  const { rows, cal, day } = useFlow();
  const own = useState(false);
  const [shown, show] = hold ? [hold.shown, hold.show] : own;
  const completed = rows.tasks.filter(t => t.status === "done" && t.completedAt && cal.date(t.completedAt) === day)
    .sort((a, b) => (a.completedAt ?? 0) - (b.completedAt ?? 0));
  const pending = rows.tasks.filter(t => open(t) && (!t.doOn || t.doOn <= day))
    .sort((a, b) => a.createdAt - b.createdAt);
  const facts = [...completed, ...pending];
  const links = facts.map(task => {
    const at = task.status === "done" ? task.completedAt : task.createdAt;
    return <li key={task._id}>
      {task.status === "done" ? "Done" : "Added"} {at ? cal.date(at) + " " + cal.time(at) : "at an unknown time"} ·{" "}
      <a className="underline" href={"/tasks#task-" + task._id} onClick={event => {
        event.preventDefault();
        show(false);
        select(task._id);
      }}><bdi>{task.title}</bdi></a>
    </li>;
  });
  return <>
    {!hold && <Button className="link" onClick={() => show(true)}>Catch me up</Button>}
    {shown && <Sheet label="Task update" close={() => show(false)}>
      <div className="stack text-lg">
        <p>{completed.length} done today. {pending.length} still need attention.</p>
        <ol>{links.slice(0, 4)}</ol>
        {links.length > 4 && <details><summary>More steps</summary><ol>{links.slice(4)}</ol></details>}
        {rows.tasks.some(t => t.status === "done" && !t.completedAt) && <p>Some completion times are unknown.</p>}
      </div>
    </Sheet>}
  </>;
}
