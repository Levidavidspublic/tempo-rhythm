import { describe, expect, it } from "bun:test";
import { reviewSchedule } from "./review-schedule";

const HOME = "Asia/Jerusalem";

describe("Review schedule", () => {
  it("brings the first review back at the start of the next local day", () => {
    // 23:30 in Jerusalem on 30 December is still 30 December there.
    const due = reviewSchedule.first(new Date("2026-12-30T21:30:00Z"), HOME);
    expect(due.toISOString()).toBe("2026-12-30T22:00:00.000Z");
  });

  it("waits 3, 7, 16 and then 35 days after right answers", () => {
    const now = new Date("2027-01-04T08:00:00Z");
    const days = [0, 1, 2, 3, 4].map((box) => {
      const next = reviewSchedule.after(now, "UTC", box, true);
      return [next.box, (next.dueAt.getTime() - Date.UTC(2027, 0, 4)) / 86_400_000];
    });
    expect(days).toEqual([
      [1, 3],
      [2, 7],
      [3, 16],
      [4, 35],
      [4, 35],
    ]);
  });

  it("starts over after a wrong answer", () => {
    const next = reviewSchedule.after(new Date("2027-01-04T08:00:00Z"), "UTC", 4, false);
    expect(next.box).toBe(0);
    expect(next.dueAt.toISOString()).toBe("2027-01-05T00:00:00.000Z");
  });

  it("keeps to local midnight when the clocks change", () => {
    // New York moves from UTC-5 to UTC-4 on 14 March 2027.
    const next = reviewSchedule.after(
      new Date("2027-03-12T17:00:00Z"),
      "America/New_York",
      0,
      true
    );
    expect(next.dueAt.toISOString()).toBe("2027-03-15T04:00:00.000Z");
  });

  it("knows a real time zone from a made-up one", () => {
    expect(reviewSchedule.validTimeZone(HOME)).toBe(true);
    expect(reviewSchedule.validTimeZone("Mars/Base")).toBe(false);
  });
});
