import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

function forbidden(sql: string) {
  // The service checks this word even inside a comment or a function.
  if (/\bset_config\b/i.test(sql)) return "set_config";

  // Ignore quoted semicolons and function bodies before splitting statements.
  const quoted = /--[^\r\n]*|\/\*[\s\S]*?\*\/|(\$\w*\$)[\s\S]*?\1|\b[Ee]'(?:\\[\s\S]|''|[^'\\])*'|'(?:''|[^'])*'|"(?:""|[^"])*"/g;
  const top = sql.replace(quoted, (token) => token.startsWith('"') ? "identifier" : " ");
  return top.split(";").map((s) => s.trim().replace(/\s+/g, " ")).find((s) =>
    /^(begin|commit|rollback|reset all|set (?:local |session )?(?:role|session authorization|search_path|statement_timeout)|(?:create|alter|drop) (?:role|database))\b/i.test(s)
    || (/^grant /i.test(s) && !/\bon\b/i.test(s))
  );
}

test("new migrations can run inside the service transaction", () => {
  const dir = join(import.meta.dir, "../../insforge/migrations");
  const failures = [];
  for (const file of readdirSync(dir).sort()) {
    if (!file.endsWith(".sql") || file.slice(0, 14) <= "20270102120200") continue;
    const problem = forbidden(readFileSync(join(dir, file), "utf8"));
    if (problem) failures.push({ file, problem });
  }
  expect(failures).toEqual([]);
});

test("reject transaction and administration statements but allow routine settings and object grants", () => {
  for (const sql of [
    "-- SET_CONFIG", "do $$ begin perform set_config('x','y',true); end $$",
    "BEGIN", "commit", "rollback", "set role someone", "set session authorization someone",
    "set search_path=public", "set statement_timeout = 0", "reset all", 'grant "on" to someone',
    ...["create", "alter", "drop"].flatMap((op) => [op + " role r", op + " database d"]),
  ]) expect(forbidden("select 1; /* next */ " + sql)).toBeDefined();
  expect(forbidden(`
    create function f() returns void language plpgsql set search_path=pg_catalog
      as $body$ begin perform 1; begin null; end; end $body$;
    select ';commit;', "a;rollback"; grant execute on function f() to someone;
  `)).toBeUndefined();
});
