import { shift, validDay } from "../../../insforge/flow/dates";

export type StudyRating = "again" | "knew";
export type StudySchedule = {
  repetitions: number;
  ease: number;
  intervalDays: number;
  dueOn: string;
};

/**
 * Pass the account's calendar day (YYYY-MM-DD) at review time.
 * SM-2 starts at 2.50. Again = grade 2 (missed, familiar), I knew it = 5.
 * Their SM-2 ease changes are -0.32 and +0.10, stored here in hundredths
 * for exact half-up rounding. Each interval uses the ease before this rating.
 */
export function scheduleReview(
  previous: StudySchedule | null,
  rating: StudyRating,
  today: string
): StudySchedule {
  if (!validDay(today)) throw new RangeError("Invalid review day");
  const easeHundredths = Math.round((previous?.ease ?? 2.5) * 100);
  const recalled = rating === "knew";
  const repetitions = recalled ? (previous?.repetitions ?? 0) + 1 : 0;
  let intervalDays = 1;
  if (repetitions === 2) intervalDays = 6;
  if (previous && repetitions > 2) {
    intervalDays = Math.round((previous.intervalDays * easeHundredths) / 100);
  }
  const dueOn = shift(today, intervalDays);
  if (!validDay(dueOn)) throw new RangeError("Due day out of range");
  return {
    repetitions,
    ease: Math.max(130, easeHundredths + (recalled ? 10 : -32)) / 100,
    intervalDays,
    dueOn,
  };
}

type StudyCard = {
  _id: string;
  createdAt: number;
  archivedAt?: number | null;
  review?: { dueOn: string; reviewedAt: number } | null;
};

function comesFirst(a: StudyCard, b: StudyCard) {
  if (a.review && b.review) {
    if (a.review.dueOn !== b.review.dueOn) return a.review.dueOn < b.review.dueOn;
    if (a.review.reviewedAt !== b.review.reviewedAt) return a.review.reviewedAt < b.review.reviewedAt;
  } else if (a.review || b.review) {
    return !!a.review;
  } else if (a.createdAt !== b.createdAt) {
    return a.createdAt < b.createdAt;
  }
  return a._id < b._id;
}

/** Return the original card. Due cards precede new ones, independent of fetch order. */
export function nextStudyCard<T extends StudyCard>(cards: readonly T[], today: string): T | null {
  if (!validDay(today)) throw new RangeError("Invalid study day");
  let next: T | null = null;
  for (const card of cards) {
    if (card.archivedAt != null) continue;
    const review = card.review;
    if (review && (!validDay(review.dueOn) || review.dueOn > today)) continue;
    if (!next || comesFirst(card, next)) next = card;
  }
  return next;
}
