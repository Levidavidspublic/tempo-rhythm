import { setTimeout as wait } from "node:timers/promises";
import { readFile, readdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { reconcileHistory } from "./reconcile-insforge-history.mjs";
import { matchesAppliedSql } from "./insforge-migration-content.mjs";

export const origins = Object.freeze({
  preview: "https://protective-lightgoldenrodyellow-pelican-30.hostingersite.com",
  production: "https://tempoflow.dev",
});

export async function verifyRecoveryTarget({ provider, buildId, sha, hostingUser, hostingToken }, { fetchHealth = fetch, resolveCommit, readDeployment } = {}) {
  if (!/^[0-9a-f]{40}$/.test(sha) || !buildId?.trim()) throw new Error("Record the verified provider build and full recovery revision first.");
  if (provider === "hostinger") {
    if (!/^[0-9a-f-]{36}$/i.test(buildId) || !hostingUser || !hostingToken) throw new Error("Missing Hostinger recovery build credentials or ID.");
    const path = `https://developers.hostinger.com/api/hosting/v1/accounts/${encodeURIComponent(hostingUser)}/websites/tempoflow.dev/nodejs/builds/${buildId}`;
    const receipt = await fetchHealth(path, {
      redirect: "error", signal: AbortSignal.timeout(10000), headers: { Authorization: `Bearer ${hostingToken}` },
    });
    const build = receipt.ok ? await receipt.json() : null;
    const source = build?.options?.source_options;
    if (build?.uuid !== buildId || build.state !== "completed" || source?.owner !== "Levidavidspublic" ||
        source.repository !== "tempo-rhythm" || source.commit?.hash !== sha) {
      throw new Error("Hostinger did not confirm the recovery build and its source revision.");
    }
    await verifyRevision("production", origins.production, sha, { fetchHealth });
  } else if (provider === "legacy-vercel-cutover") {
    if (!/^\d+$/.test(buildId)) throw new Error("Invalid legacy GitHub deployment ID.");
    const receipt = await readDeployment(buildId);
    if (receipt.sha !== sha || !/^production(?:\s*[–-]\s*tempo-web)?$/i.test(receipt.environment) || receipt.state !== "success") {
      throw new Error("Legacy GitHub deployment does not prove the recorded release.");
    }
    const response = await fetchHealth("https://www.tempoflow.dev/api/health", {
      redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10000),
    });
    const observed = response.status === 200 ? await response.json() : null;
    if (observed?.ok !== true || observed.service !== "tempo-web" || !/^[0-9a-f]{7,40}$/.test(observed.commit) ||
        !sha.startsWith(observed.commit) || (await resolveCommit(observed.commit)) !== sha) {
      throw new Error("The legacy cutover recovery target does not match the recorded revision.");
    }
  } else {
    throw new Error("Unrecognized recovery provider.");
  }
}

export const productionBackend = "https://2idj6qn3.eu-central.insforge.app";
const activeAccountsQuery = "SELECT count(*)::integer AS approved FROM public.account_gate " +
  "WHERE deleted_at IS NULL AND coalesce(is_active, true) AND approval_status = 'approved'";

