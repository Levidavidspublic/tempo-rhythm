import { type PlanRow, uuid, validId } from "@/lib/insforge/flow/contract";
import { type calendar, validDay } from "@/lib/insforge/flow/dates";

export type ReviewRow = {
  id: string;
  sourceLine: string;
  title: string;
  day: string;
  minutes: string;
  time?: string;
  dayChosen?: boolean;
  decision: "keep" | "drop";
  earlier?: true;
};

function plainTitle(sourceLine: string) {
  return sourceLine.trim().replace(/^(?:[-–—•*]|\d+[.)])\s+(?=\S)/u, "");
}

export function reviewRows(text: string, day: string): ReviewRow[] {
  return text.split(/\r\n?|\n/).filter(line => line.trim()).map(sourceLine => ({
    id: uuid(), sourceLine, day, minutes: "", decision: "keep",
    title: plainTitle(sourceLine),
  }));
}

// A split keeps the source on the first piece. A join owns both source lines.
// Earlier versions have no source and never participate in matching.
export function replan(text: string, day: string, previous: ReviewRow[], single = false, otherMode: ReviewRow[] = []) {
  const fresh = reviewRows(text, day);
  if (single && fresh.length) fresh.splice(0, fresh.length, { ...fresh[0], sourceLine: text, title: text });
  if (!fresh.length) return fresh;
  // A change of grouping has no matching source rows. Carry only the edits,
  // using the original grouping to distinguish them from generated titles.
  const current = reconcile(fresh, day, previous, single);
  return otherMode.length ? current.concat(reconcile([], day, otherMode, !single)) : current;
}

// Replacing a draft has no matching source lines. Keep only the user's edits.
export function earlierRows(day: string, lines: ReviewRow[], one: ReviewRow[]) {
  return [...reconcile([], day, lines, false), ...reconcile([], day, one, true)];
}

function reconcile(fresh: ReviewRow[], day: string, previous: ReviewRow[], single: boolean) {
  if (!previous.length) return fresh;

  const groups: { lines: string[]; rows: ReviewRow[] }[] = [];
  const earlier: ReviewRow[] = [];
  for (const row of previous) {
    if (row.earlier) earlier.push({ ...row, decision: "drop" });
    else if (row.sourceLine) groups.push({
      lines: single ? [row.sourceLine] : row.sourceLine.split("\n"), rows: [row],
    });
    else if (groups.length) groups[groups.length - 1].rows.push(row);
    else earlier.push({ ...row, earlier: true, decision: "drop" });
  }
  const source = groups.flatMap(group => group.lines);
  if (fresh.length && source.length === fresh.length && source.every((line, i) => line === fresh[i].sourceLine)) return previous;

  // Anchor only complete, unambiguous groups. A repeated line may be the one deleted.
  const repeated = new Set<string>();
  for (const lines of [source, fresh.map(row => row.sourceLine)]) {
    const seen = new Set<string>();
    for (const line of lines) {
      if (seen.has(line)) repeated.add(line);
      seen.add(line);
    }
  }
  const positions = new Map(fresh.map((row, i) => [row.sourceLine, i]));
  const matches = new Map<number, typeof groups[number]>();
  let offset = 0;
  for (const group of groups) {
    const { lines, rows } = group;
    const start = positions.get(lines[0]);
    if (start !== undefined && lines.every((line, i) => !repeated.has(line) && fresh[start + i]?.sourceLine === line)) {
      matches.set(start, group);
    } else {
      const row = rows[0];
      const original = single ? row.sourceLine : plainTitle(row.sourceLine);
      const replacement = fresh[offset];
      // A character appended to an otherwise untouched title keeps its schedule.
      if (rows.length === 1 && lines.length === 1 && row.title === original &&
        source.length === fresh.length && !repeated.has(row.sourceLine) &&
        replacement.sourceLine.startsWith(row.sourceLine) && replacement.sourceLine.length === row.sourceLine.length + 1 &&
        !positions.has(row.sourceLine) && !source.includes(replacement.sourceLine)) {
        fresh[offset] = { ...row, sourceLine: replacement.sourceLine, title: replacement.title };
      } else if (rows.length > 1 || lines.length > 1 || row.title !== original || row.minutes || row.day !== day) {
        for (const part of rows) earlier.push({ ...part, sourceLine: "", decision: "drop", earlier: true });
      }
    }
    offset += lines.length;
  }
  const current: ReviewRow[] = [];
  for (let i = 0; i < fresh.length;) {
    const match = matches.get(i);
    if (match) {
      current.push(...match.rows);
      i += match.lines.length;
    } else current.push(fresh[i++]);
  }
  return [...current, ...earlier];
}

