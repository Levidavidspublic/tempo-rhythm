import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");

describe("section 3 names", () => {
	test("core/index.ts exports the contract names", () => {
		const text = readFileSync(join(root, "core/index.ts"), "utf8");
		expect(text).toContain("startShell");
		expect(text).toContain("ShellPlatform");
		expect(text).toContain("ShellActions");
	});

	test("types keep the frozen fields", () => {
		const text = readFileSync(join(root, "core/types.ts"), "utf8");
		for (const name of [
			"openWindow",
			"quickCapture",
			"changeServer",
			"checkForUpdate",
			"showAbout",
			"quit",
			"trayIcon",
			"buildMenu",
			"canAutoUpdate",
		]) {
			expect(text).toContain(name);
		}
	});

	test("preload exposes only tempoShell", () => {
		const text = readFileSync(join(root, "core/preload.ts"), "utf8");
		expect(text).toContain('exposeInMainWorld("tempoShell"');
		expect(text).toContain("notify");
		expect(text).toContain("setBadge");
		expect(text).not.toContain("ipcRenderer.send");
	});

	test("updater uses the named autoUpdater export", () => {
		const text = readFileSync(join(root, "core/runtime.ts"), "utf8");
		expect(text).toContain('import { autoUpdater } from "electron-updater"');
	});
});
