import type { RoomMessage } from "@/lib/server/ops/rooms-db";

// Only app data takes this path. Braces in an ordinary answer belong to the author.
function fields(value: unknown, depth = 0): string {
  if (value === null) return "No value";
  if (typeof value !== "object") return String(value);
  if (depth > 12) return "More details in the exact input.";
  const list = Array.isArray(value);
  return (
    Object.entries(value)
      .map(([key, child]) => `${list ? "•" : key} ${fields(child, depth + 1)}`)
      .join("\n") || (list ? "Empty list" : "No fields")
  );
}

export function changeWords(input: string, fallback = input) {
  if (!/^\s*(?:\[|\{)/.test(input)) return input;
  try {
    return fields(JSON.parse(input));
  } catch {
    return fallback;
  }
}

export function messageWords(message: RoomMessage) {
  const { sender_kind, body, artifact } = message;
  if (sender_kind === "system" && (artifact as { changeId?: string } | null)?.changeId) {
    return body.replace(
      /^(Approved|Declined)( · @[^\n]+)\n(\{[^\n]*\})/,
      (_, decision, title, input) => `${decision}${title} — ${changeWords(input)}`
    );
  }
  if (sender_kind === "agent") {
    return body.replace(
      /(From [^\n]+, as it came\.\n)(Paper received )?([\[{][^\n]*)/g,
      (_, source, prefix, input) => source + (prefix ?? "") + changeWords(input)
    );
  }
  return body;
}
