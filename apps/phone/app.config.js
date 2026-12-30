const { existsSync } = require("node:fs");
const path = require("node:path");

module.exports = ({ config }) => {
  const enabled = process.env.NEXT_PUBLIC_TEMPO_PART_PHONEAPP === "1";
  const cache = path.join(__dirname, ".expo", "phoneapp-modules");
  if (enabled || existsSync(cache)) require("./parts/phoneapp/link.cjs")(cache, enabled);
  return config;
};
