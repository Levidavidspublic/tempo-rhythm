import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import ts from "typescript";
import { createElement } from "react";
import { MEDICINE_LINES } from "../web/lib/ai/dose";
import { LINES } from "../web/lib/ai/dose-lines";
import { TERMS } from "../web/lib/first-words";
import { build } from "./eas.json";
import { beyondReminderWindow } from "./parts/phoneapp/schedule";
import { pendingSave } from "./pending";
const read = (path: string) =>
	readFileSync(resolve(import.meta.dir, path), "utf8");

// Render each actual component with one React instance. Only native host
// controls and the unrelated citation renderer are replaced for this test.
const { renderToStaticMarkup } = require("react-dom/server");
const components = new Map<string, Record<string, unknown>>();
function Host({ children }: { children?: React.ReactNode }) {
	return children ?? null;
}
function renderFile(
	path: string,
	component: string,
	props: Record<string, unknown>,
) {
	function load(file: string): Record<string, unknown> {
		const cached = components.get(file);
		if (cached) return cached;
		const code = ts.transpileModule(read(file), {
			fileName: file,
			compilerOptions: {
				jsx: ts.JsxEmit.ReactJSX,
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
			},
		}).outputText;
		const exports: Record<string, unknown> = {};
		function dependency(id: string): unknown {
			if (id === "react-native")
				return {
					Text: Host,
					View: Host,
					Pressable: Host,
					TextInput: Host,
					StyleSheet: { create: (s: unknown) => s },
					useColorScheme: () => "light",
					Platform: { OS: "ios" },
				};
			if (id === "@/lib/sources/search") return {};
			if (id.startsWith("@/")) return require("../web/" + id.slice(2));
			if (!id.startsWith(".")) return require(id);
			const base = resolve(import.meta.dir, file, "..", id);
			if (Bun.file(base + ".tsx").size) return load(base + ".tsx");
			return require(base);
		}
		new Function("exports", "require", code)(exports, dependency);
		components.set(file, exports);
		return exports;
	}
	const html: string = renderToStaticMarkup(
		createElement(load(path)[component] as React.ComponentType, props),
	);
	return html
		.replace(/<[^>]+>/g, "")
		.replaceAll("&#x27;", "'")
		.replace(/\s+/g, " ");
}
const danger =
	"If you are in danger or thinking of hurting yourself, contact your local emergency number now. Reach out to someone you trust.";
const numbers =
	"In Israel, call 101 for an emergency or 1201 for emotional support.";
test("web, browser phone and native help render the same emergency paragraphs and fixed lines", () => {
	expect(MEDICINE_LINES).toBe(
		"If you can't breathe, have chest pain, swelling of the face or throat, or feel faint: call emergency now. In Israel, 101.\nFor anything else about medicine, ask your doctor or pharmacist.",
	);
	const web = renderFile(
		"../web/components/coach-crisis/Help.tsx",
		"ReplyHelp",
		{ text: "Answer\n" + MEDICINE_LINES },
	);
	expect(web).toBe(MEDICINE_LINES.replace("\n", " "));
	for (const file of [
		"../web/components/coach-crisis/Help.tsx",
		"parts/phoneapp/Help.web.tsx",
		"parts/phoneapp/Help.tsx",
	]) {
		const text = renderFile(file, "Help", { he: true, close: () => {} });
		for (const words of ["Help is available", numbers, danger])
			expect(text, file).toContain(words);
		if (file.startsWith("parts"))
			for (const words of [
				...LINES.emergency,
				...LINES.dose,
				...MEDICINE_LINES.split("\n"),
			])
				expect(text, file).toContain(words);
	}
});
test("both composers show the shared lines before a reply and preserve exact Coach keep wording", () => {
	for (const mode of ["coach", "capture"]) {
		for (const words of [
			"I can't breathe well, what now",
			"My chest hurts and I have to clean the kitchen",
			"קשה לי לנשום",
			"I missed my pill",
		]) {
			const state = {
				cards: [],
				later: [],
				coachReply: "",
				captureReply: "",
				[mode]: words,
			};
			const text = renderFile("Compose.tsx", "Compose", {
				session: { state: () => state },
				mode,
			});
			for (const line of MEDICINE_LINES.split("\n"))
				expect(text).toContain(line);
		}
	}
	for (const verbatim of LINES.keep) {
		const state = {
			cards: [],
			later: [],
			verbatim,
			coach: "",
			coachReply: "different",
		};
		expect(
			renderFile("Compose.tsx", "Compose", {
				session: { state: () => state },
				mode: "coach",
			}),
		).toContain(verbatim);
	}
});
test("the phone notice matches the web paragraphs", () => {
	const notice = renderFile("Notice.tsx", "Notice", {
		session: {},
		busy: false,
	});
	const source = read("../web/components/flow/FirstWords.tsx");
	const paragraphs = [...source.matchAll(/<(?:p|h1)>(.*?)<\/(?:p|h1)>/g)].map(
		(match) => match[1].replace(/<[^>]+>/g, "").replace("{TERMS}", TERMS),
	);
	expect(paragraphs.length).toBe(7);
	for (const words of paragraphs) expect(notice).toContain(words);
});
test("only the exact generic words appear on the lock screen", () => {
	const android = read(
		"parts/phoneapp/android/src/main/java/dev/tempo/phone/DailyModule.kt",
	);
	const ios = read("parts/phoneapp/ios/DailyModule.swift");
	expect(android.match(/\.setContent(?:Title|Text)\(.*?\)/g)).toEqual([
		'.setContentTitle("Tempo")',
		'.setContentText("Time to check in.")',
	]);
	expect(ios.match(/content\.(?:title|body|subtitle) = .*/g)).toEqual([
		'content.title = "Tempo"',
		'content.body = "Time to check in."',
	]);
});
test("both hosted profiles retain the original service addresses", () => {
	for (const profile of [build.preview, build.production])
		expect(profile.env).toEqual({
			EXPO_PUBLIC_TEMPO_URL:
				"https://fast-lightcyan-mosquito-53.hostingersite.com",
			EXPO_PUBLIC_INSFORGE_URL: "https://x6g5k3tt.eu-central.insforge.app",
		});
});
test("pending save keeps the original id after serialization and retry", () => {
	const first = pendingSave(
		undefined,
		{ page: "Tasks", words: "Fern", kind: "tasks" },
		() => "first",
	);
	const retry = pendingSave(
		JSON.parse(JSON.stringify(first)),
		{ page: "Tasks", words: "Fern", kind: "tasks" },
		() => "second",
	);
	expect(retry.id).toBe("first");
});
test("48 hours is the last valid time", () => {
	expect(beyondReminderWindow(172800001, 1)).toBe(false);
	expect(beyondReminderWindow(172800002, 1)).toBe(true);
});

