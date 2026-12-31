import { test, expect } from "bun:test";

// Like check-session.mjs, isolate Playwright and its browser lifecycle in Node.
// Compile the driver with the web's own medicineWords and fixed text.
for (const gate of [
	"order",
	"keyboard",
	"urgent",
	"sizes",
	"caret",
	"overlay",
	"short",
	"tasks",
	"room",
	"roomPlain",
	"tightPlain",
	"cached",
	"offline-list",
	"offline-return",
	"offline-steady",
	"offline-status-undo",
	"offline-status-reason",
	...["partial", "today", "tasks"].flatMap((screen) =>
		["middle", "end"].map((place) => "offline-rows-" + place + "-" + screen),
	),
	"opening",
	"heading",
	"growing",
	"tight",
])
	for (const variant of gate.startsWith("offline-status") ||
	gate.startsWith("offline-rows") ||
	gate === "offline-steady"
		? ["android", "ios", "browser"]
		: gate === "offline-list"
			? ["native", "browser", "android", "ios"]
			: gate === "opening" || gate === "offline-return"
				? ["android", "ios"]
				: ["native", "browser"]) {
		test(gate + " gate on " + variant + " phone screens", async () => {
			const driver = Bun.spawnSync(
				[
					process.execPath,
					"build",
					"screen-run.ts",
					"--target=node",
					"--external=@playwright/test",
				],
				{ cwd: import.meta.dir },
			);
			expect(driver.exitCode, driver.stderr.toString()).toBe(0);
			const child = Bun.spawn(
				["node", "--input-type=module", "-", process.execPath, variant, gate],
				{
					cwd: import.meta.dir,
					stdin: driver.stdout,
					stdout: "inherit",
					stderr: "inherit",
				},
			);
			expect(await child.exited).toBe(0);
		}, 180000);
	}
