import { expect, test } from "bun:test";
import {
	advance,
	current,
	instant,
	quick,
	slot,
	type Rule,
} from "../../apps/web/lib/parts/repeat/schedule";
const rule: Rule = {
	kind: "daily",
	start: "2024-01-31",
	time: "08:00",
	zone: "America/New_York",
	days: [],
	every: 3,
};
const now = Date.parse("2024-03-10T12:00Z");
test("quick line keeps unknown words", () => {
	expect(quick("bins every tuesday 8pm", rule)).toEqual({
		title: "bins",
		rule: { ...rule, kind: "weekly", days: [2], time: "20:00" },
	});
	expect(quick("bins every tuesday 25:00", rule).title).toBe(
		"bins every tuesday 25:00",
	);
	expect(quick("מים every 4 days", rule).rule.every).toBe(4);
});
test("month end clamps then recovers", () => {
	const monthly = { ...rule, kind: "monthly" as const };
	expect(slot(monthly, "2024-02-01")).toBe("2024-02-29");
	expect(slot(monthly, "2024-03-01")).toBe("2024-03-31");
});
test("one slot after a long gap, move once and resume cadence", () => {
	const series = {
		rule: { ...rule, kind: "interval" as const },
		cursor: rule.start,
	};
	expect(current(series, now).day).toBe("2024-03-10");
	expect(
		advance(
			{ ...series, move: { day: "2024-03-14", time: "09:00" } },
			now,
			false,
		).cursor,
	).toBe("2024-03-16");
	expect(
		advance({ ...series, rule: { ...rule, kind: "after" } }, now, true).cursor,
	).toBe("2024-03-13");
});
test("gap and fold use local wall time", () => {
	expect(instant("2024-03-10", "02:30", rule.zone)).toBe(
		Date.parse("2024-03-10T07:30Z"),
	);
	expect(instant("2024-11-03", "01:30", rule.zone)).toBe(
		Date.parse("2024-11-03T05:30Z"),
	);
});

import {
	eventFor,
	fromStorage,
	nextTask,
	type Task,
	validTask,
	visible,
} from "../../apps/web/lib/parts/repeat/tasks";
import { exampleCalendar } from "../../apps/web/lib/parts/repeat/schedule";

const task: Task = {
	id: "00000000-0000-4000-8000-000000000003",
	version: 1,
	title: "Water herbs",
	status: "todo",
	steps: [{ id: "one", text: "Fill can", completed: true }],
	dueAt: null,
	dueOn: null,
	completedAt: null,
	series: { rule: { ...rule, kind: "after" }, cursor: "2024-03-01" },
};
test("an external completion advances once from its own local day and resets steps", () => {
	const completedAt = Date.parse("2024-03-10T02:25Z");
	const active = visible({ ...task, status: "done", completedAt }, now);
	expect(active.series?.cursor).toBe("2024-03-12");
	expect(active.steps[0].completed).toBe(false);
	expect(visible(active, now)).toEqual(active);
	expect(task.steps[0].completed).toBe(true);
});
test("calendar consumes one replacement per series", () => {
	const adapter = exampleCalendar();
	for (const entry of [task, nextTask(task, now, true)]) {
		const occurrence = eventFor(entry, now);
		if (occurrence) adapter.next(occurrence);
	}
	expect(adapter.items.size).toBe(1);
	expect(adapter.items.get(task.id)?.startsAtMs).toBe(
		Date.parse("2024-03-13T12:00Z"),
	);
});
test("invalid inputs do not reach storage", () => {
	expect(validTask(task)).toBe(true);
	for (const patch of [
		{ days: [], kind: "weekly" },
		{ zone: "Unknown/Zone" },
		{ every: 0 },
		{ time: "24:30" },
		{ start: "2024-02-31" },
	]) {
		expect(
			validTask({
				...task,
				series: { cursor: "2024-03-02", rule: { ...rule, ...patch } as Rule },
			}),
		).toBe(false);
	}
	expect(validTask({ ...task, steps: [...task.steps, ...task.steps] })).toBe(
		false,
	);
});
test("chosen weekdays use the rule zone, including the night before in UTC", () => {
	const schedule = quick("Laundry every monday and thursday at 7:15am", {
		...rule,
		zone: "Asia/Jerusalem",
	});
	expect(schedule.rule.days).toEqual([1, 4]);
	expect(schedule.rule.time).toBe("07:15");
	const s = { rule: schedule.rule, cursor: "2024-03-04" };
	expect(current(s, Date.parse("2024-03-11T22:30Z")).day).toBe("2024-03-14");
});
test("moving an occurrence earlier consumes the original day", () => {
	const s = {
		rule,
		cursor: "2024-03-15",
		move: { day: "2024-03-10", time: "11:00" },
	};
	expect(advance(s, now, true).cursor).toBe("2024-03-16");
	expect(current(s, Date.parse("2024-03-11T14:00Z")).day).toBe("2024-03-16");
});

