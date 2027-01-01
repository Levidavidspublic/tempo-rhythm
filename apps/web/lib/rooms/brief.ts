// Room brief (contract P16, TRD §6.3): the shared memory of a room.
// Pure and client-safe: the screens and the server both use it. Nothing here calls a model.
//
// Every list item says who wrote it: `by: "user"` or `by: "auto"` (the model).
// User edits win: a model patch never changes or removes a user item, and it only fills
// the purpose when the purpose is empty. It is only ever a suggestion: a person says yes first.
import { z } from "zod";

export type BriefBy = "user" | "auto";
export type BriefRole = { handle: string; duty: string; by: BriefBy };
export type BriefItem = { text: string; by: BriefBy };
export type Brief = {
  room_id: string;
  purpose: string | null;
  roles: BriefRole[];
  decisions: BriefItem[];
  open_questions: BriefItem[];
  version: number;
  updated_at?: string;
};

/** Limits, kept under the table's checks (50 roles, 100 decisions, 50 questions, 64 KB). */
export const BRIEF_LIMITS = {
  purpose: 2000,
  roles: 50,
  decisions: 100,
  questions: 50,
  text: 280,
  duty: 160,
  perPatch: 10,
} as const;

const HANDLE = /^[a-z][a-z0-9-]{1,30}$/;
const RESERVED = new Set(["all", "everyone", "here", "you", "me", "human", "system"]);
export const isBriefHandle = (v: unknown): v is string =>
  typeof v === "string" && HANDLE.test(v) && !RESERVED.has(v);

/** At most `max` long, and never cut inside a character. */
export function cut(s: string, max: number): string {
  if (s.length <= max) return s;
  for (const { index, segment } of new Intl.Segmenter().segment(s))
    if (index + segment.length > max) return s.slice(0, index);
  return s;
}
const clip = (s: string, max: number) => cut(s.replace(/\s+/g, " ").trim(), max);
/** Two texts are the same item when they match without case and extra spaces. */
export const sameText = (a: string, b: string) =>
  clip(a, 10_000).toLowerCase() === clip(b, 10_000).toLowerCase();
const asBy = (v: unknown, fallback: BriefBy): BriefBy =>
  v === "user" || v === "auto" ? v : fallback;

function itemOf(v: unknown, fallback: BriefBy): BriefItem | null {
  if (typeof v === "string") {
    const text = clip(v, BRIEF_LIMITS.text);
    return text ? { text, by: fallback } : null;
  }
  if (v && typeof v === "object" && typeof (v as { text?: unknown }).text === "string") {
    const text = clip((v as { text: string }).text, BRIEF_LIMITS.text);
    return text ? { text, by: asBy((v as { by?: unknown }).by, fallback) } : null;
  }
  return null;
}

function roleOf(v: unknown, fallback: BriefBy): BriefRole | null {
  if (!v || typeof v !== "object") return null;
  const r = v as { handle?: unknown; duty?: unknown; by?: unknown };
  const handle = typeof r.handle === "string" ? r.handle.replace(/^@/, "") : "";
  const duty = typeof r.duty === "string" ? clip(r.duty, BRIEF_LIMITS.duty) : "";
  if (!isBriefHandle(handle) || !duty) return null;
  return { handle, duty, by: asBy(r.by, fallback) };
}

function uniqueItems(items: (BriefItem | null)[], max: number): BriefItem[] {
  const out: BriefItem[] = [];
  for (const it of items) {
    if (!it || out.some((o) => sameText(o.text, it.text))) continue;
    if (out.length >= max) break;
    out.push(it);
  }
  return out;
}

function uniqueRoles(roles: (BriefRole | null)[]): BriefRole[] {
  const out: BriefRole[] = [];
  for (const r of roles) {
    if (!r || out.some((o) => o.handle === r.handle)) continue;
    if (out.length >= BRIEF_LIMITS.roles) break;
    out.push(r);
  }
  return out;
}

