import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { Menu, app } from "electron";
import type { MenuItemConstructorOptions } from "electron";
import type { ShellActions, ShellPlatform } from "../core/types";

function trayIconPath(): string {
	return join(__dirname, "..", "..", "mac", "icons", "trayTemplate.png");
}

function macCanAutoUpdate(): boolean {
	if (!app.isPackaged) return false;
	const result = spawnSync("codesign", ["-dv", "--verbose=2", process.execPath], {
		encoding: "utf8",
	});
	const text = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
	return text.includes("Authority=Developer ID Application");
}

export const platform: ShellPlatform = {
	id: "mac",
	trayIcon: trayIconPath(),
	buildMenu(actions: ShellActions) {
		const template: MenuItemConstructorOptions[] = [
			{ role: "appMenu" },
			{
				label: "File",
				submenu: [
					{ label: "Open", click: () => actions.openWindow() },
					{ label: "Quick capture", click: () => actions.quickCapture() },
					{ label: "Change server", click: () => actions.changeServer() },
					{ label: "Check for update", click: () => actions.checkForUpdate() },
					{ type: "separator" },
					{ role: "close" },
				],
			},
			{ role: "editMenu" },
			{ role: "windowMenu" },
		];
		Menu.setApplicationMenu(Menu.buildFromTemplate(template));
	},
	canAutoUpdate: macCanAutoUpdate,
};
