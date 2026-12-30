// Run with Bun after tsc. Only the validated public origin ships in the app.
const { writeFileSync } = require("node:fs");
const { buildOrigin } = require("./urls.ts");
writeFileSync("dist/core/site.json", JSON.stringify(buildOrigin(process.env.TEMPO_DESKTOP_SERVER)));
writeFileSync("dist/core/change-server.json", JSON.stringify(process.env.TEMPO_DESKTOP_CHANGE_SERVER === "1"));
