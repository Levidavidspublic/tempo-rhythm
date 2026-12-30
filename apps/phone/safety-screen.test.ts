import { test, expect } from "bun:test";

// Like check-session.mjs, isolate Playwright and its browser lifecycle in Node.
// Compile the driver with the web's own medicineWords and fixed text.
for (const variant of ["native", "browser"]) {
	test("390px safety gate on " + variant + " phone screens", async () => {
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
			["node", "--input-type=module", "-", process.execPath, variant],
			{
				cwd: import.meta.dir,
				stdin: driver.stdout,
				stdout: "inherit",
				stderr: "inherit",
			},
		);
		expect(await child.exited).toBe(0);
	}, 90000);
}
