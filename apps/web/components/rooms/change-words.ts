import type { RoomMessage } from "@/lib/server/ops/rooms-db";

// Only app data takes this path. Braces in an ordinary answer belong to the author.
function fields(value: unknown, depth = 0): string {
  if (value === null) return "No value";
  if (typeof value !== "object") return String(value);
  if (depth > 12) return "More details in the exact input.";
  const list = Array.isArray(value);
  return (
    Object.entries(value)
      .map(([key, child]) => `${list ? "•" : `${key}:`} ${fields(child, depth + 1)}`)
      .join("\n") || (list ? "Empty list" : "No fields")
  );
}

export function changeFields(input: string): [string, string][] | null {
  if (!/^\s*(?:\[|\{)/.test(input)) return null;
  try {
    const value = JSON.parse(input);
    const list = Array.isArray(value);
    const entries = Object.entries(value);
    if (!entries.length) return [["", fields(value)]];
    return entries.map(([key, child]) => [list ? "•" : key, fields(child)]);
  } catch {
    return null;
  }
}

export function changeWords(input: string) {
  return (
    changeFields(input)
      ?.map(([name, value]) => (name ? `${name}: ${value}` : value))
      .join("\n") ?? input
  );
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