/** Reads a stored brief. Items with no `by` count as the person's own, so nothing old is overwritten. */
export function normalizeBrief(raw: unknown): Brief | null {
  if (!raw || typeof raw !== "object") return null;
  const b = raw as Record<string, unknown>;
  if (typeof b.room_id !== "string") return null;
  const list = (v: unknown) => (Array.isArray(v) ? v : []);
  const purpose = typeof b.purpose === "string" ? clip(b.purpose, BRIEF_LIMITS.purpose) : "";
  return {
    room_id: b.room_id,
    purpose: purpose || null,
    roles: uniqueRoles(list(b.roles).map((r) => roleOf(r, "user"))),
    decisions: uniqueItems(
      list(b.decisions).map((d) => itemOf(d, "user")),
      BRIEF_LIMITS.decisions
    ),
    open_questions: uniqueItems(
      list(b.open_questions).map((q) => itemOf(q, "user")),
      BRIEF_LIMITS.questions
    ),
    version: Number.isInteger(b.version) && (b.version as number) >= 1 ? (b.version as number) : 1,
    updated_at: typeof b.updated_at === "string" ? b.updated_at : undefined,
  };
}

// ---------- the model's patch ----------

const line = (max: number) => z.string().trim().min(1).max(max);
const lines = z.array(line(BRIEF_LIMITS.text)).max(BRIEF_LIMITS.perPatch);

/** TRD §6.3: `{purpose?, roles?: {handle: duty}, decisions_add?, questions_add?, questions_done?}`. */
export const BriefPatchSchema = z.object({
  purpose: line(BRIEF_LIMITS.purpose).optional(),
  roles: z.record(z.string(), line(BRIEF_LIMITS.duty)).optional(),
  decisions_add: lines.optional(),
  questions_add: lines.optional(),
  questions_done: lines.optional(),
});
export type BriefPatch = z.infer<typeof BriefPatchSchema>;

/** The patch in a model reply, or null when it is not valid JSON of the right shape. */
export function parseBriefPatch(text: string): BriefPatch | null {
  if (typeof text !== "string") return null;
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
  const out = BriefPatchSchema.safeParse(raw);
  return out.success ? out.data : null;
}

/** Applies a model patch. User items and a filled purpose are never changed. */
export function applyAutoPatch(
  brief: Brief,
  patch: BriefPatch
): { brief: Brief; changed: boolean } {
  let changed = false;
  let purpose = brief.purpose;
  if (!purpose?.trim() && patch.purpose) {
    purpose = clip(patch.purpose, BRIEF_LIMITS.purpose) || null;
    changed = purpose !== brief.purpose;
  }

  const roles = brief.roles.map((r) => ({ ...r }));
  for (const [key, rawDuty] of Object.entries(patch.roles ?? {})) {
    const handle = key.replace(/^@/, "");
    const duty = clip(rawDuty, BRIEF_LIMITS.duty);
    if (!isBriefHandle(handle) || !duty) continue;
    const at = roles.findIndex((r) => r.handle === handle);
    if (at >= 0) {
      if (roles[at].by === "user" || roles[at].duty === duty) continue;
      roles[at] = { handle, duty, by: "auto" };
      changed = true;
    } else if (roles.length < BRIEF_LIMITS.roles) {
      roles.push({ handle, duty, by: "auto" });
      changed = true;
    }
  }

  const decisions = [...brief.decisions];
  for (const d of patch.decisions_add ?? []) {
    const text = clip(d, BRIEF_LIMITS.text);
    if (!text || decisions.length >= BRIEF_LIMITS.decisions) continue;
    if (decisions.some((x) => sameText(x.text, text))) continue;
    decisions.push({ text, by: "auto" });
    changed = true;
  }

  let open_questions = brief.open_questions.filter(
    (q) => q.by === "user" || !(patch.questions_done ?? []).some((done) => sameText(done, q.text))
  );
  if (open_questions.length !== brief.open_questions.length) changed = true;
  for (const q of patch.questions_add ?? []) {
    const text = clip(q, BRIEF_LIMITS.text);
    if (!text || open_questions.length >= BRIEF_LIMITS.questions) continue;
    if (open_questions.some((x) => sameText(x.text, text))) continue;
    open_questions = [...open_questions, { text, by: "auto" }];
    changed = true;
  }

  return { brief: { ...brief, purpose, roles, decisions, open_questions }, changed };
}

