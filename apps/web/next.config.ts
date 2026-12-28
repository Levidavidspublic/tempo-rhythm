import { CONTACT_EMAIL } from "./lib/contact";
import { execFileSync } from "node:child_process";
import path from "node:path";
import type { NextConfig } from "next";

// Workspace root so Turbopack can resolve the shared convex/ backend
const workspaceRoot = path.join(__dirname, "../..");

// Capture the identity while the source checkout is available. The standalone server has no .git.
export function buildRevision(configured = process.env.VERCEL_GIT_COMMIT_SHA): string {
  if (configured && /^[0-9a-f]{40}$/.test(configured)) return configured;
  if (process.env.NODE_ENV !== "production") return "";
  try {
    const revision = execFileSync("git", ["rev-parse", "--verify", "HEAD"], {
      cwd: workspaceRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 2000,
    }).trim();
    if (!/^[0-9a-f]{40}$/.test(revision)) {
      console.warn("Release health: Git returned an invalid build revision.");
      return "";
    }
    if (configured && (!/^[0-9a-f]{7,39}$/.test(configured) || !revision.startsWith(configured))) {
      console.warn("Release health: provider revision hint does not verify against the checkout.");
      return "";
    }
    return revision;
  } catch {
    console.warn("Release health: a production Git revision was unavailable during the build.");
    return "";
  }
}

function gitBranch(): string {
  try {
    return execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], {
      cwd: workspaceRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 2000,
    }).trim();
  } catch {
    // The standalone server has no Git checkout.
    return "";
  }
}

export function isReleaseBuild(
  env: Record<string, string | undefined> = process.env,
  resolveBranch: () => string = gitBranch
): boolean {
  if (
    env.GITHUB_REF_NAME === "release" ||
    env.VERCEL_GIT_COMMIT_REF === "release" ||
    env.TEMPO_RELEASE_BUILD === "1"
  ) return true;

  try {
    return resolveBranch() === "release";
  } catch {
    return false;
  }
}

if (process.env.NODE_ENV === "production" && !CONTACT_EMAIL) {
  const message = "Release check failed. NEXT_PUBLIC_CONTACT_EMAIL is missing or invalid.";
  if (isReleaseBuild()) throw new Error(message);
  console.warn(message);
}

const nextConfig: NextConfig = {
  env: { TEMPO_BUILD_REVISION: buildRevision() },
  output: "standalone",
  outputFileTracingRoot: workspaceRoot,
  transpilePackages: ["@tempo/ui", "@tempo/types", "@tempo/utils"],
  async redirects() {
    return [
      { source: "/page1", destination: "/dashboard", permanent: false },
      { source: "/page2", destination: "/dashboard", permanent: false },
      { source: "/page3", destination: "/dashboard", permanent: false },
    ];
  },
  turbopack: {
    root: workspaceRoot,
  },
  webpack(config) {
    // Allow webpack to resolve files from the workspace root (shared convex/)
    config.resolve.roots = [workspaceRoot, ...(config.resolve.roots ?? [])];
    config.module.rules.push({
      test: /\.md$/,
      include: path.join(workspaceRoot, "docs/guide") + path.sep,
      type: "asset/source",
    });
    return config;
  },
};

export default nextConfig;
