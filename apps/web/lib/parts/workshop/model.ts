import { z } from "zod";
import { checked, type Block, type Dashboard } from "../../dashboards/definition";
import type { Data } from "../../dashboards/data";
import { labels } from "../../dashboards/words";

export const formats = [
  "Page",
  "Checklist",
  "Letter",
  "Guide",
  "Table",
  "Slides",
  "Sign",
  "Comparison",
] as const;
export type Format = (typeof formats)[number];
const safe = (s: string) =>
  !/[<>\p{Cc}\p{Cf}]|(?:[a-z][\w+.-]*\s*:\s*\/|\/\/|\\\\|(?:javascript|vbscript|data|mailto|tel|file)\s*:|\bon\w+\s*=|\b(?:eval|alert|Function)\s*\(|[\p{L}\d-]+\.[\p{L}]{2,}|\d+(?:\.\d+){2,}|\b(?:0x[\da-f]+\.\d+|\d+\.(?:0x[\da-f]+|\d{4,})))/iu.test(
    s
      .normalize("NFKC")
      .replace(/[。｡]/g, ".")
      // A letter closing immediately after a sentence can look like a domain.
      .replace(/([\p{L}] +\p{Ll}+)\.(Love|Regards|Sincerely|Cheers), (?=\p{L})/gu, "$1. $2, ")
  );
export const line = z.string().trim().min(1).max(240).refine(safe);
const title = line.refine((s) => s.length <= 60);
export const sheetSchema = z
  .strictObject({
    title,
    format: z.enum(formats),
    rows: z.array(z.strictObject({ text: line, done: z.boolean() })).max(24),
    board: z
      .unknown()
      .transform((v, ctx) => {
        const board = checked(v);
        if (!board || !safe(board.name) || !safe(board.purpose)) {
          ctx.addIssue({ code: "custom", message: "Invalid page" });
          return z.NEVER;
        }
        return board;
      })
      .nullable(),
  })
  .refine(
    (s) =>
      Boolean(s.rows.length || s.board) &&
      (!s.board || (s.format === "Page" && s.board.name === s.title))
  );
export type Sheet = z.infer<typeof sheetSchema>;
export const previewSchema = z.strictObject({
  title,
  format: z.enum(formats),
  headings: z.array(z.int().min(0).max(179)).max(12),
  lines: z.array(z.string().min(1).max(512).refine(safe)).min(1).max(180),
});
export type Preview = z.infer<typeof previewSchema>;

export interface ArtifactLibrary {
  propose(format: Format, words: string): Sheet;
}
const matches: [RegExp, Block][] = [
  [/week|שבוע/i, { kind: "checklist", source: "week", settings: { limit: 5 } }],
  [/energy|אנרגיה/i, { kind: "list", source: "energy", settings: { limit: 5 } }],
  [/today|היום/i, { kind: "checklist", source: "today", settings: { limit: 5 } }],
  [/calendar|events|יומן/i, { kind: "calendar", source: "events", settings: { limit: 5 } }],
  [/goals|מטרות/i, { kind: "list", source: "goals", settings: { limit: 5 } }],
];
export function blocks(words: string) {
  return matches.filter(([pattern]) => pattern.test(words)).map(([, block]) => block);
}
export const example: ArtifactLibrary = {
  propose(format, words) {
    const parts = words
      .split(/\r?\n/)
      .filter((s) => s.trim())
      .map((s) => line.parse(s));
    const first = parts[0] ?? "";
    const sources = format === "Page" ? blocks(first) : [];
    const name =
      first.length <= 60 && parts.length > 1 ? first : sources.length ? "My week" : format;
    const rows = (name === first && parts.length > 1 ? parts.slice(1) : parts).map((text) => ({
      text,
      done: false,
    }));
    return sheetSchema.parse({
      title: name,
      format,
      rows,
      board: sources.length
        ? { name, purpose: first.length <= 150 ? first : name, layout: "stack", blocks: sources }
        : null,
    });
  },
};
export function change(sheet: Sheet, request: string): Sheet {
  const text = line.parse(request);
  const board = sheet.board;
  const rename = text.match(/^(?:rename|title:|שם:)\s+(.+)$/i);
  if (rename)
    return sheetSchema.parse({
      ...sheet,
      title: rename[1],
      board: board && { ...board, name: rename[1] },
    });
  if (/^(remove last|מחק אחרון)$/i.test(text))
    return sheetSchema.parse({ ...sheet, rows: sheet.rows.slice(0, -1) });
  const replace = text.match(/^change (\d+) to (.+)$/i);
  if (replace) {
    const index = Number(replace[1]) - 1;
    if (!sheet.rows[index]) throw Error();
    return sheetSchema.parse({
      ...sheet,
      rows: sheet.rows.map((row, i) => (i === index ? { ...row, text: replace[2] } : row)),
    });
  }
  const sources = text.replace(/^show /i, "").replace(/\.$/, "").split(/,\s*(?:and )?| and /i);
  if (
    sheet.format === "Page" &&
    /^show /i.test(text) &&
    sources.every((s) => /^(?:my )?(?:week|energy|today|calendar|events|goals)$/i.test(s))
  ) {
    const more = blocks(text);
    return sheetSchema.parse({
      ...sheet,
      board: {
        name: sheet.title,
        purpose: board?.purpose ?? sheet.title,
        layout: "stack",
        blocks: [...(board?.blocks ?? []), ...more],
      },
    });
  }
  return sheetSchema.parse({
    ...sheet,
    rows: [...sheet.rows, { text: text.replace(/^add /i, ""), done: false }],
  });
}
export function preview(sheet: Sheet, data: Data): Preview {
  const lines = sheet.rows.map((r, i) => {
    switch (sheet.format) {
      case "Checklist":
        return (r.done ? "☑ " : "☐ ") + r.text;
      case "Guide":
      case "Slides":
        return i + 1 + ". " + r.text;
      default:
        return r.text;
    }
  });
  const headings: number[] = [];
  for (const b of sheet.board?.blocks ?? []) {
    const items = data[b.source].slice(0, b.settings.limit);
    headings.push(lines.length);
    lines.push(
      labels[b.source],
      ...items.map(
        (t) =>
          (t.done === undefined ? "" : t.done ? "☑ " : "☐ ") +
          t.text +
          (t.detail ? " · " + t.detail : "")
      )
    );
    if (!items.length) lines.push("Nothing here yet.");
  }
  return { title: sheet.title, format: sheet.format, headings, lines };
}
export function asBoard(sheet: Sheet): Dashboard | null {
  if (!sheet.board) return null;
  const purpose = sheet.rows.map((r) => r.text).join(" · ") || sheet.board.purpose;
  return checked({
    name: sheet.title,
    purpose,
    layout: "stack",
    blocks: sheet.board.blocks,
  });
}
