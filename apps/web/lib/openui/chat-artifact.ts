// OpenUI saved with the chat (contract P11; universal chat spec §4).
// An answer may end with one OpenUI Lang block in a ```openui fence. The server takes it out of the
// answer text and keeps it as `messages.artifact` = {kind: "openui", program, fallback}. The chat draws
// it with the chat library (components/chat/openui/ChatOpenUiLibrary.tsx), also after a reload.
// A program the parser cannot read is never drawn: the screen shows its fallback text instead.
// Pure: no React, no I/O.

export const MAX_PROGRAM_CHARS = 6000;
export const MAX_FALLBACK_CHARS = 2000;

export type ChatArtifact = { kind: "openui"; program: string; fallback: string };

export type Card = { start: number; end: number; program: string; whole: boolean };
/**
 * The cards of an answer, line by line. A fence of three or more ticks or tildes with "openui" opens one, and a line of
 * nothing but the same sign, at least as many, ends it. An opener inside an open card means that the first one had no end.
 */
export function cardsOf(text: string): Card[] {
  const cards: Card[] = [];
  let open: { card: Card; fence: string } | null = null;
  let at = 0;
  for (const raw of text.split("\n")) {
    const line = raw.replace(/\r$/, "");
    // A standalone fence can have a program after it. An inline opener must end the line.
    const opener = /^[ \t>]*(`{3,}|~{3,})[ \t]*openui\b(.*)$/i.exec(line)
      ?? /((?<!`)`{3,}|(?<!~)~{3,})[ \t]*openui([ \t]*)$/i.exec(line);
    const words = opener ? line.slice(0, opener.index) : "";
    if (opener) {
      // A card on one line has its end there too.
      const [first, whole] = opener[2].trimEnd().endsWith(opener[1]) ? [opener[2].trimEnd().slice(0, -opener[1].length), true] : [opener[2], false];
      const card = { start: at + (/^[ \t>]*$/.test(words) ? 0 : words.length), end: at + line.length, program: first, whole };
      if (open) open.card.end = card.start;
      cards.push(card);
      open = whole ? null : { card, fence: opener[1] };
    } else if (open) {
      const mark = line.replace(/^[ \t]*(?:>[ \t]?)*/, "").trim();
      open.card.end = at + line.length;
      if (mark.length >= open.fence.length && [...mark].every((c) => c === open?.fence[0])) {
        open.card.whole = true;
        open = null;
      } else open.card.program += `\n${line.replace(/^[ \t]*>[ \t]?/, "")}`;
    }
    at += raw.length + 1;
  }
  return cards;
}
function without(text: string, cards: Card[]) {
  const parts: string[] = [];
  let at = 0;
  for (const card of cards) {
    parts.push(text.slice(at, card.start));
    at = card.end;
  }
  parts.push(text.slice(at));
  return parts.join("");
}
/** A card without an end is no card. */
export function withoutOpenCard(text: string): string {
  const open = cardsOf(text).filter((card) => !card.whole);
  return open.length ? without(text, open).trimEnd() : text;
}
const STRING = /"((?:[^"\\\n]|\\.)*)"/g;

/** The words inside a program, one per line: what the screen shows when it cannot draw it. */
export function fallbackText(program: string): string {
  const out: string[] = [];
  for (const match of program.matchAll(STRING)) {
    let text = match[1] ?? "";
    try {
      text = JSON.parse(`"${text}"`) as string;
    } catch {
      // Keep the raw words.
    }
    text = text.replace(/\s+/g, " ").trim();
    if (text) out.push(text);
  }
  return out.join("\n").slice(0, MAX_FALLBACK_CHARS);
}

function tidy(text: string): string {
  return text.replace(/\n{3,}/g, "\n\n").trim();
}

/**
 * Takes every ```openui block out of an answer. The first one is the card, and the words around and between them stay.
 * A block that is empty or too long is not kept as an artifact: its words stay in the text.
 */
export function splitArtifact(answer: string): { text: string; artifact: ChatArtifact | null } {
  const cards = cardsOf(answer);
  if (!cards.length) return { text: answer, artifact: null };
  const programs = cards.filter((card) => card.whole).map((card) => card.program.trim()).filter(Boolean);
  const long = programs.filter((program) => program.length > MAX_PROGRAM_CHARS).map(fallbackText);
  const program = programs.find((one) => one.length <= MAX_PROGRAM_CHARS);
  return {
    text: tidy([tidy(without(answer, cards)), ...long].filter(Boolean).join("\n\n")),
    artifact: program ? { kind: "openui", program, fallback: fallbackText(program) } : null,
  };
}

/** An artifact from the database or the server, checked before it is kept or drawn. */
export function parseArtifact(raw: unknown): ChatArtifact | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (r.kind !== "openui" || typeof r.program !== "string") return null;
  const program = r.program.trim();
  if (!program || program.length > MAX_PROGRAM_CHARS) return null;
  const fallback =
    typeof r.fallback === "string"
      ? r.fallback.slice(0, MAX_FALLBACK_CHARS)
      : fallbackText(program);
  return { kind: "openui", program, fallback };
}

/** The system line that tells the model how to add a card. */
export const ARTIFACT_PROMPT = [
  "When a checklist, a table or a small card would help, you may add one OpenUI block at the very end of your answer, like this:",
  "```openui",
  'root = Checklist("Morning start", ["Drink water", "Open the calendar"])',
  "```",
  "Components: Checklist(title, items), Card(title, body), Table(title, columns, rows). Every text is a JSON string. Add at most one block, and keep the plain answer above it.",
].join("\n");
