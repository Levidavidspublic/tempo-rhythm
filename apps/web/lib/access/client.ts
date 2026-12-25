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
  /** False until a sign-in code proved the email. A yes opens Tempo only from then on. */
  verified: boolean;
  at: number;
};
export type Agent = {
  id: string;
  email: string;
  on: boolean;
  signedIn: boolean;
  limitUsd: number;
  spentTodayUsd: number;
  /** The part of today that no visit asked for, like a job that went on by itself. */
  backgroundUsd: number;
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

/**
 * Was an account deleted? `deleted`: it was read back, and it is gone. `here`: it is there at this moment, and more
 * nobody can know. `expired`: this browser may not ask any more. `unsure`: the look itself gave no answer.
 * `switched`: another account is signed in now, and the server stopped this try before it sent anything on.
 */
export type Gone = "deleted" | "here" | "expired" | "unsure" | "switched";
/** Carries the ticket of someone who asks that about their own account. */
export const GONE_HEADER = "x-tempo-gone";

/** `flowAreas` in contract.ts is frozen and does not name this area yet. */
export const callAccess = <T = Record<string, unknown>>(
  op: string,
  input: Record<string, unknown> = {},
  send?: typeof fetch
) => callFlow<T>("access" as FlowArea, op, input, send);

// The sign-in page loads this file. A tab that is sent there after its account is gone clears up like the others.
if (typeof window !== "undefined" && window.location?.pathname === "/sign-in")
  void import("./gone").then(({ clearIfGone }) => clearIfGone()).catch(() => {});
