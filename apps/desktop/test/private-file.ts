import { expect } from "bun:test";
import { execFileSync } from "node:child_process";
import { statSync } from "node:fs";
import { homedir, userInfo } from "node:os";
import { resolve } from "node:path";

const ALLOWED = new Set([
  "nt authority\\system",
  "builtin\\administrators",
  "creator owner",
]);

export function expectOnlyThisPersonCanRead(path: string) {
  if (process.platform !== "win32") {
    expect(statSync(path).mode & 0o777).toBe(0o600);
    return;
  }
  const full = resolve(path);
  const profile = resolve(homedir());
  expect(full.toLowerCase().startsWith(profile.toLowerCase())).toBe(true);
  const output = execFileSync("icacls", [full], { encoding: "utf8" });
  const principals = output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !/^Successfully /i.test(line))
    .map((line, index) => {
      const text = index === 0 && line.toLowerCase().startsWith(full.toLowerCase())
        ? line.slice(full.length).trim()
        : line;
      return text.split(":")[0]?.trim().toLowerCase() ?? "";
    })
    .filter(Boolean);
  const me = userInfo().username.toLowerCase();
  expect(principals.some((name) => name === me || name.endsWith(`\\${me}`))).toBe(true);
  for (const name of principals) {
    const allowed = ALLOWED.has(name) || name === me || name.endsWith(`\\${me}`);
    expect(allowed).toBe(true);
  }
}
