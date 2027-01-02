// Needs-you items (contract P15): one shape for a room approval card and an Executor job that waits
// for a yes. Pure code, no server or browser APIs, so the screens and the server share it.

import type { Change } from "./apps";
import { type BriefSuggestion, cut, suggestionOf } from "./brief";

export type NeedsYouKind = "room" | "job";

export type NeedsYouItem = {
  kind: NeedsYouKind;
  change?: Change;
  /** A change to the room brief that waits for a yes. */
  brief?: BriefSuggestion;
  /** Which version of a brief card this is. It grows when a part was saved. A yes counts for this one only. */
  revision?: number;
  /** The approval id (room) or the connect_jobs id (job). */
  id: string;
  /** instruct, send, buy, post, delete, hop_limit, plan; jobs use "send". */
  reason: string;
  /** What is waiting: the message, or what the tool wants to do. */
  text: string;
  /** Who asked: an agent handle, "human", or the tool path for a job. */
  from: string | null;
  /** The agent that will act, when the card is about one. */
  to: string | null;
  hop: number | null;
  where: { title: string; href: string | null };
  created_at: string | null;
};

/** A row of `room_approvals` as `room(u, 'approvals')` returns it. */
export type ApprovalRow = {
  id: string;
  room_id: string;
  message_id?: string | null;
  connect_job_id?: string | null;
  reason: string;
  payload?: Record<string, unknown> | null;
  created_at?: string | null;
};

/** A connect_jobs row in "needs you", as `connect_needs_you(u)` returns it. */
export type NeedsYouJob = {
  id: string;
  task: string;
  task_title: string | null;
  path: string;
  result: string | null;
  version: number;
  created_at?: string | null;
};

const str = (v: unknown): string | null => (typeof v === "string" && v.length > 0 ? v : null);

export function itemFromApproval(ap: ApprovalRow, roomTitle?: string | null): NeedsYouItem {
  const p = ap.payload ?? {};
  const brief = ap.reason === "plan" ? suggestionOf(p.briefSuggestion) : null;
  return {
    kind: "room",
    ...(p.change ? { change: p.change as Change } : {}),
    ...(brief ? { brief, revision: typeof p.revision === "number" ? p.revision : 1 } : {}),
    id: ap.id,
    reason: ap.reason,
    text: cut(str(p.text) ?? str(p.message) ?? "", 2000),
    from: str(p.from),
    to: str(p.to),
    hop: typeof p.hop === "number" ? p.hop : null,
    where: { title: roomTitle ?? "", href: `/rooms/${ap.room_id}` },
    created_at: ap.created_at ?? null,
  };
}

export function itemFromJob(job: NeedsYouJob): NeedsYouItem {
  return {
    kind: "job",
    id: job.id,
    reason: "send",
    text: (job.result ?? "").slice(0, 2000),
    from: job.path,
    to: null,
    hop: null,
    where: { title: job.task_title ?? "", href: null },
    created_at: job.created_at ?? null,
  };
}

/** Room cards and Executor jobs in one list, oldest first. A job that already has a room card shows once (as the card). */
export function mergeNeedsYou(
  approvals: readonly ApprovalRow[],
  jobs: readonly NeedsYouJob[],
  roomTitles: Readonly<Record<string, string>> = {}
): NeedsYouItem[] {
  const linked = new Set(approvals.map((a) => a.connect_job_id).filter(Boolean));
  const items = [
    ...approvals.map((a) => itemFromApproval(a, roomTitles[a.room_id] ?? null)),
    ...jobs.filter((j) => !linked.has(j.id)).map(itemFromJob),
  ];
  return items.sort((a, b) => (a.created_at ?? "").localeCompare(b.created_at ?? ""));
}

/** "tools.github.issues.create" → "github issues create". */
export function toolWords(path: string): string {
  return path
    .replace(/^tools\./, "")
    .split(".")
    .join(" ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .toLowerCase();
}
