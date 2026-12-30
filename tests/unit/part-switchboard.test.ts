import { expect, test } from "bun:test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { NextRequest } from "next/server";
import { audit, checkSource, sources } from "../../apps/web/lib/parts/switchboard/audit";
import { names, parts, report } from "../../apps/web/lib/parts/switchboard/catalog";
import { proofs, record } from "../../apps/web/lib/parts/switchboard/proofs";
import { ownerPage } from "../../apps/web/lib/server/ops/parts/switchboard";
import { tempoWaveColors, tempoWaveColorsDark } from "../../packages/ui/src/theme/tokens";

const flag = "NEXT_PUBLIC_TEMPO_PART_SWITCHBOARD";
const identity = {
  user: { id: "sample-owner", email: "sample@example.org", emailVerified: true },
  gate: { user_id: "sample-owner", is_active: true, deleted_at: null, approval_status: "approved" },
};
const env = { TEMPO_SWITCHBOARD_OWNER_ID: identity.user.id, INSFORGE_API_KEY: "private-example-only" };
const access = { identity: async () => identity, admin: async () => true };
const request = (query = "") => ({
  nextUrl: new URL("https://example.org/switchboard" + query), headers: new Headers(),
}) as NextRequest;

test("the source and switchboard agree", () => {
  expect(new Set(parts.map(part => part.flag)).size).toBe(parts.length);
});

const paths = sources();
for (let start = 0; start < paths.length; start += 40) {
  const batch = paths.slice(start, start + 40);
  test("source coverage from " + batch[0], () => {
    expect(checkSource(batch)).toEqual([]);
  });
}

test("build metadata needs no owner setting, but similar names still require a table entry", () => {
  expect(audit("apps/web/components/parts/feedback/Feedback.tsx", `
    process.env.TEMPO_BUILD_REVISION?.slice(0, 12);
    process.env["TEMPO_BUILD_PARTS"];
    process.env.TEMPO_BUILD_OTHER;`)).toEqual(["TEMPO_BUILD_OTHER"]);
  expect(names(parts)).not.toContain("TEMPO_BUILD_REVISION");
  expect(names(parts)).not.toContain("TEMPO_BUILD_PARTS");
});

test("missing switch and per-part settings fail the check", () => {
  expect(audit("apps/web/proxy.ts", "process.env.NEXT_PUBLIC_TEMPO_PART_NEW")).toEqual(["NEXT_PUBLIC_TEMPO_PART_NEW"]);
  expect(audit("apps/web/lib/server/ops/parts/feedback.ts", `
    const config = process.env;
    const { NEW_ID: account } = config;
    config["NEW_TOKEN"]; process.env.NEW_KEY; env.INSFORGE_API_KEY;`)).toEqual(["NEW_ID", "NEW_TOKEN", "NEW_KEY"]);
  expect(audit("apps/web/components/parts/feedback/Form.tsx", "process.env[chosen]")).toEqual(["dynamic environment lookup"]);
  expect(audit("apps/web/lib/parts/feedback/model.ts", "Bun.env.NEW_ID; (process.env as any).NEW_KEY")).toEqual(["NEW_ID", "NEW_KEY"]);
});

test("only exact flags count, blank settings are unset, and values stay private", () => {
  const rows = report({ ...env, [flag]: "true", TEMPO_SURFACE: "  " });
  expect(rows.every(row => !row.on)).toBe(true);
  expect(rows[0].checks.find(c => c.name === "TEMPO_SURFACE")?.set).toBe(false);
  expect(rows[0].checks.find(c => c.name === "INSFORGE_API_KEY")?.set).toBe(true);
  expect(JSON.stringify(rows)).not.toContain("private-example");
  const list = names(rows).trim().split("\n");
  expect(list).toEqual([...new Set(rows.flatMap(r => [r.flag, ...r.settings]))].sort());
  expect(list).not.toContain("TEMPO_FEEDBACK_RESEARCH_ID");
});

test("off, missing owner, another admin, revoked, agent and ordinary person are denied", async () => {
  for (const req of [request(), request("?names")]) {
    const responses = await Promise.all([
      ownerPage(req, [], env, access),
      ownerPage(req, [flag], {}, access),
      ownerPage(req, [flag], { TEMPO_SWITCHBOARD_OWNER_ID: "another" }, access),
      ownerPage(req, [flag], env, { ...access, identity: async () => null }),
      ownerPage(req, [flag], env, { ...access, admin: async () => false }),
      ...[{ approval_status: "revoked" }, { legacy_convex_id: "agent:practice" }, { is_active: false }].map(change =>
        ownerPage(req, [flag], env, { ...access, identity: async () => ({ ...identity, gate: { ...identity.gate, ...change } }) })),
    ]);
    for (const response of responses) {
      expect(response.status).toBe(404);
      expect(await response.text()).toBe("");
    }
  }
});

test("the standalone page supplies Tempo colours for both schemes without global CSS", async () => {
  const html = await (await ownerPage(request(), [flag], env, access)).text();
  const [day, night] = html.split("@media(prefers-color-scheme:dark)");
  for (const [css, palette] of [[day, tempoWaveColors], [night, tempoWaveColorsDark]] as const) {
    expect(css).toContain(`--tp-paper:${palette.paper}`);
    expect(css).toContain(`--tp-ink:${palette.ink}`);
    expect(css).toContain(`--tp-accent:${palette.accent}`);
    expect(css).toContain(`--tp-on-accent:${palette.onAccent}`);
  }
  expect(html).toContain("background:var(--tp-paper)");
  expect(html).toContain("color:var(--tp-on-accent)");
  expect(html).toContain('fill="var(--tp-paper)"');
});

test("the owner sees the build snapshot and a private names-only download", async () => {
  const result = await ownerPage(request(), [flag], env, access);
  expect(result.headers.get("cache-control")).toContain("no-store");
  const html = await result.text();
  expect(html).toContain("1 of " + parts.length);
  expect(html).not.toContain("private-example");
  expect(html).not.toContain(identity.user.id);
  const download = await ownerPage(request("?names"), [flag], env, access);
  expect(await download.text()).toBe(names(parts));
  const failed = await ownerPage(request(), [flag], env, { ...access, admin: async () => { throw Error("private-example"); } });
  expect(failed.status).toBe(503);
  expect(await failed.text()).not.toContain("private-example");
});

test("proof survives reload and only fixed results can be published", async () => {
  const dir = await mkdtemp(join(tmpdir(), "switchboard-"));
  await record(dir, flag, "pass");
  expect((await proofs(dir))[flag]).toStartWith("Passed");
  await record(dir, flag, "fail");
  expect((await proofs(dir))[flag]).toStartWith("Failed");
  await expect(record(dir, "../other", "pass")).rejects.toThrow();
  await expect(record(dir, flag, "free text")).rejects.toThrow();
  await writeFile(join(dir, flag + ".txt"), "private-example");
  expect((await proofs(dir))[flag]).toBe("Check unavailable");
});
