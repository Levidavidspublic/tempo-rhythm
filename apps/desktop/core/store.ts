import { createHash, randomUUID } from "node:crypto";
import { renameSync, unlinkSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export type WindowPlace = {
  width: number;
  height: number;
  x?: number;
  y?: number;
};

export type ShellStore = {
  serverUrl: string | null;
  window: WindowPlace;
  shortcut: string | null;
  installVersion?: string;
  announcedVersion?: string;
  lastUpdateCheck: number;
};

const DEFAULTS: ShellStore = {
  serverUrl: null,
  window: { width: 1100, height: 760 },
  shortcut: "CommandOrControl+Shift+Space",

  lastUpdateCheck: 0,
};

export function storePath(userData: string): string {
  return join(userData, "shell.json");
}

export function readStore(userData: string): ShellStore {
  const path = storePath(userData);
  if (!existsSync(path)) return { ...DEFAULTS, window: { ...DEFAULTS.window } };
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as Partial<ShellStore>;
    return {
      ...DEFAULTS,
      ...parsed,
      window: { ...DEFAULTS.window, ...(parsed.window ?? {}) },
    };
  } catch {
    return { ...DEFAULTS, window: { ...DEFAULTS.window } };
  }
}

export function writeStore(userData: string, store: ShellStore): void {
  const path = storePath(userData);
  mkdirSync(dirname(path), { recursive: true });
  atomicWrite(path, Buffer.from(JSON.stringify(store)));
}

export function atomicWrite(path: string, data: Buffer) {
  const tmp = `${path}.${randomUUID()}`;
  writeFileSync(tmp, data, { mode: 0o600, flag: "wx", flush: true });
  renameSync(tmp, path);
}

// Keep the original occurrence hash so an update recognizes existing history.
export function reminderKey(server: string, person: string, id: string, dueAt: number | null) {
  return createHash("sha256").update(JSON.stringify([server, person, id, dueAt])).digest("hex");
}

export function reminderHistory(dir: string, clock = () => Date.now()) {
  const path = join(dir, "reminders.json");
  const limit = 1024;
  const lifetime = 30 * 86400000;
  const hash = /^[a-f0-9]{64}$/;
  type Entry = { shown: number; waitingFor?: string; retryAt?: number };
  const entries = new Map<string, Entry>();
  let listed = new Map<string, string>();
  let unsaved = false;

  try {
    const rows = JSON.parse(readFileSync(path, "utf8"));
    if (Array.isArray(rows)) {
      for (const row of rows.slice(-limit)) {
        if (!Array.isArray(row) || typeof row[0] !== "string" || !hash.test(row[0]) ||
            !Number.isSafeInteger(row[1]) || row[1] < 0) continue;
        const scope = row[2];
        if (row.length === 2 || (row.length === 3 && typeof scope === "string" && hash.test(scope)))
          entries.set(row[0], { shown: row[1], waitingFor: scope });
        if (row.length === 4 && (scope === null || (typeof scope === "string" && hash.test(scope))) &&
            Number.isSafeInteger(row[3]) && row[3] > 0)
          entries.set(row[0], { shown: row[1], waitingFor: scope ?? undefined, retryAt: row[3] });
      }
    }
  } catch {
    // A new or unreadable history starts empty.
  }

  function save() {
    const tmp = `${path}.tmp`;
    try {
      // Clean a previous interruption. Exclusive creation never follows a link.
      if (existsSync(tmp)) unlinkSync(tmp);
      const rows = Array.from(entries, ([key, { shown, waitingFor, retryAt }]) =>
        retryAt ? [key, shown, waitingFor ?? null, retryAt] : waitingFor ? [key, shown, waitingFor] : [key, shown]);
      writeFileSync(tmp, JSON.stringify(rows), { mode: 0o600, flag: "wx", flush: true });
      renameSync(tmp, path);
      unsaved = false;
    } catch {
      unsaved = true;
      try { unlinkSync(tmp); } catch { /* Missing or read-only. */ }
    }
  }

  // Only a successful inbox response can retire another occurrence in
  // this account. Promote old two-column records before applying any age rule.
  function waiting(server: string, person: string, items: [string, number | null][]) {
    const scope = createHash("sha256").update(JSON.stringify([server, person])).digest("hex");
    listed = new Map(items.map(([id, due]) => [reminderKey(server, person, id, due), scope]));
    for (const [key, entry] of entries) {
      if (listed.has(key)) {
        if (entry.waitingFor !== scope) {
          entry.waitingFor = scope;
          unsaved = true;
        }
      } else if (entry.waitingFor === scope) {
        if (entry.shown <= clock() - lifetime) entries.delete(key);
        else entry.waitingFor = undefined;
        unsaved = true;
      }
    }
    if (unsaved) save();
    return listed;
  }

  function record(server: string, person: string, id: string, dueAt: number | null) {
    const key = reminderKey(server, person, id, dueAt);
    const previous = entries.get(key);
    if (previous && !previous.retryAt && (previous.waitingFor || previous.shown > clock() - lifetime)) return false;
    put(key);
    return true;
  }

  function put(key: string, retryAt?: number) {
    const previous = entries.get(key);
    if (!previous && entries.size >= limit) {
      let oldest: string | undefined;
      let gone: string | undefined;
      for (const [candidate, entry] of entries) {
        if (!oldest || entry.shown < entries.get(oldest)!.shown) oldest = candidate;
        if (!entry.waitingFor && (!gone || entry.shown < entries.get(gone)!.shown)) gone = candidate;
      }
      entries.delete((gone ?? oldest)!);
    }
    entries.set(key, { shown: clock(), waitingFor: listed.get(key) ?? previous?.waitingFor, retryAt });
    save();
  }

  return Object.assign(record, {
    waiting,
    has: (key: string) => entries.has(key) && !entries.get(key)?.retryAt,
    hold: (key: string, until: number) => put(key, until),
    retryAt: (key: string) => entries.get(key)?.retryAt,
    pauseUntil: () => Math.max(0, ...Array.from(entries.values(), entry => entry.retryAt ?? 0)),
    forget(key: string) {
      if (entries.delete(key)) save();
    },
  });
}
