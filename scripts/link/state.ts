// The invented names and keys of one data folder. They stay the same until --fresh.
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export type State = { run: string; inboxKey: string; byokKey: string; serviceKey: string; mailboxKey: string };

export function readState(dir: string): State {
	const path = join(dir, "state.json");
	const old: Partial<State> = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : {};
	const random = (bytes: number) => Buffer.from(crypto.getRandomValues(new Uint8Array(bytes)));
	const state: State = {
		run: random(4).toString("hex"),
		inboxKey: random(16).toString("hex"),
		byokKey: random(32).toString("base64"),
		// The app works out an agent account's InsForge password from this key. With a new key at each start,
		// no agent account could sign in after a restart.
		serviceKey: random(32).toString("hex"),
		// Personal mailbox keys are HMAC-SHA-256 of the address, keyed with this secret. It is not the inbox key.
		mailboxKey: random(32).toString("hex"),
		...old,
	};
	if (Object.keys(old).length < Object.keys(state).length) {
		// A whole file or none: losing the run id would lose the accounts.
		writeFileSync(path + ".new", JSON.stringify(state), { mode: 0o600 });
		renameSync(path + ".new", path);
	}
	return state;
}
