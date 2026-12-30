// Run with Bun after tsc. Only the validated public origin ships in the app.
const { rmSync, writeFileSync } = require("node:fs");
const { buildOrigin } = require("./urls.ts");
// Plain builds can be packaged directly. Do not leave a previous site in dist
// if validation fails, and require an explicit release for a hosted build.
rmSync("dist/core/site.json", { force: true });
try {
  const site = buildOrigin(process.env.TEMPO_DESKTOP_SERVER);
  const host = new URL(site).hostname.replace(/\.+$/, "");
  const release = process.env.TEMPO_DESKTOP_RELEASE === "1" && process.env.TEMPO_DESKTOP_TEST_BUILD !== "1";
  if (!release && (host === "tempoflow.dev" || host === "www.tempoflow.dev")) {
    throw new Error("Set TEMPO_DESKTOP_SERVER to a separate server address for a desktop test build.");
  }
  writeFileSync("dist/core/site.json", JSON.stringify(site));
  writeFileSync("dist/core/change-server.json", JSON.stringify(process.env.TEMPO_DESKTOP_CHANGE_SERVER === "1"));
} catch (error) {
  // electron-builder requires the compiled package entry even when run by hand.
  rmSync("dist/core/boot.js", { force: true });
  throw error;
}
