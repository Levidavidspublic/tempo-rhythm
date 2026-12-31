import { afterEach, beforeEach, expect, test } from "bun:test";
import { createElement } from "../../apps/web/node_modules/react";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";
import { Context, type View } from "../../apps/web/components/flow/ui";
import Door from "../../apps/web/components/parts/repeat/Door";
import { boardColumn } from "../../apps/web/lib/projects/board";
import {
	projectDone,
	saveProjectMove,
} from "../../apps/web/components/projects/Projects";
import type { Resource, Row } from "../../apps/web/lib/insforge/flow/contract";
import type { Undo } from "../../apps/web/lib/insforge/flow/operations";
import {
	practice,
	undoWindow,
} from "../../apps/web/lib/insforge/flow/practice";
import {
	repeatPayload,
	type Store,
	type Task,
	withRepeats,
} from "../../apps/web/lib/parts/repeat/tasks";
import { repeat } from "../../apps/web/lib/server/ops/parts/repeat";

const flag = "NEXT_PUBLIC_TEMPO_PART_REPEAT";
const original = process.env[flag];
beforeEach(() => {
	process.env[flag] = "1";
});
afterEach(() => {
	if (original === undefined) delete process.env[flag];
	else process.env[flag] = original;
});

const uid = "00000000-0000-4000-8000-000000000001";
const start = "2099-03-02";
const monday: Task = {
	id: "00000000-0000-4000-8000-000000000002",
	version: 1,
	title: "Water the plants",
	status: "in_progress",
	completedAt: null,
	dueOn: null,
	dueAt: Date.parse("2099-03-02T14:00Z"),
	steps: [{ id: "one", text: "Fill the can", completed: true }],
	series: {
		rule: {
			kind: "weekly",
			days: [1],
			every: 1,
			start,
			time: "09:00",
			zone: "America/New_York",
		},
		cursor: start,
	},
};

// Use the real list/save handler. Only the version-checked SQL row and transport are simulated.
function fixture(initial = monday) {
	let stored = initial;
	let lose = false;
	let unchanged = false;
	const row = (): Row<"tasks"> => ({
		...stored,
		_id: stored.id,
		createdAt: 1,
		updatedAt: stored.version,
		priority: "medium",
	});
	const send: Store = async (change) => {
		if (unchanged && change.op === "save") return [stored];
		const result = await repeat({
			u: uid,
			op: change.op,
			input: { account: uid, ...repeatPayload(change) },
			db: async (_, args) => {
				if (args.op === "save") {
					const next = args.a as Task;
					if (next.version !== stored.version) return { error: "stale" };
					const series = next.series as
						| (NonNullable<Task["series"]> & { waitingFor?: string | null })
						| null;
					const { waitingFor = stored.waitingFor, ...schedule } = series ?? {};
					stored = { ...next, version: stored.version + 1 };
					if (series) stored.series = schedule as Task["series"];
					if (waitingFor !== undefined) stored.waitingFor = waitingFor;
				}
				return { tasks: [stored] };
			},
		});
		if (lose && change.op === "save") {
			lose = false;
			throw new TypeError("lost reply");
		}
		return (result as { tasks: Task[] }).tasks;
	};
	function device() {
		const undos: Undo[] = [];
		const ordinary: string[] = [];
		const client = withRepeats(
			{
				...practice().client,
				async list<K extends Resource>() {
					return [row()] as unknown as Row<K>[];
				},
			},
			async () => {
				await send({ op: "list" });
			},
			() => send,
		);
		const tick = client.wrapTick(
			uid,
			async () => {
				ordinary.push("tasks");
			},
			(u) => undos.push(u),
			undoWindow,
		);
		const board = (task: Row<"tasks">, column: "done" | "doing" = "done") =>
			saveProjectMove(task, column, tick, async () => {
				ordinary.push("project");
			});
		return {
			tick,
			board,
			ordinary,
			undos,
			read: () => client.list(uid, "tasks"),
		};
	}
	return {
		device,
		row,
		send,
		current: () => stored,
		unchangedReply: () => {
			unchanged = true;
		},
		loseReply: () => {
			lose = true;
		},
	};
}

function expectNext(task: Task) {
	expect(task).toMatchObject({
		id: monday.id,
		version: 2,
		status: "todo",
		completedAt: null,
		series: { cursor: "2099-03-09" },
		dueAt: Date.parse("2099-03-09T13:00Z"),
		steps: [{ ...monday.steps[0], completed: false }],
	});
}

