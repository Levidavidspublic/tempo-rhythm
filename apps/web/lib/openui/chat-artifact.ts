// OpenUI saved with the chat (contract P11; universal chat spec §4).
// An answer may end with one OpenUI Lang block in a ```openui fence. The server takes it out of the
// answer text and keeps it as `messages.artifact` = {kind: "openui", program, fallback}. The chat draws
// it with the chat library (components/chat/openui/ChatOpenUiLibrary.tsx), also after a reload.
// A program the parser cannot read is never drawn: the screen shows its fallback text instead.
// Pure: no React, no I/O.

export const MAX_PROGRAM_CHARS = 6000;
export const MAX_FALLBACK_CHARS = 2000;

export type ChatArtifact = { kind: "openui"; program: string; fallback: string };

/**
 * The one pattern for a card: its fence in any spelling, the program, and the closing fence when there is one. The fence of
 * a next card closes nothing. It can stand in a quotation.
 */
const CARD = /(?:^[ \t>]+)?(`{3,}|~{3,})[ \t]*openui\b[ \t]*\r?\n?((?:(?!\1|(?:`{3,}|~{3,})[ \t]*openui\b)[\s\S])*)(\1[`~]*(?![ \t]*openui\b))?/gim;
/** A card without an end is no card. */
export function withoutOpenCard(text: string): string {
  const out = text.replace(CARD, (card, _fence, _body, end) => (end ? card : ""));
  return out === text ? text : out.trimEnd();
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
  let artifact: ChatArtifact | null = null;
  const long: string[] = [];
  const text = withoutOpenCard(answer).replace(CARD, (_all, _fence, body: string) => {
    const program = body.replace(/^[ \t]*>[ \t]?/gm, "").trim();
    if (program.length > MAX_PROGRAM_CHARS) long.push(fallbackText(program));
    else if (program) artifact ??= { kind: "openui", program, fallback: fallbackText(program) };
    return "";
  });
  if (text === answer) return { text, artifact };
  return { text: tidy([tidy(text), ...long].filter(Boolean).join("\n\n")), artifact };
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
