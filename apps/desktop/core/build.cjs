// Run with Bun after tsc. Only the validated public origin ships in the app.
const { writeFileSync } = require("node:fs");
const { buildOrigin, HOSTED_SERVER } = require("./urls.ts");
const site = buildOrigin(process.env.TEMPO_DESKTOP_SERVER);
if (process.env.TEMPO_DESKTOP_TEST_BUILD === "1" && site === HOSTED_SERVER) {
  throw new Error("Set TEMPO_DESKTOP_SERVER to a separate server address for a desktop test build.");
}
writeFileSync("dist/core/site.json", JSON.stringify(site));
writeFileSync("dist/core/change-server.json", JSON.stringify(process.env.TEMPO_DESKTOP_CHANGE_SERVER === "1"));
