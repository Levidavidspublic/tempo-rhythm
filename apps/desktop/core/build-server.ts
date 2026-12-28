import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseServerAddress } from "./urls";

/** The one web address baked in at build time. Missing or invalid means the chooser stays. */
export function readBuildServer(folder: string): string | null {
	const path = join(folder, "server.json");
	if (!existsSync(path)) return null;
	try {
		const parsed = JSON.parse(readFileSync(path, "utf8")) as { server?: unknown };
		if (typeof parsed.server !== "string") return null;
		return parseServerAddress(parsed.server)?.origin ?? null;
	} catch {
		return null;
	}
}

export function aboutText(desktop: string, web: string): string {
	return `Desktop version: ${desktop}\nWeb version: ${web}`;
}

/** The web version the server reports. Health may send a version, otherwise the commit. */
export function webVersionFromHealth(body: unknown): string | null {
	if (!body || typeof body !== "object") return null;
	const record = body as { version?: unknown; commit?: unknown };
	if (typeof record.version === "string" && record.version.trim()) return record.version.trim();
	if (typeof record.commit === "string" && record.commit.trim()) return record.commit.trim();
	return null;
}
