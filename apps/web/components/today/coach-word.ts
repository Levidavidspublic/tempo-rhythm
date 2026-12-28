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
  /** The title of what the timer runs for. */
  running?: string;
  /** For a phone: at most two lines. */
  short?: boolean;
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
function named(title: string, most = 60) {
  const signs = Array.from(title.trim());
  return `\u2068“${signs.length > most ? signs.slice(0, most - 1).join("").trimEnd() + "…" : signs.join("")}”\u2069`;
}

function reason(next: NonNullable<WordInput["next"]>, time: WordInput["time"], now: number) {
  // A time that has passed is no reason, and nobody is told that it passed.
  if (next.timed && next.dueAt != null && next.dueAt > now) return `it is due by ${time(next.dueAt)}`;
  if (next.picked) return "you picked it for today";
  if (next.priority === "high") return "it matters most on your list";
  if (next.minutes && next.minutes <= 15) return "it is short";
  return "it is first on your list";
}

/** Two lines on a phone of 390 pixels, counted in signs. */
export const phoneSigns = 62;
/** The longest title that still leaves two lines. */
function fit(say: (title: (text: string) => string) => string) {
  for (let most = 40; ; most--) {
    const text = say((title) => named(title, most));
    if (most <= 8 || Array.from(text.replace(/[\u2068\u2069]/g, "")).length <= phoneSigns) return text;
  }
}

const isOn = (item: RuleItem, now: number) => item.start <= now && now < item.end;

/**
 * One or two sentences with a reason, made from what the app already knows. No model is asked.
 * What already runs is named, and then nothing else is started.
 */
export function coachWord(input: WordInput): string {
  const { now, time, small, mood, done, running, next, items, idea, short } = input;
  const feeling = mood ? feelings[mood - 1].toLowerCase() : null;
  if (running)
    return short
      ? fit((name) => `You are on ${name(running)} now. The rest can wait.`)
      : `You are on ${named(running)} now. Everything else can wait, because one thing at a time is enough.`;
  const planned = items.filter((item) => item.status !== "done" && item.status !== "skipped");
  const on = small || done ? [] : planned.filter((item) => isOn(item, now));
  const begun = next?.status === "in_progress";
  if (on.length && !on.some((item) => item.taskId && item.taskId === next?.id)) {
    const last = on.reduce((a, b) => (b.end > a.end ? b : a));
    return short
      ? fit((name) => `${name(last.title)} runs until ${time(last.end)}. The rest can wait.`)
      : `${named(last.title)} runs until ${time(last.end)}. Everything else can wait until then.`;
  }
  if (next && begun)
    return short
      ? fit((name) => `You are on ${name(next.title)}. One small step is enough.`)
      : `You are on ${named(next.title)}, because you already began it. One small step is enough.`;
  if (small) {
    if (short) return next ? fit((name) => `One small step is enough. Begin with ${name(next.title)}.`) : "One small step is enough. Take one slow breath first.";
    return `One small step is enough today${feeling ? `, because you feel ${feeling}` : ""}. ` +
      (next ? `Begin with ${named(next.title)}, and stop there if you like.` : "Take one slow breath first.");
  }
  if (done) {
    const what = done === 1 ? "You did it" : `You finished ${done === 3 ? "your three" : (numbers[done] ?? done)} things`;
    return short ? `${what}. The rest can wait.` : `${what}. You can stop here, because the rest can wait.`;
  }
  if (next && on.length)
    return short
      ? fit((name) => `This is the time you kept for ${name(next.title)}.`)
      : `This is the time you kept for ${named(next.title)}. One small step is enough.`;
  if (idea && (!next || idea.taskId === next.id)) {
    if (short) return fit((name) => `${name(idea.title)} could start at ${time(idea.start)}, if you say yes.`);
    const why = idea.why?.trim().split(/(?<=[.?!])\s+/)[0] || "There is room for it.";
    return `${named(idea.title)} could start at ${time(idea.start)}, if you say yes. ${why}`;
  }
  if (!next)
    return short
      ? "What’s one small step? Add one small thing."
      : "What’s one small step? Add one small thing, or empty your head first and sort it later.";
  const why = reason(next, time, now);
  const after = planned.filter((item) => item.start > now && item.taskId !== next.id).sort((a, b) => a.start - b.start)[0];
  const hours = after ? Math.floor((after.start - now) / 3600000 + 0.25) : 0;
  if (short)
    return fit((name) => after && hours >= 1
      ? `Free until ${time(after.start)}. Start with ${name(next.title)}.`
      : `Start with ${name(next.title)}, because ${why.replace(/ (for today|on your list)$/, "")}.`);
  const start = `tart with ${named(next.title)}, because ${why}.`;
  if (after && hours >= 1)
    return `You have ${hours === 1 ? "about a free hour" : `about ${numbers[hours] ?? hours} free hours`} before ${named(after.title)}. S${start}`;
  if (mood && mood >= 4) return `You feel ${feeling} today. S${start}`;
  return `S${start} One small step is enough.`;
}
