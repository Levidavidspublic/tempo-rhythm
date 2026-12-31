// When to review something again: after 1, 3, 7, 16, then 35 days. A wrong answer starts over.
// Due times fall at the start of the local day, also when the clocks change.
const gaps = [1, 3, 7, 16, 35] as const;
const dayMs = 86_400_000;

function localClock(instant: Date, format: Intl.DateTimeFormat): number {
  const values = Object.fromEntries(
    format.formatToParts(instant).map(({ type, value }) => [type, value])
  );
  return Date.UTC(
    Number(values.year),
    Number(values.month) - 1,
    Number(values.day),
    Number(values.hour),
    Number(values.minute),
    Number(values.second)
  );
}

function dueOn(now: Date, timeZone: string, days: number) {
  const format = new Intl.DateTimeFormat("en-US", {
    timeZone,
    calendar: "iso8601",
    numberingSystem: "latn",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
    hourCycle: "h23",
  });
  const day = (Math.floor(localClock(now, format) / dayMs) + days) * dayMs;
  // Find the start of the local date, not 24 hours after the last answer.
  // This also handles a midnight that is skipped when clocks move forward.
  let lo = day - 2 * dayMs;
  let hi = day + 2 * dayMs;
  // Some older rules briefly reached midnight, then moved back to the
  // previous day. Try midnight with the offsets on both sides so a binary
  // search cannot miss the first occurrence.
  for (const sample of [day - dayMs, day + dayMs]) {
    const offset = localClock(new Date(sample), format) - sample;
    const midnight = day - offset;
    if (localClock(new Date(midnight), format) >= day) hi = Math.min(hi, midnight);
  }
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (localClock(new Date(mid), format) < day) lo = mid;
    else hi = mid;
  }
  return new Date(hi);
}

export const reviewSchedule = {
  sessionSize: 8,
  validTimeZone(timeZone: string) {
    try {
      new Intl.DateTimeFormat("en", { timeZone });
      return true;
    } catch {
      return false;
    }
  },
  first(finished: Date, timeZone: string) {
    return dueOn(finished, timeZone, gaps[0]);
  },
  after(now: Date, timeZone: string, box: number, correct: boolean) {
    const next = correct ? Math.min(gaps.length - 1, Math.max(0, box) + 1) : 0;
    return { box: next, dueAt: dueOn(now, timeZone, gaps[next] ?? gaps[0]) };
  },
};