test("one Monday across summer time for a double tap and another device", async () => {
	const f = fixture();
	const a = f.device();
	const b = f.device();
	const shown = f.row();
	const results = await Promise.allSettled([
		a.board(shown),
		a.board(shown),
		b.tick(shown),
	]);
	expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
	expect([...a.undos, ...b.undos]).toHaveLength(1);
	expectNext(f.current());
	await expect(b.tick(shown)).rejects.toMatchObject({ code: "stale" });
	expectNext(f.current());
});

test("a committed tick with a lost reply cannot consume next Monday on retry", async () => {
	const f = fixture();
	const a = f.device();
	const shown = f.row();
	f.loseReply();
	await expect(a.board(shown)).rejects.toMatchObject({ code: "unconfirmed" });
	expect(a.undos).toHaveLength(0);
	await expect(a.tick(shown)).rejects.toMatchObject({ code: "stale" });
	await a.read();
	expectNext(f.current());
});

test("an unchanged save response never gives permission to Undo", async () => {
	const f = fixture();
	const a = f.device();
	f.unchangedReply();
	await expect(a.tick(f.row())).rejects.toMatchObject({ code: "unconfirmed" });
	expect(a.undos).toHaveLength(0);
});

test("refresh reconciles an external tick before returning the row, only once", async () => {
	const f = fixture({ ...monday, status: "done", completedAt: monday.dueAt });
	for (const client of [f.device(), f.device()]) {
		const rows = await client.read();
		expect(rows).toHaveLength(1);
		expect(rows[0].dueAt).toBe(Date.parse("2099-03-09T13:00Z"));
		expectNext(f.current());
	}
});

test("Done twice on a waiting Monday advances once and Undo restores the hold", async () => {
	const before = { ...monday, waitingFor: "Dana" };
	const f = fixture(before);
	const a = f.device();
	const shown = f.row();
	expect(boardColumn(shown, before)).toBe("waiting");
	const results = await Promise.allSettled([a.board(shown), a.board(shown)]);
	expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
	expect(results.find((r) => r.status === "rejected")).toMatchObject({
		reason: { code: "stale" },
	});
	await a.read();
	expectNext(f.current());
	expect(boardColumn(f.row(), f.current())).toBe("todo");
	// Every field cleared by ordinary Done must also be clear on the next task.
	const cleared = Object.entries(projectDone).filter(
		([, value]) => value === null,
	);
	expect(cleared).toContainEqual(["waitingFor", null]);
	expect(f.current()).toMatchObject(Object.fromEntries(cleared));
	expect(a.ordinary).toEqual([]);
	expect(a.undos).toHaveLength(1);
	await a.undos[0].restore();
	await a.read();
	expect(f.current()).toEqual({ ...before, version: 3 });
	expect(boardColumn(f.row(), f.current())).toBe("waiting");
});

test("board Undo removes the next occurrence and restores checklist progress", async () => {
	const f = fixture();
	const a = f.device();
	await a.board(f.row());
	expectNext(f.current());
	await a.undos[0].restore();
	await a.read();
	expect(f.current()).toEqual({ ...monday, version: 3 });
});

test("an edit on the next occurrence wins over Undo", async () => {
	const f = fixture();
	const a = f.device();
	await a.tick(f.row());
	const edited = {
		...f.current(),
		title: "Water the herbs",
		steps: [{ id: "one", text: "Keep this", completed: false }],
	};
	await f.send({ op: "save", task: edited });
	await expect(a.undos[0].restore()).rejects.toMatchObject({ code: "stale" });
	expect(f.current()).toEqual({ ...edited, version: 3 });
});

test("plain tasks retain their own writer and Doing does not complete a repeat", async () => {
	const f = fixture({ ...monday, series: null });
	const a = f.device();
	await a.board(f.row());
	await a.tick(f.row());
	expect(a.ordinary).toEqual(["project", "tasks"]);
	const g = fixture();
	const b = g.device();
	await b.board(g.row(), "doing");
	expect(b.ordinary).toEqual(["project"]);
	expect(g.current()).toEqual(monday);
});

test("the Tasks slot and project Done respect the default-off switch", async () => {
	const render = () =>
		renderToStaticMarkup(
			createElement(
				Context.Provider,
				{ value: {} as View },
				createElement(Door),
			),
		);
	expect(render()).toContain("Tasks that come back");
	delete process.env[flag];
	expect(render()).toBe("");
	const f = fixture();
	const a = f.device();
	await a.board(f.row());
	expect(a.ordinary).toEqual(["project"]);
	expect(f.current()).toEqual(monday);
});
