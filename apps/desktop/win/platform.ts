import { join } from "node:path";
import { Menu, app } from "electron";
import type { ShellActions, ShellPlatform } from "../core/types";

function winCanAutoUpdate(): boolean {
	return app.isPackaged;
}

export const platform: ShellPlatform = {
	id: "win",
	trayIcon: join(__dirname, "..", "..", "win", "icons", "tray.ico"),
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
	canAutoUpdate: winCanAutoUpdate,
};
