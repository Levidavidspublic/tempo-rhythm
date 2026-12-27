import { join } from "node:path";
import { Menu, app } from "electron";
import type { ShellActions, ShellPlatform } from "../core/types";

function linuxCanAutoUpdate(): boolean {
	if (!app.isPackaged) return false;
	return Boolean(process.env.APPIMAGE);
}

export const platform: ShellPlatform = {
	id: "linux",
	trayIcon: join(__dirname, "..", "..", "linux", "icons", "256x256.png"),
	buildMenu(actions: ShellActions) {
		Menu.setApplicationMenu(
			Menu.buildFromTemplate([
				{
					label: "Tempo",
					submenu: [
						{ label: "Open", click: () => actions.openWindow() },
						{ label: "Quick capture", click: () => actions.quickCapture() },
						{ label: "Change server", click: () => actions.changeServer() },
						{ label: "Check for update", click: () => actions.checkForUpdate() },
						{ type: "separator" },
						{ label: "Quit", click: () => actions.quit() },
					],
				},
			]),
		);
	},
	canAutoUpdate: linuxCanAutoUpdate,
};
