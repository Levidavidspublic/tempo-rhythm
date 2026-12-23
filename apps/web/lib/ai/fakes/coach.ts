// Canned AI replies for the coach area, used when AI_PROVIDER=fake.
// Key: `tool:coach-<name>`. Put `[[tool:coach-<name>]]` in the system message to get that reply.
import { askedToForget, askedToRemember, closestFact } from "../coach-memory";
import { FAKE_REPLIES } from "../fake-replies";

export const coachReplies: Readonly<Record<string, string>> = {
  "tool:coach-stuck-1": JSON.stringify({ step: "Open the page or file you need.", minutes: 1 }),
  "tool:coach-stuck-2": JSON.stringify({ step: "Write one rough sentence.", minutes: 2 }),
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
