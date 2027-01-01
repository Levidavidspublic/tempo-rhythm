import { normalizeText } from "../../ai/text-normalization";
import type { Agent, Refusal, Run, Step, StepState } from "./contract";

const words = (list: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${list})(?![\\p{L}\\p{N}])`, "u");
// Everything that could leave Tempo, cost money or not come back. Too many are better than too few:
// a word too much is only one more yes.
const reaching = words(
  [
    "(?:re)?send(?:s|ing)?|sent|e-?mail(?:s|ed|ing)?|mail(?:s|ed|ing)?|messag(?:e|es|ed|ing)|sms|dms?|text(?:s|ed|ing)?",
    "repl(?:y|ies|ied|ying)|answer(?:s|ed|ing)?|respond(?:s|ed|ing)?|forward(?:s|ed|ing)?|cc|bcc|notif(?:y|ies|ied|ying)",
    "tell(?:s|ing)?|contact(?:s|ed|ing)?|call(?:s|ed|ing)?|phone(?:s|d)?|phoning|invit(?:e|es|ed|ing)|rsvp|ask(?:s|ed|ing)?",
    "delet(?:e|es|ed|ing)|remov(?:e|es|ed|ing)|eras(?:e|es|ed|ing)|wip(?:e|es|ed|ing)|clear(?:s|ed|ing)?|clean(?:s|ed|ing)?|empt(?:y|ies|ied|ying)",
    "destroy(?:s|ed|ing)?|drop(?:s|ped|ping)?|trash(?:es|ed|ing)?|purg(?:e|es|ed|ing)|discard(?:s|ed|ing)?|overwrit(?:e|es|ing)|replac(?:e|es|ed|ing)|reset(?:s|ting)?",
    "cancel(?:s|led|ed|ling|ing)?|unsubscrib(?:e|es|ed|ing)|clos(?:e|es|ed|ing)|get rid|throw(?:s|ing)? (?:away|out)",
    "pay(?:s|ing|ment|ments)?|paid|buy(?:s|ing)?|bought|purchas(?:e|es|ed|ing)|order(?:s|ed|ing)?|checkout|check out|book(?:s|ed|ing)?|reserv(?:e|es|ed|ing)",
    "transfer(?:s|red|ring)?|wir(?:e|es|ed|ing)|donat(?:e|es|ed|ing)|tip(?:s|ped|ping)?|refund(?:s|ed|ing)?|subscrib(?:e|es|ed|ing)|renew(?:s|ed|ing)?|spend(?:s|ing)?|invest(?:s|ed|ing)?|sell(?:s|ing)?|charg(?:e|es|ed|ing)|invoic(?:e|es|ed|ing)|money",
    "publish(?:es|ed|ing)?|post(?:s|ed|ing)?|shar(?:e|es|ed|ing)|tweet(?:s|ed|ing)?|upload(?:s|ed|ing)?|submit(?:s|ted|ting)?|submission|appl(?:y|ies|ied|ying)|announc(?:e|es|ed|ing)|broadcast(?:s|ing)?|comment(?:s|ed|ing)?",
    "releas(?:e|es|ed|ing)|deploy(?:s|ed|ing)?|push(?:es|ed|ing)?|merg(?:e|es|ed|ing)|commit(?:s|ted|ting)?|sign(?:s|ed|ing)?|register(?:s|ed|ing)?|go live|put(?:s|ting)? (?:it |this |them )?(?:online|up)",
  ].join("|")
);
// One of these stands in nearly every English sentence. Without one, Tempo may not have understood it.
const english = words(
  "the|my|our|your|and|of|with|to|from|it|this|these|those|each|every|what|which|how|into|about"
);
const verb = /^(?:read|write|find|list|make|sort|plan|check|draft|summari[sz]e|compare|look|collect|count|describe|explain|choose|pick|think|outline|review|search|note|organi[sz]e|turn|prepare|create)(?![\p{L}\p{N}])/u;

/** True when a step could send, delete, pay or publish, and also when Tempo cannot tell. */
export function mustAsk(sentence: string) {
  let plain: string;
  try {
    plain = normalizeText(sentence);
  } catch {
    return true;
  }
  plain = plain.replace(/[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
  if (/[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u.test(plain)) return true;
  return reaching.test(plain) || !(english.test(plain) || verb.test(plain));
}

/** What a person has closed once: these words, about something else than danger. Other words ask again. */
export const closing = (name: string, steps: readonly { words: string }[]) =>
  JSON.stringify([name, ...steps.map(({ words }) => words)]);

/** What the server saves. The person can ask for more yeses, never for fewer. Tempo's helper costs nothing. */
export const settled = (steps: readonly Step[]): Step[] =>
  steps.map(({ words, agent, cents, ask }) => ({
    words: words.trim(),
    agent,
    cents: agent ? cents : 0,
    ask: ask || mustAsk(words),
  }));

export const helper = "Tempo’s helper";
export const money = (cents: number) =>
  (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
export const highest = (steps: readonly Pick<Step, "agent" | "cents">[]) =>
  steps.reduce((sum, { agent, cents }) => sum + (agent ? cents : 0), 0);

function who(steps: readonly Step[], agents: readonly Agent[]) {
  const names = [...new Set(steps.map(({ agent }) =>
    agent ? (agents.find(({ id }) => id === agent)?.name ?? "a disconnected agent") : helper))];
  return new Intl.ListFormat("en").format(names);
}

/** The one calm line before the start. */
export function startLine(steps: readonly Step[], agents: readonly Agent[], cap: number) {
  const total = highest(steps);
  return [
    `${steps.length} ${steps.length === 1 ? "step" : "steps"} by ${who(steps, agents)}`,
    total ? `at most ${money(total)}` : "costs nothing extra",
    `hard limit ${money(cap)} a day`,
  ].join(" · ");
}

export const stateWords: Record<StepState, string> = {
  waiting: "Waiting",
  working: "Working",
  yes: "Needs your yes",
  done: "Done",
  stopped: "Stopped",
  failed: "Failed",
};
/** A shape beside the word, so that the state never hangs on a colour. */
export const stateMarks: Record<StepState, string> = {
  waiting: "○",
  working: "◐",
  yes: "?",
  done: "✓",
  stopped: "■",
  failed: "!",
};
export const runWords: Record<Run["state"], string> = {
  working: "Working",
  done: "Done",
  stopped: "Stopped",
  failed: "Failed",
};
export const holdWords: Record<NonNullable<Run["hold"]>, string> = {
  plan: "The next step waits. Agents are on the $50 plan.",
  limit: "The next step waits until your daily limit has room again.",
  busy: "The next step waits. Your agents have a full list right now.",
  helper: "Tempo’s helper paused. Open Jobs to go on.",
};
export const refusals: Record<Refusal, string> = {
  past: "Choose a time that is still ahead.",
  validation: "Give it a name and 1 to 10 steps, each in one short sentence.",
  session: "Someone else is signed in now. Reload this page.",
  approval: "Sign in with an approved account to use workflows.",
  missing: "This is no longer here. Reload to see what there is.",
  stale: "This changed somewhere else. Your words are still here.",
  plan: "Workflows are on the $50 plan. What you made stays, and you can always stop a run.",
  full: "You have 100 workflows. Put one away first.",
  agent: "One step has an agent that is no longer connected. Choose another one.",
  active: "This one is running. Stop it first, or let it finish.",
  limit: "This could cost more than your daily limit still allows. You can change the limit under Agents.",
  busy: "Your agents have a full list right now. Try again in a moment.",
  crew: "Agents are not on here yet, so nothing can start.",
  unavailable: "I couldn’t reach Tempo. Your words are safe here. Try again.",
};

/** How long a run took, in words. */
export function took(run: Pick<Run, "startedAt" | "endedAt">) {
  if (!run.endedAt) return "";
  const minutes = Math.round((Date.parse(run.endedAt) - Date.parse(run.startedAt)) / 60_000);
  if (minutes < 1) return "under a minute";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return hours < 48 ? `${hours} h ${minutes % 60} min` : `${Math.round(hours / 24)} days`;
}
