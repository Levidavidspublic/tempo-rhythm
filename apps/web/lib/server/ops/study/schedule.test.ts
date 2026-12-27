import { expect, test } from "bun:test";
import { calendar } from "../../../insforge/flow/dates";
import { scheduleReview } from "./schedule";

test("successful recalls use 1, 6, then the previous interval times the previous ease", () => {
  const first = scheduleReview(null, "knew", "2026-12-31");
  expect(first).toEqual({ repetitions: 1, ease: 2.6, intervalDays: 1, dueOn: "2027-01-01" });
  const second = scheduleReview(first, "knew", first.dueOn);
  expect(second).toEqual({ repetitions: 2, ease: 2.7, intervalDays: 6, dueOn: "2027-01-07" });
  const third = scheduleReview(second, "knew", second.dueOn);
  expect(third).toEqual({ repetitions: 3, ease: 2.8, intervalDays: 16, dueOn: "2027-01-23" });
  expect(scheduleReview(third, "knew", third.dueOn).intervalDays).toBe(45);
});

test("Again resets repetitions, keeps reduced ease and restarts from the actual review day", () => {
  const prior = Object.freeze({ repetitions: 3, ease: 2.8, intervalDays: 16, dueOn: "2027-01-23" });
  const reset = scheduleReview(prior, "again", "2027-01-31");
  expect(reset).toEqual({ repetitions: 0, ease: 2.48, intervalDays: 1, dueOn: "2027-02-01" });
  const next = scheduleReview(reset, "knew", reset.dueOn);
  expect(next).toEqual({ repetitions: 1, ease: 2.58, intervalDays: 1, dueOn: "2027-02-02" });
  let card = reset;
  for (let i = 0; i < 6; i++) card = scheduleReview(card, "again", card.dueOn);
  expect(card.ease).toBe(1.3);
  expect(scheduleReview(card, "knew", card.dueOn).ease).toBe(1.4);
});

test("local days cross leap day and the spring clock change", () => {
  const cal = calendar("America/New_York");
  const day = cal.date(Date.parse("2028-02-29T04:59:00Z"));
  const leap = scheduleReview(null, "again", day);
  expect(leap.dueOn).toBe("2028-02-29");
  expect(scheduleReview(leap, "again", leap.dueOn).dueOn).toBe("2028-03-01");
  const spring = cal.date(Date.parse("2027-03-15T03:59:00Z"));
  expect(scheduleReview(null, "knew", spring).dueOn).toBe("2027-03-15");
  expect(() => scheduleReview(null, "again", "2027-02-29")).toThrow(RangeError);
});