// ---------- what waits for the person's yes ----------

/** The model's change as a room card keeps it. `previous` holds the duties that were there. */
export type BriefSuggestion = Required<Omit<BriefPatch, "purpose">> & {
  purpose?: string;
  previous: Record<string, string>;
  /** On a card that was saved in part: what the person worded, not Tempo. Lines, and the agents of duties. */
  mine?: { decisions: string[]; questions: string[]; roles: string[] };
};

const kept = z.array(z.string().min(1)).default([]);
const SuggestionSchema = z.object({
  purpose: z.string().min(1).optional(),
  roles: z.record(z.string(), z.string().min(1)).default({}),
  previous: z.record(z.string(), z.string()).default({}),
  decisions_add: kept,
  questions_add: kept,
  questions_done: kept,
  mine: z.object({ decisions: kept, questions: kept, roles: kept }).optional(),
});

/** Reads a saved suggestion, letter for letter. Cards from before purpose and questions waited here have fewer keys. */
export function suggestionOf(raw: unknown): BriefSuggestion | null {
  const out = SuggestionSchema.safeParse(raw);
  return out.success ? out.data : null;
}

/** The lines a suggestion takes away and the lines it brings, as the card shows them. */
export function suggestionWords(s: BriefSuggestion): { before: string[]; after: string[] } {
  const duties = (roles: Record<string, string>) =>
    Object.entries(roles).map(([handle, duty]) => `Duty: @${handle} — ${duty}`);
  return {
    before: [...duties(s.previous), ...s.questions_done.map((q) => `Open question: ${q}`)],
    after: [
      ...(s.purpose ? [`Purpose: ${s.purpose}`] : []),
      ...s.decisions_add.map((d) => `Decision: ${d}`),
      ...duties(s.roles),
      ...s.questions_add.map((q) => `Open question: ${q}`),
      ...s.questions_done.map((q) => `Taken out: ${q}`),
    ],
  };
}

/** The parts of the brief that a suggestion writes, as text for the edit form. */
export function suggestionDraft(s: BriefSuggestion): Partial<BriefDraft> {
  const roles = Object.entries(s.roles).map(([handle, duty]) => `@${handle}: ${duty}`);
  return {
    ...(s.purpose && { purpose: s.purpose }),
    ...(roles.length && { roles: roles.join("\n") }),
    ...(s.decisions_add.length && { decisions: s.decisions_add.join("\n") }),
    ...(s.questions_add.length && { questions: s.questions_add.join("\n") }),
  };
}

type Exact<T> = T & { row: unknown };
export type ExactBrief = {
  purpose: string;
  roles: Exact<BriefRole>[];
  decisions: Exact<BriefItem>[];
  open_questions: Exact<BriefItem>[];
};

/** The stored brief letter for letter. `row` is each line as it lies in the database, so that it can go back unchanged. */
export function exactBrief(raw: Record<string, unknown>): ExactBrief {
  const list = (v: unknown) => (Array.isArray(v) ? v : []);
  const word = (v: unknown) => (typeof v === "string" ? v : "");
  const item = (row: unknown) => {
    const { text, by } = (typeof row === "string" ? { text: row } : (row ?? {})) as Record<string, unknown>;
    return { text: word(text), by: asBy(by, "user"), row };
  };
  return {
    purpose: word(raw.purpose),
    roles: list(raw.roles).map((row) => {
      const { handle, duty, by } = (row ?? {}) as Record<string, unknown>;
      return { handle: word(handle).replace(/^@/, ""), duty: word(duty), by: asBy(by, "user"), row };
    }),
    decisions: list(raw.decisions).map(item),
    open_questions: list(raw.open_questions).map(item),
  };
}

