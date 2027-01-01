// Canned replies for the fake AI provider (TRD §4.1).
// A system prompt picks a reply with a tag such as `[[skill:plan-job]]` or
// `[[tool:breakdown]]`. Tests and Playwright runs stay repeatable and cost $0.

export const FAKE_DEFAULT_REPLY = "This is a test answer from the fake provider.";

export const FAKE_REPLIES: Readonly<Record<string, string>> = {
  "tool:echo": "Echo from the fake provider.",
  "tool:breakdown": JSON.stringify({
    steps: [
      { text: "Open the document", minutes_low: 1, minutes_high: 2 },
      { text: "Write the first heading", minutes_low: 3, minutes_high: 5 },
      { text: "Fill in one paragraph", minutes_low: 10, minutes_high: 15 },
    ],
    first_tiny_step: "Open the document",
  }),
  "tool:tone": JSON.stringify({
    tone_words: ["direct", "busy"],
    may_read_as: "A little short.",
    softer_version: "Thanks for this. Could we talk about it tomorrow?",
  }),
  "tool:rewrite": JSON.stringify({ text: "Here is a clearer version." }),
  // P16: one room-brief patch (TRD §6.3).
  "tool:room-brief": JSON.stringify({
    roles: { conductor: "Keeps the group on track" },
    decisions_add: ["Ship the beta on Friday"],
    questions_add: ["Who tests it on a phone?"],
  }),
};

const TAG = /\[\[((?:skill|tool):[a-z0-9][a-z0-9-]*)\]\]/;

/** Finds the first fake tag in the system messages, e.g. `skill:plan-job`. */
export function findFakeTag(messages: readonly { role: string; content: string }[]): string | null {
  for (const m of messages) {
    if (m.role !== "system") continue;
    const hit = TAG.exec(m.content);
    if (hit?.[1]) return hit[1];
  }
  return null;
}

export function fakeReplyFor(tag: string | null): string {
  if (!tag) return FAKE_DEFAULT_REPLY;
  return FAKE_REPLIES[tag] ?? FAKE_DEFAULT_REPLY;
}

/** P11: one OpenUI checklist block, added when the question asks for a checklist. */
export const FAKE_CHECKLIST_BLOCK =
  '```openui\nroot = Checklist("Your first steps", ["Pick one small task", "Set a 10-minute timer", "Take a short break"])\n```';

/** P11: the fake answer ends with a checklist block when the newest question asks for one. */
export function withFakeArtifact(
  text: string,
  messages: readonly { role: string; content: string }[]
): string {
  let last = "";
  for (const m of messages) if (m.role === "user") last = m.content;
  if (!/\bchecklist\b|צ'קליסט|רשימת משימות/i.test(last)) return text;
  return `${text}\n\n${FAKE_CHECKLIST_BLOCK}`;
}

/** P09: when the prompt has a SOURCES block, the fake answer cites its first two tags. */
export function fakeCitedReply(
  messages: readonly { role: string; content: string }[]
): string | null {
  for (const m of messages) {
    if (m.role !== "system" || !m.content.includes("<<<SOURCES")) continue;
    const hits = [...m.content.matchAll(/^\[(S\d{1,2})\] (Tempo guide|file|link|past chat)\b/gm)].slice(0, 2);
    if (hits.length) {
      const sources = hits.map(([, ref, kind]) => `${kind} [${ref}]`).join(" and ");
      return `Start with one small step. Based on ${sources}.`;
    }
  }
  return null;
}
