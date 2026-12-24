import { ChevronDown } from "lucide-react";
import { type ReactNode, useId, useLayoutEffect, useRef, useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import type { Row } from "@/lib/insforge/flow/contract";
import { words } from "@/lib/time/words";
import { Button, levels, useFlow } from "../flow/ui";

export type Task = Row<"tasks">;
const useDrawn = typeof window === "undefined" ? () => {} : useLayoutEffect;

/** What is finished gets a stroke of ink on each line of its words. `draw` draws it, once. */
export function Struck({ done, draw = false, children }: { done: boolean; draw?: boolean; children: ReactNode }) {
  const text = useRef<HTMLSpanElement>(null);
  const [lines, set] = useState<{ x: number; y: number; w: number }[]>([]);
  useDrawn(() => {
    const el = text.current;
    if (!done || !el) return;
    const measure = () => {
      const box = el.getBoundingClientRect();
      const inner = el.querySelector("span")?.getClientRects() ?? [];
      const next = [...inner].filter((r) => r.width > 0).map((r) => ({ x: r.left - box.left - 4, y: r.top - box.top + r.height * 0.56, w: r.width + 8 }));
      set((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [done]);
  return (
    <span ref={text} className="struck" data-done={done}>
      <span>{children}</span>
      {done && (
        <svg aria-hidden="true" className={draw ? "ink-drawn" : undefined}>
          {lines.map(({ x, y, w }) => (
            <path key={y} pathLength={1} d={`M${x} ${y + 1.5}C${x + w * 0.2} ${y - 2} ${x + w * 0.5} ${y + 2.6} ${x + w} ${y - 1.4}`} />
          ))}
        </svg>
      )}
    </span>
  );
}

/** Words that open more below them. What is folded away is still named. */
export function Fold({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) {
  return (
    <Collapsible className={"today-fold " + className}>
      <CollapsibleTrigger asChild>
        <Button className="quiet-button today-more">
          {label}
          <ChevronDown size={17} aria-hidden="true" />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent forceMount className="data-[state=closed]:hidden">
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}

const long = (minutes: number) =>
  minutes % 60 ? `${minutes} min` : `${minutes / 60} ${minutes === 60 ? "hour" : "hours"}`;

/** A task as one row between thin lines. Pressing its box or its words finishes it, or opens it again. */
export function TaskLine({ task, draw, finished, note, children }: {
  task: Task;
  /** It was finished on this screen a moment ago. */
  draw?: boolean;
  finished?: () => void;
  note?: string;
  children?: ReactNode;
}) {
  const { run, tick, cal } = useFlow();
  const id = useId();
  const dates = words(cal.timeZone);
  const done = task.status === "done";
  const facts = done
    ? [task.completedAt ? `done at ${dates.time(task.completedAt)}` : "done"]
    : [
        note,
        task.timeEstimate != null && long(task.timeEstimate),
        task.dueAt != null && dates.due(task.dueAt),
        task.flexibility === "fixed" && "Fixed",
      ].filter(Boolean);
  return (
    <li className="today-task" data-task={task._id}>
      <span className="today-check">
        <Checkbox
          id={id}
          checked={done}
          aria-label={task.title}
          onCheckedChange={() => {
            if (!done) finished?.();
            run(() => tick(task));
          }}
        />
      </span>
      <label htmlFor={id} dir="auto" className="today-name">
        <Struck done={done} draw={draw}><bdi>{task.title}</bdi></Struck>
      </label>
      {facts.length > 0 && <small className="today-when">{facts.join(", ")}</small>}
      {children && <div className="today-inside">{children}</div>}
    </li>
  );
}

/** What else is known about the open thing, in one quiet line. */
export function TaskFacts({ task }: { task: Task }) {
  const facts = [task.energy && `Energy: ${levels[task.energy].toLowerCase()}`, task.projectName].filter(Boolean);
  if (!facts.length && !task.description) return null;
  return (
    <div className="today-facts quiet">
      {facts.length > 0 && <p dir="auto">{facts.join(" · ")}</p>}
      {task.description && <p dir="auto">{task.description}</p>}
    </div>
  );
}
