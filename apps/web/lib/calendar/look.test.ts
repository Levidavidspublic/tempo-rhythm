import { expect, test } from "bun:test";
import { calendar, shift } from "../insforge/flow/dates";
import { clash } from "./advice";
import { kindOf } from "./kinds";
import { bounds, type Item } from "./schedule";
import { beside } from "./side";

const cal = calendar("Asia/Jerusalem");
const day = "2027-01-03";
const event = (id: string, from: string, to: string, on = day, end = on): Item => ({ id, title: id, version: 1, startsAtMs: cal.at(on, from), endsAtMs: cal.at(end, to) });
const { start, end } = bounds(cal, day);
const shape = { scale: 1, least: 24, most: 3 };
const places = (items: Item[], most = 3) => beside(items, start, end, { ...shape, most }).pieces.map((p) => [p.item.id, p.lane, p.lanes, p.top, p.height]);

test("what overlaps shares the width, what follows takes all of it", () => {
  expect(places([event("a", "09:00", "10:00"), event("b", "09:30", "10:30"), event("c", "10:30", "11:00")])).toEqual([
    ["a", 0, 2, 540, 60], ["b", 1, 2, 570, 60], ["c", 0, 1, 630, 30],
  ]);
});
test("a short event keeps a height that can be read, and the next one never lies on it", () => {
  expect(places([event("a", "09:00", "09:05"), event("b", "09:10", "10:00")])).toEqual([["a", 0, 2, 540, 24], ["b", 1, 2, 550, 50]]);
  // Two minutes before midnight there is no room below, so it stands higher.
  expect(places([event("z", "23:55", "00:00", day, shift(day, 1))])).toEqual([["z", 0, 1, 1416, 24]]);
});
test("what does not fit is counted", () => {
  const all = ["a", "b", "c", "d"].map((id) => event(id, "09:00", "10:00"));
  const { pieces, rest } = beside(all, start, end, shape);
  expect(pieces.map((p) => p.item.id)).toEqual(["a", "b"]);
  expect(rest[0].items.map((i) => i.id)).toEqual(["c", "d"]);
  expect(beside(all, start, end, { ...shape, most: 4 }).rest).toEqual([]);
});
test("over midnight it stands on both days and says so", () => {
  const night = event("n", "23:00", "01:00", day, shift(day, 1));
  expect(beside([night], start, end, shape).pieces[0]).toMatchObject({ top: 1380, height: 60, before: false, after: true });
  const next = bounds(cal, shift(day, 1));
  expect(beside([night], next.start, next.end, shape).pieces[0]).toMatchObject({ top: 0, height: 60, before: true, after: false });
});
test("the day the clock changes has its real length", () => {
  const spring = bounds(cal, "2027-03-26");
  expect(spring.minutes).toBe(1380);
  const item = event("s", "01:30", "03:30", "2027-03-26");
  expect(beside([item], spring.start, spring.end, shape).pieces[0]).toMatchObject({ top: 90, height: 60 });
});
test("the figure suggests a free place for the later one, and asks once", () => {
  const lunch = event("lunch", "12:00", "13:00"), dentist = event("dentist", "12:30", "13:30"), call = event("call", "13:00", "14:00");
  const now = cal.at(day, "10:00");
  const found = clash(cal, [day], [lunch, dentist, call], now)!;
  expect([found.move.id, found.other.id, cal.time(found.to!)]).toEqual(["dentist", "lunch", "14:00"]);
  expect(clash(cal, [day], [lunch, dentist], now, new Set([clash(cal, [day], [lunch, dentist], now)!.key]))).toBeUndefined();
  // What only touches is fine, what has begun is left alone.
  expect(clash(cal, [day], [lunch, call], now)).toBeUndefined();
  expect(clash(cal, [day], [lunch, dentist], cal.at(day, "12:45"))).toBeUndefined();
});
test("a calendar that can only be read never moves", () => {
  const outside = { ...event("feed:1", "12:30", "13:30") };
  const found = clash(cal, [day], [event("lunch", "12:00", "13:00"), outside], start)!;
  expect(found.move.id).toBe("lunch");
  expect(clash(cal, [day], [{ ...event("feed:2", "12:00", "13:00") }, outside], start)).toBeUndefined();
});
test("something for the whole day does not stand in the way of a free place", () => {
  const all: Item = { id: "g", title: "g", version: 1, startDate: day, endDate: shift(day, 1) };
  expect(cal.time(clash(cal, [day], [all, event("a", "12:00", "13:00"), event("b", "12:30", "13:30")], start)!.to!)).toBe("13:00");
});
test("a late evening has no free place", () => {
  expect(clash(cal, [day], [event("a", "20:00", "21:30"), event("b", "21:00", "22:00")], start)!.to).toBeUndefined();
});
test("colour comes from simple words or from the person, else there is none", () => {
  expect([kindOf("Dentist"), kindOf("English lesson"), kindOf("Team talk"), kindOf("Lunch with Mum"), kindOf("שיעור מתמטיקה"), kindOf("להתקשר לבנק")]).toEqual(["health", "learn", "work", "home", "learn", "home"]);
  expect(kindOf("שיעור @ בית הספר")).toBe("learn");
  expect(kindOf("Zzz")).toBeUndefined();
  expect(kindOf("Dentist", "work")).toBe("work");
  expect(kindOf("Dentist", "none")).toBeUndefined();
});