/**
 * Applies a suggestion the person said yes to, or their edit of it, to the newest brief. Done, unchanged and
 * who wrote it are decided on the exact words. `fields` holds only what changes. `rest` is what could not be
 * saved, because the person changed that line meanwhile or the list is full. `empty`: the edit left nothing.
 * `foreign`: the edit holds words for a part that this card does not ask about, so none of it may count.
 */
export function applySuggestion(
  raw: Record<string, unknown>,
  s: BriefSuggestion,
  edit?: BriefEdit
): { fields: Partial<Record<"purpose" | "roles" | "decisions" | "open_questions", unknown>>; rest: BriefSuggestion | null; empty: boolean; foreign: boolean } {
  const b = exactBrief(raw);
  const texts = (lines: string[] = []) => lines.map((line) => line.trim()).filter(Boolean);
  // An edit can only fill the parts that were suggested. An emptied part is left out,
  // and a question is taken out only when the edit names it.
  const foreign =
    !!edit &&
    ((!s.purpose && !!edit.purpose?.trim()) ||
      (!Object.keys(s.roles).length && !!edit.roles?.some((r) => r.duty.trim())) ||
      (!s.decisions_add.length && texts(edit.decisions).length > 0) ||
      (!s.questions_add.length && texts(edit.open_questions).length > 0) ||
      !!edit.questions_done?.some((q) => !s.questions_done.includes(q)));
  const purpose = (edit ? s.purpose && edit.purpose : s.purpose)?.trim();
  const duties = edit
    ? Object.keys(s.roles).length ? (edit.roles ?? []).map((r) => [r.handle, r.duty.trim()]) : []
    : Object.entries(s.roles);
  const decisions = texts(edit ? (s.decisions_add.length ? edit.decisions : []) : s.decisions_add);
  const questions = texts(edit ? (s.questions_add.length ? edit.open_questions : []) : s.questions_add);
  const done = edit ? s.questions_done.filter((q) => edit.questions_done?.includes(q)) : s.questions_done;

  const fields: ReturnType<typeof applySuggestion>["fields"] = {};
  const rest: BriefSuggestion = { roles: {}, previous: {}, decisions_add: [], questions_add: [], questions_done: [] };
  const mine: NonNullable<BriefSuggestion["mine"]> = { decisions: [], questions: [], roles: [] };

  if (purpose && purpose !== b.purpose) {
    if (b.purpose.trim()) rest.purpose = purpose;
    else fields.purpose = purpose;
  }
  const add = (
    old: ExactBrief["decisions"],
    lines: string[],
    suggested: string[],
    max: number,
    wait: string[],
    part: "decisions" | "questions"
  ) => {
    const out = [...old];
    for (const text of lines) {
      if (out.some((item) => item.text === text)) continue;
      const auto = suggested.includes(text) && !s.mine?.[part].includes(text);
      const line = { text, by: auto ? ("auto" as const) : ("user" as const) };
      // The same line in other letters is the person's to choose. Both would read as one.
      if (out.length >= max || out.some((item) => sameText(item.text, text))) {
        wait.push(text);
        if (!auto) mine[part].push(text);
      } else out.push({ ...line, row: line });
    }
    return out;
  };
  const rows = (items: { row: unknown }[]) => items.map((item) => item.row);
  const nextDecisions = add(b.decisions, decisions, s.decisions_add, BRIEF_LIMITS.decisions, rest.decisions_add, "decisions");
  if (nextDecisions.length > b.decisions.length) fields.decisions = rows(nextDecisions);

  const goes = (q: BriefItem) => q.by === "auto" && done.includes(q.text);
  const stays = b.open_questions.filter((q) => !goes(q));
  rest.questions_done = done.filter((text) => !b.open_questions.some((q) => goes(q) && q.text === text));
  const nextQuestions = add(stays, questions, s.questions_add, BRIEF_LIMITS.questions, rest.questions_add, "questions");
  if (stays.length < b.open_questions.length || nextQuestions.length > stays.length)
    fields.open_questions = rows(nextQuestions);

  const nextRoles = [...b.roles];
  let dutiesChanged = false;
  for (const [handle, duty] of duties) {
    const at = nextRoles.findIndex((r) => r.handle === handle);
    const old = nextRoles[at];
    const before = Object.hasOwn(s.previous, handle) ? s.previous[handle] : undefined;
    if (!duty || old?.duty === duty) continue;
    const auto = s.roles[handle] === duty && !s.mine?.roles.includes(handle);
    const line = { handle, duty, by: auto ? ("auto" as const) : ("user" as const) };
    if (old?.duty !== before || old?.by === "user" || (!old && nextRoles.length >= BRIEF_LIMITS.roles)) {
      rest.roles[handle] = duty;
      if (!auto) mine.roles.push(handle);
      if (before !== undefined) rest.previous[handle] = before;
      continue;
    }
    nextRoles.splice(old ? at : nextRoles.length, old ? 1 : 0, { ...line, row: line });
    dutiesChanged = true;
  }
  if (dutiesChanged) fields.roles = rows(nextRoles);

  if (Object.values(mine).some((lines) => lines.length)) rest.mine = mine;
  const waits = suggestionWords(rest).after.length > 0;
  const empty = !(purpose || done.length || decisions.length || questions.length || duties.some(([, duty]) => duty));
  return { fields, rest: waits ? rest : null, empty, foreign };
}

