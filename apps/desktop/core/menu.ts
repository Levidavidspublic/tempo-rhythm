import { Menu } from "electron";
import type { ShellActions, ShellPlatform } from "./types";

export function installMenu(platform: ShellPlatform, actions: ShellActions) {
  platform.buildMenu(actions);
  if (!actions.allowChangeServer) {
    const menu = Menu.getApplicationMenu();
    for (const group of menu?.items ?? []) {
      for (const item of group.submenu?.items ?? []) {
        if (item.label === "Change server") item.visible = false;
      }
    }
    if (menu) Menu.setApplicationMenu(menu);
  }
}
