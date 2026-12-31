import { taskDay } from "../projects/board";
import { minutesFromMs } from "../../components/tracking/focusBlockStats";
import { buildTrackingDashboard } from "../trackingDashboard";
import type { Tables, Row } from "../insforge/flow/contract";
import { type calendar, week, shift } from "../insforge/flow/dates";
import { parseArtifact, type ChatArtifact } from "../openui/chat-artifact";
import type { AgentNow } from "../updates/types";
import { stateWords } from "../updates/words";
import type { NeedsYouItem } from "../rooms/needs-you";
import type { Source } from "./definition";
import { words, dayWords } from "./words";

export type Inputs = Pick<
  Tables,
  | "tasks"
  | "habits"
  | "habit_check_ins"
  | "notes"
  | "goals"
  | "focus_blocks"
  | "calendar_events"
  | "flow_items"
> & {
  agents: AgentNow[];
  approvals: Pick<NeedsYouItem, "text" | "from">[];
  artifacts: unknown[];
};
export type Item = {
  text: string;
  detail?: string;
  task?: Row<"tasks">;
  value?: number;
  done?: boolean;
  artifact?: ChatArtifact;
};
export type Data = Record<Source, Item[]>;
export function collect(r: Inputs, day: string, cal: ReturnType<typeof calendar>, start = 1): Data {
  const monday = week(day, start);
  const recent = Array.from({ length: 7 }, (_, i) => shift(day, i - 6));
  const next = Array.from({ length: 7 }, (_, i) => shift(day, i));
  const tasks = r.tasks.filter((t) => t.status !== "cancelled");
  const open = tasks.filter((t) => t.status !== "done");
  const due = (t: Row<"tasks">) => cal.dueDay(t);
  const scheduled = (t: Row<"tasks">) => taskDay(t, day, cal).day;
  const item = (task: Row<"tasks">) => ({
    task,
    text: task.title,
    done: task.status === "done",
    detail: scheduled(task) ?? undefined,
  });
  const focus = buildTrackingDashboard(
    r.focus_blocks.flatMap((b) => {
      const d = cal.date(b.startedAtMs);
      return recent.includes(d)
        ? [
            {
              id: b._id,
              completedAt: Date.parse(d),
              durationMinutes: minutesFromMs(b.durationMs),
              intention: "",
            },
          ]
        : [];
    })
  ).chart.points;
  const projects = r.notes.filter((n) => n.pageType === "project");
  const launch = (name?: string | null) => /\blaunch\b/i.test(name ?? "");
  const events = r.calendar_events
    .filter((e) => cal.intersects(e, day, shift(day, 7)))
    .sort(
      (a, b) =>
        (a.startsAtMs ?? cal.startOfDay(a.startDate!)) -
        (b.startsAtMs ?? cal.startOfDay(b.startDate!))
    );
  return {
    today: tasks.filter((t) => scheduled(t) === day).map(item),
    week: tasks
      .filter((t) => {
        const d = scheduled(t);
        return d && d >= monday && d < shift(monday, 7);
      })
      .map(item),
    open: open.map(item),
    late: open
      .filter((t) => {
        const d = due(t);
        return d && d < day;
      })
      .sort((a, b) => due(a)!.localeCompare(due(b)!))
      .map((t) => ({ ...item(t), detail: due(t) ?? undefined })),
    launch: tasks
      .filter(
        (t) => launch(t.projectName) || launch(projects.find((n) => n._id === t.projectId)?.title)
      )
      .map(item),
    energy: open.filter((t) => t.energy).map((t) => ({ task: t, text: t.title, detail: t.energy! })),
    projects: projects.map((n) => ({ text: n.title })),
    goals: r.goals
      .filter((g) => g.status !== "archived")
      .map((g) => ({
        text: g.title,
        detail: g.progressPercent == null ? undefined : g.progressPercent + "%",
      })),
    cards: r.flow_items
      .filter((c) => c.kind === "card")
      .map((c) => ({ text: c.title, detail: c.body })),
    notes: r.notes
      .filter((n) => n.pageType !== "project")
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((n) => ({ text: n.title, detail: n.body.slice(0, 240) })),
    habits: r.habits.map((h) => ({
      text: h.name,
      done: r.habit_check_ins.some((c) => c.habitId === h._id && c.localDate === day),
    })),
    checks: recent.flatMap((text) => {
      const value = r.habit_check_ins.filter((c) => c.localDate === text).length;
      return value ? [{ text, value }] : [];
    }),
    minutes: focus.map((p) => ({ text: p.day, value: p.minutes })),
    events: events.map((e) => ({
      text: e.title,
      detail:
        e.startsAtMs != null
          ? dayWords(cal.date(e.startsAtMs), day) + " " + cal.time(e.startsAtMs)
          : dayWords(e.startDate!, day) + " · " + words.allDay,
      value: next.findIndex((d) => cal.intersects(e, d)),
    })),
    agents: r.agents.map((a) => ({
      text: a.who.name,
      detail: [stateWords[a.state], a.doing, a.last?.body].filter(Boolean).join(" · "),
    })),
    approvals: r.approvals.map((a) => ({ text: a.text, detail: a.from ?? undefined })),
    artifacts: r.artifacts.flatMap((raw) => {
      const artifact = parseArtifact(raw);
      return artifact ? [{ text: artifact.fallback, artifact }] : [];
    }),
  };
}
