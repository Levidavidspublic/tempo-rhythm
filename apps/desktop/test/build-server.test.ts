import { spawnSync } from "node:child_process";
import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { aboutDetail, aboutText, readBuildServer } from "../core/build-server";
import { webVersionFromHealth } from "../core/urls";

const root = join(import.meta.dir, "../.local-tests");
mkdirSync(root, { recursive: true });

for (const [platform, path] of [["Mac", "/sign-in"], ["Windows", ""]]) {
  test(`${platform} reads one HTTPS build address`, () => {
    const dir = mkdtempSync(join(root, "build-server-"));
    writeFileSync(join(dir, "site.json"), JSON.stringify(`https://test.example.invalid${path}`));
    expect(readBuildServer(dir)).toBe("https://test.example.invalid");
  });

  test(`${platform} refuses missing, corrupt and remote HTTP build files`, () => {
    const dir = mkdtempSync(join(root, "missing-"));
    expect(readBuildServer(dir)).toBeNull();
    for (const input of ["{", "null", JSON.stringify("http://example.com")]) {
      writeFileSync(join(dir, "site.json"), input);
      expect(readBuildServer(dir)).toBeNull();
    }
  });
}

test("Mac About names the desktop and web versions", () => {
  expect(aboutText("0.0.4", "7eb4a29")).toBe("Desktop version: 0.0.4\nWeb version: 7eb4a29");
  expect(webVersionFromHealth({ ok: true, commit: "7eb4a29" })).toBe("7eb4a29");
  expect(webVersionFromHealth({ version: "0.1.0", commit: "7eb4a29" })).toBe("0.1.0");
  expect(webVersionFromHealth({ ok: true })).toBeNull();
});

test("Windows About names the desktop and web versions", () => {
  expect(aboutDetail("0.0.4", "abc1234")).toBe("Desktop 0.0.4\nWeb abc1234");
});

test("test packages require an explicit non-production address before writing the site", () => {
  const build = (address?: string) => {
    const cwd = mkdtempSync(join(root, "package-"));
    mkdirSync(join(cwd, "dist/core"), { recursive: true });
    const result = spawnSync(process.execPath, [join(import.meta.dir, "../core/build.cjs")], {
      cwd,
      encoding: "utf8",
      env: { TEMPO_DESKTOP_TEST_BUILD: "1", TEMPO_DESKTOP_SERVER: address },
    });
    return { status: result.status, error: result.stderr, site: readBuildServer(join(cwd, "dist/core")) };
  };
  for (const address of [undefined, "", "  ", "https://www.tempoflow.dev/"]) {
    const result = build(address);
    expect(result.status).not.toBe(0);
    expect(result.error).toContain("TEMPO_DESKTOP_SERVER");
    expect(result.site).toBeNull();
  }
  expect(build("http://localhost:3691/")).toMatchObject({ status: 0, site: "http://localhost:3691" });
});
