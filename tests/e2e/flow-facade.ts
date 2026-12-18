import { strict as assert } from "node:assert";
import { resolveSync } from "bun";
import { createTempoBackend } from "../../packages/utils/src/tempo-backend";
import {
	readable,
	type Resource,
} from "../../packages/utils/src/tempo-schemas";
import type { fixture } from "./flow-insforge";

const { createServerClient } = await import(
	resolveSync("@insforge/sdk/ssr", import.meta.dir + "/../../apps/web")
);
export async function checkFacade(server: Awaited<ReturnType<typeof fixture>>) {
	const uid = server.users.get("admin")!.id;
	const api = createTempoBackend(
		createServerClient({
			baseUrl: "https://127.0.0.1:47119",
			anonKey: "local-test",
			accessToken: server.issue(uid),
			retryCount: 0,
		}),
	);
	assert.equal((await api.restore()).status, "approved");
	await api.updateProfile(uid, { name: "Fixture", onboardedAt: Date.now() });
	const id = () => crypto.randomUUID();
	const now = Date.now();
	const parent = id();
	await api.addPlan(uid, [{ id: parent, title: "Capture", dueAt: now }]);
	const task = await api.create(uid, "tasks", {
		id: id(),
		title: "Child",
		status: "todo",
		priority: "medium",
		parentTaskId: parent,
	});
	await api.update(uid, "tasks", task, { status: "done" });
	const note = await api.create(uid, "notes", {
		id: id(),
		title: "Blank",
		body: "",
	});
	assert.equal((await api.list(uid, "notes"))[0]?.body, "");
	const archivedAt = await api.archive(uid, "notes", note, false);
	await api.archive(uid, "notes", note, true, archivedAt);
	await api.create(uid, "user_preferences", { locale: "en", timeZone: "UTC" });
	await api.create(uid, "goals", { title: "Goal" });
	await api.create(uid, "templates", {
		id: id(),
		name: "Guide",
		periodType: "none",
		body: "Text",
	});
	await api.create(uid, "calendar_events", {
		id: id(),
		title: "Visit",
		startsAtMs: now,
		endsAtMs: now + 3600000,
	});
	const habit = await api.create(uid, "habits", {
		id: id(),
		name: "Read",
		cadence: "daily",
	});
	const localDate = "2026-12-17";
	await api.create(uid, "habit_check_ins", {
		id: id(),
		habitId: habit,
		localDate,
		checkedAt: now,
		source: "habits",
	});
	await api.create(uid, "coach_settings", { id: id(), dial: 5 });
	await api.create(uid, "nags", {
		id: id(),
		label: "Reminder",
		enabled: false,
	});
	await api.create(uid, "memories", {
		id: id(),
		sector: "general",
		content: "Remember",
		salience: 1,
		decayRate: 0.1,
		lastAccessed: now,
		accessCount: 1,
		source: "other",
		importedAt: now,
	});
	await api.create(uid, "focus_blocks", {
		id: id(),
		startedAtMs: now,
		durationMs: 60000,
		label: "Focus",
		taskId: parent,
	});
	for (const kind of ["routine", "card", "module"] as const)
		await api.create(uid, "flow_items", {
			id: id(),
			kind,
			title: "Example",
			body: "Text",
			enabled: true,
		});
	assert.equal((await api.list(uid, "flow_items")).length, 3);
	await api.create(uid, "day_plans", {
		id: id(),
		localDate,
		status: "draft",
		topTaskIds: [parent],
		timezone: "UTC",
	});
	const startsAtMs = Date.parse(localDate + "T09:00:00Z");
	const block = await api.writeTimeBlock(uid, {
		action: "create",
		id: id(),
		title: "Work",
		kind: "focus",
		localDate,
		startMinute: 540,
		durationMinutes: 30,
		startsAtMs,
		endsAtMs: startsAtMs + 1800000,
	});
	const [row] = await api.list(uid, "time_blocks");
	assert.equal(row?._id, block);
	await api.writeTimeBlock(uid, {
		action: "status",
		id: block,
		version: row.updatedAt,
		status: "done",
	});
	await api.connectionStatus(uid);
	await api.markNotificationRead(uid, id());
	await api.markAllNotificationsRead(uid);
	const target = server.users.get("target")!.id;
	assert((await api.approvals(uid)).some((r) => r.id === target));
	await api.decideApproval(uid, target, "approved");
	for (const table of Object.keys(readable) as Resource[])
		await api.list(uid, table);
	for (const name of server.functions) assert(server.executed.has(name), name);
	assert.deepEqual(server.errors, []);
	console.log(
		"PASS PostgreSQL facade:",
		Object.keys(readable).length,
		"resource projections and",
		server.functions.size,
		"RPCs as authenticated",
	);
}
