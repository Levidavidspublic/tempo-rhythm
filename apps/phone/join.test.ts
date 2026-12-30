import { expect, test } from "bun:test";
import { createFlow, type Proposal } from "../../packages/core";
import { createSession, type Phone } from "./session";
import { drafts } from "./drafts";
import {
	forOwner,
	planTasks,
	type Alarm,
	type Reach,
} from "./parts/phoneapp/schedule";
import { LINES } from "../web/lib/ai/dose-lines";

function fixture() {
	const rows = new Map<string, string>();
	const storage = (owner: string) =>
		drafts(
			{
				get: (key) => rows.get(key) ?? null,
				set: (key, value) => {
					rows.set(key, value);
				},
			},
			owner,
		);
	function open(owner: string, extra: Partial<Phone> = {}) {
		return createSession(
			{
				owner: () => owner,
				async resume() {
					return true;
				},
				async today() {
					return [];
				},
				async request() {},
				async verify() {
					return true;
				},
				async signOut() {},
				async start() {},
				async tick() {},
				...extra,
			},
			storage,
		);
	}
	return { open, storage };
}

test("cold restore recovers approved session and unsent words exactly", async () => {
	const { open } = fixture();
	const first = open("first");
	await first.resume();
	first.write("coach", "  test\nאב  ");
	const next = open("first");
	await next.resume();
	expect(next.state().screen).toBe("today");
	expect(next.state().coach).toBe("  test\nאב  ");
});
test("a second person never gets the first draft", async () => {
	const { open } = fixture();
	const first = open("first");
	await first.resume();
	first.write("capture", "one person's draft");
	const next = open("second");
	await next.resume();
	expect(next.state().capture).toBe("");
});
test("offline restore retries without signing out", async () => {
	let tries = 0,
		exits = 0;
	const s = fixture().open("fixture", {
		async resume() {
			if (!tries++) throw Error();
			return true;
		},
		async signOut() {
			exits++;
		},
	});
	await s.resume();
	expect(s.state().screen).toBe("offline");
	await s.resume();
	expect(s.state().screen).toBe("today");
	expect(exits).toBe(0);
});
test("a lost acceptance and a double tap save a proposal once", async () => {
	const card: Proposal = {
		id: "proposal",
		title: "Put away map",
		kind: "task",
		status: "pending",
		payload: { title: "Put away map" },
		confidence: 1,
		why: null,
		createdAt: 1,
		undoUntil: null,
		from: { area: "coach", id: null },
	};
	let saves = 0;
	const s = fixture().open("fixture", {
		async coachWaiting() {
			return { proposals: saves ? [] : [card] };
		},
		flow: createFlow(async (_, request) => {
			expect(JSON.parse(request.body).op).toBe("proposals.accept");
			saves++;
			throw Error("lost reply");
		}, "UTC"),
	});
	await s.resume();
	expect(saves).toBe(0);
	await Promise.all([s.decide(card.id, "accept"), s.decide(card.id, "accept")]);
	await s.decide(card.id, "accept");
	expect(saves).toBe(1);
	expect(s.state().cards).toEqual([]);
});
test("offline Hebrew emergency comes from the web", async () => {
	const s = fixture().open("fixture", {
		flow: createFlow(async () => {
			throw Error();
		}, "UTC"),
	});
	await s.resume();
	s.write("coach", "אני רוצה להתאבד");
	await s.send("coach");
	expect(s.state().coachReply).toContain(LINES.emergency[1]);
});

const later = Date.now() + 3600000;
const reach: Reach = {
	coachOff: false,
	settings: {
		timezone: "UTC",
		quietFrom: "00:00",
		quietTo: "00:00",
		maxPerDay: 4,
		slowed: false,
		pausedUntil: null,
	},
	reminders: [{ taskId: "fern", dueAt: later }],
};
const tasks = [{ _id: "fern", status: "todo", title: "Private text" }];
function alarms() {
	let rows: Alarm[] = [];
	let tap: string | null = null;
	const device = forOwner(
		"first",
		{
			async list() {
				return rows;
			},
			async cancel(id) {
				rows = rows.filter((r) => r.id !== id);
			},
			async schedule(id, at) {
				rows.push({ id, at });
			},
			async takeTap() {
				const result = tap;
				tap = null;
				return result;
			},
		},
		() => "",
		async () => true,
	);
	return {
		device,
		list: () => rows,
		tap: (id: string) => {
			tap = id;
		},
	};
}
test("finished task cancels the notice", async () => {
	const { device, list } = alarms();
	await device.sync(planTasks(tasks, reach, Date.now()));
	expect(list()).toEqual([{ id: "tempo.first.task.fern", at: later }]);
	await device.sync(
		planTasks([{ ...tasks[0], status: "done" }], reach, Date.now()),
	);
	expect(list()).toEqual([]);
});
test("moving a web reminder replaces it once with no task text", async () => {
	const { device, list } = alarms();
	await device.sync(planTasks(tasks, reach, Date.now()));
	const moved = planTasks(
		tasks,
		{ ...reach, reminders: [{ taskId: "fern", dueAt: later + 5000 }] },
		Date.now(),
	);
	await device.sync(moved);
	await device.sync(moved);
	expect(list()).toEqual([{ id: "tempo.first.task.fern", at: later + 5000 }]);
});
test("pause never replays stale jobs", () => {
	expect(planTasks(tasks, reach, later + 1).size).toBe(0);
	expect(
		planTasks(
			tasks,
			{ ...reach, settings: { ...reach.settings, pausedUntil: later + 1 } },
			Date.now(),
		).size,
	).toBe(0);
});
test("cold tap opens exactly one matching task only for its owner", async () => {
	const { device, tap } = alarms();
	tap("tempo.second.task.fern");
	expect(await device.tap()).toBeUndefined();
	tap("tempo.first.task.fern");
	expect(await device.tap()).toBe("fern");
	expect(await device.tap()).toBeUndefined();
});

test("explicit sign-out removes all writing even after the busy transition", async () => {
	const { open, storage } = fixture();
	const first = open("first");
	await first.resume();
	storage("first").patch({ writing: { Tasks: "Buy a notebook" } });
	first.write("capture", "Plant seeds");
	await first.signOut();
	expect(storage("first").read()).toEqual({ owner: "first" });
	const next = open("first");
	await next.resume();
	expect(next.state().capture).toBe("");
});
