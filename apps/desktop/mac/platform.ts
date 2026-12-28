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
  const result = spawnSync("/usr/bin/codesign", ["-dv", "--verbose=2", process.execPath], {
    encoding: "utf8",
  });
  const text = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
  return (
    result.status === 0 &&
    text.includes("Authority=Developer ID Application") &&
    spawnSync("/usr/bin/codesign", ["--verify", "--strict", process.execPath], { stdio: "ignore" })
      .status === 0
  );
}

export const platform: ShellPlatform = {
  id: "mac",
  trayIcon: trayIconPath(),
  buildMenu(actions: ShellActions) {
    const template: MenuItemConstructorOptions[] = [
      {
        label: app.name,
        submenu: [
          { label: "About Tempo Flow", click: () => actions.showAbout() },
          { type: "separator" },
          { role: "services" },
          { type: "separator" },
          { role: "hide" },
          { role: "hideOthers" },
          { role: "unhide" },
          { type: "separator" },
          { role: "quit" },
        ],
      },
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
