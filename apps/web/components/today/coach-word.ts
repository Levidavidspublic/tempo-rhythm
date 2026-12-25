import type { RuleItem } from "./rule";

export const feelings = ["Very low", "Low", "Okay", "Good", "Very good"] as const;

export type WordInput = {
  now: number;
  /** A time in words, on the person's clock. */
  time: (ms: number) => string;
  small: boolean;
  mood: number | null;
  /** How many things are finished, when nothing is open any more. */
  done: number;
  focused?: boolean;
  next?: {
    id: string;
    title: string;
    priority: string;
    status: string;
    picked: boolean;
    dueAt?: number | null;
    /** The due date has a time of its own. */
    timed?: boolean;
    minutes?: number | null;
  };
  items: RuleItem[];
  idea?: { title: string; taskId?: string; start: number; why: string | null };
};

const numbers = ["", "one", "two", "three", "four", "five", "six"];

/** A title inside a sentence: short, and with its own reading direction. */
function named(title: string) {
  const signs = Array.from(title.trim());
  return `\u2068“${signs.length > 60 ? signs.slice(0, 59).join("").trimEnd() + "…" : signs.join("")}”\u2069`;
}

function reason(next: NonNullable<WordInput["next"]>, time: WordInput["time"], now: number) {
  if (next.status === "in_progress") return "you already began it";
  // A time that has passed is no reason, and nobody is told that it passed.
  if (next.timed && next.dueAt != null && next.dueAt > now) return `it is due by ${time(next.dueAt)}`;
  if (next.picked) return "you picked it for today";
  if (next.priority === "high") return "it matters most on your list";
  if (next.minutes && next.minutes <= 15) return "it is short";
  return "it is first on your list";
}

/** One or two sentences with a reason, made from what the app already knows. No model is asked. */
export function coachWord({ now, time, small, mood, done, focused, next, items, idea }: WordInput): string {
  const feeling = mood ? feelings[mood - 1].toLowerCase() : null;
  if (small)
    return `One small step is enough today${feeling ? `, because you feel ${feeling}` : ""}. ` +
      (next ? `Begin with ${named(next.title)}, and stop there if you like.` : "Take one slow breath first.");
  if (next && focused) return `You are on ${named(next.title)} now. Everything else can wait, because one thing at a time is enough.`;
  if (done) {
    const what = done === 1 ? "You did it" : `You finished ${done === 3 ? "your three" : (numbers[done] ?? done)} things`;
    return `${what}. You can stop here, because the rest can wait.`;
  }
  if (idea && (!next || idea.taskId === next.id)) {
    const why = idea.why?.trim().split(/(?<=[.?!])\s+/)[0] || "There is room for it.";
    return `${named(idea.title)} could start at ${time(idea.start)}, if you say yes. ${why}`;
  }
  if (!next) return "What’s one small step? Add one small thing, or empty your head first and sort it later.";
  const start = `tart with ${named(next.title)}, because ${reason(next, time, now)}.`;
  const planned = items.filter((item) => item.status !== "done" && item.status !== "skipped");
  const on = planned.filter((item) => item.start <= now && now < item.end);
  if (on.some((item) => item.taskId === next.id))
    return `This is the time you kept for ${named(next.title)}. One small step is enough to begin.`;
  if (on.length) {
    const last = on.reduce((a, b) => (b.end > a.end ? b : a));
    return `${named(last.title)} runs until ${time(last.end)}. After that, s${start}`;
  }
  const after = planned.filter((item) => item.start > now && item.taskId !== next.id).sort((a, b) => a.start - b.start)[0];
  const hours = after ? Math.floor((after.start - now) / 3600000 + 0.25) : 0;
  if (after && hours >= 1)
    return `You have ${hours === 1 ? "about a free hour" : `about ${numbers[hours] ?? hours} free hours`} before ${named(after.title)}. S${start}`;
  if (mood && mood >= 4) return `You feel ${feeling} today. S${start}`;
  return `S${start} One small step is enough.`;
}
