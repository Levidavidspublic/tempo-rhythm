import { expect, test } from "bun:test";
import { calendar } from "../../../insforge/flow/dates";
import { nextStudyCard, scheduleReview } from "./schedule";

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

test("two new cards return in review order at local midnight even after a reordered reload", () => {
  const cal = calendar("Asia/Jerusalem");
  const now = Date.parse("2026-12-31T21:59:00Z");
  const today = cal.date(now);
  const a = { _id: "z", createdAt: 1, title: "First" };
  const b = { _id: "a", createdAt: 2, title: "Second" };
  expect(nextStudyCard([b, a], today)).toBe(a);
  const first = { ...a, review: { ...scheduleReview(null, "again", today), reviewedAt: now } };
  expect(first.review).toMatchObject({ dueOn: "2027-01-01", ease: 2.18, repetitions: 0 });
  expect(nextStudyCard([first, b], today)).toBe(b);
  const second = {
    ...b,
    review: { ...scheduleReview(null, "knew", today), reviewedAt: now + 1000 },
  };
  expect(nextStudyCard([first, second], today)).toBeNull();
  const tomorrow = cal.date(now + 60_000);
  expect(tomorrow).toBe("2027-01-01");
  expect(nextStudyCard([second, first], tomorrow)).toBe(first);
  expect(nextStudyCard([first, second], tomorrow)).toBe(first);
  const repeated = scheduleReview(second.review, "knew", tomorrow);
  expect(repeated.dueOn).toBe("2027-01-07");
});

test("earliest due wins over new cards and earlier review times without modifying the input", () => {
  const fresh = { _id: "new", createdAt: 1 };
  const due = { _id: "today", createdAt: 2, review: { dueOn: "2027-01-01", reviewedAt: 1 } };
  const older = Object.freeze({
    _id: "older",
    createdAt: 3,
    review: Object.freeze({ dueOn: "2026-12-31", reviewedAt: 2 }),
  });
  const cards = Object.freeze([fresh, due, older]);
  expect(nextStudyCard(cards, "2027-01-01")).toBe(older);
  expect(cards).toEqual([fresh, due, older]);
});

test("equal timestamps use stable IDs for both new and due cards", () => {
  const a = { _id: "a", createdAt: 1 };
  const b = { _id: "b", createdAt: 1 };
  const review = { dueOn: "2027-01-01", reviewedAt: 2 };
  for (const cards of [[b, a], [a, b]]) {
    expect(nextStudyCard(cards, review.dueOn)).toBe(a);
    const rated = cards.map((card) => ({ ...card, review }));
    expect(nextStudyCard(rated, review.dueOn)?._id).toBe("a");
  }
});

test("empty, archived, invalid and future cards cannot lead", () => {
  const day = "2027-01-01";
  const archived = { _id: "old", createdAt: 1, archivedAt: 0 };
  const fresh = { _id: "new", createdAt: 2, review: null };
  const future = { ...fresh, _id: "later", review: { dueOn: "2027-01-02", reviewedAt: 1 } };
  const invalid = { ...fresh, _id: "bad", review: { dueOn: "2026-02-29", reviewedAt: 1 } };
  const removed = { ...archived, _id: "gone", review: { dueOn: day, reviewedAt: 1 } };
  expect(nextStudyCard([], day)).toBeNull();
  expect(nextStudyCard([future], day)).toBeNull();
  expect(nextStudyCard([archived, removed, invalid, future], day)).toBeNull();
  expect(nextStudyCard([archived, removed, invalid, future, fresh], day)).toBe(fresh);
  expect(() => nextStudyCard([fresh], "bad")).toThrow(RangeError);
});
