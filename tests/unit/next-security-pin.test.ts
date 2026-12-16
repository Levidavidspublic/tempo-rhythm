import { expect, test } from "bun:test";
import { createRequire } from "node:module";

// Next.js December 2026 security release (15 Dec 2026): 16.5.2 is the first patched 16.x.
// It fixes eight advisories, including GHSA-88fg-wmqf-r2vf (unauthenticated DoS via automatic
// HEAD handling of streaming Route Handlers; affects 16.0.0-16.5.1).
// Source: https://nextjs.org/blog/december-2026-security-release
const webRequire = createRequire(
	new URL("../../apps/web/package.json", import.meta.url),
);
const advisory = "GHSA-88fg-wmqf-r2vf";
const minimumPatched = "16.5.2";

const exactVersion = /^\d+\.\d+\.\d+$/;

function parse(version: string): [number, number, number] {
	const [major, minor, patch] = version.split(".").map(Number);
	return [major, minor, patch];
}

function atLeast(version: string, minimum: string): boolean {
	const a = parse(version);
	const b = parse(minimum);
	for (let i = 0; i < 3; i++) {
		if (a[i] !== b[i]) return a[i] > b[i];
	}
	return true;
}

test(`the web app pins an exact Next.js version >= ${minimumPatched} (${advisory})`, () => {
	const pinned: string = webRequire("./package.json").dependencies.next;
	expect(pinned).toMatch(exactVersion);
	expect(atLeast(pinned, minimumPatched)).toBe(true);
});

test(`the web app resolves a Next.js version >= ${minimumPatched} (${advisory})`, () => {
	const resolved: string = webRequire("next/package.json").version;
	expect(resolved).toMatch(exactVersion);
	expect(atLeast(resolved, minimumPatched)).toBe(true);
});

test("the version comparison rejects every release the advisory names as affected", () => {
	for (const affected of ["16.0.0", "16.4.6", "16.5.0", "16.5.1", "15.5.31"]) {
		expect(atLeast(affected, minimumPatched)).toBe(false);
	}
	expect(atLeast("16.5.2", minimumPatched)).toBe(true);
	expect(atLeast("16.6.0", minimumPatched)).toBe(true);
	expect(atLeast("17.0.0", minimumPatched)).toBe(true);
});