test("doing a future completion-based task today starts the gap today", () => {
	const future = {
		...task,
		series: {
			rule: { ...rule, kind: "after" as const, start: "2024-06-01" },
			cursor: "2024-06-01",
		},
	};
	const next = nextTask(future, now, true);
	expect(next.series?.cursor).toBe("2024-03-13");
	expect(validTask(next)).toBe(true);
});

test("off returns 404 before opening the session or loading the handler", async () => {
	const { POST } = await import("../../apps/web/app/api/flow/repeat/route");
	const original = process.env.NEXT_PUBLIC_TEMPO_PART_REPEAT;
	try {
		delete process.env.NEXT_PUBLIC_TEMPO_PART_REPEAT;
		const response = await POST(
			new Request("http://localhost/api/flow/repeat", {
				method: "POST",
			}) as Parameters<typeof POST>[0],
		);
		expect(response.status).toBe(404);
	} finally {
		if (original === undefined)
			delete process.env.NEXT_PUBLIC_TEMPO_PART_REPEAT;
		else process.env.NEXT_PUBLIC_TEMPO_PART_REPEAT = original;
	}
});

test("repeat list writes external completions and missed dates back once", async () => {
	const { repeat } = await import("../../apps/web/lib/server/ops/parts/repeat");
	const u = "00000000-0000-4000-8000-000000000001";
	for (const status of ["done", "todo"] as const) {
		let stored: Task = {
			...task,
			status,
			completedAt: status === "done" ? now : null,
			series: { rule, cursor: rule.start },
			dueAt: now,
		};
		let writes = 0;
		const list = () =>
			repeat({
				u,
				op: "list",
				input: { account: u },
				db: async (_, args) => {
					if (args.op === "save") {
						const next = args.a as Task;
						expect(next.version).toBe(stored.version);
						stored = { ...next, version: stored.version + 1 };
						writes++;
					}
					return { tasks: [stored] };
				},
			});
		await list();
		expect(stored.status).toBe("todo");
		expect(stored.dueAt).toBeGreaterThan(now);
		expect(stored.steps[0].completed).toBe(false);
		await list();
		expect(writes).toBe(1);
	}
});

test("ordinary task ticks and list reads reconcile before returning", async () => {
	const { withRepeats } = await import("../../apps/web/lib/parts/repeat/tasks");
	const calls: string[] = [];
	const client = withRepeats(
		{
			async update() {
				calls.push("tick");
				return task.id;
			},
			async list() {
				calls.push("read");
				return [];
			},
		} as unknown as import("../../apps/web/lib/insforge/flow/contract").Backend,
		async (uid) => {
			calls.push(uid);
		},
	);
	await client.update("owner", "tasks", task.id, { status: "done" });
	expect(calls).toEqual(["tick", "owner"]);
	await client.list("owner", "tasks");
	expect(calls).toEqual(["tick", "owner", "owner", "read"]);
});

test("the full Tasks checklist fits", () => {
	const steps = Array.from({ length: 100 }, (_, i) => ({
		id: String(i),
		text: "a".repeat(500),
		completed: false,
	}));
	expect(validTask({ ...task, steps })).toBe(true);
	expect(
		validTask({ ...task, steps: [...steps, { ...steps[0], id: "extra" }] }),
	).toBe(false);
});

test("an overdue completion-based task stays on Today with its progress", () => {
	const pending = visible(task, now);
	expect(pending.dueAt).toBe(instant("2024-03-10", rule.time, rule.zone));
	expect(pending.steps[0].completed).toBe(true);
	expect(nextTask(pending, now, true).series?.cursor).toBe("2024-03-13");
});

for (const cursor of ["2024-03-10", "2024-03-15"]) {
	test(`a past Tasks date keeps the unfinished occurrence on ${cursor}`, () => {
		const pending: Task = {
			...task,
			status: "in_progress",
			series: { rule, cursor },
			dueAt: instant(cursor, rule.time, rule.zone),
		};
		for (const dueOn of ["2024-03-07", null]) {
			const edited = { ...pending, dueOn, dueAt: Date.parse("2024-03-07T17:00Z") };
			const read = visible(fromStorage(edited, now), now);
			expect(read).toEqual(pending);
			expect(visible(fromStorage(read, now), now)).toEqual(pending);
		}
	});
}

