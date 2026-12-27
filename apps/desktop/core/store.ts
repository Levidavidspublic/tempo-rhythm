import { randomUUID } from "node:crypto";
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
