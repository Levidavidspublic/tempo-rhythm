import { expect, test } from "bun:test";
import { calendar } from "@/lib/insforge/flow/dates";
import { practice } from "@/lib/insforge/flow/practice";
import { joinReviews, practiceReviews } from "./reviews";

const card = { _id: "a", createdAt: 1, updatedAt: 2, kind: "card" as const, title: "A", body: "B", enabled: true };
const action = { id: "a", version: 2, request: "one", seen: null, rating: "knew" as const };

test("practice keeps receipts with its client and uses the account calendar", async () => {
  const { client } = practice();
  const cal = calendar("Asia/Jerusalem");
  let time = Date.parse("2026-12-31T21:59Z");
  const open = () => practiceReviews(client, cal, () => time);
  await open().write(action);
  await open().write(action);
  const list = await open().list([card]);
  expect(list.day).toBe("2026-12-31");
  expect(list.items[0]?.review).toEqual({
    reviewedAt: time, rating: "knew", repetitions: 1, intervalDays: 1, ease: 2.6, dueOn: "2027-01-01",
  });
  time += 60_000;
  await open().write({ ...action, request: "two", seen: "one" });
  expect((await open().list([card])).items[0]?.review?.dueOn).toBe("2027-01-07");
  await open().write({ ...action, request: "three", seen: "two", rating: "undo" });
  expect((await open().list([card])).items[0]?.review).toEqual(list.items[0]?.review ?? null);
  await open().write({ ...action, request: "four", seen: "three", rating: "undo" });
  await open().write(action);
  expect((await open().list([card])).items[0]?.review).toBeNull();
  expect((await practiceReviews(practice().client, cal).list([card])).items[0]?.seen).toBeNull();
});

test("join by card id and version, never treat a missing schedule as a new card", () => {
  const item = { id: "a", version: 2, review: null, seen: "one" };
  expect(joinReviews([card], [item])).toEqual([{ ...card, review: null, seen: "one" }]);
  expect(joinReviews([card], [])).toBeNull();
  expect(joinReviews([card], [{ ...item, version: 1 }])).toBeNull();
  expect(joinReviews([card], [{ ...item, id: "other" }])).toBeNull();
});
