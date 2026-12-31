import { createHash } from "node:crypto";
import { crisis } from "../../ai/crisis";
import { LINES } from "../../ai/dose-lines";
import type { Adapter, Incoming } from "./contract";

export function digest(value: string) {
  return createHash("sha256").update(value).digest("hex");
}
export function help(text: string) {
  return crisis(text) ? LINES.emergency[/[א-ת]/.test(text) ? 1 : 0] : null;
}
// Only opaque event digests. Coalesce simultaneous provider retries without
// waiting for the database or retaining the person's words or address.
const replies = new Map<string, { expires: number; work: Promise<void> }>();
async function respond(via: Adapter, destination: string, id: string, text: string) {
  const prior = replies.get(id);
  if (prior && prior.expires > Date.now()) return prior.work;
  if (replies.size >= 4096) replies.delete(replies.keys().next().value!);
  const work = via.send({ destination, id, text });
  replies.set(id, { expires: Date.now() + 86400000, work });
  try { await work; }
  catch (error) {
    replies.delete(id);
    throw error;
  }
}

export async function receive(via: Adapter, letter: Incoming,
  save: (op: string, data: Record<string, string>) => Promise<Record<string, unknown>>) {
  if ("ignored" in letter) return 200;
  const { destination, subject = "", text: body } = letter;
  const text = subject && body ? subject + "\n" + body : subject || body;
  const event = digest(via.channel + ":" + letter.id);
  // Check each field on its own and phrases that span the subject and body.
  const urgent = (subject && help(subject)) || (body && help(body)) || (subject && body && help(text));
  if (urgent) {
    await respond(via, destination, event, urgent);
    return 200;
  }
  const invalid = typeof text !== "string" || !text.trim() ? 400
    : text.length > 20000 || text.includes("\0") ? 413 : 0;
  if (via.channel === "telegram" && (letter.edited || invalid)) {
    await respond(via, destination, event, letter.edited
      ? "This edit wasn’t saved. Send a new text message to keep the change."
      : "Nothing was saved. Please send it as text.");
    return 200;
  }
  if (invalid) return invalid;
  const code = /^TEMPO ([A-F0-9]{10})$/i.exec(text.trim());
  const base = { destination, channel: via.channel };
  const out = code
    ? await save("redeem", { ...base, challenge: digest(code[1].toUpperCase()) })
    : await save("receive", { ...base, text, event });
  if (via.channel === "telegram" && (code || out.error)) {
    // Telegram retries non-2xx webhook responses. A rejected thought must
    // never become a saved thought if someone links this chat later.
    const answer = out.linked ? "Connected. Send a new plain text message here to keep it in Tempo."
      : out.error === "limit" ? "This thought wasn’t saved. Please keep a copy and try again in an hour."
      : "Nothing was saved. Get a fresh code in Tempo under Brain dump, then Mail and Telegram.";
    await respond(via, destination, event, answer);
    return 200;
  }
  if (out.error === "limit") return 429;
  return out.error ? 403 : 200;
}
