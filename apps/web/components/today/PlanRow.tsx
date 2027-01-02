import { CalendarDays, CircleSlash, Coffee, Sun, Sunrise, Trash2 } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { type MenuItem, Month, Quiet, Row } from "@/components/look";
import type { Row as Saved } from "@/lib/insforge/flow/contract";
import { fail } from "@/lib/insforge/flow/contract";
import { shift } from "@/lib/insforge/flow/dates";
import { undoWindow } from "@/lib/insforge/flow/practice";
import { dateWords } from "@/lib/projects/board";
import { saveTodayTask } from "@/lib/projects/store";
import { words } from "@/lib/time/words";
import { open } from "@/lib/today/order";
import type { Remove } from "../flow/Removal";
import { Sheet, useFlow } from "../flow/ui";

type Task = Saved<"tasks">;
/** The task that was ticked last. Its Undo gets the focus when the tick itself lost it. */
let ticked = "";
export const undoNext = (id: string) => { ticked = id; };

/** Another day for a task, or none, each with Undo for five minutes. */
export function useMoves() {
  const { client, uid, mock, run, keepUndo, readPlannedTasks, update, cal, day } = useFlow();
  const latest = async (id: string) => (await readPlannedTasks()).find((task) => task._id === id);
  function write(task: Task, message: string, save: () => Promise<unknown>, back: (now: Task) => Promise<unknown>) {
    run(async () => {
      await save();
      // Saved already. Without this look only Undo is missing.
      const after = await latest(task._id).catch(() => undefined);
      if (!after) return;
      keepUndo?.({
        id: task._id, message, expiresAt: Date.now() + undoWindow,
        restore: async () => {
          const now = await latest(task._id);
          if (!now || now.updatedAt !== after.updatedAt) return fail("stale");
          return back(now);
        },
      });
    });
  }
  return {
    move(task: Task, doOn: string | null) {
      const due = cal.dueDay(task);
      const message = doOn === day ? "Moved to today" : doOn === shift(day, 1) ? "Moved to tomorrow"
        : doOn ? "Planned for " + words(cal.timeZone).day(doOn) : due ? "No day now. It still has its date" : "It can wait now";
      write(task, message, () => saveTodayTask(client, uid, mock, task, { doOn }),
        (now) => saveTodayTask(client, uid, mock, now, { doOn: task.doOn ?? null }));
    },
    letGo(task: Task) {
      write(task, "Let go. It is under Cancelled in Tasks", () => saveTodayTask(client, uid, mock, task, { status: "cancelled" }),
        () => update("tasks", task._id, { status: task.status }));
    },
  };
}

/** The day in one or two words, for the end of a line. The whole sentence is there for a screen reader. */
export function shortDay(task: Pick<Task, "dueAt" | "dueOn" | "doOn">, day: string, cal: ReturnType<typeof useFlow>["cal"]) {
  const due = cal.dueDay(task);
  const at = due ?? task.doOn;
  if (!at || (!due && at === day)) return "";
  const name = at === day ? "today" : at === shift(day, 1) ? "tomorrow" : at === shift(day, -1) ? "yesterday"
    : new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  // A date with an hour of its own says it, as before.
  const ms = due && !task.dueOn ? task.dueAt : null;
  const hour = ms != null && ms !== cal.startOfDay(at) ? " " + words(cal.timeZone).hour(ms) : "";
  const said = (at < day ? "from " + name : due ? "by " + name : name) + hour;
  return said[0].toUpperCase() + said.slice(1);
}
const long = (minutes: number) => minutes % 60 ? `${minutes} min` : `${minutes / 60} ${minutes === 60 ? "hour" : "hours"}`;

/** On a phone the box of Today holds on to the lower edge and lies over the list. The line with Undo is moved above it, and only
    as far as it is covered. There is always room for that: the line comes before the box, and at the end the box lies under it. */
