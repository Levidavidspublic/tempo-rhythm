import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { YAML } from "bun";
import { expect, test } from "bun:test";

const root = join(import.meta.dir, "..");
const builder = createRequire(require.resolve("electron-builder"));
const { validateConfiguration } = builder("app-builder-lib/out/util/config/config");
const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));

for (const platform of ["linux", "mac", "win"]) {
  test(`${platform} distribution matches the installed builder schema and never publishes`, async () => {
    const path = `${platform}/electron-builder.yml`;
    const config = YAML.parse(readFileSync(join(root, path), "utf8"));
    await validateConfiguration(config, { isEnabled: false });
    expect(manifest.scripts[`dist:${platform}`]).toContain(`--config ${path} --publish never`);
    if (platform === "win") {
      expect(manifest.scripts["dist:win"]).toContain("win/write-build-server.ts");
      expect(config.files).toContain("build-server.json");
    }
    expect(config.publish).toEqual({
      provider: "github",
      owner: "Levidavidspublic",
      repo: "tempo-rhythm",
      releaseType: "release",
    });
  });
}