// ---------- the person's edit ----------

export type BriefEdit = {
  purpose?: string | null;
  roles?: { handle: string; duty: string }[];
  decisions?: string[];
  open_questions?: string[];
  /** Only on a card: the suggested removals the person left in. */
  questions_done?: string[];
  /** The person closed the help sentence for exactly these words. Read by the address, never saved. */
  acknowledged?: boolean;
};

/** Reads an edit sent by the screen. Null when its shape is wrong. */
export function editFromInput(a: Record<string, unknown>): BriefEdit | null {
  const edit: BriefEdit = {};
  if ("purpose" in a) {
    if (
      a.purpose != null &&
      (typeof a.purpose !== "string" || a.purpose.length > BRIEF_LIMITS.purpose)
    )
      return null;
    edit.purpose = (a.purpose as string | null) ?? null;
  }
  const texts = (v: unknown, max: number) =>
    Array.isArray(v) &&
    v.length <= max &&
    // Longer is refused, not cut: the person would not see that words were lost.
    v.every((s) => typeof s === "string" && clip(s, 10_000).length <= BRIEF_LIMITS.text);
  if (a.decisions != null) {
    if (!texts(a.decisions, BRIEF_LIMITS.decisions)) return null;
    edit.decisions = (a.decisions as string[]).map(line => clip(line, BRIEF_LIMITS.text));
  }
  if (a.open_questions != null) {
    if (!texts(a.open_questions, BRIEF_LIMITS.questions)) return null;
    edit.open_questions = (a.open_questions as string[]).map(line => clip(line, BRIEF_LIMITS.text));
  }
  if (a.questions_done != null) {
    if (!texts(a.questions_done, BRIEF_LIMITS.questions)) return null;
    edit.questions_done = (a.questions_done as string[]).map(line => clip(line, BRIEF_LIMITS.text));
  }
  if (a.roles != null) {
    if (!Array.isArray(a.roles) || a.roles.length > BRIEF_LIMITS.roles) return null;
    const roles: { handle: string; duty: string }[] = [];
    for (const r of a.roles) {
      const x = r as { handle?: unknown; duty?: unknown } | null;
      if (!x || typeof x.handle !== "string" || typeof x.duty !== "string") return null;
      if (!isBriefHandle(x.handle.replace(/^@/, "")) || clip(x.duty, 10_000).length > BRIEF_LIMITS.duty) return null;
      roles.push({ handle: x.handle.replace(/^@/, ""), duty: clip(x.duty, BRIEF_LIMITS.duty) });
    }
    // Two duties for one agent: refused, because only one of them could be kept.
    if (new Set(roles.map((r) => r.handle)).size < roles.length) return null;
    edit.roles = roles;
  }
  return edit;
}

