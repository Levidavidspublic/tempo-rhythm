import type { Command, Refusal, Run, Step, View, Workflow } from "./contract";
import { most, stepShape } from "./contract";
import { refusals } from "./rules";

/** A refusal in our own words, or the fixed help text. */
export class Refused extends Error {
  constructor(
    readonly code: Refusal | "help",
    message: string
  ) {
    super(message);
  }
}
export type Send = (command: Command) => Promise<View | { run: Run }>;

export const send: Send = async (command) => {
  let response: Response;
  let body: { error?: Refusal; help?: string };
  try {
    response = await fetch("/api/flow/workflows", {
      method: "POST",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(20_000),
      headers: { "content-type": "application/json", "x-tempo-session": "1" },
      body: JSON.stringify(command),
    });
    body = await response.json();
  } catch {
    throw new Refused("unavailable", refusals.unavailable);
  }
  if (typeof body.help === "string") throw new Refused("help", body.help);
  if (response.ok) return body as unknown as View;
  const code = body.error && body.error in refusals ? body.error : "unavailable";
  throw new Refused(code, refusals[code]);
};

export type DraftStep = { key: string; words: string; agent: string | null; cents: string; ask: boolean };
/** `tap` belongs to these exact words. Sending them again is the same save, other words are another one. */
export type Draft = { id: string; version: number; tap: string; name: string; steps: DraftStep[]; closed?: string };
/** What this tab still has to finish: the words, and the ids of taps nobody has answered yet. */
export type Kept = { draft?: Draft; taps: Record<string, string> };

const newId = () => crypto.randomUUID();
export const emptyStep = (): DraftStep => ({ key: newId(), words: "", agent: null, cents: "0", ask: false });
export const newDraft = (): Draft => ({ id: newId(), version: 0, tap: newId(), name: "", steps: [emptyStep()] });
export const draftOf = ({ id, version, name, steps }: Workflow): Draft => ({
  id,
  version,
  name,
  tap: newId(),
  steps: steps.map((step) => ({ ...step, key: newId(), cents: String(step.cents) })),
});
export const edited = (draft: Draft, patch: Partial<Pick<Draft, "name" | "steps" | "version">>): Draft => ({
  ...draft,
  ...patch,
  tap: newId(),
});

/** The steps as the server takes them, or null while something is missing or too long. */
export function finished(draft: Draft): { name: string; steps: Step[] } | null {
  const steps = draft.steps.map(({ words, agent, cents, ask }) => ({
    words,
    agent,
    cents: agent ? (/^\d{1,6}$/.test(cents.trim()) ? Number(cents) : -1) : 0,
    ask,
  }));
  const fits = steps.length > 0 && steps.length <= most.steps && steps.every((step) => stepShape.safeParse(step).success);
  return fits && draft.name.trim() && draft.name.length <= most.name ? { name: draft.name, steps } : null;
}

// Signing out clears every key with this beginning (lib/tab-state.ts). The rest of the key is the person.
const keyOf = (uid: string) => "tempo:tasks:workflows:" + uid;
const memory = new Map<string, string>();

export function keep(uid: string, kept: Kept) {
  const empty = !kept.draft && !Object.keys(kept.taps).length;
  const text = JSON.stringify(kept);
  try {
    if (empty) sessionStorage.removeItem(keyOf(uid));
    else sessionStorage.setItem(keyOf(uid), text);
    memory.delete(uid);
    return true;
  } catch {
    memory.set(uid, text);
    return empty;
  }
}
export function kept(uid: string): Kept {
  try {
    const saved = JSON.parse(memory.get(uid) ?? sessionStorage.getItem(keyOf(uid)) ?? "null");
    const { draft, taps } = saved ?? {};
    const whole = draft && typeof draft.id === "string" && typeof draft.name === "string" && Array.isArray(draft.steps) &&
      draft.steps.every((step: DraftStep) => typeof step?.words === "string" && typeof step.cents === "string");
    return { draft: whole ? draft : undefined, taps: taps && typeof taps === "object" ? taps : {} };
  } catch {
    return { taps: {} };
  }
}
