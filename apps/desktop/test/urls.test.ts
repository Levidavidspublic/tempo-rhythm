import { describe, expect, test } from "bun:test";
import {
	isAllowedInShell,
	isSafeExternal,
	parseServerAddress,
	pathFromTempoLink,
} from "../core/urls";

describe("server address", () => {
	test("accepts https", () => {
		expect(parseServerAddress("https://www.tempoflow.dev")?.origin).toBe("https://www.tempoflow.dev");
	});

	test("accepts this same computer over http", () => {
		expect(parseServerAddress("http://127.0.0.1:3200")?.origin).toBe("http://127.0.0.1:3200");
		expect(parseServerAddress("http://localhost:3200")?.hostname).toBe("localhost");
	});

	test("refuses plain http on another machine", () => {
		expect(parseServerAddress("http://example.com")).toBeNull();
	});
});

describe("tempo links", () => {
	test("opens the right page", () => {
		expect(pathFromTempoLink("tempo://today")).toBe("/today");
		expect(pathFromTempoLink("tempo:///brain-dump")).toBe("/brain-dump");
	});

	test("refuses a parent path", () => {
		expect(pathFromTempoLink("tempo://today/../secret")).toBeNull();
	});
});

describe("navigation", () => {
	test("keeps the chosen server inside the shell", () => {
		expect(isAllowedInShell("https://www.tempoflow.dev/today", "https://www.tempoflow.dev")).toBe(true);
		expect(isAllowedInShell("https://example.com/", "https://www.tempoflow.dev")).toBe(false);
	});

	test("opens only http links outside", () => {
		expect(isSafeExternal("https://example.com")).toBe(true);
		expect(isSafeExternal("javascript:alert(1)")).toBe(false);
	});
});
