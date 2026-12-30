import { expect, test } from "bun:test";

test("the domains rollback removes both objects without cascading into other features", async () => {
  const sql = await Bun.file("insforge/undo/20270102120500_domains.sql").text();
  expect(sql).toMatch(/drop function public\.domain_labels\(uuid\);/i);
  expect(sql).toMatch(/drop table public\.life_domains;/i);
});

test("graph migrations have matching undo files after the preview cutoff", async () => {
  for (const folder of ["migrations", "undo"]) {
    for (const name of ["20270102120500_domains", "20270102120600_domain-owner", "20270102120700_visible-fresh"]) {
      expect(await Bun.file(`insforge/${folder}/${name}.sql`).exists()).toBe(true);
    }
  }
});
