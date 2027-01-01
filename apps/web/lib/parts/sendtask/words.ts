export const flag = "NEXT_PUBLIC_TEMPO_PART_SENDTASK";

export const kinds = ["task", "page", "goal"] as const;
export type Kind = (typeof kinds)[number];

export const states = {
  waiting: "waiting",
  working: "working",
  yes: "needs your yes",
  done: "done",
  failed: "failed",
} as const;
export type State = (typeof states)[keyof typeof states];

export const button = "Give this to an agent";
export const costLine = "Highest cost: 0 cents. This send does not spend more than that.";
export const seeLead = "The agent will see only this item:";

export function on(env: Record<string, string | undefined> = process.env) {
  return env.NEXT_PUBLIC_TEMPO_PART_SENDTASK === "1";
}

export function crewOn(env: Record<string, string | undefined> = process.env) {
  return env.NEXT_PUBLIC_TEMPO_CREW === "1";
}

export function kindOf(value: unknown): Kind | null {
  return kinds.find((kind) => kind === value) ?? null;
}

export function stateOf(crew: string | undefined, proposal: string | undefined): State | null {
  if (proposal === "accepted") return states.done;
  if (proposal === "pending" || crew === "return" || crew === "review") return states.yes;
  if (crew === "working") return states.working;
  if (crew === "waiting") return states.waiting;
  if (crew === "failed" || crew === "canceled") return states.failed;
  if (crew === "completed") return states.done;
  return crew ? states.waiting : null;
}

export function listed(kind: Kind, title: string, words: string) {
  const name = kind === "task" ? "Task" : kind === "page" ? "Page" : "Goal";
  const body = words.trim() ? words : "This item has no other words.";
  return `${name}: ${title}\n${body}`;
}

export function oneSentence(text: string) {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > 0 && line.length <= 280 && !/[\r\n]/.test(text);
}

export function stepsOf(result: string) {
  const text = result.trim() || "The agent sent no words.";
  const steps = [];
  for (let i = 0; i < text.length && steps.length < 100; i += 500) {
    steps.push({ id: crypto.randomUUID(), text: text.slice(i, i + 500), completed: false });
  }
  return steps;
}

export function draftKey(kind: Kind, id: string) {
  return `tempo-sendtask:${kind}:${id}`;
}

export type Draft = { sentence: string; agent: string; tap: string };

export function readDraft(kind: Kind, id: string, store: Pick<Storage, "getItem"> | null) {
  if (!store) return null;
  try {
    const raw = store.getItem(draftKey(kind, id));
    if (!raw) return null;
    const draft = JSON.parse(raw) as Draft;
    if (typeof draft.sentence !== "string" || typeof draft.agent !== "string" || typeof draft.tap !== "string") return null;
    return draft;
  } catch {
    return null;
  }
}

export function writeDraft(kind: Kind, id: string, draft: Draft, store: Pick<Storage, "setItem"> | null) {
  if (!store) return;
  try {
    store.setItem(draftKey(kind, id), JSON.stringify(draft));
  } catch {
    /* The words stay in the field even when the device cannot keep them. */
  }
}
