// OpenUI saved with the chat (contract P11; universal chat spec §4).
// An answer may end with one OpenUI Lang block in a ```openui fence. The server takes it out of the
// answer text and keeps it as `messages.artifact` = {kind: "openui", program, fallback}. The chat draws
// it with the chat library (components/chat/openui/ChatOpenUiLibrary.tsx), also after a reload.
// A program the parser cannot read is never drawn: the screen shows its fallback text instead.
// Pure: no React, no I/O.

export const MAX_PROGRAM_CHARS = 6000;
export const MAX_FALLBACK_CHARS = 2000;

export type ChatArtifact = { kind: "openui"; program: string; fallback: string };

const FENCE = /```openui[ \t]*\r?\n([\s\S]*?)```/i;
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
 * Takes the first ```openui block out of an answer. The rest of the answer stays as text.
 * A block that is empty or too long is not kept as an artifact: its words stay in the text.
 */
export function splitArtifact(answer: string): { text: string; artifact: ChatArtifact | null } {
  const match = FENCE.exec(answer);
  if (!match) return { text: answer, artifact: null };
  const program = (match[1] ?? "").trim();
  const text = tidy(answer.slice(0, match.index) + answer.slice(match.index + match[0].length));
  if (!program) return { text, artifact: null };
  if (program.length > MAX_PROGRAM_CHARS) {
    return {
      text: tidy([text, fallbackText(program)].filter(Boolean).join("\n\n")),
      artifact: null,
    };
  }
  return { text, artifact: { kind: "openui", program, fallback: fallbackText(program) } };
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
