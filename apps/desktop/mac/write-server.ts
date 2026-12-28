import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseServerAddress } from "../core/urls";

const raw = process.env.TEMPO_DESKTOP_SERVER?.trim() ?? "";
const server = parseServerAddress(raw);
if (!server) {
	process.stderr.write(
		"TEMPO_DESKTOP_SERVER must be one https address, or http on this same computer.\n",
	);
	process.exit(1);
}
const dir = join(process.cwd(), "dist");
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, "server.json"), `${JSON.stringify({ server: server.origin })}\n`);
process.stdout.write(`${server.origin}\n`);
