import { createHash, randomUUID } from "node:crypto";
import { renameSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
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

// One bounded profile file across updates. Neither message text nor account
// identifiers are needed to recognize a previously delivered occurrence.
export function reminderHistory(dir: string, clock = Date.now) {
  const path = join(dir, "reminders.json");
  const limit = 1024;
  const lifetime = 30 * 86400000;
  const entries = new Map<string, number>();
  function prune(now: number) {
    for (const [key, shown] of entries) {
      if (shown <= now - lifetime || shown > now) entries.delete(key);
    }
    while (entries.size > limit) entries.delete(entries.keys().next().value!);
  }
  try {
    const rows = JSON.parse(readFileSync(path, "utf8"));
    if (Array.isArray(rows)) {
      for (const row of rows.slice(-limit)) {
        if (Array.isArray(row) && row.length === 2 && typeof row[0] === "string" &&
            /^[a-f0-9]{64}$/.test(row[0]) && Number.isSafeInteger(row[1])) entries.set(row[0], row[1]);
      }
      prune(clock());
    }
  } catch {
    // A new or unreadable history starts empty.
  }
  return (server: string, person: string, id: string, dueAt: number | null) => {
    const key = createHash("sha256").update(JSON.stringify([server, person, id, dueAt])).digest("hex");
    const now = clock();
    prune(now);
    if (entries.has(key)) return false;
    entries.set(key, now);
    prune(now);
    try {
      atomicWrite(path, Buffer.from(JSON.stringify([...entries])));
    } catch {
      // A full or read-only disk still permits delivery and in-memory deduplication.
    }
    return true;
  };
}
