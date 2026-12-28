import { startShell } from "./index";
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

void loadPlatform().then((platform) => startShell(platform, require("./site.json")));
