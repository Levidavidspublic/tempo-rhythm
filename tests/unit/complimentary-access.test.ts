import { describe, expect, test } from "bun:test";

const source = await Bun.file(
  new URL("../../insforge/migrations/20261213220000_tempo-complimentary-premium.sql", import.meta.url)
).text();

describe("verified session benefit", () => {
  test("membership stays private and provisioned once", () => {
    expect(source).toContain("REVOKE ALL ON SCHEMA launch_private FROM PUBLIC, anon, authenticated");
    expect(source).toContain("ENABLE ROW LEVEL SECURITY");
    expect(source).toContain("cardinality(digests) IS DISTINCT FROM 9");
    expect(source).toContain("count(DISTINCT x)");
    expect(source).toContain("Roster already provisioned");
    expect(source).not.toMatch(/[a-f0-9]{64}|@/);
  });

  test("check the current verified, admitted, active identity", () => {
    expect(source).toContain("u.id=auth.uid()");
    expect(source).toContain("u.email_verified IS TRUE");
    expect(source).toContain("g.approval_status='approved'");
    expect(source).toContain("g.deleted_at IS NULL");
    expect(source).toContain("lower(btrim(g.email))=lower(btrim(u.email))");
    expect(source).toContain("t.disabled_at IS NULL");
    expect(source).toContain("SET search_path = pg_catalog, pg_temp");
    expect(source).toContain("GRANT EXECUTE ON FUNCTION public.has_complimentary_premium() TO authenticated");
  });
});
