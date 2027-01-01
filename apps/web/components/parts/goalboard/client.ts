"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import type {
  Board,
  BoardLine,
  Day,
  GoalAnswers,
  GoalError,
  GoalErrorCode,
  GoalOp,
  GoalRequest,
  Item,
  Progress,
} from "@/lib/parts/goalboard/types";

export const partOn = () => process.env.NEXT_PUBLIC_TEMPO_PART_GOALBOARD === "1";

export type FailCode = GoalErrorCode | "offline" | "too-large";
export class GoalFailure extends Error {
  constructor(
    readonly code: FailCode,
    readonly board?: Board,
    readonly item?: Item
  ) {
    super(code);
  }
}

/** What one kind of request needs besides its name and the account. */
export type Ask<Op extends GoalOp, R = GoalRequest> = R extends { op: infer O }
  ? Op extends O
    ? Omit<R, "op" | "account">
    : never
  : never;

export async function ask<Op extends GoalOp>(
  account: string,
  op: Op,
  input: Ask<Op>
): Promise<GoalAnswers[Op]> {
  let response: Response;
  try {
    response = await fetch("/api/flow/goals", {
      method: "POST",
      headers: { "content-type": "application/json", "x-tempo-session": "1" },
      cache: "no-store",
      redirect: "error",
      body: JSON.stringify({ ...input, op, account }),
    });
  } catch {
    // The request may have arrived. Every new id is kept, so the same press again is safe.
    throw new GoalFailure("offline");
  }
  // One request holds 512 KB. Hebrew takes two bytes a letter, so a long list can be over it.
  if (response.status === 413) throw new GoalFailure("too-large");
  const answer: unknown = await response.json().catch(() => null);
  if (response.ok && answer) return answer as GoalAnswers[Op];
  const error = answer as GoalError | null;
  throw new GoalFailure(
    error?.error ?? (response.status === 404 ? "missing" : "unavailable"),
    error?.board,
    error?.item
  );
}

export const failed = (error: unknown) =>
  error instanceof GoalFailure ? error : new GoalFailure("unavailable");

export function failWords(code: FailCode) {
  switch (code) {
    case "offline":
      return "Goals need a connection. What you typed is still here.";
    case "too-large":
      return "This is too long to send at once. Your text is still here. Take a shorter part of it, and add the rest after.";
    case "session":
    case "approval":
    case "forbidden":
      return "You don’t have access. Check which account is signed in.";
    case "missing":
      return "This is not here any more.";
    case "validation":
      return "Something here is too long or doesn’t fit. Nothing was saved.";
    case "conflict":
      return "This doesn’t fit in the goal. Nothing was saved.";
    default:
      return "This didn’t work. Nothing is lost. Please try again.";
  }
}

const count = new Intl.NumberFormat("en-GB");
export const many = (n: number, one: string, more = `${one}s`) =>
  `${count.format(n)} ${n === 1 ? one : more}`;

/** Only what is known. Unknown is said in words, never as 0. */
export function progressWords({ done, total }: Progress) {
  if (done !== null && total !== null)
    return `${count.format(done)} of ${count.format(total)} finished`;
  if (done !== null) return `${count.format(done)} finished, total not known yet`;
  if (total !== null) return `${many(total, "thing")}. Where you are: not known yet`;
  return "Not known yet";
}

export const dayWords = (day: Day) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "UTC" }).format(
    new Date(day)
  );

// ---- Which goals have a dashboard: goal id to dashboard id, only in memory. ----

type Links = ReadonlyMap<string, string>;
let known: { account: string; links: Links } | undefined;
const listeners = new Set<() => void>();
const none: Links = new Map();

function keep(account: string, links: Links) {
  known = { account, links };
  for (const listener of listeners) listener();
}
export const rememberBoards = (account: string, boards: BoardLine[]) =>
  keep(account, new Map(boards.flatMap(({ goal, id }) => (goal ? [[goal, id] as const] : []))));
export function rememberBoard(account: string, { id, goal }: Board) {
  const links = known?.account === account ? known.links : undefined;
  if (links && goal && !links.has(goal)) keep(account, new Map([...links, [goal, id]]));
}
export function useLinks(account: string): Links {
  const now = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => known,
    () => undefined
  );
  return now && now.account === account ? now.links : none;
}

/**
 * For screens that show typed percents. The answer: may the percent that was typed in by hand be shown for
 * this goal? Not when the goal has a dashboard, because the dashboard counts for itself. While the list of
 * this account is unknown, typed percents stay as they were. Asks once which goals have one. Off: no request.
 */
export function useTypedPercent(account: string, mock: boolean) {
  const links = useLinks(account);
  useEffect(() => {
    if (!partOn() || known?.account === account) return;
    if (mock) return rememberBoards(account, []);
    let live = true;
    ask(account, "list", {}).then(
      ({ boards }) => live && rememberBoards(account, boards),
      () => {}
    );
    return () => {
      live = false;
    };
  }, [account, mock]);
  return useCallback((goal: string) => !partOn() || !links.has(goal), [links]);
}

// ---- The one goal on Today: its id, on this device. Never a title. ----

const todayKey = (account: string) => `tempo:goalboard:today:${account}`;
export function todayGoal(account: string) {
  try {
    return localStorage.getItem(todayKey(account));
  } catch {
    return null;
  }
}
export function chooseToday(account: string, id: string | null) {
  try {
    if (id) localStorage.setItem(todayKey(account), id);
    else localStorage.removeItem(todayKey(account));
    return true;
  } catch {
    return false;
  }
}
