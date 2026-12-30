import { expect, test } from "bun:test";
import { createFlow, type Proposal } from "../../packages/core";
import { createSession, type Phone } from "./session";
import { reminderLifecycle } from "./parts/phoneapp/checkins";
import { drafts } from "./drafts";
import {
	clearDevice,
	forOwner,
	planTasks,
	type Alarm,
	type Reach,
} from "./parts/phoneapp/schedule";
import { LINES } from "../web/lib/ai/dose-lines";

function fixture() {
	const rows = new Map<string, string>();
	const store = {
		get: (key: string) => rows.get(key) ?? null,
		set: (key: string, value: string) => {
			rows.set(key, value);
		},
	};
	const storage = (owner: string) => drafts(store, owner);
	function open(
		owner: string,
		extra: Partial<Phone> = {},
		clear?: () => Promise<void>,
	) {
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
			clear,
		);
	}
	return { open, storage, store };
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

test("all sign-out paths clear scheduled and delivered reminders, even before an owner is known", async () => {
	for (const path of [
		"today",
		"retry",
		"offline",
		"expired",
		"invalid refresh",
		"approval",
	]) {
		const { open } = fixture();
		const rows = [
			{ id: "tempo.first.task.fern", at: later },
			{ id: "tempo.first.one", at: 0 },
		];
		let tap = true;
		const s = open(
			"first",
			{
				async resume() {
					if (path === "offline") throw Error();
					if (path === "invalid refresh") return null;
					return path !== "approval";
				},
				async today() {
					if (path === "expired") throw { code: "expired" };
					if (path === "retry") throw Error();
					return [];
				},
			},
			() =>
				clearDevice({
					async list() {
						return [...rows];
					},
					async cancel(id) {
						rows.splice(
							rows.findIndex((r) => r.id === id),
							1,
						);
					},
					async schedule() {
						throw Error();
					},
					async takeTap() {
						tap = false;
						return null;
					},
				}),
		);
		await s.resume();
		if (["today", "offline", "retry"].includes(path))
			await s.signOut(path !== "today");
		expect(rows, path).toEqual([]);
		expect(tap, path).toBe(false);
	}
});
test("offline sign out retains a queued save and draft only for the verified returning owner", async () => {
	const { open, storage } = fixture();
	const first = open("first");
	await first.resume();
	first.write("coach", "unfinished thought");
	storage("first").patch({
		writing: { pending: { id: "old", words: "Water the fern" } },
	});
	let owner = "second";
	const next = open("unknown", {
		async signOut() {
			throw { code: "unconfirmed" };
		},
		owner: () => owner,
		async resume() {
			throw Error();
		},
	});
	await next.resume();
	expect(next.state().screen).toBe("offline");
	await next.signOut(true);
	expect(next.state().screen).toBe("email");
	expect(next.state().error).toContain("Signed out on this phone");
	await next.request("second@example.invalid");
	await next.verify("123456");
	expect(next.state().coach).toBe("");
	expect(storage(owner).read().writing).toBeUndefined();
	await next.signOut();
	owner = "first";
	await next.request("first@example.invalid");
	await next.verify("123456");
	expect(next.state().coach).toBe("unfinished thought");
	expect(storage(owner).read().writing.pending).toEqual({
		id: "old",
		words: "Water the fern",
	});
});
test("quiet hours use local time across midnight and stop at the exact boundary", () => {
	for (const [quietFrom, quietTo, hours] of [
		["22:00", "07:00", [21, 7]],
		["09:00", "12:00", [8, 12]],
	] as const) {
		for (const hour of [0, 7, 8, 9, 11, 12, 21, 22, 23]) {
			const dueAt = Date.UTC(2030, 0, 1, hour);
			const plan = planTasks(
				tasks,
				{
					...reach,
					settings: { ...reach.settings, quietFrom, quietTo },
					reminders: [{ taskId: "fern", dueAt }],
				},
				0,
			);
			const quiet =
				quietFrom === "22:00" ? hour >= 22 || hour < 7 : hour >= 9 && hour < 12;
			expect(plan.has("fern")).toBe(!quiet);
			if (hours.some((h) => h === hour)) expect(plan.get("fern")).toBe(dueAt);
		}
	}
});
test("notice precedes both AI actions, with no automatic consent or submission", async () => {
	for (const mode of ["capture", "coach"] as const) {
		let accepted = 0,
			sent = 0;
		const session = fixture().open("first", {
			async notice(accept) {
				if (accept) accepted++;
				return !!accepted;
			},
			flow: createFlow(async () => {
				sent++;
				return {
					ok: true,
					json: async () => ({ text: "Hello", proposals: [], later: [] }),
				};
			}, "UTC"),
		});
		await session.resume();
		session.write(mode, "Tidy the kitchen");
		await session.send(mode);
		expect(session.state().notice).toBe(mode);
		session.dismissNotice();
		expect(accepted).toBe(0);
		await session.send(mode);
		await Promise.all([session.acceptNotice(), session.acceptNotice()]);
		expect(accepted).toBe(1);
		expect(sent).toBe(0);
		expect(session.state()[mode]).toBe("Tidy the kitchen");
		await session.send(mode);
		expect(sent).toBe(1);
	}
});

