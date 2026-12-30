import { drafts, type StoragePort } from "../../drafts";
import type { Scheduler, Alarm } from "./schedule";

// Manual check-ins have no server copy. Keep only future times and opaque
// identifiers, separate from task alarms which are rebuilt from Reach.
const cleanup = "tempo.writing.pending-cleanup";
export function reminderLifecycle(
	device: Scheduler | null,
	store: StoragePort,
	clear: () => Promise<void>,
) {
	async function leave(keep = true, leaving?: string) {
		if (!device) return;
		// A retry can run after another owner has used this phone. Never
		// discard that person's new check-ins along with an earlier refusal.
		const discard: string[] = JSON.parse(store.get(cleanup) || "[]");
		if (!keep && !discard.includes(leaving ?? "*"))
			discard.push(leaving ?? "*");
		store.set(cleanup, JSON.stringify(discard));
		if (!discard.includes("*")) {
			const byOwner = new Map<string, Alarm[]>();
			for (const { id, at } of await device.list()) {
				const owner = /^tempo\.([\w-]+)\.[\w-]+$/.exec(id)?.[1];
				if (!owner || discard.includes(owner) || at <= Date.now()) continue;
				const group = byOwner.get(owner) ?? [];
				group.push({ id, at });
				byOwner.set(owner, group);
			}
			for (const [owner, rows] of byOwner) {
				const saved = drafts(store, owner);
				const prior: Alarm[] = saved.read().checkins ?? [];
				const combined = new Map(
					[...prior, ...rows].map((row) => [row.id, row]),
				);
				saved.patch({ checkins: [...combined.values()] });
			}
		}
		await clear();
		store.set(cleanup, "");
	}
	return Object.assign(leave, {
		forget(owner: string, id: string) {
			const saved = drafts(store, owner);
			const rows: Alarm[] | undefined = saved.read().checkins;
			if (rows) saved.patch({ checkins: rows.filter((row) => row.id !== id) });
		},
		async retry() {
			if (!device) return;
			const pending = store.get(cleanup);
			if (pending) await leave();
		},
		async restore(owner: string) {
			if (!device) return;
			const saved = drafts(store, owner);
			const rows: Alarm[] | undefined = saved.read().checkins;
			if (!rows) return;
			const scheduled = new Map(
				(await device.list()).map((row) => [row.id, row.at]),
			);
			for (const { id, at } of rows) {
				const prefix = "tempo." + owner + ".";
				if (
					!id.startsWith(prefix) ||
					id.slice(prefix.length).includes(".") ||
					!Number.isSafeInteger(at) ||
					at <= Date.now() ||
					scheduled.get(id) === at
				)
					continue;
				await device.schedule(id, at);
			}
			saved.patch({ checkins: undefined });
		},
	});
}
