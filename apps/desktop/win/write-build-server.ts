import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseServerAddress } from "../core/urls";

const raw = process.argv[2] ?? process.env.TEMPO_DESKTOP_SERVER ?? "";
const server = parseServerAddress(raw);
if (!server || server.protocol !== "https:") {
  process.stderr.write("Set one https address for this Windows build.\n");
  process.exit(1);
}
writeFileSync(
  join(process.cwd(), "build-server.json"),
  `${JSON.stringify({ server: server.origin })}\n`
);
process.stdout.write(`${server.origin}\n`);