function reminderPhone() {
	const { open, store, storage } = fixture();
	let refused = false;
	let signedOut = 0;
	const rows = new Map<string, number>();
	const device = {
		async list() {
			return [...rows].map(([id, at]) => ({ id, at }));
		},
		async schedule(id: string, at: number) {
			rows.set(id, at);
		},
		async cancel(id: string) {
			if (refused && id.endsWith(".one")) throw Error();
			rows.delete(id);
		},
	};
	function start(owner: string, extra: Partial<Phone> = {}) {
		return open(
			owner,
			{
				async signOut() {
					signedOut++;
				},
				...extra,
			},
			reminderLifecycle(device, store, () => clearDevice(device)),
		);
	}
	return {
		start,
		alarms: (owner: string) =>
			forOwner(
				owner,
				device,
				() => "one",
				async () => true,
				reminderLifecycle(device, store, () => clearDevice(device)).forget,
			),
		rows,
		storage,
		refuse: (value: boolean) => {
			refused = value;
		},
		exits: () => signedOut,
	};
}

test("a refused cancellation still signs out, explains it and retries before an offline restart", async () => {
	const phone = reminderPhone();
	const session = phone.start("first");
	await session.resume();
	session.write("coach", "Plant basil");
	phone.rows.set("tempo.first.one", later);
	phone.rows.set("tempo.first.task.fern", later);
	phone.refuse(true);
	await session.signOut();
	expect(phone.exits()).toBe(1);
	expect(session.state().screen).toBe("email");
	expect(session.state().reminderWarning).toContain(
		"couldn’t clear all reminders",
	);
	expect(session.state().coach).toBe("");
	expect([...phone.rows]).toEqual([["tempo.first.one", later]]);
	phone.refuse(false);
	const restarted = phone.start("first", {
		async resume() {
			throw Error();
		},
	});
	await restarted.resume();
	expect(restarted.state().screen).toBe("offline");
	expect(phone.rows.size).toBe(0);
	expect(phone.storage("first").read()).toEqual({ owner: "first" });
});

test("manual check-ins survive expiry for the verified owner only, once, without stale or task alarms", async () => {
	for (const cold of [true, false]) {
		const phone = reminderPhone();
		phone.rows.set("tempo.first.one", later);
		phone.rows.set("tempo.first.past", Date.now() - 10);
		phone.rows.set("tempo.first.task.fern", later);
		const first = phone.start(
			"first",
			cold
				? {
						async resume() {
							return null;
						},
					}
				: {
						async today() {
							throw { code: "expired" };
						},
					},
		);
		await first.resume();
		expect(phone.rows.size).toBe(0);
		const second = phone.start("second");
		await second.resume();
		expect(phone.rows.size).toBe(0);
		await second.signOut();
		const returned = phone.start("first");
		await returned.resume();
		expect([...phone.rows]).toEqual([["tempo.first.one", later]]);
		phone.rows.clear();
		await phone.start("first").resume();
		expect(phone.rows.size).toBe(0);
	}
});

test("retrying a refused sign-out protects a later owner's new check-in", async () => {
	const phone = reminderPhone();
	const first = phone.start("first");
	await first.resume();
	phone.rows.set("tempo.first.one", later);
	phone.refuse(true);
	await first.signOut();
	await phone.start("second").resume();
	phone.rows.set("tempo.second.two", later);
	phone.refuse(false);
	await phone.start("second").resume();
	expect([...phone.rows]).toEqual([["tempo.second.two", later]]);
	expect(phone.storage("first").read()).toEqual({ owner: "first" });
});

test("a saved check-in carrying another owner’s prefix cannot be restored", async () => {
	const phone = reminderPhone();
	phone.storage("first").patch({
		checkins: [
			{ id: "tempo.other.one", at: later },
			{ id: "tempo.first.two", at: later },
		],
	});
	await phone.start("first").resume();
	expect([...phone.rows]).toEqual([["tempo.first.two", later]]);
});

test("manually deleting a check-in during a cleanup retry removes its saved copy too", async () => {
	const phone = reminderPhone();
	phone.rows.set("tempo.first.one", later);
	phone.rows.set("tempo.first.two", later);
	phone.refuse(true);
	const expired = phone.start("first", {
		async resume() {
			return null;
		},
	});
	await expired.resume();
	const returned = phone.start("first");
	await returned.resume();
	expect(returned.state().reminderWarning).toContain("couldn’t clear");
	phone.refuse(false);
	await phone.alarms("first").cancel("tempo.first.one");
	expect(phone.rows.size).toBe(0);
	await phone.start("first").resume();
	expect([...phone.rows]).toEqual([["tempo.first.two", later]]);
});