function showWhole(line: HTMLElement | null) {
  const box = line?.closest(".today-new")?.querySelector<HTMLElement>(":scope > .look-add");
  const page = line?.closest<HTMLElement>(".content");
  if (!line?.isConnected || !page || !box || getComputedStyle(box).position !== "sticky") return;
  const under = line.getBoundingClientRect().bottom + 12 - box.getBoundingClientRect().top;
  const before = !!(line.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING);
  if (under <= 0 || !before) return;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches || !!line.closest(".tf[data-still='true']");
  page.scrollBy({ top: under, behavior: still ? "instant" : "smooth" });
}

/** One task on one line: a circle to tick, its name to open it, one short note, and the rest behind three dots. */
export function PlanRow({ task, note, select, take, letGo, onTick, trouble }: {
  task: Task;
  note?: string;
  select?: (id: string) => void;
  /** Removes it. Without it there is no such line in the menu. */
  take?: Remove;
  /** Also offers "Let it go". */
  letGo?: boolean;
  onTick?: (id: string) => void;
  trouble?: ReactNode;
}) {
  const { go, tick, run, day, cal, canUndo, undoOne } = useFlow();
  const moves = useMoves();
  const row = useRef<HTMLLIElement>(null);
  const [picking, pick] = useState(false);
  const live = open(task);
  const back = !!canUndo?.(task._id) && task.status === "done";
  const date = live && shortDay(task, day, cal);
  const said = note ?? (date ? <><span aria-hidden="true">{date}</span><span className="sr-only">{dateWords({ ...task, today: day, cal, compact: "today" })}</span></> :
    (live && task.timeEstimate != null && long(task.timeEstimate)) || (live && task.flexibility === "fixed" && "Fixed"));
  const more: MenuItem[] = live ? [
    ...(task.doOn === day ? [] : [{ label: "Do it today", icon: <Sun />, onSelect: () => moves.move(task, day) }]),
    { label: "Tomorrow", icon: <Sunrise />, onSelect: () => moves.move(task, shift(day, 1)) },
    { label: "Pick a day", icon: <CalendarDays />, onSelect: () => pick(true) },
    ...(task.doOn ? [{ label: "Let it wait, no day", icon: <Coffee />, onSelect: () => moves.move(task, null) }] : []),
    ...(letGo ? [{ label: "Let it go", icon: <CircleSlash />, onSelect: () => moves.letGo(task) }] : []),
  ] : [];
  if (take) more.push({ label: "Remove", icon: <Trash2 />, danger: true, onSelect: () => take(row.current) });
  return (
    <Row ref={row} data-task={task._id} title={task.title} done={task.status === "done"}
      onDone={task.status === "cancelled" ? undefined : () => {
        ticked = task.status === "done" ? "" : task._id;
        onTick?.(task._id);
        run(() => tick(task));
      }}
      onOpen={() => (select ? select(task._id) : go("tasks", task._id))} note={back ? undefined : said || undefined} more={back ? undefined : more}>
      {back && (
        <Quiet data-undo-here="" aria-label={"Undo, " + task.title} onClick={() => undoOne?.(task._id)} ref={(button) => {
          if (!button || ticked !== task._id || button.matches(":disabled")) return;
          ticked = "";
          if (document.activeElement === document.body) button.focus({ preventScroll: true });
          requestAnimationFrame(() => showWhole(button.closest("li")));
        }}>Undo</Quiet>
      )}
      {trouble}
      {picking && (
        <Sheet label="Pick a day" close={() => pick(false)}>
          <p dir="auto">{task.title}</p>
          <Month value={task.doOn ?? ""} clear={task.doOn ? "No day" : undefined} choose={(next) => {
            pick(false);
            moves.move(task, next || null);
          }} />
        </Sheet>
      )}
    </Row>
  );
}
/** What was ticked on this screen counts as open until the screen is left, so its line stays under the finger. */
export function useSteady(tasks: Task[]) {
  const [here, add] = useState<readonly string[]>([]);
  const real = new Map(tasks.map((task) => [task._id, task]));
  return {
    onTick: (id: string) => add((old) => [...old, id]),
    seen: tasks.map((task) => task.status === "done" && here.includes(task._id) ? { ...task, status: "todo" as const } : task),
    /** The tasks as they are saved. */
    real: (list: Task[]) => list.map((task) => real.get(task._id) ?? task),
  };
}
