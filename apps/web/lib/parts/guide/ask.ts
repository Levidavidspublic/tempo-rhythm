import { DEFAULT_MODEL_ID } from "@/lib/ai/models";
import { checkRefusal, openPerson, personHeader } from "@/lib/insforge/flow/operations";
import { answerWords, parseChips } from "@/lib/sources/search";

export type Turn = { role: "user" | "assistant"; content: string };
export type Answer = { text: string; chat: string | null } | { problem: "notice" | "failed"; say?: string };

/** The Coach's own address, so its daily limit, its safety checks and its memory are the same ones. */
export async function askCoach(text: string, earlier: readonly Turn[], chat: string | null, signal: AbortSignal): Promise<Answer> {
  const person = openPerson();
  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json", "x-tempo-session": "1", ...personHeader(person) },
      body: JSON.stringify({
        op: "ask", turn: crypto.randomUUID(), text, model: DEFAULT_MODEL_ID, intensity: "fast",
        history: earlier.slice(-20), chatId: chat, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      }),
      signal,
    });
    const out = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    checkRefusal(response.status, person, out.help);
    // A refusal can carry the fixed help words. They come before the reason.
    if (typeof out.help === "string") return { text: out.help, chat };
    if (out.code === "first_words") return { problem: "notice" };
    if (response.ok && typeof out.text === "string" && out.text.trim())
      return { text: answerWords(out.text, parseChips(out.sources)), chat: typeof out.chatId === "string" ? out.chatId : chat };
    return { problem: "failed", say: out.code === "budget" && typeof out.error === "string" ? out.error : undefined };
  } catch {
    signal.throwIfAborted();
    return { problem: "failed" };
  }
}
