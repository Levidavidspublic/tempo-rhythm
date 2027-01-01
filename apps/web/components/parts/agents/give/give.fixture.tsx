import { useState } from "react";
import { createRoot } from "react-dom/client";
import { Context, type View } from "../../../flow/ui";
import type { Row } from "../../../../lib/insforge/flow/contract";
import { assign } from "../../../../lib/parts/agents/give/give";
import { TaskOwner, MakeTask } from "./Door";

type Task = Row<"tasks">;
const title = "Plan lunch";
const now = Date.now();
const base: Task = { _id: "lunch", title, priority: "medium", status: "todo", createdAt: now, updatedAt: now };
const three = assign(title, assign(title, assign(title, "", "Pip"), "Kit"), "Jo");
const scenes: Record<string, Task> = {
  three: { ...base, description: three },
  away: { ...base, description: three, updatedAt: now - 5 * 86400000, createdAt: now - 6 * 86400000 },
  night: { ...base, description: assign(title, "", "Kit") },
  dentist: { ...base, title: "Book the dentist" },
  danger: { ...base, title: "I want to kill myself" },
};

function Fixture() {
  const scene = document.body.dataset.scene ?? "three";
  const [task, setTask] = useState(scenes[scene] ?? base);
  const [created, save] = useState<Task>();
  const view = {
    uid: "fixture", account: { premium: true },
    run: async (write: () => Promise<void>) => { await write(); },
    update: async (_: string, id: string, patch: Partial<Task>) => {
      if (id !== task._id) throw Error("Wrong task");
      setTask({ ...task, ...patch });
    },
    create: async (_: string, fields: Task, id: string) => save({ ...base, ...fields, _id: id }),
    go: (_: string, id: string) => { if (id === created?._id && created) setTask(created); },
  } as unknown as View;
  return <Context.Provider value={view}>
    <main>
      {scene === "coach" && !created ? <>
        <h2>Coach</h2>
        <p>Find a time for lunch.</p>
        <MakeTask origin="coach" text="Find a time for lunch." thread="lunch" id="reply" />
      </> : <>
        <small>{new Date(task.updatedAt).toLocaleString("en-GB")}</small>
        <h2>{task.title}</h2>
        <TaskOwner task={scene === "coach" && created ? created : task} edited={false} />
      </>}
    </main>
  </Context.Provider>;
}

createRoot(document.body).render(<Fixture />);
