import { test, expect, mock } from "bun:test";
import { EventEmitter } from "node:events";
import { mkdtempSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { writeStore, readStore } from "../core/store";
import type { ShellActions } from "../core/types";

const server = "http://127.0.0.1:3171";
const root = join(import.meta.dir, "../.local-tests");
mkdirSync(root, { recursive: true });
const dir = mkdtempSync(join(root, "shell-"));
writeStore(dir, { ...readStore(dir), serverUrl: server });
const noop = () => {};
const windows: Win[] = [];
const outside: string[] = [];
const connection: boolean[] = [];
class Win extends EventEmitter {
  url = "";
  webContents = Object.assign(new EventEmitter(), {
    id: windows.length + 1,
    mainFrame: { url: "" },
    getURL: () => this.url,
    isLoadingMainFrame: () => false,
    setWindowOpenHandler: noop,
    send: (name: string, offline: boolean) => {
      if (name === "tempo:connection") connection.push(offline);
    },
    stop: noop,
  });
  constructor(public options: unknown) {
    super();
    windows.push(this);
  }
  loadURL(url: string) {
    this.url = this.webContents.mainFrame.url = url;
    return Promise.resolve();
  }
  isDestroyed() {
    return false;
  }
  isMinimized() {
    return false;
  }
  show = noop;
  focus = noop;
  hide = noop;
  close = noop;
  destroy = noop;
}
let menu: { label: string; click: () => void }[] = [];
const handlers = new Map();
const app = Object.assign(new EventEmitter(), {
  requestSingleInstanceLock: () => true,
  whenReady: async () => {},
  getPath: () => dir,
  getVersion: () => "0.0.1",
  setBadgeCount: noop,
  setAsDefaultProtocolClient: noop,
});
let online = true,
  cleared = "";
const ticks: Array<() => void> = [];
type Completed = (request: { url: string; method: string; statusCode: number }) => void;
type Permission = (
  contents: Win["webContents"],
  kind: string,
  callback: (value: boolean) => void,
  details: object
) => void;
let completed: Completed, request: Permission;
const ses = {
  cookies: new EventEmitter(),
  webRequest: {
    onErrorOccurred: noop,
    onCompleted: (fn: Completed) => {
      completed = fn;
    },
    onBeforeRequest: noop,
  },
  setPermissionRequestHandler: (fn: Permission) => {
    request = fn;
  },
  setPermissionCheckHandler: noop,
  setDisplayMediaRequestHandler: noop,
  clearStorageData: async ({ origin }: { origin: string }) => {
    cleared = origin;
  },
  clearCache: async () => {},
  fetch: async () =>
    Response.json({ ok: true, user: { id: "one" } }, { status: online ? 200 : 503 }),
};
mock.module("electron", () => ({
  app,
  BrowserWindow: Win,
  Menu: {
    buildFromTemplate: (entries: typeof menu) => {
      menu = entries;
    },
  },
  Tray: class extends EventEmitter {
    setToolTip = noop;
    setContextMenu = noop;
  },
  ipcMain: {
    handle: (name: string, fn: unknown) => handlers.set(name, fn),
    on: (name: string, fn: unknown) => handlers.set(name, fn),
  },
  protocol: { registerSchemesAsPrivileged: noop, handle: noop },
  session: { defaultSession: ses },
  globalShortcut: { register: () => true, unregisterAll: noop },
  dialog: { showMessageBox: async () => ({ response: 0 }) },
  Notification: class {},
  shell: {
    openExternal: async (url: string) => {
      outside.push(url);
    },
  },
  desktopCapturer: {},
  safeStorage: {
    isEncryptionAvailable: () => true,
    getSelectedStorageBackend: () => "gnome_libsecret",
    encryptString: (s: string) => Buffer.from(s),
    decryptString: (b: Buffer) => b.toString(),
  },
}));
mock.module("electron-updater", () => ({ autoUpdater: {} }));
test("reopening offline capture preserves the editor", async () => {
  const { startShell } = await import("../core/runtime");
  let actions!: ShellActions;
  const timer = globalThis.setInterval;
  globalThis.setInterval = ((fn: () => void) => {
    ticks.push(fn);
    return { unref: noop };
  }) as never;
  try {
    await startShell({
      id: "linux",
      trayIcon: "",
      canAutoUpdate: () => false,
      buildMenu: (a) => {
        actions = a;
      },
    });
  } finally {
    globalThis.setInterval = timer;
  }
  await new Promise((resolve) => setImmediate(resolve));
  actions.quickCapture();
  const capture = windows[1]!;
  let words = "local draft";
  const load = capture.loadURL.bind(capture);
  capture.loadURL = (url) => {
    words = "";
    return load(url);
  };
  actions.quickCapture();
  expect(words).toBe("local draft");
  expect(capture.options).toMatchObject({ useContentSize: true, height: 420 });
  const main = windows[0]!;
  const event = (w: Win) => ({ sender: w.webContents, senderFrame: w.webContents.mainFrame });
  const local = handlers.get("tempo:local");
  expect(local(event(capture), "read", "").locked).toBe(false);
  expect(handlers.get("tempo:edit")(event(capture), words)).toContain("saved");
  expect(local(event(capture), "read", "").text).toBe(words);
  const permit = (mediaTypes: string[]) =>
    new Promise((resolve) =>
      request(main.webContents, "media", resolve, {
        isMainFrame: true,
        requestingUrl: server,
        mediaTypes,
      })
    );
  expect(await permit(["video"])).toBe(false);
  expect(await permit(["audio"])).toBe(false);
  main.webContents.emit("did-finish-load");
  online = false;
  await ticks[0]!();
  await new Promise((resolve) => setImmediate(resolve));
  expect(main.url).toBe("tempo-shell://offline/");
  online = true;
  await ticks[0]!();
  await new Promise((resolve) => setImmediate(resolve));
  expect(main.url).toBe(`${server}/`);
  menu.find((item) => item.label === "Quick capture shortcut")!.click();
  expect(local(event(main), "shortcut", "")).toBe(true);
  expect(readStore(dir).shortcut).toBeNull();
  actions.changeServer();
  const next = "http://localhost:3171";
  expect(local(event(main), "choose", next)).toBe(true);
  main.webContents.emit("did-navigate", {}, `${next}/`, 503);
  expect(main.url).toBe("tempo-shell://offline/");
  await ticks[0]!();
  await new Promise((resolve) => setImmediate(resolve));
  expect(main.url).toBe(`${next}/`);
  let stopped = false;
  main.webContents.emit(
    "will-redirect",
    {
      isMainFrame: true,
      preventDefault: () => {
        stopped = true;
      },
    },
    server
  );
  expect(stopped).toBe(true);
  expect(outside).toEqual([server]);
  handlers.get("tempo:dirty")(event(main));
  online = false;
  await ticks[0]!();
  await new Promise((resolve) => setImmediate(resolve));
  expect(main.url).toBe(`${next}/`);
  online = true;
  await ticks[0]!();
  await new Promise((resolve) => setImmediate(resolve));
  expect(connection).toEqual([true, false]);
  completed({ url: `${next}/api/auth/insforge/sign-out`, method: "POST", statusCode: 204 });
  expect(cleared).toBe(next);
  main.webContents.emit("did-finish-load");
});
