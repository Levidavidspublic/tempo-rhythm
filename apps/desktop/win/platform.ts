import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Menu, app, type BaseWindow, type MenuItemConstructorOptions } from "electron";
import type { ShellActions, ShellPlatform } from "../core/types";

let menu: Menu | null = null;

export function popupWinMenu(window: BaseWindow, x: number, y: number) {
  menu?.popup({ window, x, y });
}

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
    // The native menu bar paints the open Tempo label as a blank box in high contrast.
    // The window draws its own Tempo button and opens this same menu.
    const template: MenuItemConstructorOptions[] = [
      { label: "Open", click: () => actions.openWindow() },
      { label: "Quick capture", click: () => actions.quickCapture() },
      ...(actions.allowChangeServer ? [{ label: "Change server", click: () => actions.changeServer() }] : []),
      { label: "About Tempo Flow", click: () => actions.showAbout() },
      { label: "Check for update", click: () => actions.checkForUpdate() },
      { type: "separator" },
      { label: "Quit", click: () => actions.quit() },
    ];
    menu = Menu.buildFromTemplate(template);
    Menu.setApplicationMenu(null);
  },
  canAutoUpdate: winCanAutoUpdate,
};
