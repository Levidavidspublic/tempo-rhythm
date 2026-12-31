export type Alarm = { id: string; at: number };
export interface Scheduler {
	schedule(id: string, at: number): Promise<void>;
	list(): Promise<Alarm[]>;
	cancel(id: string): Promise<void>;
}

// Only an opaque owner prefix and a timestamp reach device storage. No draft or title.
export function forOwner(
	owner: string,
	device: Scheduler | null,
	uuid: () => string,
	allow: () => Promise<boolean>,
) {
	const prefix = "tempo." + owner + ".";
	return {
		async list() {
			return ((await device?.list()) ?? [])
				.filter((row) => row.id.startsWith(prefix) && row.at > Date.now())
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
			return () => device.cancel(id);
		},
		cancel(id: string) {
			if (!device || !id.startsWith(prefix)) throw Error();
			return device.cancel(id);
		},
		supported: !!device,
	};
}