export function readRows(raw?: string): ReviewRow[] {
  if (!raw) return [];
  try {
    const rows = JSON.parse(raw);
    if (Array.isArray(rows) && rows.every(r => typeof r?.id === "string" && validId(r.id) &&
      typeof r.title === "string" && typeof r.sourceLine === "string" &&
      typeof r.day === "string" && (r.time === undefined || r.time === "" || /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(r.time)) &&
      (r.dayChosen === undefined || typeof r.dayChosen === "boolean") && typeof r.minutes === "string" &&
      (r.decision === "drop" || r.decision === "keep"))) return rows;
  } catch {
    // The original text is stored separately in the tab.
  }
  return [];
}

export function splitRow(rows: ReviewRow[], index: number, caret: number) {
  const row = rows[index];
  const titles = row.title.includes("\n") ? row.title.split("\n") :
    [row.title.slice(0, caret), row.title.slice(caret)];
  const parts = titles.map(t => t.trim()).filter(Boolean);
  if (parts.length < 2) return rows;
  return rows.flatMap(r => r !== row ? r : parts.map((title, i) => ({
    ...r, title, sourceLine: i ? "" : r.sourceLine, id: i ? uuid() : r.id,
  })));
}

export function joinRow(rows: ReviewRow[], index: number) {
  const next = rows[index + 1];
  return rows.flatMap((r, i) => i === index + 1 ? [] : i === index ?
    [{ ...r, sourceLine: [r.sourceLine, next.sourceLine].filter(Boolean).join("\n"), title: r.title.trimEnd() + " " + next.title.trimStart() }] : [r]);
}

export function invalidPlan(rows: ReviewRow[]) {
  const kept = rows.filter(r => r.decision === "keep");
  if (!kept.length) return "Choose a task to save.";
  if (kept.length > 100) return "Choose up to 100 tasks.";
  if (kept.some(r => !r.title.trim() || r.title.length > 500)) return "Use 1 to 500 characters for each task.";
  if (kept.some(r => !validDay(r.day) || r.day.startsWith("0000"))) return "Choose a day for each task.";
  if (kept.some(r => r.minutes && (!/^\d+$/.test(r.minutes) || +r.minutes < 1 || +r.minutes > 1440)))
    return "Use 1 to 1440 minutes or leave it blank.";
  return "";
}

export function planItems(rows: ReviewRow[], cal: ReturnType<typeof calendar>): PlanRow[] {
  return rows.filter(r => r.decision === "keep").map(r => ({
    id: r.id, title: r.title.trim(), ...(r.time ? { dueAt: cal.at(r.day, r.time) } : cal.onlyDay(r.day)),
    ...(r.minutes ? { timeEstimate: Number(r.minutes) } : {}),
  }));
}

const digits = "zero one two three four five six seven eight nine".split(" ");
export function readParts(text: string) {
  return text.split(/([0-9٠-٩۰-۹]+(?:[.٫][0-9٠-٩۰-۹]+)?)/u).map((part, i) => {
    const number = i % 2 === 1;
    const value = part.replace(/[٠-٩۰-۹]/g, c => String(c.charCodeAt(0) % 16)).replace("٫", ".");
    const words = number ? value + ", " + [...value].map(c => c === "." ? "point" : digits[+c]).join(" ") : part;
    return { part, number, words };
  }).filter(p => p.part);
}
