import { execFileSync } from "node:child_process";
import path from "node:path";

const workspaceRoot = path.join(__dirname, "../../..");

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
