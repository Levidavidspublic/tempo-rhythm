import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkComments, checkHistory } from "../../scripts/migration-history";

test("InsForge migrations keep comments between statements and match their fingerprints", () => {
  checkHistory();
});

test("comments in SQL statements point to the file, line and fix", () => {
  for (const comment of ["-- title", "/* title */"]) {
    expect(() => checkComments(`create table cards (\n  ${comment}\n  title text);`, "cards.sql"))
      .toThrow("cards.sql:2: Move the comment directly above the SQL statement.");
  }
});

test("quoted semicolons and comment markers belong to the statement", () => {
  const sql = String.raw`-- before
    select 'it''s;--', "a"";/*", E'it\'s;--', a$dollar$;
    /* between /* nested */ statements */
    do $$ begin -- body
      perform ';'; end $$;
    do $body_1$ begin /* body */ perform $$;--$$; end $body_1$;`;
  checkComments(sql, "quoted.sql");
  expect(() => checkComments(sql.slice(0, -1) + " -- outside", "quoted.sql")).toThrow("Move the comment");
});

test("adding a fingerprint never overwrites a changed or removed migration", () => {
  const root = mkdtempSync(join(tmpdir(), "migration-history-"));
  try {
    const dir = join(root, "migrations");
    mkdirSync(dir);
    const manifest = join(root, "migrations.sha256");
    const first = join(dir, "20261201000000_first.sql");
    const second = join(dir, "20261202000000_second.sql");
    const sql = "select 1;\n";
    writeFileSync(first, sql);
    writeFileSync(manifest, new Bun.CryptoHasher("sha256").update(sql).digest("hex") + "  20261201000000_first.sql\n");
    const original = readFileSync(manifest, "utf8");
    checkHistory(root);
    writeFileSync(second, "select 2;");
    expect(() => checkHistory(root)).toThrow("Missing fingerprint");
    writeFileSync(first, "Select 1;\n");
    expect(() => checkHistory(root)).toThrow("Changed migration");
    expect(() => checkHistory(root, true)).toThrow("Changed migration");
    renameSync(first, join(root, "removed.sql"));
    expect(() => checkHistory(root)).toThrow("Removed migration");
    expect(() => checkHistory(root, true)).toThrow("Removed migration");
    expect(readFileSync(manifest, "utf8")).toBe(original);
    writeFileSync(first, sql);
    checkHistory(root, true);
    checkHistory(root);
    expect(readFileSync(manifest, "utf8")).toStartWith(original);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
