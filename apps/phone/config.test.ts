import { expect, test } from "bun:test";
import { expo } from "./app.json";
import { build } from "./eas.json";

test("the offline Expo project resolves with the SDK 54 platform images", () => {
	const result = Bun.spawnSync(
		[
			"node",
			"node_modules/expo/bin/cli",
			"config",
			"--json",
			"--type",
			"public",
		],
		{
			cwd: import.meta.dir,
			env: {
				PATH: process.env.PATH,
				EXPO_OFFLINE: "1",
				EXPO_NO_DOTENV: "1",
				EXPO_NO_TELEMETRY: "1",
			},
			stdout: "pipe",
			stderr: "pipe",
		},
	);
	expect(result.exitCode).toBe(0);
	const config = JSON.parse(result.stdout.toString());
	expect(config.sdkVersion).toBe("54.0.0");
	expect(config.slug).toBe("tempo-flow");
	expect(config.owner).toBe(expo.owner);
	expect(config.extra.eas.projectId === expo.extra.eas.projectId).toBe(true);
	expect(config.ios.bundleIdentifier).toBe("dev.tempoflow.phone");
	expect(config.android.package).toBe(config.ios.bundleIdentifier);
	expect(build.production.android.image).toBe("ubuntu-24.04-jdk-17-ndk-r27b");
	expect(build.production.ios.image).toBe("macos-sequoia-15.6-xcode-26.0");
}, 30000);

const names = ["EXPO_PUBLIC_INSFORGE_URL", "EXPO_PUBLIC_TEMPO_URL"];
for (const command of [
	"export",
	"export:embed",
	"bundle",
	...Object.keys(build),
	"unlisted",
]) {
	test("packing requires both service addresses for " + command, () => {
		for (const missing of names) {
			const profile = !["export", "export:embed", "bundle"].includes(command);
			const env = {
				PATH: process.env.PATH,
				EXPO_OFFLINE: "1",
				EXPO_NO_DOTENV: "1",
				...(profile ? { EAS_BUILD_PROFILE: command } : {}),
				[names.find((n) => n !== missing) ?? ""]: "http://localhost:7130",
			};
			const result = Bun.spawnSync(
				[
					"node",
					"-e",
					'require("./app.config.js")({config:{}})',
					"expo",
					command,
				],
				{ cwd: import.meta.dir, env },
			);
			expect(result.stderr.toString()).toContain(missing);
			expect(result.exitCode).not.toBe(0);
		}
	});
}

test("native preBuild and the Metro entry both require the addresses", () => {
	const gradle = require("node:fs").readFileSync(
		import.meta.dir + "/parts/phoneapp/android/build.gradle",
		"utf8",
	);
	expect(gradle).toContain("tasks.named('preBuild')");
	expect(gradle).toContain("providers.environmentVariable(name)");
	expect(gradle).toContain("throw new GradleException");
	for (const missing of names) {
		expect(gradle).toContain(missing);
		const env = {
			PATH: process.env.PATH,
			EXPO_OFFLINE: "1",
			EXPO_NO_DOTENV: "1",
			[names.find((n) => n !== missing) ?? ""]: "http://localhost:7130",
		};
		const result = Bun.spawnSync(["node", "metro.config.js"], {
			cwd: import.meta.dir,
			env,
		});
		expect(result.exitCode).not.toBe(0);
		expect(result.stderr.toString()).toContain(missing);
	}
});

for (const platform of ["android", "ios", "web"]) {
	for (const command of platform === "web"
		? ["export"]
		: ["export", "export:embed"]) {
		for (const missing of names) {
			test(command + " " + platform + " stops without " + missing, () => {
				const present = names[0] === missing ? names[1] : names[0];
				const env = {
					PATH: process.env.PATH,
					EXPO_NO_TELEMETRY: "1",
					EXPO_OFFLINE: "1",
					EXPO_NO_DOTENV: "1",
					[present]: "http://localhost:7130",
				};
				const args =
					command === "export"
						? []
						: [
								"--entry-file",
								"index.ts",
								"--dev",
								"false",
								"--bundle-output",
								require("node:path").join(
									require("node:os").tmpdir(),
									crypto.randomUUID() + ".bundle",
								),
							];
				const result = Bun.spawnSync(
					[
						"node",
						"node_modules/expo/bin/cli",
						command,
						"--platform",
						platform,
						...args,
					],
					{ cwd: import.meta.dir, env },
				);
				expect(result.exitCode).not.toBe(0);
				expect(result.stderr.toString()).toContain("Missing " + missing);
			});
		}
	}
}
