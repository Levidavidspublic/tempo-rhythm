import { createElement } from "../../apps/web/node_modules/react";
import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";
import { calendar, shift } from "../../apps/web/lib/insforge/flow/dates";
import {
	bounds,
	datesFor,
	gaps,
	itemsOn,
	moveInput,
	placement,
	planTime,
	unplanned,
	type Item,
} from "../../apps/web/lib/calendar/schedule";
import { MonthCell } from "../../apps/web/components/calendar/Month";

const cal = calendar("America/New_York");
const day = "2026-03-08";
const start = cal.at(day, "09:00");
const block: Item = {
	id: "b",
	version: 7,
	title: "Read",
	localDate: day,
	taskId: "t",
	startsAtMs: start,
	endsAtMs: start + 3600000,
	bufferMinutes: 15,
};
test("move and resize preserve the observed version, never send an owner", () => {
	expect(moveInput(block, start + 900000, 75)).toEqual({
		id: "b",
		kind: "block",
		version: 7,
		startsAtMs: start + 900000,
		endsAtMs: start + 5400000,
	});
	expect(() => moveInput(block, start, 721)).toThrow();
	expect(() => moveInput(block, start, 0)).toThrow();
	expect(moveInput({ ...block, localDate: undefined }, start, 30).kind).toBe(
		"event",
	);
});
test("spring and fall use real elapsed minutes, including both repeated hours", () => {
	expect(bounds(cal, day).minutes).toBe(1380);
	expect(bounds(cal, "2026-11-01").minutes).toBe(1500);
	expect(() => cal.at(day, "02:30")).toThrow();
	const first = cal.at("2026-11-01", "01:30");
	expect(cal.time(first + 3600000)).toBe("01:30");
	expect(moveInput(block, first + 3600000, 30).startsAtMs).toBe(
		first + 3600000,
	);
	expect(calendar("Asia/Tokyo").time(start)).toBe("22:00");
});
test("every view includes the same block, clips midnight and excludes the ending boundary", () => {
	const night = {
		...block,
		startsAtMs: cal.at(day, "23:30"),
		endsAtMs: cal.at(shift(day, 1), "01:00"),
	};
	for (const view of ["Day", "3 days", "Week", "Month", "List"] as const) {
		const dates = datesFor(day, view, 1);
		expect(dates).toContain(day);
		expect(dates).toHaveLength({ Day: 1, "3 days": 3, Week: 7, Month: 42, List: 7 }[view]);
		expect(dates.filter(date => itemsOn(cal, date, [night]).length)).toEqual(
			[day, shift(day, 1)].filter(date => dates.includes(date)),
		);
		expect(itemsOn(cal, day, [block, night])).toEqual([block, night]);
		expect(itemsOn(cal, shift(day, 1), [block, night])).toEqual([night]);
		expect(
			itemsOn(cal, day, [
				{ ...night, startsAtMs: 0, endsAtMs: bounds(cal, day).start },
			]),
		).toEqual([]);
	}
});
test("merge overlapping busy time and buffers before preview, refuse a full day", () => {
	const free = gaps(cal, day, [
		block,
		{ ...block, bufferMinutes: 0, endsAtMs: start + 600000 },
	]);
	expect(placement(cal, day, free, 30, start)).toBe(start + 75 * 60000);
	expect(placement(cal, day, free, 30, start + 70 * 60000)).toBe(
		start + 75 * 60000,
	);
	const all = {
		id: "e",
		version: 1,
		title: "Away",
		startDate: day,
		endDate: shift(day, 1),
	};
	expect(placement(cal, day, gaps(cal, day, [all]), 30, start)).toBeUndefined();
	expect(itemsOn(cal, shift(day, 1), [all])).toEqual([]);
});
test("only open tasks with no scheduled time are offered", () => {
	const tasks = ["todo", "in_progress", "done", "cancelled", "todo"].map(
		(status, i) => ({ _id: i === 4 ? "t" : String(i), status }),
	);
	expect(unplanned(tasks, [block])).toEqual(tasks.slice(0, 2));
});
test("month day control announces the date and count, no entry from another day", () => {
	const html = renderToStaticMarkup(
		createElement(MonthCell, {
			date: day,
			selected: true,
			today: true,
			items: [block],
			choose: () => {},
		}),
	);
	expect(html).toContain("Sunday, 8 March 2026 · 1");
	expect(html).toContain("Read");
	expect(html).toContain('data-slot="button"');
});

test("the repeated half hour is never suggested as an ambiguous wall minute", () => {
	const lordHowe = calendar("Australia/Lord_Howe");
	const date = "2026-04-05";
	const dayStart = bounds(lordHowe, date).start;
	const early = dayStart + 90 * 60000;
	expect(lordHowe.time(early)).toBe("01:30");
	expect(lordHowe.time(early + 30 * 60000)).toBe("01:30");
	expect(placement(lordHowe, date, gaps(lordHowe, date, []), 15, early)).toBe(
		early + 30 * 60000,
	);
});

test("the day sent to the server selects the clock used to encode the minute", () => {
	const date = "2027-04-26";
	const plans = [{ localDate: date, timezone: "Asia/Tokyo" }];
	const at = cal.at(date, "14:00");
	expect(planTime(cal, at, plans).conflict).toBe("Asia/Tokyo");
	expect(planTime(cal, cal.at(date, "08:00"), plans).startMinute).toBe(21 * 60);
	plans.push({ localDate: shift(date, 1), timezone: "Asia/Tokyo" });
	const next = planTime(cal, at, plans);
	expect(next.date).toBe(shift(date, 1));
	expect(next.startMinute).toBe(180);
});
