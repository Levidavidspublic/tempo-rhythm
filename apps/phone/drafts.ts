export interface StoragePort {
	get(key: string): string | null;
	set(key: string, value: string): void;
}

export function drafts(storage: StoragePort, owner: string) {
	const key = "tempo.writing." + owner;
	function read() {
		const raw = storage.get(key);
		const data = raw && JSON.parse(raw);
		return data?.owner === owner ? data : { owner };
	}
	return {
		read,
		patch(values: Record<string, unknown>) {
			storage.set(key, JSON.stringify({ ...read(), ...values, owner }));
		},
		clear() {
			storage.set(key, "");
		},
	};
}
