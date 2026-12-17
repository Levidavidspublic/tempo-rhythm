import { expect, test } from "bun:test";
import { readdirSync } from "node:fs";

test("InsForge migrations contain only regular SQL files with unique versions", () => {
  const directory = new URL("../../insforge/migrations/", import.meta.url);
  const versions = new Set<string>();

  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    expect(entry.isFile(), entry.name).toBe(true);
    expect(entry.name).toMatch(/^\d{14}_[a-z0-9-]+\.sql$/);

    const version = entry.name.slice(0, 14);
    expect(versions.has(version), entry.name).toBe(false);
    versions.add(version);
  }
});
