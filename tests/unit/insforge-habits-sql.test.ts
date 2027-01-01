import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const migration = readFileSync(
  new URL("../../insforge/migrations/20261127070000_tempo-habits.sql", import.meta.url),
  "utf8"
);

describe("canonical InsForge habits migration", () => {
  test("defines only explicit select, insert and update policies per table", () => {
    const policies = [...migration.matchAll(/\bcreate\s+policy\b[^;]+;/gi)];
    expect(
      policies.map(([policy]) => policy.match(/\bfor\s+(\w+)/i)?.[1]?.toLowerCase()).sort()
    ).toEqual(["insert", "insert", "select", "select", "update", "update"]);
  });

  test("does not define a realtime policy", () => {
    expect(migration).not.toMatch(/\b(?:create|alter)\s+policy\b[^;]+\bon\s+"?realtime"?\s*\./i);
  });

  test("orders the habits key and the check-in foreign key by owner first", () => {
    expect(migration).toMatch(/\bunique\s*\(\s*user_id\s*,\s*id\s*\)/i);
    expect(migration).toMatch(
      /\bforeign\s+key\s*\(\s*user_id\s*,\s*habit_id\s*\)\s+references\s+public\.habits\s*\(\s*user_id\s*,\s*id\s*\)/i
    );
  });
});

describe("a ticked day stays ticked while its count goes up", () => {
  const read = (path: string) => readFileSync(new URL("../../insforge/" + path, import.meta.url), "utf8");
  const body = (sql: string) => {
    const [text, ...others] = [...sql.matchAll(/^create (?:or replace )?function public\.flow_habits\([\s\S]*?^end \$\$;$/gm)]
      .map(([found]) => found.replace("create or replace function", "create function").split("\n"));
    expect(others).toEqual([]);
    return text ?? [];
  };
  const amounts = body(read("migrations/20261226100000_habits-amounts.sql"));
  const keep = read("migrations/20261227120000_habits-keep-tick.sql");
  const undo = read("undo/habits_keep-tick.sql");

  test("the migration changes two lines of flow_habits, and its undo none", () => {
    const next = body(keep);
    expect(next).toHaveLength(amounts.length);
    expect(next.flatMap((line, i) => (line === amounts[i] ? [] : [[amounts[i]?.trim(), line.trim()]]))).toEqual([
      ["before_count := coalesce(prev.total,case when tick.id is null then 0 else target end);",
        "before_count := coalesce(prev.total,case when tick.id is null then 0 else 1 end);"],
      ["done_after := coalesce(done_after,n>=target);",
        "done_after := coalesce(done_after,n>=target or (tick.id is not null and n>=greatest(prev.total,1)));"],
    ]);
    expect(body(undo)).toEqual(amounts);
  });

  function onlyHabits(sql: string) {
    const definition = /^create or replace function public\.flow_habits\([^;]*? as \$\$(?:(?!\$\$)[\s\S])*?^end \$\$;$/m.exec(sql);
    return !!definition && sql.replace(definition[0], "").replace(/--[^\n]*/g, "").trim() === "";
  }

  test("both hold only that function, so its rights stay", () => {
    for (const sql of [keep, undo]) {
      expect(onlyHabits(sql)).toBe(true);
      expect(onlyHabits(sql + "select 1;\n")).toBe(false);
      expect(onlyHabits(sql + "do $$ begin null;\nend $$;\n")).toBe(false);
    }
  });
});
