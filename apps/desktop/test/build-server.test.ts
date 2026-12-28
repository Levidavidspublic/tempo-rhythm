import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { aboutText, readBuildServer, webVersionFromHealth } from "../core/build-server";

const root = mkdtempSync(join(import.meta.dir, "../.local-tests/build-server-"));

test("the build setting is one https address", () => {
	mkdirSync(root, { recursive: true });
	writeFileSync(
		join(root, "server.json"),
		JSON.stringify({ server: "https://fast-lightcyan-mosquito-53.hostingersite.com/sign-in" }),
	);
	expect(readBuildServer(root)).toBe("https://fast-lightcyan-mosquito-53.hostingersite.com");
});

test("a missing or plain remote http build setting is refused", () => {
	const empty = mkdtempSync(join(import.meta.dir, "../.local-tests/build-server-empty-"));
	expect(readBuildServer(empty)).toBeNull();
	writeFileSync(join(empty, "server.json"), JSON.stringify({ server: "http://example.com" }));
	expect(readBuildServer(empty)).toBeNull();
});

test("About names the desktop version and the web version", () => {
	expect(aboutText("0.0.4", "7eb4a29")).toBe("Desktop version: 0.0.4\nWeb version: 7eb4a29");
	expect(webVersionFromHealth({ ok: true, commit: "7eb4a29" })).toBe("7eb4a29");
	expect(webVersionFromHealth({ version: "0.1.0", commit: "7eb4a29" })).toBe("0.1.0");
	expect(webVersionFromHealth({ ok: true })).toBeNull();
});
