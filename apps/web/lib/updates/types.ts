// What the updates area answers (docs/specs/tempo-wave/wave3.md, updates). SQL makes these shapes.

/** One background job (`id` is the job), or one agent in one room (`id` is the room). */
export type Who = { kind: "job" | "room"; id: string; handle: string | null; name: string };
export type UpdateKind = "start" | "working" | "needs_yes" | "done";
export type Update = {
  id: string;
  who: Who;
  kind: UpdateKind;
  /** One or two plain sentences, 280 characters at most. */
  body: string;
  at: number;
};
export type AgentState = "working" | "needs_yes" | "resting";
export type AgentNow = {
  who: Who;
  state: AgentState;
  /** The job's goal, or the room's title. */
  doing: string | null;
  startedAt: number | null;
  /** When it began to wait or to rest. Null when that moment is not saved. */
  since: number | null;
  last: Update | null;
};
export const EVERY = [15, 30, 60, 0] as const;
/** `version` goes back with a change, so an old screen cannot overwrite a newer choice. */
export type UpdateSettings = { everyMinutes: (typeof EVERY)[number]; version: number };
