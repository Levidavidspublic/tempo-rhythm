import { fail, validId } from "../../../insforge/flow/contract";
import { calendar } from "../../../insforge/flow/dates";
import { type AreaCall, flowSql } from "../flow/proposals";
import { type StudyRating, type StudySchedule, scheduleReview } from "./schedule";

export type StudyReview = StudySchedule & { rating: StudyRating; reviewedAt: number };
export type StudyItem = {
  id: string;
  version: number;
  seen: string | null;
  review: StudyReview | null;
};
export type StudyAction = Pick<StudyItem, "id" | "version" | "seen"> & { request: string };

const isId = (value: unknown): value is string => typeof value === "string" && validId(value);

/** Keep the same request UUID on retry. Refresh list after a write or replay. */
export async function study({ db, u, op, input, request }: AreaCall, now = Date.now) {
  const browserZone = request?.headers.get("x-tempo-zone");
  const call = (operation: string, args: Record<string, unknown>) =>
    flowSql(db, "flow_study", u, operation, browserZone ? { ...args, browserZone } : args);

  if (op === "list") {
    const { items, zone } = await call("list", {}) as { items: StudyItem[]; zone: string };
    return { items, day: calendar(zone).date(now()) };
  }

  const { id, version, seen, rating, request: receipt } = input;
  if (!isId(id) || !isId(receipt) || (seen !== null && !isId(seen)) ||
      typeof version !== "number" || !Number.isSafeInteger(version)) fail("validation");
  const action: StudyAction = { id, version, seen, request: receipt };
  if (op === "undo" && seen) return call("undo", action);
  if (op !== "rate" || (rating !== "again" && rating !== "knew")) fail("validation");

  // The write checks both versions again under the card lock.
  const args = { ...action, rating };
  const state = await call("prepare", args) as {
    replayed?: boolean;
    review: StudyReview | null;
    zone: string;
  };
  if (state.replayed) return { replayed: true };
  const reviewedAt = now();
  const day = calendar(state.zone).date(reviewedAt);
  const review = { ...scheduleReview(state.review, rating, day), rating, reviewedAt };
  return call("rate", { ...args, zone: state.zone, review });
}
