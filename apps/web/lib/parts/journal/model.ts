import { shift, week } from "../../insforge/flow/dates";
import { applyTemplateTokens, dayTokens, tempoBlockRanges } from "../../editor/markdown-model";

export type Words = {
  body: string;
  mood: string;
  helped: string;
  next: string;
  skipped: boolean;
  coach: boolean;
  sources: string[];
};
export type Entry = { kind: "day" | "week"; day: string; revision: number; words: Words };
export const blank = (): Words => ({
  body: "", mood: "", helped: "", next: "", skipped: false, coach: false, sources: [],
});

export function question(day: string) {
  return [
    "What did you notice today?",
    "What would feel good to put down?",
    "What felt a little easier?",
    "What would you like to remember?",
    "Where did you feel at ease?",
    "What made you curious?",
    "What do you need right now?",
  ][new Date(day + "T12:00Z").getUTCDay()];
}

// The adapter supplies the person's local completion date, never a due date.
export interface Activity {
  title: string;
  completed: string;
}
export function reflect(day: string, entries: Entry[], activity: Activity[]): Words {
  const start = week(day);
  const inside = (date: string) => date >= start && date < shift(start, 7) && date <= day;
  const days = entries.filter(e => e.kind === "day" && inside(e.day));
  const tasks = activity.filter(t => inside(t.completed)).slice(0, 5);
  const help = days.find(e => e.words.helped.trim());
  const writing = days.find(e => e.words.body.trim());
  const sources = tasks.map(t => t.completed + " · Task · " + t.title);
  if (!tasks.length && writing) sources.push(writing.day + " · Journal");
  if (help) sources.push(help.day + " · What helped");
  return {
    ...blank(),
    body: tasks.map(t => t.title).join("\n") || (writing ? "I wrote in my journal." : ""),
    helped: help?.words.helped ?? "",
    next: help ? "Could I make room for this again? " + help.words.helped : "",
    sources,
  };
}

export function blanks(body: string) {
  const blocks = tempoBlockRanges(body);
  const standard = dayTokens("2026-01-01");
  const names = new Set<string>();
  for (const match of body.matchAll(/\{\{\s*([a-zA-Z][\w-]*)\s*\}\}/g)) {
    if (!Object.hasOwn(standard, match[1]) &&
        !blocks.some(b => match.index >= b.from && match.index < b.to)) names.add(match[1]);
  }
  return [...names];
}
export function fill(body: string, day: string, title: string, answers: Record<string,string>) {
  return applyTemplateTokens(body, { ...answers, ...dayTokens(day), title });
}