/** Applies the person's edit on top of `current`. A line kept as it was keeps its `by`;
 *  a new or changed line becomes the person's own. Lists that are sent replace the old list. */
export function applyUserEdit(current: Brief, edit: BriefEdit): Brief {
  const next: Brief = { ...current };
  if ("purpose" in edit) next.purpose = clip(edit.purpose ?? "", BRIEF_LIMITS.purpose) || null;
  const keepBy = (old: BriefItem[], text: string, question = false): BriefItem => ({
    text: clip(text, BRIEF_LIMITS.text),
    // Only open questions can be removed automatically. A case edit protects one too.
    by: old.find(o => question ? o.text === clip(text, BRIEF_LIMITS.text) : sameText(o.text, text))?.by ?? "user",
  });
  if (edit.decisions)
    next.decisions = uniqueItems(
      edit.decisions
        .filter((d) => clip(d, BRIEF_LIMITS.text))
        .map((d) => keepBy(current.decisions, d)),
      BRIEF_LIMITS.decisions
    );
  if (edit.open_questions)
    next.open_questions = uniqueItems(
      edit.open_questions
        .filter((q) => clip(q, BRIEF_LIMITS.text))
        .map((q) => keepBy(current.open_questions, q, true)),
      BRIEF_LIMITS.questions
    );
  if (edit.roles)
    next.roles = uniqueRoles(
      edit.roles.map((r) => {
        const duty = clip(r.duty, BRIEF_LIMITS.duty);
        const old = current.roles.find((o) => o.handle === r.handle);
        return roleOf(
          { handle: r.handle, duty, by: old && old.duty === duty ? old.by : "user" },
          "user"
        );
      })
    );
  return next;
}

/** What the database stores for a brief (the `brief_put` fields). */
export const briefFields = (b: Brief) => ({
  purpose: b.purpose ?? "",
  roles: b.roles,
  decisions: b.decisions,
  open_questions: b.open_questions,
});

// ---------- the edit form (screen helpers) ----------

export type BriefDraft = { purpose: string; roles: string; decisions: string; questions: string };

export function briefToDraft(b: Brief | null): BriefDraft {
  return {
    purpose: b?.purpose ?? "",
    roles: (b?.roles ?? []).map((r) => `@${r.handle}: ${r.duty}`).join("\n"),
    decisions: (b?.decisions ?? []).map((d) => d.text).join("\n"),
    questions: (b?.open_questions ?? []).map((q) => q.text).join("\n"),
  };
}

const ROLE_LINE = /^@?([a-z][a-z0-9-]{1,30})\s*[:\-–—]\s*(.+)$/;
const nonEmptyLines = (s: string) =>
  s
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

/** The form's text as an edit, or the first role line that cannot be read or names an agent again (1-based). */
export function draftToEdit(
  d: BriefDraft
): { edit: BriefEdit } | { badRoleLine: number; twice?: true } {
  const roles: { handle: string; duty: string }[] = [];
  const roleLines = nonEmptyLines(d.roles);
  for (let i = 0; i < roleLines.length; i++) {
    const m = ROLE_LINE.exec(roleLines[i]);
    if (!m || !isBriefHandle(m[1])) return { badRoleLine: i + 1 };
    if (roles.some((r) => r.handle === m[1])) return { badRoleLine: i + 1, twice: true };
    roles.push({ handle: m[1], duty: m[2].trim() });
  }
  return {
    edit: {
      purpose: d.purpose.trim() || null,
      roles,
      decisions: nonEmptyLines(d.decisions),
      open_questions: nonEmptyLines(d.questions),
    },
  };
}

// ---------- the open form of a card ----------
// One rule: words the person typed here leave only when they were saved or dismissed. Their lines are those in a
// box that Tempo did not put there, and those in `unsent`, which is shown under "Not sent".

