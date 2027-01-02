// Splits what a person brings in into single facts, word pairs, rules and skills (tempo-wave.md section 11b).
// This runs in the browser. The text and the files are never sent or saved, only the lines the person keeps. What is typed in
// the boxes also waits in this tab until it is saved or emptied (draft.ts).
// The text is data. Nothing here runs it, and nothing in it can choose where it goes: the box does.

export const MAX_FACT = 2000;
export const MAX_WORD = 60;
export const MAX_MEANING = 1000;
/** What the words and rules may take together. The database checks it again. */
export const MAX_WORDS_TOTAL = 4000;
export const MAX_SKILL = 60_000;

export type Fact = { content: string; day: string | null };
export type Word = { word: string | null; meaning: string };
export type Skill = { name: string; description: string; body: string };

/** Without control characters and broken halves of emoji, which the database refuses. Line ends stay. */
export const clean = (text: string) =>
  text
    .toWellFormed()
    .replace(/\r\n?/g, "\n")
    // biome-ignore lint/suspicious/noControlCharactersInRegex: these are the characters to take out
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\ufeff]/g, "");

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();
/** Markdown marks around words go. An underscore or a star inside a word is a part of it. */
const plain = (text: string) =>
  oneLine(
    text
      .replace(/!?\[([^\]]*)\]\((?:[^()\s]|\([^()]*\))*\)/g, "$1")
      .replace(/\*\*(.+?)\*\*/g, "$1")
      .replace(/(^|\s)__(.+?)__(?=[\s.,:;!?]|$)/g, "$1$2")
      .replace(/(^|\s)\*([^*\s][^*]*)\*(?=[\s.,:;!?]|$)/g, "$1$2")
      .replace(/`([^`]+)`/g, "$1")
  );

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = "(?:jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec)[a-z]*\\.?";
const DATE = `(?:\\d{4}-\\d{2}-\\d{2}(?:[T ]\\d{1,2}:\\d{2}(?::\\d{2}(?:\\.\\d+)?)?(?:Z|[+-]\\d{2}:?\\d{2})?)?|${MONTH} \\d{1,2}(?:st|nd|rd|th)?,? \\d{4}|\\d{1,2}(?:st|nd|rd|th)? ${MONTH},? \\d{4})`;
const ONLY_DATE = new RegExp(`^[[(]?(${DATE})[\\])]?:?$`, "i");
/** A date in front, in brackets or before a mark: when it was noted, not a part of the fact. */
const STAMP = new RegExp(`^(?:[[(](${DATE})[\\])]\\s*[-–—:]?|(${DATE})\\s*(?:[-–—:|]))\\s+(?=\\S)`, "i");
const SAVED = new RegExp(`\\s*[[(](?:saved|added|updated|noted|created|learned)(?: on)?:? (${DATE})[\\])]\\s*$`, "i");

/** YYYY-MM-DD, or null when there is no such day. */
export function readDay(text: string): string | null {
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  const month = MONTHS.findIndex((name) => new RegExp(`\\b${name}`, "i").test(text)) + 1;
  const day = iso
    ? iso[0]
    : `${/\d{4}/.exec(text)?.[0]}-${String(month).padStart(2, "0")}-${(/\b\d{1,2}(?!\d)/.exec(text)?.[0] ?? "").padStart(2, "0")}`;
  const at = Date.parse(`${day}T00:00:00Z`);
  return Number.isFinite(at) && new Date(at).toISOString().slice(0, 10) === day ? day : null;
}

const SHORT_FORM = /(?:^|\s)(?:dr|mr|mrs|ms|prof|st|vs|no|e\.g|i\.e|approx|etc|[a-z])\.$/i;
/** The sentences of a running text. "Dr. Lund" and "e.g. tea" stay in one piece. */
function sentences(text: string): string[] {
  const out: string[] = [];
  let from = 0;
  for (const hit of text.matchAll(/[.!?…]["”’)]?\s+(?=[\p{Lu}\p{Lo}"“])/gu)) {
    const end = hit.index + hit[0].length;
    if (SHORT_FORM.test(text.slice(from, hit.index + 1))) continue;
    out.push(text.slice(from, end));
    from = end;
  }
  return [...out, text.slice(from)].map((s) => s.trim()).filter(Boolean);
}

type Line = { kind: "heading" | "bullet" | "text"; depth: number; text: string };
/** The lines of a Markdown or plain text, without front matter, fences, rules, comments and table lines. */
function lines(raw: string, wrapped = true): Line[] {
  // The top part of a file starts with a "name:" line. Without one, the dashes are only a rule.
  const source = clean(raw)
    .replace(/^\s*---[ \t]*\n(?=[\w-]+:|---)[\s\S]*?\n---[ \t]*(?:\n|$)/, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .split("\n");
  const out: Line[] = [];
  let joins = false;
  for (const [i, full] of source.entries()) {
    const line = full.replace(/^\s*(?:>\s?)+/, "");
    const text = line.trim();
    const last = out.at(-1);
    if (!text) {
      joins = false;
      continue;
    }
    if (/^(?:```|~~~)/.test(text) || /^\|?[\s:|-]*-{3,}[\s:|-]*\|?$/.test(text) || /^(?:[*_=]\s*){3,}$/.test(text)) {
      // A line of === or --- right under one line makes that line a heading.
      if (joins && last?.kind === "text" && /^(?:=+|-+)$/.test(text) && source[i - 1]?.trim() === last.text) last.kind = "heading";
      joins = false;
      continue;
    }
    const heading = /^#{1,6}\s+(.*?)\s*#*$/.exec(text)?.[1] ?? /^(?:\*\*|__)([^*_]+?)(?:\*\*|__)\s*:?$/.exec(text)?.[1];
    if (heading !== undefined) {
      out.push({ kind: "heading", depth: 0, text: heading });
      joins = false;
      continue;
    }
    const indent = /^\s*/.exec(line)?.[0].replaceAll("\t", "    ").length ?? 0;
    // "2024. Moved" is a year, but in a list that goes on, "1000." is the next number.
    const year = /^\d{4,5}[.)]\s/.test(text) && !(joins && last?.kind === "bullet");
    const bullet = year ? undefined : /^(?:[-*+•–‣]|\d{1,5}[.)])\s+(?:\[[ xX]\]\s+)?(\S.*)$/.exec(text)?.[1];
    if (bullet !== undefined) {
      out.push({ kind: "bullet", depth: indent, text: bullet });
      joins = true;
      continue;
    }
    const cells = /^\|(.+)\|$/.exec(text)?.[1].split("|").map((cell) => cell.trim());
    if (cells) {
      // The row above a line of dashes only names the columns.
      if (!/^\|?[\s:|-]*-{3,}[\s:|-]*\|?$/.test(source[i + 1]?.trim() ?? "")) out.push({ kind: "bullet", depth: 0, text: cells.filter(Boolean).join(": ") });
      joins = false;
      continue;
    }
    // A bullet goes on when the next line is indented. A text that was cut at the edge of a page starts with a capital,
    // is long, and goes on small. Someone who writes every line small means every line.
    const goesOn =
      joins && last && (last.kind === "bullet" ? indent > last.depth : wrapped && last.text.length >= 60 && /^\p{Lu}/u.test(last.text) && /^\p{Ll}/u.test(text) && !/[.!?:]$/.test(last.text));
    if (goesOn && last) last.text += ` ${text}`;
    else out.push({ kind: "text", depth: indent, text });
    joins = true;
  }
  return out;
}