test("the application wires alarm cleanup to session loss and restores Android alarms at startup and boot", () => {
	const app = read("App.tsx");
	const device = read("parts/phoneapp/device.ts");
	expect(app).toContain("createSession(phone, storage, clearReminders)");
	expect(device).toContain("clearDevice(device)");
	expect(app).toContain("restoreReminders()");
	expect(device).toContain("device?.restore()");
	const manifest = read("parts/phoneapp/android/src/main/AndroidManifest.xml");
	expect(manifest).toContain("android.permission.RECEIVE_BOOT_COMPLETED");
	expect(manifest).toContain("android.intent.action.BOOT_COMPLETED");
	const android = read(
		"parts/phoneapp/android/src/main/java/dev/tempo/phone/DailyModule.kt",
	);
	expect(android).toContain("Intent.ACTION_BOOT_COMPLETED) restoreAlarms(c)");
	expect(android).toContain(
		'AsyncFunction("restore") { restoreAlarms(context) }',
	);
	expect(android).toContain("value <= now");
	expect(android).toContain("noBackupFilesDir");
	expect(android).toContain("lateLimit = 75L * 60 * 1000");
	expect(android).toContain("age > lateLimit");
});

test("iOS checks installation before private reads and never repeats cleanup within a launch", async () => {
	const events: string[] = [];
	const values = new Map([
		["tempo.phone.refresh", "old"],
		["tempo.writing.first", "old words"],
	]);
	const vaultCode = ts.transpileModule(read("vault.native.ts"), {
		compilerOptions: {
			module: ts.ModuleKind.CommonJS,
			target: ts.ScriptTarget.ES2022,
		},
	}).outputText;
	const exports = {} as typeof import("./vault.native");
	const get = (key: string) => {
		events.push("read");
		return values.get(key) ?? null;
	};
	const set = (key: string, value: string) => {
		values.set(key, value);
	};
	new Function("exports", "require", vaultCode)(exports, (name: string) => {
		if (name === "react-native") return { Platform: { OS: "ios" } };
		if (name === "expo")
			return {
				requireNativeModule: () => ({
					prepareInstallation() {
						events.push("prepare");
						values.clear();
					},
				}),
			};
		if (name === "expo-secure-store")
			return {
				getItem: get,
				getItemAsync: get,
				setItem: set,
				setItemAsync: set,
			};
		throw Error(name);
	});
	expect(await exports.vault.read()).toBeNull();
	expect(exports.writingStore.get("tempo.writing.first")).toBeNull();
	await exports.vault.write("new");
	exports.writingStore.set("tempo.writing.first", "new words");
	expect(await exports.vault.read()).toBe("new");
	expect(exports.writingStore.get("tempo.writing.first")).toBe("new words");
	expect(events).toEqual(["prepare", "read", "read", "read", "read"]);
	const swift = read("parts/phoneapp/ios/DailyModule.swift");
	expect(swift).toContain(
		"if files.fileExists(atPath: marker.path) { return }",
	);
	expect(swift).toContain("values.isExcludedFromBackup = true");
	expect(swift).toContain(
		'key == "tempo.phone.refresh" || key.hasPrefix("tempo.writing.")',
	);
	expect(swift.indexOf("SecItemDelete")).toBeGreaterThan(
		swift.indexOf("if files.fileExists"),
	);
	expect(swift.indexOf("write(to: marker")).toBeGreaterThan(
		swift.indexOf("SecItemDelete"),
	);
});

test("all fixed medicine answers precede the additional medicine lines in help", () => {
	for (const line of Object.values(LINES).flat()) {
		if (LINES.emergency.some((value) => value === line)) continue;
		for (const mode of ["coach", "capture"]) {
			const state = {
				cards: [],
				later: [],
				coach: "",
				capture: "",
				coachReply: line,
				captureReply: line,
			};
			const html = renderFile("Compose.tsx", "Compose", {
				session: { state: () => state },
				mode,
			});
			expect(html).toContain(line);
			expect(html.indexOf(MEDICINE_LINES.split("\n")[0])).toBeGreaterThan(
				html.indexOf(line),
			);
		}
	}
});