export async function verifyProductionBackend({ origin, key, migrationsDirectory, fetchApi = fetch }) {
  if (origin !== productionBackend || !key?.trim()) throw new Error("Production InsForge connection is missing or unpinned.");
  async function request(path, body) {
    const response = await fetchApi(new URL(path, origin), {
      method: body ? "POST" : "GET", redirect: "error", signal: AbortSignal.timeout(30000),
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) throw new Error(`Production readiness endpoint returned HTTP ${response.status}.`);
    return response.json();
  }
  const { migrations } = await request("/api/database/migrations");
  const files = (await readdir(migrationsDirectory)).sort();
  if (!files.length || !Array.isArray(migrations)) throw new Error("Missing production migration ledger.");
  if (migrations.some((row) => !row || !/^\d{14}$/.test(row.version) ||
      typeof row.name !== "string" || !Array.isArray(row.statements) || !row.statements.length ||
      row.statements.some((statement) => typeof statement !== "string"))) {
    throw new Error("Invalid production migration receipt.");
  }
  const versions = new Map(migrations.map((row) => [row.version, row]));
  if (versions.size !== migrations.length) throw new Error("Duplicate production migration version.");
  const sources = files.map((file) => {
    const match = /^(\d{14})_([a-z0-9-]+)\.sql$/.exec(file);
    if (!match) throw new Error("Invalid migration filename.");
    return { file, version: match[1], name: match[2] };
  });
  const manifest = reconcileHistory("production", versions, sources);
  const trackedVersions = new Set(manifest.verified);
  for (const { version } of manifest.files) {
    if (trackedVersions.has(version)) throw new Error("Duplicate tracked migration version.");
    trackedVersions.add(version);
  }
  const firstTrackedVersion = sources[0].version;
  if ([...versions.keys()].some((version) =>
      version >= firstTrackedVersion && !trackedVersions.has(version))) {
    throw new Error("Production contains unexpected migration history.");
  }
  for (const { file, version, name } of manifest.files) {
    const row = versions.get(version);
    if (!row || row.name !== name) {
      throw new Error(`Production has not confirmed migration ${file}.`);
    }
    const sql = await readFile(join(migrationsDirectory, file), "utf8");
    if (!sql.trim() || !matchesAppliedSql(sql, row.statements)) {
      throw new Error(`Production migration content differs for ${file}.`);
    }
  }
  const result = await request("/api/database/advance/rawsql", { query: activeAccountsQuery });
  const rows = result.rows ?? result.data;
  if (!Array.isArray(rows) || rows.length !== 1 || !Number.isInteger(rows[0]?.approved) || rows[0].approved < 2) {
    throw new Error("Production must have at least two active approved accounts.");
  }
  return { migrations: files.length, approved: rows[0].approved };
}

export async function verifyRevision(target, origin, sha, {
  fetchHealth = fetch, attempts = 1, pause = wait,
} = {}) {
  if (!Object.hasOwn(origins, target) || origins[target] !== origin) {
    throw new Error("Unexpected release origin.");
  }
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error("Expected a complete Git SHA.");
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const url = new URL("/api/health", origin);
      url.searchParams.set("revision-check", `${Date.now()}-${attempt}`);
      const response = await fetchHealth(url, {
        redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10000),
      });
      if (response.status === 200) {
        const health = await response.json();
        if (health?.ok === true && health.service === "tempo-web" && health.revision === sha) return;
      }
    } catch {
      // A rollout may temporarily refuse connections or return a proxy error page.
    }
    if (attempt < attempts) await pause(15000);
  }
  throw new Error(`The ${target} site did not prove release revision ${sha}.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [target, phase] = process.argv.slice(2);
  if (target === "recovery") {
    await verifyRecoveryTarget({
      provider: process.env.RECOVERY_PROVIDER, buildId: process.env.RECOVERY_BUILD_ID, sha: process.env.RECOVERY_SHA,
      hostingUser: process.env.HOSTINGER_PRODUCTION_USERNAME, hostingToken: process.env.HOSTINGER_PRODUCTION_READ_TOKEN,
    }, {
      resolveCommit(shortSha) {
        return execFileSync("gh", ["api", `repos/Levidavidspublic/tempo-rhythm/commits/${shortSha}`, "--jq", ".sha"],
          { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
      },
      readDeployment(id) {
        const base = `repos/Levidavidspublic/tempo-rhythm/deployments/${id}`;
        const read = (path, filter) => execFileSync("gh", ["api", path, "--jq", filter],
          { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
        const receipt = JSON.parse(read(base, "{sha,environment}"));
        return { ...receipt, state: read(`${base}/statuses`, ".[0].state") };
      },
    });
    console.log("Confirmed the recorded recovery revision is serving before promotion.");
  } else if (target === "backend") {
    const result = await verifyProductionBackend({
      origin: process.env.INSFORGE_PRODUCTION_ORIGIN,
      key: process.env.INSFORGE_PRODUCTION_API_KEY,
      migrationsDirectory: "insforge/migrations",
    });
    console.log(`Production ledger matched ${result.migrations} migrations; ${result.approved} approved accounts.`);
  } else {
    if (!["before", "after"].includes(phase)) throw new Error("Expected before or after phase.");
    await verifyRevision(target, process.env.RELEASE_SITE_ORIGIN, process.env.RELEASE_SHA, {
      attempts: phase === "before" ? 30 : 1,
    });
    console.log(`Verified ${target} revision ${process.env.RELEASE_SHA} (${phase}).`);
  }
}