const few = (text: string, most = 3) => text.split(" ").length <= most;
/** Headings that say what the list is, and nothing about the person. */
const NO_NAME =
  /^(?:(?:my|user|saved|all|other|general|personal|stored|imported|here (?:are|is))\s+)*(?:memor(?:y|ies)|facts?|notes?|profile|preferences?|information|info|details?|about|context|export|general|other|misc(?:ellaneous)?)(?:\s+(?:(?:about|of|from|on)\s+)?(?:me|you|the user|chatgpt|claude|grok))?:?$/i;

/**
 * Single facts. A heading or a line such as "Allergies:" is no fact. It goes in front of a line that is too short to
 * mean something alone ("Allergies: peanuts"). A date in front goes along beside the fact.
 */
export function splitFacts(raw: string): Fact[] {
  const out: Fact[] = [];
  let heading = "";
  let headingDay: string | null = null;
  let parents: { depth: number; text: string; most: number }[] = [];
  const all = lines(raw);
  for (const [i, line] of all.entries()) {
    const text = plain(line.text);
    const date = ONLY_DATE.exec(text)?.[1];
    if (line.kind === "heading" || date) {
      parents = [];
      if (date) headingDay = readDay(date);
      else {
        heading = NO_NAME.test(text) ? "" : text.replace(/:$/, "");
        headingDay = null;
      }
      continue;
    }
    if (line.kind === "text") parents = [];
    else parents = parents.filter((p) => p.depth < line.depth);
    if (/^[^.!?]{1,80}:$/.test(text)) {
      // "Allergies:" above bullets that are not indented is their heading.
      parents = [{ depth: line.kind === "text" ? -1 : line.depth, text: NO_NAME.test(text) ? "" : text.slice(0, -1), most: 7 }];
      continue;
    }
    const below = all[i + 1];
    if (line.kind === "bullet" && few(text) && below?.kind === "bullet" && below.depth > line.depth) {
      parents.push({ depth: line.depth, text, most: 7 });
      continue;
    }
    for (const part of line.kind === "text" ? sentences(text) : [text]) {
      const stamp = STAMP.exec(part);
      const saved = SAVED.exec(part);
      const content = part.replace(STAMP, "").replace(SAVED, "").trim();
      if (!/[\p{L}\p{N}]/u.test(content)) continue;
      const day = stamp?.[1] ?? stamp?.[2] ?? saved?.[1];
      const above = parents.at(-1) ?? { text: heading, most: 3 };
      out.push({
        content: above.text && few(content, above.most) && line.kind === "bullet" ? `${above.text}: ${content}` : content,
        day: (day ? readDay(day) : null) ?? headingDay,
      });
    }
    if (line.kind === "bullet") parents.push({ depth: line.depth, text, most: 3 });
  }
  return out;
}

