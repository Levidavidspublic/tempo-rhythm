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
