import { History, LifeBuoy, ListPlus, Repeat2, Waves } from "lucide-react";
import { useState } from "react";
import { Menu, Quiet, Rows } from "@/components/look";
import { PlanRow, useSteady } from "@/components/today/PlanRow";
import { Fold } from "@/components/today/TaskLine";
import type { Row } from "@/lib/insforge/flow/contract";
import { dayLists, taskDay } from "@/lib/projects/board";
import { open } from "@/lib/today/order";
import Repeat from "../parts/repeat/Door";
import { DayBrief } from "./DayBrief";
import { DumpReview } from "./DumpReview";
import { useRemovalRows } from "./Removal";
import { OneStep, QuickAdd } from "./Tasks";
import { TaskReminder } from "./TaskReminder";
import { useFlow } from "./ui";

type Task = Row<"tasks">;
type Tool = "brief" | "repeat" | "dump" | "calm";
export const repeats = process.env.NEXT_PUBLIC_TEMPO_PART_REPEAT === "1";

/** The new list: one field to add, one line for each task, the finished ones folded away. */
export function TaskList({ tasks, select }: { tasks: Task[]; select: (id: string) => void }) {
  const { day, cal, mock } = useFlow();
  const draw = useRemovalRows("tasks");
  const steady = useSteady(tasks);
  const [tool, use] = useState<Tool>();
  const [list, startList] = useState(0);
  const held = (name: Tool) => ({ shown: tool === name, show: (on: boolean) => use(on ? name : undefined) });
  const { current, earlier, future } = dayLists(steady.seen.filter(open), day, cal);
  const loose = current.filter((task) => taskDay(task, day, cal).bucket === "loose");
  const soon = future.slice().sort((a, b) => (taskDay(a, day, cal).day ?? "").localeCompare(taskDay(b, day, cal).day ?? ""));
  const rows = (group: Task[], name: string) => draw(steady.real(group), (task, trouble, take) => (
    <PlanRow task={task} select={select} take={take} trouble={trouble} onTick={steady.onTick} />
  ), name, true);
  const groups = [
    ["today", "Today", rows(current.filter((task) => !loose.includes(task)), "today")],
    ["left", "Left over from before", rows(earlier, "left")],
    ["loose", "Any day", rows(loose, "loose")],
    ["later", "Later", rows(soon, "later")],
  ] as const;
  const folded = [
    ["Completed", rows(steady.seen.filter((task) => task.status === "done"), "completed")],
    ["Cancelled", rows(steady.seen.filter((task) => task.status === "cancelled"), "cancelled")],
  ] as const;
  const count = tasks.filter(open).length;
  if (tool === "repeat") return <div className="look-repeat"><Repeat hold={held("repeat")} /></div>;
  return (
    <div className="tasks-sheet">
      <QuickAdd list={list} />
      <div className="tasks-head">
        <p>{count ? `${count} open` : ""}</p>
        {repeats && <Quiet onClick={() => use("repeat")}><Repeat2 aria-hidden="true" size={18} /><span>Tasks that come back</span></Quiet>}
        <Menu label="More for your tasks" items={[
          { label: "Catch me up", icon: <History />, onSelect: () => use("brief") },
          { label: "Start a list", icon: <ListPlus />, onSelect: () => startList((n) => n + 1) },
          ...(mock ? [] : [
            { label: "Empty my head", icon: <Waves />, onSelect: () => use("dump") },
            { label: "I’m overwhelmed", icon: <LifeBuoy />, onSelect: () => use("calm") },
          ]),
        ]} />
      </div>
      <DayBrief select={select} hold={held("brief")} />
      {!mock && <><DumpReview hold={held("dump")} /><OneStep hold={held("calm")} /></>}
      {groups.map(([key, title, lines]) => lines.length > 0 && (
        <section key={key} className="tasks-group">
          <h2 className="look-title">{title}</h2>
          <Rows>{lines}</Rows>
        </section>
      ))}
      {groups.every(([, , lines]) => !lines.length) && (
        <p className="tasks-empty">{tasks.some((task) => task.status === "done") ? "Nothing open. That is all done." : "Nothing here yet. What you add shows up here."}</p>
      )}
      <div className="tasks-folds">
        {folded.map(([title, lines]) => lines.length > 0 && <Fold key={title} label={`${title} · ${lines.length}`}><Rows>{lines}</Rows></Fold>)}
      </div>
      {!mock && <div className="tasks-missed"><TaskReminder /></div>}
    </div>
  );
}
