// A list becomes parts and items, by plain code. No model reads it, nothing is stored, nothing is fetched.
// - Headings are parts, lines are items. Numbers, dashes, boxes or nothing in front; Hebrew too.
// - Equal names stay two items and equal headings stay two parts. Nothing is merged by name.
// - Sections with a number ("Phase 3", "2. Basics") are chosen first. The others are left out and counted.
// - Words that are no item are kept as `about` or `note`, so nothing a person pasted disappears.

// `toOutline` turns the result into the answer of /api/flow/goals (types.ts).
import { MAX_ITEMS, MAX_LIST, MAX_PARTS, MAX_TITLE, MAX_YES, type Outline } from "./types";

/** A page may be bigger than a pasted list: as big as fetchLink lets it be. */
export const PAGE_MAX_CHARS = 2 * 1024 * 1024;

/** Longer lines are kept as they are: no marks and no links are looked for in them. */
const LINE_MAX_CHARS = 4000;
const HEADING_MAX_CHARS = 120;

export type ListItem = {
  title: string;
  /** What stood behind the name on the same line, or lines that belong to it. */
  note: string | null;
  /** Only https links. It is shown as text and never opened by Tempo. */
  url: string | null;
  /** The smaller heading inside the part. */
  group: string | null;
  /** A ticked box in a pasted list. A page from the web never ticks anything. */
  ticked: boolean;
};

export type ListPart = {
  /** Null for items that stand under no heading. */
  title: string | null;
  about: string | null;
  numbered: boolean;
  chosen: boolean;
  items: ListItem[];
};

export type OutlineCount = {
  chosenParts: number;
  chosenItems: number;
  leftOutParts: number;
  leftOutItems: number;
};

export type ListProblem = {
  code: "empty" | "too_big" | "too_many_now" | "too_many_parts" | "too_many_in_goal";
  message: string;
};

export type List = {
  title: string | null;
  parts: ListPart[];
  count: OutlineCount;
  /** "20 parts, 542 items chosen. 14 other sections left out." */
  summary: string;
  problem: ListProblem | null;
};

export type OutlineOptions = {
  from?: "paste" | "link";
  /** How many items the goal has already. */
  inGoal?: number;
};

// ---------- Counting and limits ----------

const number = (n: number) => n.toLocaleString("en-US");
const many = (n: number, one: string) => `${number(n)} ${one}${n === 1 ? "" : "s"}`;

/** Takes the parts of a List and of the answer alike, so the screen can count again after a change. */
export function countOutline(parts: readonly { chosen: boolean; items: readonly unknown[] }[]): OutlineCount {
  const count: OutlineCount = { chosenParts: 0, chosenItems: 0, leftOutParts: 0, leftOutItems: 0 };
  for (const part of parts) {
    if (part.chosen) {
      count.chosenParts += 1;
      count.chosenItems += part.items.length;
    } else {
      count.leftOutParts += 1;
      count.leftOutItems += part.items.length;
    }
  }
  return count;
}

export function outlineSummary(count: OutlineCount): string {
  const chosen = `${many(count.chosenParts, "part")}, ${many(count.chosenItems, "item")} chosen.`;
  return count.leftOutParts ? `${chosen} ${many(count.leftOutParts, "other section")} left out.` : chosen;
}

/** Null when the chosen items fit. Nothing is ever cut off to make them fit. */
export function itemLimit(chosen: number, inGoal = 0, parts = 0): ListProblem | null {
  if (parts > MAX_PARTS) {
    return {
      code: "too_many_parts",
      message: `You chose ${number(parts)} parts. One goal holds at most ${number(MAX_PARTS)}. Leave out some parts.`,
    };
  }
  if (chosen > MAX_YES) {
    return {
      code: "too_many_now",
      message: `You chose ${number(chosen)} items. At most ${number(MAX_YES)} can be added at a time. Leave out some parts and add them afterwards.`,
    };
  }
  if (chosen + inGoal > MAX_ITEMS) {
    return {
      code: "too_many_in_goal",
      message: `This goal has ${number(inGoal)} items and you chose ${number(chosen)} more. One goal holds at most ${number(MAX_ITEMS)}. Leave out some parts.`,
    };
  }
  return null;
}

// ---------- One line ----------

type Mark = "bullet" | "number" | null;
type Line =
  | { kind: "blank" }
  | { kind: "heading"; level: number; text: string }
  | { kind: "line"; text: string; mark: Mark; indent: number; ticked: boolean; whole: boolean };

