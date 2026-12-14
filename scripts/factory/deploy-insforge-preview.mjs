// Use the same backend endpoints as @insforge/cli 0.2.8. The project key
// stays in the step environment and Authorization headers.
import { reconcileHistory } from "./reconcile-insforge-history.mjs";
import { createHash } from "node:crypto";
import { lstat, readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { matchesAppliedSql } from "./insforge-migration-content.mjs";
import { productionBackend } from "./hostinger-release.mjs";

class DeployError extends Error {}

function previewOrigin() {
  const { INSFORGE_API_BASE_URL, INSFORGE_API_KEY, INSFORGE_PREVIEW_ORIGIN } = process.env;
  if (!INSFORGE_API_BASE_URL || !INSFORGE_API_KEY || !INSFORGE_PREVIEW_ORIGIN) {
    throw new DeployError("Missing required InsForge connection or preview origin configuration.");
  }
  const expected = URL.parse(INSFORGE_PREVIEW_ORIGIN);
  const configured = URL.parse(INSFORGE_API_BASE_URL);
  if (!expected || expected.protocol !== "https:" || expected.origin !== INSFORGE_PREVIEW_ORIGIN ||
      !configured || configured.href !== expected.href) {
    throw new DeployError("InsForge connection does not match the independently configured preview origin.");
  }
  return expected.origin;
}

async function request(origin, path, method = "GET", data, allow = [], apiKey = process.env.INSFORGE_API_KEY) {
  const response = await fetch(new URL(path, origin), {
    method,
    redirect: "error",
    signal: AbortSignal.timeout(60_000),
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  if (!response.ok && !allow.includes(response.status)) {
    throw new DeployError(`InsForge ${method} request failed with HTTP ${response.status}.`);
  }
  return response;
}

async function migrationPlan(origin, apiKey, target = "preview") {
  const endpoint = "/api/database/migrations";
  const { migrations } = await (await request(origin, endpoint, "GET", undefined, [], apiKey)).json();
  if (!Array.isArray(migrations) || migrations.some((row) =>
    !row || !/^\d{14}$/.test(row.version) || typeof row.name !== "string" ||
    !Array.isArray(row.statements) || row.statements.length === 0 ||
    row.statements.some((statement) => typeof statement !== "string")
  )) {
    throw new DeployError(`Unexpected ${target} migration ledger.`);
  }
  const applied = new Map(migrations.map((migration) => [migration.version, migration]));
  if (applied.size !== migrations.length) {
    throw new DeployError(`Duplicate version in the ${target} migration ledger.`);
  }
  const latest = [...applied.keys()].sort().at(-1) ?? "";
  const pending = [];
  const sources = [];
  const files = await readdir("migrations", { withFileTypes: true });
  for (const entry of files.sort((left, right) => left.name.localeCompare(right.name))) {
    const file = entry.name;
    const match = /^(\d{14})_([a-z0-9-]+)\.sql$/.exec(file);
    if (!match || !entry.isFile()) {
      throw new DeployError("Invalid migration filename or file type.");
    }
    const [, version, name] = match;
    const sql = await readFile(join("migrations", file), "utf8");
    if (!sql.trim()) throw new DeployError(`Empty migration: ${version}.`);
    sources.push({ version, name, sql });
  }
  const manifest = reconcileHistory(target, applied, sources);
  const seen = new Set(manifest.verified);
  for (const { version, name, sql } of manifest.files) {
    if (seen.has(version)) {
      throw new DeployError(`Duplicate migration version: ${version}.`);
    }
    seen.add(version);
    const existing = applied.get(version);
    if (existing) {
      if (name !== existing.name || !matchesAppliedSql(sql, existing.statements)) {
        throw new DeployError(`Local SQL differs from the ${target} ledger for migration ${version}.`);
      }
      continue;
    }
    if (version < latest) {
      throw new DeployError(`Unapplied migration ${version} predates ${target} history head ${latest}.`);
    }
    pending.push({ version, name, sql });
  }
  // Like the CLI, allow applied history that predates repository tracking. It
  // still sets the ordering floor for pending migrations.
  const remoteOnly = [...applied.keys()].filter((version) => !seen.has(version)).length;
  return { endpoint, pending, applied: applied.size, remoteOnly };
}

async function functionSources() {
  const entries = await readdir("functions", { withFileTypes: true }).catch((error) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  const sources = [];
  for (const entry of entries.filter((item) => item.isDirectory())) {
    let code;
    try {
      const path = join("functions", entry.name, "index.ts");
      if (!(await lstat(path)).isFile()) {
        throw new DeployError("Invalid edge function source file type.");
      }
      code = await readFile(path, "utf8");
    } catch (error) {
      if (error.code === "ENOENT") continue;
      throw error;
    }
    if (!/^[a-z0-9-]+$/.test(entry.name) || !code.trim()) {
      throw new DeployError("Invalid edge function source.");
    }
    sources.push({ slug: entry.name, code });
  }
  return sources;
}

async function deployFunction(origin, { slug, code }) {
  const path = `/api/functions/${encodeURIComponent(slug)}`;
  const exists = (await request(origin, path, "GET", undefined, [404])).status !== 404;
  const data = { code, status: "active" };
  let result;
  if (!exists) {
    result = await request(origin, "/api/functions", "POST", { slug, name: slug, ...data }, [409]);
  }
  if (exists || result.status === 409) {
    result = await request(origin, path, "PUT", data);
  }
  const { success, deployment, function: deployed } = await result.json();
  if (success !== true || deployment?.status !== "success" ||
      deployed?.slug !== slug || deployed.status !== "active") {
    throw new DeployError(`InsForge did not confirm a successful edge function deployment: ${slug}.`);
  }
}

async function deployPreview() {
  const origin = previewOrigin();
  const [{ endpoint, applied, pending, remoteOnly }, sources] = await Promise.all([
    migrationPlan(origin),
    functionSources(),
  ]);
  console.log(
    `Preview migrations applied: ${applied} (${remoteOnly} remote-only). ` +
    `Pending: ${pending.length}. Edge functions: ${sources.length}.`
  );
  for (const migration of pending) {
    const { version, name, statements } = await (await request(origin, endpoint, "POST", migration)).json();
    if (version !== migration.version || name !== migration.name || !Array.isArray(statements) ||
        !matchesAppliedSql(migration.sql, statements)) {
      throw new DeployError(`InsForge did not confirm migration ${migration.version}.`);
    }
    console.log(`Applied preview migration ${version}.`);
  }
  for (const source of sources) await deployFunction(origin, source);
  console.log(`Preview deploy complete. Edge functions deployed: ${sources.length}.`);
}

// Production never deploys functions. Require the exact tracked history, even
// though ordinary preview deploys tolerate pre-repository receipts.
async function strictPlan(origin, apiKey, target) {
  const plan = await migrationPlan(origin, apiKey, target);
  if (plan.remoteOnly || (!plan.applied && !plan.pending.length)) {
    throw new DeployError(`Unexpected or empty ${target} migration history.`);
  }
  return plan;
}

async function verifyPreview() {
  const origin = previewOrigin();
  if (origin === productionBackend) throw new DeployError("Preview must be separate from production.");
  const plan = await strictPlan(origin, process.env.INSFORGE_API_KEY, "preview");
  if (plan.pending.length) throw new DeployError("Preview migrations are not current.");
}

// This one-time operation is separate from migrations. Do not write roster
// material into the migration ledger, workflow inputs, outputs or errors.
const rosterQuery = `SELECT count(*)::integer AS total,
  count(disabled_at)::integer AS disabled,
  CASE WHEN count(*) = 9 THEN array_agg(email_digest) END AS digests
  FROM public.complimentary_testers`;
const provisionQuery = `SELECT public.provision_complimentary_testers(
  ARRAY[$1,$2,$3,$4,$5,$6,$7,$8,$9]::text[])`;

async function rosterQueryRows(origin, key, query, params = []) {
  const response = await request(origin, "/api/database/advance/rawsql", "POST", { query, params }, [], key);
  const { rows } = await response.json();
  if (!Array.isArray(rows) || rows.length !== 1) throw new DeployError("Invalid roster receipt.");
  return rows[0];
}

function validDigest(value) {
  return typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
}

async function readRoster(origin, key, commitment) {
  const { total, disabled, digests } = await rosterQueryRows(origin, key, rosterQuery);
  if (total === 0 && disabled === 0 && digests === null) return null;
  if (total !== 9 || disabled !== 0 || !Array.isArray(digests) || digests.length !== 9 ||
      !digests.every(validDigest) || new Set(digests).size !== 9) {
    throw new DeployError("Invalid or disabled roster.");
  }
  const actual = createHash("sha256").update(digests.sort().join("\n")).digest("hex");
  if (actual !== commitment) throw new DeployError("Roster mismatch.");
  return digests;
}

async function productionRoster(origin, key, mode) {
  const commitment = process.env.TEMPO_ROSTER_COMMITMENT;
  const preview = previewOrigin();
  const previewKey = process.env.INSFORGE_API_KEY;
  if (!validDigest(commitment) || preview === origin || !previewKey.trim() || previewKey === key) {
    throw new DeployError("Invalid roster configuration.");
  }
  await verifyPreview();
  const plan = await strictPlan(origin, key, "production");
  if (plan.pending.length) throw new DeployError("Production migrations are not current.");

  const approved = await readRoster(preview, previewKey, commitment);
  if (!approved) throw new DeployError("Missing preview roster.");
  if (!(await readRoster(origin, key, commitment))) {
    if (mode !== "roster-apply") throw new DeployError("Missing production roster.");
    // The function takes an exclusive lock and rejects any nonempty table.
    await rosterQueryRows(origin, key, provisionQuery, approved);
    if (!(await readRoster(origin, key, commitment))) throw new DeployError("Missing roster receipt.");
  }
  console.log("Verified nine enabled production testers against the approved preview roster.");
}

async function productionMigrations() {
  const {
    INSFORGE_PRODUCTION_ORIGIN: origin,
    INSFORGE_PRODUCTION_API_KEY: key,
    INSFORGE_PRODUCTION_MODE: mode = "plan",
  } = process.env;
  if (origin !== productionBackend || !key?.trim()) {
    throw new DeployError("Production InsForge connection is missing or unpinned.");
  }
  if (mode === "roster-verify" || mode === "roster-apply") {
    try {
      return await productionRoster(origin, key, mode);
    } catch {
      // Provider and parsing errors may include query arguments or response bodies.
      throw new DeployError("Roster verification failed. Check configuration, history and roster state.");
    }
  }
  if (!["plan", "apply"].includes(mode)) throw new DeployError("Invalid production mode.");
  const plan = await strictPlan(origin, key, "production");
  console.log(`Production migrations applied: ${plan.applied}. Pending: ${plan.pending.length}.`);
  if (mode === "plan") return;
  for (const [index, migration] of plan.pending.entries()) {
    const response = await request(origin, plan.endpoint, "POST", migration, [], key);
    const { version, name, statements } = await response.json();
    if (version !== migration.version || name !== migration.name ||
        !Array.isArray(statements) || !statements.length ||
        !matchesAppliedSql(migration.sql, statements)) {
      throw new DeployError(`InsForge did not confirm migration ${migration.version}.`);
    }
    const actual = await strictPlan(origin, key, "production");
    if (actual.applied !== plan.applied + index + 1 ||
        actual.pending[0]?.version !== plan.pending[index + 1]?.version) {
      throw new DeployError("Unexpected production history after apply.");
    }
    console.log(`Verified production migration ${version}.`);
  }
}

export async function main() {
  switch (process.env.INSFORGE_TARGET ?? "preview") {
    case "preview": return deployPreview();
    case "verify-preview": return verifyPreview();
    case "production": return productionMigrations();
    default: throw new DeployError("Invalid InsForge target.");
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await main();
  } catch (error) {
    console.error(error instanceof DeployError ? error.message :
      "InsForge deploy failed during a network, file, or response operation.");
    process.exitCode = 1;
  }
}
