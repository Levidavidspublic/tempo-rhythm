// Canned AI replies for the coach area, used when AI_PROVIDER=fake.
// Key: `tool:coach-<name>`. Put `[[tool:coach-<name>]]` in the system message to get that reply.
import { DAY_UNREAD } from "../coach-day";
import { askedToForget, askedToRemember, closestFact } from "../coach-memory";
import { FAKE_REPLIES } from "../fake-replies";

export const coachReplies: Readonly<Record<string, string>> = {
  "tool:coach-stuck-1": JSON.stringify({ step: "Open the right file.", minutes: 1 }),
  "tool:coach-stuck-2": JSON.stringify({ step: "Write a rough sentence.", minutes: 2 }),
  "tool:coach-stuck-3": JSON.stringify({ step: "Read that sentence out loud.", minutes: 1 }),
};

Object.assign(FAKE_REPLIES, coachReplies);

/**
 * The chat with memory. It reads the facts from the prompt, as a real model would, so an answer can only
 * use a fact that the server put there. "Remember that …", "Actually, …" and "Forget …" end with the block.
 */
export function fakeMemoryReply(messages: readonly { role: string; content: string }[]): string | null {
  const facts: { tag: string; content: string }[] = [];
  let cards = false;
  let last = "";
  for (const m of messages) {
    if (m.role === "user") last = m.content;
    if (m.role !== "system") continue;
    if (m.content.includes("<<<MEMORY"))
      for (const hit of m.content.matchAll(/^\[(M\d+)\] (.+)$/gm)) facts.push({ tag: hit[1], content: hit[2] });
    cards ||= m.content.includes("```tempo-memory");
  }
  const block = (value: unknown) => `\n\n\`\`\`tempo-memory\n${JSON.stringify(value)}\n\`\`\``;
  if (cards) {
    const fact = askedToRemember(last);
    if (fact) return `I can keep that.${block({ remember: [{ content: fact, confidence: 0.9 }] })}`;
    const change = /^actually,?\s+([\s\S]+)$/i.exec(last)?.[1];
    if (change)
      return `Thanks for telling me.${block({ remember: [{ content: change, replaces: closestFact(change, facts)?.tag, confidence: 0.9 }] })}`;
    const old = askedToForget(last);
    const gone = old && closestFact(old, facts);
    if (gone) return `I can forget that.${block({ forget: [gone.tag] })}`;
  }
  const known = closestFact(last, facts);
  return known && `You told me: ${known.content}`;
}

/**
 * A question about the list, in English or Hebrew. The answer is read from the prompt, as a real model would, so a test or
 * the walk sees whether the person's day reached the model. Null for every other question, and when no day was sent.
 */
export function fakeDayReply(messages: readonly { role: string; content: string }[]): string | null {
  const last = messages.findLast((m) => m.role === "user")?.content ?? "";
  const hebrew = /\p{Script=Hebrew}/u.test(last);
  const asked = /on my list|מה יש לי .*ברשימה/i.test(last) ? "list" : /do first today|לעשות קודם היום/i.test(last) ? "first" : /how many tasks|כמה משימות/i.test(last) ? "count" : null;
  if (!asked) return null;
  const system = messages.filter((m) => m.role === "system").map((m) => m.content);
  if (system.includes(DAY_UNREAD)) return "I can't read your list right now. It is on the Today screen.";
  const day = system.map((content) => /<<<DAY\n([\s\S]*)\nDAY>>>/.exec(content)?.[1]).find(Boolean);
  if (!day) return null;
  if (asked === "count") {
    const open = /^# Open tasks in all: (\d+)/m.exec(day)?.[1];
    return hebrew ? `יש לך ${open} משימות פתוחות.` : `You have ${open} open tasks.`;
  }
  const names = [...day.matchAll(/^\d+\. (.+?)(?: \((?:started|due)[^()]*\))?$/gm)].map((hit) => hit[1]);
  const held = Number(/^# Without a name here: (\d+) of the list/m.exec(day)?.[1] ?? 0);
  if (!names.length && !held) return hebrew ? "עוד אין כלום ברשימה." : "Nothing is on your list yet.";
  if (asked === "first") return hebrew ? `אפשר להתחיל עם ${names[0]}.` : `Start with ${names[0]}.`;
  const more = held && (hebrew ? ` ויש עוד ${held} במסך Today.` : ` There ${held === 1 ? "is" : "are"} ${held} more on the Today screen.`);
  return `${hebrew ? "ברשימה שלך להיום:" : "On your list for today:"} ${names.join(", ")}.${more || ""}`;
}
