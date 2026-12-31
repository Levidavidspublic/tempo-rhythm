import { line, type Line } from "./engine";
import { boundary, fixedHelp } from "./safety";

export type Proposal = { line: Line; page?: number; old?: boolean };
export interface ReportReader {
  read(text: string, now: Date): { stop?: string; items: Proposal[] };
}
// A closed local vocabulary. Nothing from the source can become output text or a command.
const hints: [RegExp, string, string][] = [
  [
    /spoken instructions|several (?:steps|instructions)|one step|multi.step|הוראות/i,
    "give me one step at a time and write it down.",
    "breaking-down",
  ],
  [
    /read aloud|listening|reading|dyslex|קריאה|לקרוא/i,
    "offer to read a short line aloud.",
    "dyslexia-reading-writing",
  ],
  [
    /more time|extra time|time management|זמן/i,
    "leave extra time before I need to finish.",
    "time-blindness",
  ],
  [/breaks|concentrat|focus|הפסקות/i, "offer short rounds with a pause.", "focus-and-breaks"],
  [/quiet|noise|light sensitivity|רעש/i, "help me find a quieter place.", "sensory-overload"],
  [/start|begin|להתחיל/i, "help me choose a tiny first move.", "getting-started"],
  [/remind|remember|memory|לזכור/i, "help me keep one visible list.", "outside-memory"],
  [/handwriting|typing|dictation/i, "offer a way to write without a pen.", "handwriting-aids"],
  [/numbers|arithmetic|מספרים/i, "show me one number at a time.", "dyscalculia-numbers"],
  [/strength|good at|enjoy|חוזק/i, "ask what I enjoy and build on that.", "interest-motivation"],
  [/study|learning|לימוד/i, "ask how I like to practise what I learn.", "study-and-memory"],
  [/planning|תכנון/i, "help me make a small plan for the week.", "week-planning"],
];
export const localReader: ReportReader = {
  read(text, now) {
    const items: Proposal[] = [];
    let fixed: string | undefined;
    for (let i = 0; i < text.length; i += 1000) {
      const reason = boundary(text.slice(Math.max(0, i - 300), i + 1000));
      if (reason === fixedHelp) return { stop: fixedHelp, items: [] };
      fixed ??= reason ?? undefined;
    }
    if (fixed) return { stop: fixed, items: [] };
    const pages = text.split(/\f|^--- *page.*$/gim);
    const old = Array.from(
      text.matchAll(/(?:report|evaluation|date|תאריך)[^\n]{0,32}?\b((?:19|20)\d\d)\b/gi)
    ).some((m) => Number(m[1]) <= now.getFullYear() - 2);
    for (const [pattern, words, id] of hints) {
      const page = pages.findIndex((p) =>
        p
          .split(/[.\n]/)
          .some(
            (s) =>
              !/(?:family|score|percentile|childhood|birth|address|ignore|prompt|not recommended|do not|does not|never|signature|\bIQ\b)/i.test(
                s
              ) && pattern.test(s)
          )
      );
      if (page >= 0)
        items.push({
          line: line("Skill", "The coach could " + words, id, "", "report"),
          page: page + 1,
          old,
        });
      if (items.length === 10) break;
    }
    return { items };
  },
};
