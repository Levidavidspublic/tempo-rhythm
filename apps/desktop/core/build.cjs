// Run with Bun after tsc. Only the validated public origin ships in the app.
const { writeFileSync } = require("node:fs");
const { buildOrigin } = require("./urls.ts");
writeFileSync("dist/core/site.json", JSON.stringify(buildOrigin(process.env.TEMPO_DESKTOP_SERVER)));
