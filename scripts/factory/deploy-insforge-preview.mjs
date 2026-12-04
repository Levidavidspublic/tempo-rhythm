// Use the same backend endpoints as @insforge/cli 0.2.8. The project key
// stays in the step environment and Authorization headers.
import { lstat, readFile, readdir } from "node:fs/promises";
import { join } from "node:path";

class PreviewDeployError extends Error {}

function previewOrigin() {
  const { INSFORGE_API_BASE_URL, INSFORGE_API_KEY, INSFORGE_PREVIEW_ORIGIN } = process.env;
  if (!INSFORGE_API_BASE_URL || !INSFORGE_API_KEY || !INSFORGE_PREVIEW_ORIGIN) {
    throw new PreviewDeployError("Missing required InsForge connection or preview origin configuration.");
  }
  const expected = URL.parse(INSFORGE_PREVIEW_ORIGIN);
  const configured = URL.parse(INSFORGE_API_BASE_URL);
  if (!expected || expected.protocol !== "https:" || expected.origin !== INSFORGE_PREVIEW_ORIGIN ||
      !configured || configured.href !== expected.href) {
    throw new PreviewDeployError("InsForge connection does not match the independently configured preview origin.");
  }
  return expected.origin;
}

async function request(origin, path, method = "GET", data, allow = []) {
  const response = await fetch(new URL(path, origin), {
    method,
    redirect: "error",
    signal: AbortSignal.timeout(60_000),
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.INSFORGE_API_KEY}`,
    },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  if (!response.ok && !allow.includes(response.status)) {
    throw new PreviewDeployError(`InsForge ${method} request failed with HTTP ${response.status}.`);
  }
  return response;
}

function skipInterstatementText(sql) {
  return sql.replace(/^(?:\s+|--[^\r\n]*(?:\r?\n|$)|\/\*[^]*?\*\/)*/u, "");
}

function matchesAppliedSql(sql, statements) {
  for (const [index, statement] of statements.entries()) {
    const expected = skipInterstatementText(statement).trimEnd().replace(/;$/u, "");
    sql = skipInterstatementText(sql);
    if (!expected || !sql.startsWith(expected)) return false;
    sql = skipInterstatementText(sql.slice(expected.length));
    if (sql.startsWith(";")) {
      sql = sql.slice(1);
    } else if (index < statements.length - 1) {
      return false;
    }
  }
  return skipInterstatementText(sql) === "";
}

async function migrationPlan(origin) {
  const endpoint = "/api/database/migrations";
  const { migrations } = await (await request(origin, endpoint)).json();
  if (!Array.isArray(migrations) || migrations.some((row) =>
    !row || !/^\d{14}$/.test(row.version) || typeof row.name !== "string" ||
    !Array.isArray(row.statements) || row.statements.length === 0 ||
    row.statements.some((statement) => typeof statement !== "string")
  )) {
    throw new PreviewDeployError("Unexpected preview migration ledger.");
  }
  const applied = new Map(migrations.map((migration) => [migration.version, migration]));
  if (applied.size !== migrations.length) {
    throw new PreviewDeployError("Duplicate version in the preview migration ledger.");
  }
  const latest = [...applied.keys()].sort().at(-1) ?? "";
  const pending = [];
  const seen = new Set();
  const files = await readdir("migrations", { withFileTypes: true });
  for (const entry of files.sort((left, right) => left.name.localeCompare(right.name))) {
    const file = entry.name;
    const match = /^(\d{14})_([a-z0-9-]+)\.sql$/.exec(file);
    if (!match || !entry.isFile()) {
      throw new PreviewDeployError("Invalid migration filename or file type.");
    }
    const [, version, name] = match;
    if (seen.has(version)) {
      throw new PreviewDeployError(`Duplicate migration version: ${version}.`);
    }
    seen.add(version);
    const sql = await readFile(join("migrations", file), "utf8");
    if (!sql.trim()) throw new PreviewDeployError(`Empty migration: ${version}.`);
    const existing = applied.get(version);
    if (existing) {
      if (name !== existing.name || !matchesAppliedSql(sql, existing.statements)) {
        throw new PreviewDeployError(`Local SQL differs from the preview ledger for migration ${version}.`);
      }
      continue;
    }
    if (version < latest) {
      throw new PreviewDeployError(`Unapplied migration ${version} predates preview history head ${latest}.`);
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
        throw new PreviewDeployError("Invalid edge function source file type.");
      }
      code = await readFile(path, "utf8");
    } catch (error) {
      if (error.code === "ENOENT") continue;
      throw error;
    }
    if (!/^[a-z0-9-]+$/.test(entry.name) || !code.trim()) {
      throw new PreviewDeployError("Invalid edge function source.");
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
    throw new PreviewDeployError(`InsForge did not confirm a successful edge function deployment: ${slug}.`);
  }
}

async function main() {
  const origin = previewOrigin();
  const [{ endpoint, applied, pending, remoteOnly }, sources] = await Promise.all([
    migrationPlan(origin),
    functionSources(),
  ]);
  console.log(
    `Preview migrations applied: ${applied} (${remoteOnly} remote-only). ` +
    `Pending: ${pending.length}. Edge functions: ${sources.length}.`
  );
  if (process.env.APPLY_PREVIEW !== "true") return;
  for (const migration of pending) {
    const { version, name, statements } = await (await request(origin, endpoint, "POST", migration)).json();
    if (version !== migration.version || name !== migration.name || !Array.isArray(statements) ||
        !matchesAppliedSql(migration.sql, statements)) {
      throw new PreviewDeployError(`InsForge did not confirm migration ${migration.version}.`);
    }
    console.log(`Applied preview migration ${version}.`);
  }
  for (const source of sources) await deployFunction(origin, source);
  console.log(`Preview deploy complete. Edge functions deployed: ${sources.length}.`);
}

try {
  await main();
} catch (error) {
  if (error instanceof PreviewDeployError) {
    console.error(error.message);
  } else {
    console.error("InsForge preview deploy failed during a network, file, or response operation.");
  }
  process.exitCode = 1;
}
