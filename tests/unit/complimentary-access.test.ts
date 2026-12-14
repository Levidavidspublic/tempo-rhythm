import { describe, expect, test } from "bun:test";

const source = await Bun.file(
  new URL("../../insforge/migrations/20261213220000_tempo-complimentary-premium.sql", import.meta.url)
).text();

describe("verified session benefit", () => {
  test("membership stays private and provisioned once", () => {
    expect(source).not.toContain("CREATE SCHEMA");
    expect(source).toContain("CREATE TABLE public.complimentary_testers");
    expect(source).toContain("REVOKE ALL ON public.complimentary_testers FROM PUBLIC, anon, authenticated");
    expect(source).toContain(
      "REVOKE ALL ON FUNCTION public.provision_complimentary_testers(text[]) FROM PUBLIC, anon, authenticated"
    );
    expect(source).not.toMatch(/create\s+policy/i);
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
    expect(source).toContain("g.user_id=u.id");
    expect(source).toContain("nullif(btrim(u.email), ''");
    expect(source).toContain("sha256(convert_to(lower(btrim(u.email))");
    expect(source).not.toContain("g.email");
    expect(source).toContain("t.disabled_at IS NULL");
    expect(source).toContain("SET search_path = pg_catalog, pg_temp");
    expect(source).toContain("GRANT EXECUTE ON FUNCTION public.has_complimentary_premium() TO authenticated");
  });
});
