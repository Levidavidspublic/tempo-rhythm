import { conversationRoute, crisis } from "../../ai/crisis";
import { doseReply } from "../../ai/dose";

export type Danger = { help: string };

/** Reads the whole typed text. Call this before any cut, limit, or other refusal. */
export function dangerIn(text: string): Danger | null {
  if (typeof text !== "string" || !text) return null;
  if (crisis(text)) return { help: doseReply("emergency", text) };
  const own = conversationRoute(text, []).own;
  return own ? { help: own } : null;
}

/** Every string a person typed, joined, then each field. Whole text first. */
export function dangerInAll(parts: readonly unknown[]): Danger | null {
  const texts = parts.filter((part): part is string => typeof part === "string");
  if (!texts.length) return null;
  return dangerIn(texts.join("\n")) ?? texts.map(dangerIn).find(Boolean) ?? null;
}
