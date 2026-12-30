import { Glob, Transpiler } from "bun";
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
			"showAbout",
			"checkForUpdate",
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

	test("preload watches reminders without a page bridge call", () => {
		const text = readFileSync(join(root, "core/preload.ts"), "utf8");
		expect(text).toContain("A reminder is waiting");
		expect(text).toContain("Do now");
		expect(text).toContain("dueReminders");
		expect(text).not.toContain("tempo:open-reminder");
		expect(text).not.toContain("pendingReminder");
		expect(text).not.toContain(".click()");
		expect(text).toContain("item.targetId");
		expect(text).toContain("tempo:notify");
		expect(text).toContain("tempo:window-away");
		expect(text).toContain("Task reminder");
		expect(text).toContain("Open task");
		const runtime = readFileSync(join(root, "core/runtime.ts"), "utf8");
		expect(runtime).toContain("tempo:window-away");
	});

	test("updater uses the named autoUpdater export", () => {
		const text = readFileSync(join(root, "core/runtime.ts"), "utf8");
		expect(text).toContain('import { autoUpdater } from "electron-updater"');
	});
});

test("each desktop test has exactly one literal entry in the isolated suites", () => {
	const runner = readFileSync(join(root, "../../scripts/test-suites.ts"), "utf8");
	const js = new Transpiler({ loader: "ts" }).transformSync(runner);
	const match = /^const BUNDLE_SUITES = (\[[^;]*\]);$/m.exec(js);
	expect(match).not.toBeNull();
	const paths: string[] = JSON.parse(match![1]!);
	const desktop = paths.filter(path => path.startsWith("apps/desktop/test/")).sort();
	const files = [...new Glob("**/*").scanSync({ cwd: import.meta.dir, onlyFiles: true })]
		.filter(path => /[._](test|spec)\.[^./]+$/i.test(path))
		.map(path => `apps/desktop/test/${path.replaceAll("\\", "/")}`).sort();
	expect(desktop).toEqual(files);
});
