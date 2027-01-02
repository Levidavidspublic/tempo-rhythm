import { dictationFlag, dictationWanted, isTestSite, testSiteParts } from "./lib/parts/test-site";
import { installVoice } from "./lib/parts/livevoice/build";
import { buildSwitches, type Environment } from "./lib/parts/switchboard/catalog";
import { CONTACT_EMAIL } from "./lib/contact";
import { isReleaseBuild } from "./lib/release-build";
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

if (process.env.NODE_ENV === "production" && !CONTACT_EMAIL) {
  const message = "Release check failed. NEXT_PUBLIC_CONTACT_EMAIL is missing or invalid.";
  if (isReleaseBuild()) throw new Error(message);
  console.warn(message);
}

export function buildPartSettings(env: Environment, backend?: string) {
  const testSite = isTestSite(env.NEXT_PUBLIC_INSFORGE_URL, backend);
  const settings = { ...env };
  if (testSite) {
    for (const flag of testSiteParts) {
      if (flag === "NEXT_PUBLIC_TEMPO_PART_LIVEVOICE" && env[flag] !== undefined) continue;
      if (flag === dictationFlag ? dictationWanted(env, testSite) : env[flag]?.trim() !== "0") settings[flag] = "1";
    }
  }
  return { ...buildSwitches(settings), TEMPO_BUILD_TEST_SITE: testSite ? "1" : "0" };
}

const partSettings: Record<string, string> = buildPartSettings(process.env);

const nextConfig: NextConfig = {
  compiler: {
    runAfterProductionCompile: ({ distDir }) => installVoice(partSettings.NEXT_PUBLIC_TEMPO_PART_LIVEVOICE, distDir),
  },
  env: {
    TEMPO_BUILD_REVISION: buildRevision(),
    NEXT_PUBLIC_TEMPO_SELF_HOST: process.env.TEMPO_SURFACE?.trim() === "self-host" ? "1" : "0",
    // Inline explicit zeros so disabled client imports can be removed at build time.
    ...partSettings,
  },
  async headers() {
    if (partSettings.TEMPO_BUILD_TEST_SITE !== "1") return [];
    return [{ source: "/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex" }] }];
  },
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