const INVISIBLE = /[\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;
const HASH = /^ {0,3}(#{1,6})\s+(\S.*)$/;
const RULE = /^\s*(?:[-_*=]\s*){3,}$/;
const FENCE = /^\s*(```|~~~)/;
const BULLET = /^[-*+•●○◦▪■‣·–—]\s+(?=\S)/;
const COUNTED = /^(?:\d{1,3}[.)]|[א-ת][.)]|[a-z]\))\s+(?=\S)/;
const BOX = /^(?:\[([ xX✓✔]?)\]|([☐☑☒✓✔✅⬜]))\s*(?=[^\s(])/;
const LINK = /\[((?:[^[\]]|\[[^[\]]*\])*)\]\(([^()\s]*(?:\([^()\s]*\)[^()\s]*)*)\)/;
const LINKS = new RegExp(LINK, "g");

function readLine(raw: string): Line {
  const text = raw.trim();
  if (!text || RULE.test(raw.slice(0, 200))) return { kind: "blank" };
  if (raw.length > LINE_MAX_CHARS) {
    return { kind: "line", text, mark: null, indent: 0, ticked: false, whole: true };
  }
  const hash = HASH.exec(raw);
  if (hash) return { kind: "heading", level: hash[1].length, text: hash[2].replace(/\s+#+$/, "") };

  const indent = raw.slice(0, raw.length - raw.trimStart().length).replace(/\t/g, "    ").length;
  let rest = text;
  let mark: Mark = null;
  if (BULLET.test(rest)) {
    mark = "bullet";
    rest = rest.replace(BULLET, "");
  } else if (COUNTED.test(rest)) {
    mark = "number";
    rest = rest.replace(COUNTED, "");
  }
  const box = BOX.exec(rest);
  let ticked = false;
  if (box) {
    mark ??= "bullet";
    ticked = box[2] ? /[☑☒✓✔✅]/.test(box[2]) : /\S/.test(box[1]);
    rest = rest.slice(box[0].length);
  }
  return { kind: "line", text: rest, mark, indent, ticked, whole: false };
}

/** Links become their names, and the signs for bold and code go. */
function plain(text: string): string {
  return text
    .replace(LINKS, (_all, label: string) => label)
    .replace(/(\*\*|__)(?=\S)(.+?)\1/g, "$2")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function safeUrl(raw: string): string | null {
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && !url.username && !url.password ? url.toString() : null;
  } catch {
    return null;
  }
}

const join = (a: string | null, b: string | null, by: string) => (a && b ? `${a}${by}${b}` : a || b || null);

function toItem(line: Extract<Line, { kind: "line" }>, group: string | null, page: boolean): ListItem {
  let title = line.text;
  let note: string | null = null;
  let url: string | null = null;
  if (!line.whole) {
    const link = LINK.exec(line.text);
    if (link) url = safeUrl(link[2]);
    if (link && link.index === 0 && plain(link[1])) {
      title = plain(link[1]);
      let rest = line.text.slice(link[0].length);
      // "· [raw](…)" behind a name on a page is another way to the same thing, not part of the name.
      while (page && /^\s*[·|]\s*\[/.test(rest)) {
        const other = LINK.exec(rest);
        if (!other) break;
        rest = rest.slice(other.index + other[0].length);
      }
      note = plain(rest).replace(/^[\s·|:–—-]+/, "") || null;
    } else {
      title = plain(line.text) || line.text;
    }
  }
  if (title.length > MAX_TITLE) {
    const space = title.lastIndexOf(" ", MAX_TITLE);
    let cut = space > MAX_TITLE / 2 ? space : MAX_TITLE;
    // Never between the two halves of one sign.
    if (/[\ud800-\udbff]/.test(title[cut - 1])) cut -= 1;
    note = join(title.slice(cut).trim(), note, " ");
    title = title.slice(0, cut).trim();
  }
  return { title, note, url, group, ticked: page ? false : line.ticked };
}

// ---------- Headings ----------

const PART_WORD =
  /^(?:phase|part|week|month|module|chapter|section|unit|day|stage|step|level|שלב|חלק|שבוע|חודש|מודול|פרק|יחידה|יום|רמה|סעיף)\s+#?(?:\d{1,3}|[א-ת]['׳]?|[א-ת]["״][א-ת])(?=$|[\s:.),–—-])\s*(.?)/i;
const PART_ROMAN = /^(?:Phase|Part|Module|Chapter|Section|Unit|Stage|Level)\s+[IVX]{1,5}(?=$|\s*[:.)–—-])/;
const LEADING_NUMBER = /^\d{1,3}(?:(?:\.\d{1,3})*(?:[.):]|\s*[–—-])|(?:\.\d{1,3})+)\s+\S/;

const partWord = (title: string) => PART_WORD.test(title) || PART_ROMAN.test(title);
const isNumbered = (title: string) => partWord(title) || LEADING_NUMBER.test(title);

/** Without "#" in the text: does this unmarked line read as a heading? */
function softHeading(lines: readonly Line[], at: number): "numbered" | "other" | null {
  const line = lines[at];
  if (line.kind !== "line" || line.mark || line.whole) return null;
  const text = plain(line.text);
  if (!text || text.length > HEADING_MAX_CHARS) return null;
  if (partWord(text)) {
    const sign = PART_WORD.exec(text)?.[1] ?? "";
    // "Part 1 of this guide explains why." is a sentence.
    if (!/[.!?]$/.test(text) || /[:.),–—-]/.test(sign)) return "numbered";
  }
  let next = at + 1;
  while (lines[next]?.kind === "blank") next += 1;
  const after = lines[next];
  if (after?.kind !== "line") return null;
  if (/[:：]$/.test(text)) return "other";
  return after.mark && line.indent === 0 && !/[.!?,;]$/.test(text) ? "other" : null;
}

type Head = { level: number; title: string; numbered: boolean };
type Token = Head | Extract<Line, { kind: "line" }>;
const isHead = (token: Token): token is Head => "level" in token;

/** "1. Basics" with its own lines below: when every outer line has some, the outer lines are the parts. */
function nested(tokens: readonly Token[]): Token[] | null {
  const first = tokens.findIndex((t) => !isHead(t) && t.mark);
  if (first < 0) return null;
  const heads = tokens.filter(isHead).length;
  if (heads > 1 || (heads === 1 && !isHead(tokens[0]))) return null;
  const start = tokens[first] as Extract<Line, { kind: "line" }>;
  const outer = (t: Token) =>
    !isHead(t) && t.mark !== null && t.indent <= start.indent && (start.mark !== "number" || t.mark === "number");
  const out: Token[] = [];
  let children = 1;
  for (const token of tokens) {
    if (outer(token)) {
      if (!children) return null;
      children = 0;
      out.push({ level: 2, title: plain((token as typeof start).text), numbered: start.mark === "number" });
    } else {
      if (!isHead(token) && token.mark) children += 1;
      out.push(token);
    }
  }
  return children ? out : null;
}

function tokensOf(text: string): { tokens: Token[]; hashes: boolean } {
  let fenced = false;
  const lines: Line[] = [];
  for (const raw of text.replace(INVISIBLE, "").split(/\r\n?|\n/)) {
    if (FENCE.test(raw.slice(0, 200))) {
      fenced = !fenced;
      continue;
    }
    // Nothing inside a block of code is a heading or a list.
    if (fenced && raw.trim()) lines.push({ kind: "line", text: raw.trim(), mark: null, indent: 0, ticked: false, whole: true });
    else lines.push(readLine(raw));
  }
  const hashes = lines.some((line) => line.kind === "heading");
  const soft = lines.map((_, at) => (hashes ? null : softHeading(lines, at)));
  const series = soft.includes("numbered");
  const tokens: Token[] = [];
  lines.forEach((line, at) => {
    if (line.kind === "blank") return;
    if (line.kind === "heading" || soft[at]) {
      const title = plain(line.text).replace(/\s*[:：]$/, "");
      const level = line.kind === "heading" ? line.level : series && soft[at] === "other" ? 2 : 1;
      tokens.push({ level, title, numbered: isNumbered(title) });
    } else {
      tokens.push(line);
    }
  });
  return { tokens: (hashes ? null : nested(tokens)) ?? tokens, hashes };
}

/** The level whose headings are the parts. Deeper ones are groups inside a part. */
function levelOfParts(heads: readonly Head[]): number {
  const levels = [...new Set(heads.map((h) => h.level))].sort((a, b) => a - b);
  const numbered = heads.filter((h) => h.numbered).map((h) => h.level);
  if (numbered.length) return Math.min(...numbered);
  const repeated = levels.find((level) => heads.filter((h) => h.level === level).length > 1);
  return repeated ?? levels[1] ?? levels[0] ?? 1;
}

// ---------- The whole text ----------

type Section = { title: string | null; numbered: boolean; lines: { line: Extract<Line, { kind: "line" }>; group: string | null }[] };

function toPart(section: Section, take: "marked" | "all", page: boolean): ListPart {
  const items: ListItem[] = [];
  const about: string[] = [];
  const marks = section.lines.some(({ line }) => line.mark);
  for (const { line, group } of section.lines) {
    if (line.mark || (!marks && take === "all")) items.push(toItem(line, group, page));
    else if (items.length && line.indent >= 2) {
      const last = items[items.length - 1];
      last.note = join(last.note, plain(line.text), " ");
    } else about.push(line.whole ? line.text : plain(line.text));
  }
  return { title: section.title, about: about.join("\n") || null, numbered: section.numbered, chosen: false, items };
}

const EMPTY: ListProblem = { code: "empty", message: "There is no list in this text yet." };
const TOO_BIG: ListProblem = { code: "too_big", message: `This text is too long. At most ${number(MAX_LIST)} letters fit.` };

export function outlineText(text: string, options: OutlineOptions = {}): List {
  const page = options.from === "link";
  const finish = (title: string | null, parts: ListPart[], problem: ListProblem | null): List => {
    const count = countOutline(parts);
    return { title, parts, count, summary: outlineSummary(count), problem };
  };
  if (text.length > (page ? PAGE_MAX_CHARS : MAX_LIST)) {
    return finish(null, [], TOO_BIG);
  }

  const { tokens, hashes } = tokensOf(text);
  const partLevel = levelOfParts(tokens.filter(isHead));
  const marked = tokens.some((t) => !isHead(t) && t.mark);
  let title: string | null = null;
  let group: string | null = null;
  let seen = false;
  const sections: Section[] = [{ title: null, numbered: false, lines: [] }];
  for (const token of tokens) {
    const now = sections[sections.length - 1];
    if (!isHead(token)) {
      now.lines.push({ line: token, group });
      continue;
    }
    if (token.level > partLevel) {
      group = token.title;
    } else {
      group = null;
      if (!seen && token.level < partLevel && !now.lines.length) title = token.title;
      else sections.push({ title: token.title, numbered: token.numbered, lines: [] });
    }
    seen = true;
  }

  // One loose line above the first heading of a pasted list is its name.
  const lead = sections[0];
  if (!page && !title && sections.length > 1 && lead.lines.length === 1 && !lead.lines[0].line.mark && !lead.lines[0].line.whole) {
    const name = plain(lead.lines[0].line.text);
    if (name.length <= MAX_TITLE) {
      title = name;
      lead.lines = [];
    }
  }

  let parts = sections.map((section, at) => {
    // With a list somewhere, loose lines of a page are its text. In a pasted part without marks they are the items.
    const all = !marked || (!page && at > 0);
    return toPart(section, all && !(page && hashes) ? "all" : "marked", page);
  });
  if (!parts.some((part) => part.items.length) && !(page && hashes)) {
    // Only headings and nothing below them: the headings are the list.
    const items = parts
      .filter((part) => part.title)
      .map((part) => ({ title: part.title as string, note: part.about, url: null, group: null, ticked: false }));
    if (items.length) parts = [{ title: null, about: parts[0].title ? null : parts[0].about, numbered: false, chosen: false, items }];
  }
  parts = parts.filter((part) => part.items.length || part.numbered || (page ? part.title : part.title || part.about));

  const numbered = parts.some((part) => part.numbered);
  for (const part of parts) part.chosen = numbered ? part.numbered : part.items.length > 0;
  const { chosenItems, chosenParts } = countOutline(parts);
  return finish(title, parts, chosenItems ? itemLimit(chosenItems, options.inGoal, chosenParts) : EMPTY);
}

// ---------- The answer ----------

function short(text: string): string {
  if (text.length <= MAX_TITLE) return text;
  const cut = text.slice(0, MAX_TITLE - 1);
  return `${/[\ud800-\udbff]$/.test(cut) ? cut.slice(0, -1) : cut}…`;
}

/**
 * The answer has room for a title only. A pasted line therefore keeps all its words in the title, as far as
 * they fit; a line of a page keeps its name. A smaller heading stands in front: "Monday: Read".
 */
export function toOutline(list: List, from: "paste" | "link", full: string | null = null): Outline {
  const unnamed = list.parts.filter((part) => !part.title).length;
  const itemTitle = (item: ListItem) => {
    const words = from === "paste" ? join(item.title, item.note, " ") : item.title;
    return short(join(item.group, words, ": ") ?? "");
  };
  return {
    title: list.title && short(list.title),
    parts: list.parts.map((part) => {
      const hebrew = /[א-ת]/.test(part.items[0]?.title ?? "");
      const name = part.title ?? (unnamed === list.parts.length ? list.title : null) ?? (hebrew ? "רשימה" : "List");
      return {
        title: short(name),
        chosen: part.chosen,
        items: part.items.map((item) => ({ title: itemTitle(item), ...(item.ticked && { done: true }) })),
      };
    }),
    full,
  };
}
