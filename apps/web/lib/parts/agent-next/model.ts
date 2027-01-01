// Which one thing from the agents comes first. Everything else is counted and folded away.
import { toolWords } from "../../rooms/needs-you";

export type Kind = "question" | "yes" | "stuck" | "result" | "news";
export type Item = {
  key: string;
  source: "link" | "crew" | "job" | "room" | "tool" | "flow";
  id: string;
  kind: Kind;
  who: string;
  /** What the person asked for. */
  about: string | null;
  /** What the agent wrote. Only shown, never followed. */
  words: string | null;
  at: number;
};
export type Saved = {
  owner: string;
  now: number;
  /** The last morning that has passed. Older news comes together, once a day. */
  cut: number;
  dayLater: boolean;
  quiet: boolean;
  /** How many the person put off until the morning. */
  later: number;
  items: Item[];
};
export type Card = { type: "one"; item: Item } | { type: "day"; lines: Item[]; rest: number };
export type Shown = { card: Card | null; more: Item[]; day: Extract<Card, { type: "day" }> | null };

/** The id of a notice from here, in the coach's list of messages. */
export const NOTICE = "a9e27000-0000-4000-8000-000000000001";
export const LINES = 3;

const order: Kind[] = ["question", "yes", "stuck"];
export const needsYou = ({ kind }: Pick<Item, "kind">) => order.includes(kind);

/**
 * First a question, then a yes, then what an agent could not do: the one that waits longest.
 * Then a result of today. What is older than this morning is three lines, once a day.
 * `small`: a small day shows only what needs the person.
 */
export function arrange({ items, cut, dayLater }: Pick<Saved, "items" | "cut" | "dayLater">, small = false): Shown {
  const needs = items.filter(needsYou).sort((a, b) =>
    order.indexOf(a.kind) - order.indexOf(b.kind) || a.at - b.at || a.key.localeCompare(b.key));
  if (small) return { card: needs[0] ? { type: "one", item: needs[0] } : null, more: needs.slice(1), day: null };
  const newest = (a: Item, b: Item) => b.at - a.at || a.key.localeCompare(b.key);
  const fresh = items.filter(({ kind, at }) => kind === "result" && at >= cut).sort(newest);
  const old = dayLater ? [] : items.filter((item) => !needsYou(item) && item.at < cut)
    .sort((a, b) => Number(a.kind === "news") - Number(b.kind === "news") || newest(a, b));
  const day = old.length ? { type: "day" as const, lines: old.slice(0, LINES), rest: Math.max(0, old.length - LINES) } : null;
  const [item, ...more] = [...needs, ...fresh];
  return item ? { card: { type: "one", item }, more, day } : { card: day, more: [], day: null };
}

/** An agent's name as a person would say it. An outside tool has only an address. */
export function name({ source, who }: Pick<Item, "source" | "who">) {
  const words = source === "tool" ? toolWords(who) : who.trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "Your agent";
}

export function says({ kind, words }: Pick<Item, "kind" | "words">) {
  switch (kind) {
    case "question": return "has a question for you";
    case "yes": return "waits for your yes";
    case "stuck": return words ? "can’t do this one" : "didn’t finish this one";
    case "result": return "is done";
    default: return "is working on it";
  }
}

export const mainWords: Record<Kind, string> = {
  question: "Answer it", yes: "Look and decide", stuck: "OK, back to me", result: "Got it", news: "Got it",
};
/** Where the whole thing lives. */
export const doors: Record<Item["source"], string> = {
  link: "Connect an agent", crew: "Work together", job: "Jobs", room: "Needs you", tool: "Needs you", flow: "Workflows",
};

/** One short line, never in the middle of a letter. */
export function line(text: string, longest = 90) {
  const letters = Array.from(text.replace(/\s+/g, " ").trim());
  return letters.length > longest ? letters.slice(0, longest - 1).join("").trimEnd() + "…" : letters.join("");
}