type Part = keyof BriefDraft;
type Lines = Partial<Record<Part, string[]>>;
export type CardForm = {
  /** The boxes, or null while the form is closed. */
  boxes: Partial<BriefDraft> | null;
  /** What the card says now, without the lines the person wrote as well. */
  tempo: Lines;
  unsent: Lines;
};
export const EMPTY_FORM: CardForm = { boxes: null, tempo: {}, unsent: {} };
const FORM_PARTS: Part[] = ["purpose", "roles", "decisions", "questions"];

const linesIn = (part: Part, text = "") =>
  (part === "purpose" ? [text] : text.split("\n")).filter((line) => line.trim());
/** What a line is about: the purpose, a duty's agent, or else its words. */
const aboutOf = (part: Part, line: string) =>
  part === "purpose" ? "" : ((part === "roles" && ROLE_LINE.exec(line.trim())?.[1]) || line.trim());
/** What a line says. A duty is its agent and its words, however it is spaced. */
const saysOf = (part: Part, line: string) => {
  const duty = part === "roles" && ROLE_LINE.exec(line.trim());
  return duty ? `@${duty[1]}: ${duty[2].trim()}` : line.trim();
};
const has = (part: Part, lines: string[] | undefined, line: string) =>
  !!lines?.some((other) => saysOf(part, other) === saysOf(part, line));
const join = (part: Part, lines: string[] = [], more: string[] = []) => [
  ...lines,
  ...more.filter((line) => !has(part, lines, line)),
];

export function openForm(form: CardForm, card: Partial<BriefDraft>): CardForm {
  const tempo = Object.fromEntries(FORM_PARTS.map((part) => [part, linesIn(part, card[part])]));
  return { ...form, boxes: card, tempo };
}

/** Closes the form. The person's words in it are not sent, so they move there. */
export function closeForm(form: CardForm): CardForm {
  return { ...refreshForm(form, {}), boxes: null };
}

/**
 * The card is another one now. Tempo's lines follow it, the person's stay. With `saved`, a yes to this form came
 * back: what the card does not ask any more was saved.
 */
export function refreshForm(form: CardForm, card: Partial<BriefDraft>, saved = false): CardForm {
  if (!form.boxes) return form;
  const boxes: Partial<BriefDraft> = {};
  const tempo: Lines = {};
  const unsent: Lines = { ...form.unsent };
  for (const part of FORM_PARTS) {
    const now = linesIn(part, card[part]);
    const all = linesIn(part, form.boxes[part]);
    const box = saved ? all.filter((line) => has(part, now, line)) : all;
    if (saved) unsent[part] = unsent[part]?.filter((line) => !has(part, all, line) || has(part, box, line));
    const own = box.filter((line) => !has(part, form.tempo[part], line));
    if (card[part] === undefined) {
      unsent[part] = join(part, unsent[part], own);
      continue;
    }
    const about = (lines: string[] | undefined, line: string) =>
      (lines ?? []).filter((other) => aboutOf(part, other) === aboutOf(part, line));
    const next = [
      ...box.flatMap((line) =>
        own.includes(line) ? [line] : about(now, line).map((w) => (has(part, [line], w) ? line : w))
      ),
      // New on the card. What the person took out, or has in their own words, is not put in again.
      ...now.filter((line) => !about(form.tempo[part], line).length && !about(own, line).length),
    ];
    boxes[part] = next.join("\n") === all.join("\n") ? form.boxes[part] : next.join("\n");
    tempo[part] = now.filter((line) => !has(part, own, line));
  }
  return { boxes, tempo, unsent };
}

/** Only a person can resolve a field changed on both sides. */
export function rebaseBrief(
  base: BriefDraft,
  typed: BriefDraft,
  latest: Brief,
  previous: Partial<BriefDraft> = {}
) {
  const saved = briefToDraft(latest);
  const draft = { ...typed };
  const conflicts: Partial<BriefDraft> = {};
  for (const key of Object.keys(saved) as (keyof BriefDraft)[]) {
    if (typed[key] === base[key]) draft[key] = saved[key];
    else if (typed[key] !== saved[key] && (saved[key] !== base[key] || key in previous))
      conflicts[key] = saved[key];
  }
  return { draft, conflicts };
}
