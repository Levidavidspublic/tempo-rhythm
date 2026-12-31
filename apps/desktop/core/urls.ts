export const HOSTED_SERVER = "https://www.tempoflow.dev";
export const LOCAL_SCHEME = "tempo-shell";

const LOOPBACK = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

export function isLoopbackHost(hostname: string): boolean {
	return LOOPBACK.has(hostname.toLowerCase());
}

/** https anywhere, or http only on this same computer. */
export function parseServerAddress(raw: string): URL | null {
	const trimmed = raw.trim();
	if (!trimmed) return null;
	let url: URL;
	try {
		url = new URL(trimmed);
	} catch {
		return null;
	}
	if (url.username || url.password) return null;
	if (url.protocol === "https:") return url;
	if (url.protocol === "http:" && isLoopbackHost(url.hostname)) return url;
	return null;
}

export function originOf(url: URL): string {
	return url.origin;
}

export function isLocalShellUrl(raw: string): boolean {
	try {
		return new URL(raw).protocol === `${LOCAL_SCHEME}:`;
	} catch {
		return false;
	}
}

export function isAllowedInShell(raw: string, serverOrigin: string | null): boolean {
	if (isLocalShellUrl(raw)) return true;
	if (!serverOrigin) return false;
	try {
		return new URL(raw).origin === serverOrigin;
	} catch {
		return false;
	}
}

/** http(s) only. Other schemes stay closed. */
export function isSafeExternal(raw: string): boolean {
	try {
		const url = new URL(raw);
		return url.protocol === "https:" || url.protocol === "http:";
	} catch {
		return false;
	}
}

/** tempo://today and tempo:///today both become /today. */
export function pathFromTempoLink(raw: string): string | null {
	if (raw.includes("..") || raw.includes("\\")) return null;
	let url: URL;
	try {
		url = new URL(raw);
	} catch {
		return null;
	}
	if (url.protocol !== "tempo:") return null;
	const host = url.hostname;
	const path = url.pathname === "/" ? "" : url.pathname;
	const joined = host ? `/${host}${path}` : path || "/";
	if (joined.includes("..") || joined.includes("\\")) return null;
	const task = joined === "/tasks" && /^#task-[a-f0-9-]{36}$/i.test(url.hash) ? url.hash : "";
	return `${joined}${url.search}${task}`;
}

export function joinServerPath(server: URL, path: string): string {
	const base = server.origin;
	const clean = path.startsWith("/") ? path : `/${path}`;
	return `${base}${clean}`;
}

export function buildOrigin(value?: string): string {
  const url = parseServerAddress(value ?? HOSTED_SERVER);
  if (!url || url.pathname !== "/" || url.search || url.hash)
    throw new Error("TEMPO_DESKTOP_SERVER must be an HTTPS or loopback origin");
  return url.origin;
}

export function webVersionFromHealth(health: unknown): string | null {
  if (!health || typeof health !== "object" || ("ok" in health && health.ok !== true)) return null;
  const { version, revision, commit } = health as Record<string, unknown>;
  for (const value of [version, revision, commit]) {
    if (typeof value === "string" && /^[a-zA-Z0-9._-]{1,64}$/.test(value.trim())) return value.trim();
  }
  return null;
}

export function webVersion(health: unknown): string {
  return webVersionFromHealth(health) ?? "unavailable";
}
