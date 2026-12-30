import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import ts from "typescript";
import { createElement } from "react";
import { MEDICINE_LINES } from "../web/lib/ai/dose";
import { LINES } from "../web/lib/ai/dose-lines";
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
