import { expect, test } from "bun:test";

test("the domains rollback removes both objects without cascading into other features", async () => {
  const sql = await Bun.file("insforge/undo/20261228170000_domains.sql").text();
  expect(sql).toMatch(/drop function public\.domain_labels\(uuid\);/i);
  expect(sql).toMatch(/drop table public\.life_domains;/i);
});
