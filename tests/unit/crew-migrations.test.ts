import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dir, "../../insforge");
const migrations = readdirSync(resolve(root, "migrations"));
const read = (file: string) => readFileSync(resolve(root, file), "utf8");

for (const [step, functions] of Object.entries({
  crew: ["crew", "crew_tick"],
  "crew-history": ["crew_history"],
  "crew-recipients": ["crew_limit", "crew_search"],
  "crew-allowlist": ["crew_member", "crew_journal"],
})) {
  test(`${step} has a migration, rollback and SQL exercise for each entry point`, () => {
    const matches = migrations.filter((file) => file.endsWith(`_${step}.sql`));
    expect(matches).toHaveLength(1);
    expect(Number(matches[0].split("_")[0])).toBeGreaterThan(20261230130000);
    const migration = read("migrations/" + matches[0]);
    const undo = read(`undo/${step}.sql`);
    const fixture = read(`tests/${step}.sql`);
    for (const name of functions) {
      expect(migration).toContain(`function public.${name}(`);
      expect(undo).toContain(`drop function public.${name}(`);
      expect(fixture).toContain(`public.${name}(`);
    }
  });
}
