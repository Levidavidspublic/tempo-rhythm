export type Alarm = { id: string; at: number };
export interface Scheduler {
	schedule(id: string, at: number): Promise<void>;
	list(): Promise<Alarm[]>;
	cancel(id: string): Promise<void>;
	takeTap?(): Promise<string | null>;
}

// Only an opaque owner prefix and a timestamp reach device storage. No draft or title.
export function forOwner(
	owner: string,
	device: Scheduler | null,
	uuid: () => string,
	allow: () => Promise<boolean>,
	forget?: (owner: string, id: string) => void,
) {
	const prefix = "tempo." + owner + ".";
	const taskPrefix = prefix + "task.";
	async function cancel(id: string) {
		if (!device || !id.startsWith(prefix)) throw Error();
		await device.cancel(id);
		forget?.(owner, id);
	}
	return {
		async clear() {
			if (!device) return;
			for (const row of await device.list())
				if (row.id.startsWith(prefix)) await device.cancel(row.id);
		},
		async tap() {
			const id = await device?.takeTap?.();
			return id?.startsWith(taskPrefix)
				? id.slice(taskPrefix.length)
				: undefined;
		},
		async sync(planned: Map<string, number>) {
			if (!device) return;
			const next = new Map(
				[...planned].map(([id, at]) => [taskPrefix + id, at]),
			);
			for (const row of await device.list()) {
				if (!row.id.startsWith(taskPrefix)) continue;
				if (next.get(row.id) === row.at && row.at > Date.now())
					next.delete(row.id);
				else await device.cancel(row.id);
			}
			if (next.size && !(await allow())) throw Error("permission");
			for (const [id, at] of next)
				if (at > Date.now()) await device.schedule(id, at);
		},
		async list() {
			return ((await device?.list()) ?? [])
				.filter(
					(row) =>
						row.id.startsWith(prefix) &&
						!row.id.startsWith(taskPrefix) &&
						row.at > Date.now(),
				)
				.sort((a, b) => a.at - b.at);
		},
		async add(at: number) {
			if (
				!device ||
				!Number.isFinite(at) ||
				at <= Date.now() ||
				!(await allow()) ||
				at <= Date.now()
			)
				throw Error();
			const id = prefix + uuid();
			await device.schedule(id, at);
			return () => cancel(id);
		},
		cancel,
		supported: !!device,
	};
}

export type Reminder = { taskId: string; dueAt: number };
export type Reach = {
	reminders?: Reminder[];
	coachOff: boolean;
	settings: {
		pausedUntil: number | null;
		quietFrom: string;
		quietTo: string;
		timezone: string | null;
		slowed: boolean;
		maxPerDay: number;
	};
};

export function planTasks(
	tasks: { _id: string; status: string }[],
	reach: Reach,
	now: number,
) {
	const { settings, coachOff } = reach;
	const active = new Set(
		tasks
			.filter((t) => t.status === "todo" || t.status === "in_progress")
			.map((t) => t._id),
	);
	const planned = new Map<string, number>();
	if (coachOff || settings.slowed) return planned;
	const clock = new Intl.DateTimeFormat("sv-SE", {
		timeZone: settings.timezone ?? undefined,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
		hourCycle: "h23",
	});
	const counts = new Map<string, number>();
	const from = settings.quietFrom.slice(0, 5),
		to = settings.quietTo.slice(0, 5);
	for (const { taskId, dueAt } of [...(reach.reminders ?? [])].sort(
		(a, b) => a.dueAt - b.dueAt,
	)) {
		if (
			!active.has(taskId) ||
			planned.has(taskId) ||
			!Number.isSafeInteger(dueAt) ||
			dueAt <= now ||
			dueAt < (settings.pausedUntil ?? 0)
		)
			continue;
		const [day, time] = clock.format(dueAt).split(" ");
		if (
			from < to
				? time >= from && time < to
				: from !== to && (time >= from || time < to)
		)
			continue;
		const count = counts.get(day) ?? 0;
		if (count >= settings.maxPerDay) continue;
		counts.set(day, count + 1);
		planned.set(taskId, dueAt);
	}
	return planned;
}

// There is one active account on the phone. On an offline cold start its
// identity may still be unknown, so remove all Tempo notices and any old tap.
export async function clearDevice(device: Scheduler | null) {
	if (!device) return;
	const rows = await device.list();
	const attempts = await Promise.allSettled([
		device.takeTap?.(),
		...rows
			.filter((row) => row.id.startsWith("tempo."))
			.map(async (row) => device.cancel(row.id)),
	]);
	if (attempts.some((result) => result.status === "rejected"))
		throw Error("reminders");
}

export const beyondReminderWindow = (at: number, now: number) =>
	at - now > 48 * 60 * 60 * 1000;
