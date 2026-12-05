import { execFileSync } from "node:child_process";

// The standalone server may not include .git. Capture the revision when Next builds this route.
export const dynamic = "force-static";
export const runtime = "nodejs";

function buildRevision(): string | null {
  const configured = process.env.VERCEL_GIT_COMMIT_SHA;
  if (configured && /^[0-9a-f]{40}$/.test(configured)) return configured;
  if (process.env.NODE_ENV !== "production") return null;
  try {
    const revision = execFileSync("git", ["rev-parse", "--verify", "HEAD"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 2000,
    }).trim();
    if (!/^[0-9a-f]{40}$/.test(revision)) return null;
    if (configured && (!/^[0-9a-f]{7,39}$/.test(configured) || !revision.startsWith(configured))) {
      return null;
    }
    return revision;
  } catch {
    return null;
  }
}

export function GET(): Response {
  const revision = buildRevision();
  const localProviderCommit = process.env.NODE_ENV !== "production"
    ? process.env.VERCEL_GIT_COMMIT_SHA?.match(/^[0-9a-f]{7,40}$/)?.[0]
    : undefined;
  return Response.json({
    ok: true,
    service: "tempo-web",
    proof: "P-CLAUDE",
    commit: (revision ?? localProviderCommit)?.slice(0, 7) || "local",
    revision,
  });
}
