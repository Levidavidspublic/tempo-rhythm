// What POST /api/flow/reach answers with (docs/contracts/tempo-wave.md section 6).
export type ReachKind = "morning" | "start" | "evening" | "job";
export type ReachItem = {
  id: string;
  kind: ReachKind;
  body: string;
  dueAt: number;
  sentAt: number;
  state: "sent" | "opened" | "snoozed" | "skipped";
  /** A start message: its task, or its block when it has no task. A job message: the job. */
  targetId: string | null;
};
export type ReachSettings = {
  /** Null until the browser has said where the person is. The coach stays silent until then. */
  timezone: string | null;
  morningAt: string;
  eveningAt: string;
  quietFrom: string;
  quietTo: string;
  maxPerDay: number;
  browserOn: boolean;
  pausedUntil: number | null;
  /** Two messages in a row were skipped, so every other one is held back. */
  slowed: boolean;
  /** The public key a browser needs. Null when this site has no keys for browser messages. */
  pushKey: string | null;
};
export type PushKeys = { p256dh: string; auth: string };
export type PushTarget = { id: string; endpoint: string; keys: PushKeys };

/** Where "open" leads. The same place from the app and from a browser message. */
export const reachPaths: Record<ReachKind, string> = {
  morning: "/plan",
  start: "/tracking",
  evening: "/daily-note",
  job: "/jobs",
};
