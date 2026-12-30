import { expect, test } from "bun:test";
import { expo } from "./app.json";
import { build } from "./eas.json";

test("the offline Expo project resolves with the SDK 54 platform images", () => {
  const result = Bun.spawnSync(["node", "node_modules/expo/bin/cli", "config", "--json", "--type", "public"], {
    cwd: import.meta.dir,
    env: { PATH: process.env.PATH, EXPO_OFFLINE: "1", EXPO_NO_DOTENV: "1", EXPO_NO_TELEMETRY: "1" },
    stdout: "pipe", stderr: "pipe",
  });
  expect(result.exitCode).toBe(0);
  const config = JSON.parse(result.stdout.toString());
  expect(config.sdkVersion).toBe("54.0.0");
  expect(config.slug).toBe("tempo-flow");
  expect(config.owner).toBe(expo.owner);
  expect(config.extra.eas.projectId === expo.extra.eas.projectId).toBe(true);
  expect(config.ios.bundleIdentifier).toBe("dev.tempoflow.phone");
  expect(config.android.package).toBe(config.ios.bundleIdentifier);
  expect(build.production.android.image).toBe("ubuntu-24.04-jdk-17-ndk-r27b");
  expect(build.production.ios.image).toBe("macos-sequoia-15.6-xcode-26.0");
}, 30000);
