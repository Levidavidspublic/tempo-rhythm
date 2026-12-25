import type { LeftOut } from "./plan";
import { callFlow } from "../insforge/flow/operations";

/** One call of the self area. Its handler answers on the chat's address (lib/server/ops/chat.ts, chatRoute). */
export function callSelf<T = Record<string, unknown>>(op: string, input: Record<string, unknown> = {}, send: typeof fetch = fetch) {
  const there = (_url: Parameters<typeof fetch>[0], init?: RequestInit) => send("/api/chat?area=self", init);
  // The first name only fills the address that is replaced here.
  return callFlow<T>("coach", op, input, Object.assign(there, { preconnect: fetch.preconnect }));
}
/** `fetch` that stops with this signal. */
export const until = (signal: AbortSignal): typeof fetch =>
  Object.assign((url: Parameters<typeof fetch>[0], init?: RequestInit) => fetch(url, { ...init, signal }), { preconnect: fetch.preconnect });
/** key is the database's name for the word: a new meaning with the same key takes its place. */
export type OwnWord = { id: string; key: string; word: string | null; meaning: string };
export type Import = { id: string; createdAt: number; memories: number; words: number; skills: number };
export type Mine = { words: OwnWord[]; used: number; limit: number; imports: Import[];
  /** What the coach does not get. Null when that could not be checked: then it gets no words at all. */
  left: LeftOut[] | null;
};
export type Used = { memories: { id: string; text: string }[]; skills: { id: string; text: string }[] };
export type HeldNote = { id: string; old: string | null; now: string | null };
