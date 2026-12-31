import { readBuildServer } from "./build-server";
import { startShell } from "./index";
import { linuxNotices, runNoticeWorker } from "./notice-worker";
import type { ShellPlatform } from "./types";

function platformFolder(): "mac" | "win" | "linux" {
	if (process.platform === "darwin") return "mac";
	if (process.platform === "win32") return "win";
	return "linux";
}

async function loadPlatform(): Promise<ShellPlatform> {
	const folder = platformFolder();
	const loaded = require(`../${folder}/platform`) as { platform: ShellPlatform };
	return loaded.platform;
}

const site = readBuildServer(__dirname);
if (!site) throw new Error("Missing or invalid desktop site. Rebuild Tempo Flow.");
if (!runNoticeWorker()) {
  void loadPlatform().then(platform => startShell(platform, site, require("./change-server.json") === true,
    platform.id === "linux" ? linuxNotices() : undefined));
}