test("backdating preserves a pending move even after its original slot", () => {
	const move = { day: "2024-03-15", time: "09:30", external: true as const };
	const edited: Task = {
		...task,
		status: "in_progress",
		series: { rule, cursor: "2024-03-09", move },
		dueOn: "2024-03-07",
		dueAt: Date.parse("2024-03-07T05:00Z"),
	};
	const pending = visible(fromStorage(edited, now), now);
	expect(pending.dueAt).toBe(instant(move.day, move.time, rule.zone));
	expect(pending.status).toBe("in_progress");
	expect(pending.steps).toEqual(task.steps);
	expect(visible(fromStorage(pending, now), now)).toEqual(pending);
});

test("a move made for today still expires after the local day ends", () => {
	const edited = {
		...task,
		series: { rule, cursor: "2024-03-15" },
		dueOn: "2024-03-10",
		dueAt: Date.parse("2024-03-10T05:00Z"),
	};
	const today = visible(fromStorage(edited, now), now);
	expect(today.dueOn).toBe(edited.dueOn);
	const tomorrow = Date.parse("2024-03-11T04:00Z");
	const next = visible(fromStorage(today, tomorrow), tomorrow);
	expect(next.series?.cursor).toBe("2024-03-16");
	expect(next.steps[0].completed).toBe(false);
});

test("ordinary Tasks dates and cleared dates survive reads and step edits", async () => {
	const { repeat } = await import("../../apps/web/lib/server/ops/parts/repeat");
	const u = "00000000-0000-4000-8000-000000000001";
	for (const date of [
		{ dueOn: "2099-01-07", dueAt: Date.parse("2099-01-06T22:00Z") },
		{ dueOn: null, dueAt: null },
		{ dueOn: null, dueAt: Date.parse("2099-01-07T18:35Z") },
	]) {
		let stored: Task = {
			...task,
			...date,
			series: { rule, cursor: "2099-01-02" },
		};
		const run = (op: string) =>
			repeat({
				u,
				op,
				input: { account: u, task: stored },
				db: async (_, args) => {
					if (args.op === "save")
						stored = { ...(args.a as Task), version: stored.version + 1 };
					return { tasks: [stored] };
				},
			});
		await run("list");
		expect(visible(stored, now)).toMatchObject(date);
		const version = stored.version;
		await run("list");
		expect(stored.version).toBe(version);
		stored.steps = [];
		await run("save");
		expect(stored).toMatchObject(date);
		expect(visible(nextTask(stored, now, true), now).dueAt).toBeGreaterThan(
			date.dueAt ?? now,
		);
	}
});

test("ordinary tick offers version-checked Undo for a repeat", async () => {
	const { withRepeats } = await import("../../apps/web/lib/parts/repeat/tasks");
	const { operations } = await import(
		"../../apps/web/lib/insforge/flow/operations"
	);
	const before = visible(
		{ ...task, status: "in_progress", series: { rule, cursor: "2099-01-02" } },
		now,
	);
	let stored = before;
	const row = () => ({ ...stored, _id: stored.id, updatedAt: stored.version });
	const client = withRepeats(
		{
			async update() {
				stored = nextTask(stored, now, true);
				return stored.id;
			},
			async list() {
				return [row()];
			},
		} as unknown as import("../../apps/web/lib/insforge/flow/contract").Backend,
		async () => {},
		() => async (change) => {
			if (change.op === "save") {
				if (change.task.version !== stored.version) throw Error("409");
				stored = { ...visible(change.task, now), version: stored.version + 1 };
			}
			return [stored];
		},
	);
	const undos: import("../../apps/web/lib/insforge/flow/operations").Undo[] =
		[];
	const remember = (
		undo: import("../../apps/web/lib/insforge/flow/operations").Undo,
	) => undos.push(undo);
	const ops = operations(client, "owner", remember);
	const tick = client.wrapTick("owner", ops.tick, remember, 300000);
	await tick(row() as unknown as Parameters<typeof ops.tick>[0]);
	expect(stored.steps[0].completed).toBe(false);
	expect(undos).toHaveLength(1);
	expect(stored.dueAt).toBeGreaterThan(before.dueAt!);
	await undos[0].restore();
	expect(stored).toMatchObject({ ...before, version: 3 });
	stored = { ...stored, title: "Later edit", version: 4 };
	await expect(undos[0].restore()).rejects.toMatchObject({ code: "stale" });
	expect(stored.title).toBe("Later edit");
});
