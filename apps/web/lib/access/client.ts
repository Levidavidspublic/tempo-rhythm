// What POST /api/flow/access answers with (docs/contracts/tempo-wave.md section 6).
import type { FlowArea } from "../insforge/flow/contract";
import { callFlow } from "../insforge/flow/operations";

export type Person = {
  /** Null for an email that has no account yet. */
  id: string | null;
  email: string;
  /** `list`: the landing page's list. `added`: an admin added it here. */
  from: "account" | "list" | "added";
  state: "waiting" | "approved" | "declined";
  at: number;
};
export type Agent = {
  id: string;
  email: string;
  on: boolean;
  signedIn: boolean;
  limitUsd: number;
  spentTodayUsd: number;
  seenAt: number | null;
};
export type Visit = {
  id: string;
  agentId: string;
  email: string;
  kind: "sign-in" | "again";
  device: string;
  startedAt: number;
  seenAt: number;
  /** Spent that day when the visit began, and spent during it. */
  spentTodayUsd: number;
  costUsd: number;
};

/** `flowAreas` in contract.ts is frozen and does not name this area yet. */
export const callAccess = <T = Record<string, unknown>>(op: string, input: Record<string, unknown> = {}) =>
  callFlow<T>("access" as FlowArea, op, input);
