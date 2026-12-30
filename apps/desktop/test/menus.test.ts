import { expect, mock, test } from "bun:test";
import type { ShellActions } from "../core/types";

type Entry = { label?: string; visible?: boolean; click?: () => void; submenu?: Entry[] };
type NativeMenu = { popup(): void; items: (Omit<Entry, "submenu"> & { submenu?: NativeMenu })[] };
let application: NativeMenu | null;
let popup: NativeMenu | null;

function buildFromTemplate(entries: Entry[]): NativeMenu {
  return {
    items: entries.map(({ submenu, ...item }) => ({
      ...item,
      submenu: submenu && buildFromTemplate(submenu),
    })),
    popup() { popup = this; },
  };
}
mock.module("electron", () => ({
  app: { name: "Tempo Flow" },
  Menu: {
    buildFromTemplate,
    getApplicationMenu: () => application,
    setApplicationMenu(menu: NativeMenu | null) { application = menu; },
  },
}));

function visible(menu: NativeMenu | null): Entry[] {
  return (menu?.items ?? []).flatMap(({ submenu, ...item }) =>
    item.visible === false ? [] : submenu ? visible(submenu) : [item]
  );
}

for (const name of ["linux", "mac", "win"]) {
  test(`${name} shipped menu shows Change server only with the build option`, async () => {
    const { installMenu } = await import("../core/menu");
    const { platform, popupWinMenu } = await import(`../${name}/platform`);
    for (const allowChangeServer of [undefined, false, true]) {
      application = popup = null;
      const changeServer = mock(() => {});
      const actions: ShellActions = {
        allowChangeServer, changeServer,
        openWindow() {}, quickCapture() {}, showAbout() {}, checkForUpdate() {}, quit() {},
      };
      installMenu(platform, actions);
      if (name === "win") popupWinMenu({}, 0, 0);
      const entries = visible(name === "win" ? popup : application);
      expect(entries.some(item => item.label === "Quick capture")).toBe(true);
      const change = entries.filter(item => item.label === "Change server");
      expect(change).toHaveLength(allowChangeServer ? 1 : 0);
      change[0]?.click?.();
      expect(changeServer).toHaveBeenCalledTimes(allowChangeServer ? 1 : 0);
    }
  });
}
