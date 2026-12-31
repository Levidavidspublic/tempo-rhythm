import { phoneLine } from "../../ai/crisis";
import { answerWords, citedSources, finishAnswer, type SourceChip } from "../../sources/search";

export type Citation = Omit<SourceChip, "kind"> & {
  kind: SourceChip["kind"] | "note" | "calendar" | "skill";
  date?: number;
  passage?: string;
  verified?: boolean;
  url?: string;
};
export type Vote = -1 | 0 | 1;
// Structural subset of crew-d's VoiceEngine. The host chooses the configured
// device voice and speed. No recordings or credentials cross this boundary.
export interface DeviceReader {
  speak(text: string, signal: AbortSignal, started: () => void): Promise<void>;
}
export const exampleReader: DeviceReader = {
  async speak(_text, signal, started) {
    signal.throwIfAborted();
    started();
  },
};
export interface AnswerPort {
  sources(id: string): Promise<Citation[]>;
  vote(id: string, vote: Vote, reason?: string): Promise<void>;
}
export type AnswerTurn = { id: string; content: string; sources?: Citation[]; vote?: Vote };

async function request(op: string, id: string, data = {}) {
  const response = await fetch("/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json", "x-tempo-session": "1" },
    body: JSON.stringify({ op, id, ...data }),
    signal: AbortSignal.timeout(12000),
  });
  const result = await response.json().catch(() => ({}));
  // The server found words of danger in what it refused. WritingContacts shows the numbers.
  if (typeof result.help === "string" && typeof document !== "undefined")
    document.dispatchEvent(new Event("tempo:help-asked"));
  if (!response.ok) throw Error(response.status === 403 ? "access" : "offline");
  if (!result.ok) throw Error("access");
  return result;
}
export const coach: AnswerPort = {
  async sources(id) {
    return (await request("answerSources", id)).details;
  },
  async vote(id, vote, reason) {
    await request("answerVote", id, { vote, reason });
  },
};

export function example(rows: Citation[]): AnswerPort {
  const votes = new Map<string, Vote>();
  return {
    async sources() {
      return rows;
    },
    async vote(id, vote) {
      votes.set(id, vote);
    },
  };
}

// Only interpret P09 tags. Leave brackets in the person's prose and code alone.
export function presentation(text: string, rows: Citation[] = []) {
  const sources = rows.filter(
    (s, i) => s.id && /^S[1-9]\d?$/.test(s.ref) && rows.findIndex((r) => r.ref === s.ref) === i
  );
  const context = {
    items: sources.map((s) => ({ ...s, kind: "file" as const, text: "" })),
    failed: [],
  };
  const tags = /\[S\d+(?:(?:\s*[,;–-]\s*|\s+and\s+|\s*ו[-־]?\s*)S\d+)*\]/g;
  const clean = text.replace(new RegExp(" ?(" + tags.source + ")", "g"), (match, tag, offset) => {
    const kept = finishAnswer(tag, context).text.replace(/\[S\d{3,}\]/g, "");
    if (!kept && /[.!?。！？,]/.test(text[offset + match.length])) return "";
    return match.slice(0, -tag.length) + kept;
  });
  // Only the complete fixed replies are eligible for the shared telephone links.
  const lines = clean.split(/(\n)/).flatMap((line) =>
    phoneLine(line) ? [line] : line.match(/(?:[^.!?。！？\n]|(?<=\d)\.(?=\d))+[.!?。！？]*|[.!?。！？]+|\n/g) ?? []
  );
  return {
    sources,
    words: answerWords(clean, sources),
    lines: lines.map((line) => ({
      speech: answerWords(line, sources),
      parts: line.split(new RegExp("(" + tags.source + ")", "g")).map((part) => ({
        text: part,
        refs: part.startsWith("[") ? citedSources(part, context).map((s) => s.ref) : [],
      })),
    })),
  };
}