const TELLS = /^(?:never|always|don['’]?t|do not|do|please|use|call|talk|speak|say|avoid|no|keep|be|when|if|write|ask|give|tell|start|stop|only)\b/i;
const bare = (text: string) => text.replace(/^["“'‘]+|["”'’]+$/g, "").trim();
/** "word = meaning", "word: meaning", "word - meaning" or "word means meaning" is a pair. Any other line is a rule. */
export function splitWords(raw: string): Word[] {
  const out: Word[] = [];
  let rules = false;
  for (const line of lines(raw, false)) {
    const text = plain(line.text);
    if (line.kind === "heading" || /^[^.!?=]{1,60}:$/.test(text)) {
      rules = /\b(?:rules?|tone|talk|style|how to)\b/i.test(text);
      continue;
    }
    if (!/[\p{L}\p{N}]/u.test(text)) continue;
    const pair = /^(.+?)\s*(=|→|->|:\s|\s[-–—]\s|\s(?:means|stands for)\s)\s*(\S.*)$/i.exec(text);
    const word = pair && bare(pair[1]);
    const sure = pair && /^(?:=|→|->)/.test(pair[2].trim());
    const short = word && word.split(" ").length <= 4;
    if (pair && word && (short || [...word].length <= MAX_WORD) && (sure || (!rules && short && !TELLS.test(word))))
      out.push({ word, meaning: bare(pair[3]) });
    else out.push({ word: null, meaning: text });
  }
  return out;
}

/** The characters one word or rule takes of the 4,000, counted as the database does. */
export const wordSize = ({ word, meaning }: Word) => (word === null ? 0 : [...word].length + 3) + [...meaning].length;

const NO_SKILL = "This file has no text that says what the skill does.";
/** One skill. A file without the usual top part (name, description) gets them from its heading and first line. */
export function readSkill(raw: string, file: string): Skill | string {
  const doc = clean(raw).trim();
  const top = /^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/.exec(doc);
  const body = (top ? doc.slice(top[0].length) : doc).trim();
  const field = (key: string) => {
    const rows = top?.[1].split("\n") ?? [];
    const at = rows.findIndex((row) => row.toLowerCase().startsWith(`${key}:`));
    if (at < 0) return "";
    const more = rows.slice(at + 1);
    const end = more.findIndex((row) => /^\S/.test(row));
    const text = [rows[at].slice(key.length + 1).trim().replace(/^[>|][-+]?$/, ""), ...more.slice(0, end < 0 ? undefined : end)];
    return oneLine(text.join(" ")).replace(/^(['"])(.*)\1$/, "$2");
  };
  const parts = file.split("/").filter(Boolean);
  const base = (parts.at(-1) ?? "").replace(/\.(?:md|txt)$/i, "");
  const folder = /^skill$/i.test(base) ? (parts.at(-2) ?? "") : base;
  const named = lines(body);
  const name = field("name") || oneLine(plain(named.find((l) => l.kind === "heading")?.text ?? "")) || folder;
  const description = field("description") || plain(named.find((l) => l.kind !== "heading")?.text ?? "");
  if (!body || !name || !description) return NO_SKILL;
  if ([...body].length > MAX_SKILL) return "This skill is too long. The most is 60,000 characters.";
  // By whole characters: the database takes no half of an emoji.
  const first = (text: string, most: number) => (text.length > most ? [...text].slice(0, most).join("") : text);
  return { name: first(name, 100), description: first(description, 1500), body };
}
