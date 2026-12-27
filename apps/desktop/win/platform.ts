import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Menu, app } from "electron";
import type { ShellActions, ShellPlatform } from "../core/types";

function winCanAutoUpdate(): boolean {
  if (!app.isPackaged) return false;
  // Builder emits this list for NSIS signature checks. Unrecognized formats stay manual.
  try {
    const metadata = readFileSync(join(process.resourcesPath, "app-update.yml"), "utf8");
    return /^publisherName:[ \t]*\r?\n {2}- ["']?[\p{L}\p{N}]/mu.test(metadata);
  } catch {
    return false;
  }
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
      ])
    );
  },
  canAutoUpdate: winCanAutoUpdate,
};
