import type { Timer } from "../../../components/flow/Life";
import type { Row } from "../../insforge/flow/contract";

export const minute = 60_000;
export type Session = {
  timer: Timer;
  goal: string;
  steps: string[];
  minutes: number;
  every: number;
  answered: number;
  quiet: boolean;
};

export function begin(goal: string, step: string, minutes: number, every: number, quiet: boolean, now: number): Session {
  return {
    timer: { startedAt: now, pausedAt: null, pausedMs: 0, label: goal, taskId: null },
    goal, steps: [step], minutes, every, quiet, answered: 0,
  };
}

// A wake-up crosses any number of boundaries but offers only one check-in.
export function phase(s: Session, elapsedMs: number) {
  const remaining = Math.max(0, s.minutes * minute - elapsedMs);
  const slot = Math.floor(elapsedMs / (s.every * minute));
  const state = !remaining || s.timer.stopped ? "end" : s.timer.pausedAt !== null ? "break"
    : !s.quiet && slot > s.answered ? "check" : "work";
  return { remaining, slot, state };
}

export function resume(s: Session, now: number, slot: number): Session {
  const t = s.timer;
  return { ...s, answered: slot, timer: {
    ...t, pausedAt: null, pausedMs: t.pausedMs + Math.max(0, now - (t.pausedAt ?? now)),
  }};
}

// Keep one readable Journal entry. Only timing and preferences go in the footer.
// Single-line fields cannot introduce a fenced task or a second footer.
export function entry(s: Session, result?: string) {
  const { startedAt, pausedAt, pausedMs } = s.timer;
  const lines = [s.goal, ...s.steps.map(step => "Step: " + step)];
  if (result !== undefined) return [...lines, "", result].join("\n");
  return [...lines, `Focus · ${s.minutes} min · ${s.every} · ${+s.quiet} · ${s.answered} · ${startedAt} · ${pausedAt ?? 0} · ${pausedMs}`].join("\n");
}

export function restore(note: Pick<Row<"notes">, "body" | "pageType" | "title">): Session | undefined {
  if (note.pageType !== "journal" || !note.title.startsWith("Work beside me · ")) return;
  const [goal, ...lines] = note.body.split("\n");
  const footer = lines.pop();
  if (!goal?.trim() || goal.length > 120 || !lines.length || !footer) return;
  const steps = lines.map(line => line.slice(6));
  if (steps.some(step => !step.trim() || step.length > 240)) return;
  const nums = footer.match(/\d+/g)?.map(Number);
  if (!nums || nums.length !== 7 || !nums.every(Number.isSafeInteger)) return;
  const [minutes, every, quiet, answered, start, pause, pausedMs] = nums;
  if (!start || minutes < 1 || minutes > 480 || !every || every > 480 ||
    (pause && pause < start + pausedMs) || answered > minutes) return;
  const s = begin(goal, steps[0], minutes, every, !!quiet, start);
  s.steps = steps;
  s.answered = answered;
  s.timer.pausedAt = pause || null;
  s.timer.pausedMs = pausedMs;
  // A hand-edited page remains a page. Never rewrite unrecognised text.
  return entry(s) === note.body ? s : undefined;
}
