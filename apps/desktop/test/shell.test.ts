import { beforeAll, test, expect, mock } from "bun:test";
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
let actions: ShellActions;
const settle = () => new Promise((resolve) => setImmediate(resolve));
let signedIn = true;
let healthChecks = 0;
let revision = "build-one";
let about = "";
const answers: number[] = [];
let display: (input: object, reply: (streams: unknown) => void) => void;
const sources = [{ name: "Screen A" }, { name: "Window B" }];
const outside: string[] = [];
const connection: boolean[] = [];
const openedReminders: (string | { id: string })[] = [];
const notesShown: Array<EventEmitter & { show: () => void; close: () => void }> = [];
class Win extends EventEmitter {
  popup = (_details: {url: string}) => ({action: "unset"});
  url = "";
  webContents = Object.assign(new EventEmitter(), {
    id: windows.length + 1,
    mainFrame: { url: "" },
    getURL: () => this.url,
    isLoadingMainFrame: () => false,
    setWindowOpenHandler: (handler: typeof this.popup) => { this.popup = handler; },
    send: (name: string, offline: boolean | string | { id: string }) => {
      if (name === "tempo:connection") connection.push(offline as boolean);
      if (name === "tempo:open-reminder") openedReminders.push(offline as string | { id: string });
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
  focused = true;
  isFocused = () => this.focused;
  isVisible = () => true;
  isMinimized() {
    return false;
  }
  shown = 0;
  show = () => {
    this.shown += 1;
  };
  focus = noop;
  hide = noop;
  close = noop;
  destroyed = false;
  destroy = () => {
    this.destroyed = true;
  };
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
type Completed = (request: {
  url: string;
  method: string;
  webContentsId?: number;
  statusCode: number;
}) => void;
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
  setDisplayMediaRequestHandler: (fn: typeof display) => {
    display = fn;
  },
  clearStorageData: async ({ origin }: { origin: string }) => {
    cleared = origin;
  },
  clearCache: async () => {},
  fetch: async (url: string) => {
    if (url.endsWith("/health")) healthChecks++;
    if (!signedIn && url.endsWith("/refresh")) {
      await Promise.resolve();
      completed({ url, method: "POST", statusCode: 401 });
      return Response.json({ user: null }, { status: 401 });
    }
    return Response.json({ ok: true, revision, user: { id: "one" } }, { status: online ? 200 : 503 });
  },
};
mock.module("electron", () => ({
  app,
  BrowserWindow: Win,
  BaseWindow: Win,
  WebContentsView: class {
    webContents = { loadURL: async () => {}, on: noop };
    setBounds = noop;
  },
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
  dialog: { showMessageBox: async (_parent: unknown, options?: { detail?: string }) => {
    if (options?.detail) about = options.detail;
    return { response: answers.shift() ?? 0 };
  } },
  Notification: class extends EventEmitter {
    static isSupported = () => true;
    options: { actions?: Array<{ type: string; text?: string }> };
    constructor(options: { actions?: Array<{ type: string; text?: string }> }) {
      super();
      this.options = options;
    }
    show = () => {
      notesShown.push(this);
    };
    close = noop;
  },
  shell: {
    openExternal: async (url: string) => {
      outside.push(url);
    },
  },
  desktopCapturer: { getSources: async () => sources },
  safeStorage: {
    isEncryptionAvailable: () => true,
    getSelectedStorageBackend: () => "gnome_libsecret",
    encryptString: (s: string) => Buffer.from(s),
    decryptString: (b: Buffer) => b.toString(),
  },
}));
mock.module("electron-updater", () => ({ autoUpdater: {} }));
beforeAll(async () => {
  const { startShell } = await import("../core/runtime");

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
    }, undefined, true);
  } finally {
    globalThis.setInterval = timer;
  }
  await new Promise((resolve) => setImmediate(resolve));
  windows[0]!.webContents.emit("did-finish-load");
  await settle();
});
test("the shipped window isolates the page and denies popups", () => {
  const main = windows[0]!;
  expect(main.url).toBe(`${server}/today`);
  expect(main.options).toMatchObject({ webPreferences: {
    nodeIntegration: false, sandbox: true, contextIsolation: true, webSecurity: true
  } });
  expect(main.popup({url: "about:blank"})).toEqual({action:"deny"});
});
test("only one notification for a due reminder when the main window loses focus", () => {
  const main = windows[0]!;
  const event = { sender: main.webContents, senderFrame: main.webContents.mainFrame };
  const away = handlers.get("tempo:window-away");
  const notify = () => handlers.get("tempo:notify")(event, "Reminder", "Garden");
  expect(away(event)).toBe(false);
  expect(notify()).toBe(false);
  main.focused = false;
  expect(away(event)).toBe(true);
  expect(notify()).toBe(true);
  expect(notify()).toBe(false);
  const before = main.shown;
  notesShown.at(-1)!.emit("click");
  expect(main.shown).toBeGreaterThan(before);
  expect(openedReminders).toEqual(["Garden"]);
  main.focused = true;
});
test("an Open task button on the reminder notice opens that task", () => {
  const main = windows[0]!;
  const event = { sender: main.webContents, senderFrame: main.webContents.mainFrame };
  main.focused = false;
  openedReminders.length = 0;
  expect(handlers.get("tempo:notify")(event, "Tempo Flow", "Water the herbs")).toBe(true);
  const note = notesShown.at(-1)! as EventEmitter & {
    options: { actions?: Array<{ type: string; text?: string }> };
  };
  expect(note.options.actions).toEqual([{ type: "button", text: "Open task" }]);
  const before = main.shown;
  note.emit("action");
  expect(main.shown).toBeGreaterThan(before);
  expect(openedReminders).toEqual(["Water the herbs"]);
  main.focused = true;
});
test("About follows a changed web build without restarting the shell", async () => {
  await actions.showAbout();
  expect(about).toBe(`Desktop 0.0.1\nWeb build-one\n${server}`);
  revision = "build-two";
  await actions.showAbout();
  expect(about).toBe(`Desktop 0.0.1\nWeb build-two\n${server}`);
});
test("reopening offline capture preserves the editor", async () => {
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
  expect(handlers.get("tempo:edit")(event(capture), words, local(event(capture), "read", "").version)).toContain("saved");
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
  answers.push(1);
  expect(await permit(["audio"])).toBe(true);
  expect(await permit(["audio", "video"])).toBe(false);
  main.webContents.emit("did-finish-load");
  online = false;
  await ticks[0]!();
  await new Promise((resolve) => setImmediate(resolve));
  expect(main.url).toBe("tempo-shell://offline/");
  online = true;
  await ticks[0]!();
  await new Promise((resolve) => setImmediate(resolve));
  expect(main.url).toBe(`${server}/today`);
  menu.find((item) => item.label === "Quick capture shortcut")!.click();
  expect(local(event(main), "shortcut", "")).toBe(true);
  expect(readStore(dir).shortcut).toBeNull();
  actions.changeServer();
  expect(readStore(dir).serverUrl).toBe(server);
  expect(local(event(main), "cancel", "")).toBe(true);
  expect(main.url).toBe(`${server}/today`);
  actions.changeServer();
  const next = "http://localhost:3171";
  expect(local(event(main), "choose", next)).toBe(true);
  main.webContents.emit("did-navigate", {}, `${next}/today`, 503);
  expect(main.url).toBe("tempo-shell://offline/");
  await ticks[0]!();
  await new Promise((resolve) => setImmediate(resolve));
  expect(main.url).toBe(`${next}/today`);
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
  expect(main.url).toBe(`${next}/today`);
  online = true;
  await ticks[0]!();
  await new Promise((resolve) => setImmediate(resolve));
  expect(connection).toEqual([true, false]);
  completed({ url: `${next}/api/auth/insforge/sign-out`, method: "POST", statusCode: 204 });
  expect(cleared).toBe(next);
  main.webContents.emit("did-finish-load");
});

test("one unavailable feature checks health and leaves the main page mounted", async () => {
  const main = windows[0]!;
  const before = main.url,
    checks = healthChecks;
  completed({
    webContentsId: main.webContents.id,
    url: new URL("/api/flow/guide", before).href,
    method: "POST",
    statusCode: 503,
  });
  await settle();
  const after = main.url;

  expect(after).toBe(before);
  expect(healthChecks).toBeGreaterThan(checks);
});
test("signed-out capture stays visible on refresh refusal", async () => {
  signedIn = false;
  await settle();
  actions.quickCapture();
  const window = windows.at(-1)!;
  await settle();
  signedIn = true;
  expect(window.destroyed).toBe(false);
  const shown = handlers.get("tempo:local")(
    { sender: window.webContents, senderFrame: window.webContents.mainFrame },
    "read",
    ""
  );
  expect(shown.locked).toBe(false);
  expect(shown.message).toBe(process.platform === "darwin" ? "Kept on this Mac. Sign in to send." : "Kept on this device. Sign in to send.");
});
test("same-user renewal preserves the capture window and draft", async () => {
  const main = windows[0]!;
  main.webContents.emit("did-finish-load");
  await settle();
  actions.quickCapture();
  await settle();
  const window = windows.at(-1)!;
  const event = { sender: window.webContents, senderFrame: window.webContents.mainFrame };
  expect(handlers.get("tempo:edit")(event, "still typing", handlers.get("tempo:local")(event, "read", "").version)).toContain("saved");
  ses.cookies.emit(
    "changed",
    {},
    { name: "insforge_access_token", domain: new URL(main.url).hostname }
  );
  await new Promise((resolve) => setTimeout(resolve, 10));
  await settle();
  expect(window.destroyed).toBe(false);
  expect(handlers.get("tempo:local")(event, "read", "").text).toBe("still typing");
});
test("Guide requires a selected source, confirmation and the requesting main frame", async () => {
  const web = windows[0]!.webContents;
  const origin = new URL(web.getURL()).origin;
  const permit = (...choices: number[]) => {
    answers.splice(0, answers.length, ...choices);
    return new Promise((resolve) =>
      request(web, "display-capture", resolve, {
        isMainFrame: true,
        securityOrigin: origin,
        requestingUrl: web.getURL(),
        mediaTypes: ["video"],
      })
    );
  };
  const share = (frame: object, userGesture = true) =>
    new Promise((resolve) =>
      display(
        {
          frame,
          securityOrigin: origin,
          videoRequested: true,
          audioRequested: false,
          userGesture,
        },
        resolve
      )
    );
  expect(await permit(0)).toBe(false);
  expect(await permit(2, 0)).toBe(false);
  expect(await permit(2, 1)).toBe(true);
  expect(await share(web.mainFrame)).toEqual({ video: sources[1] });
  expect(await share(web.mainFrame)).toBeNull();
  expect(await permit(1, 1)).toBe(true);
  expect(await share({ url: origin })).toBeNull();
  expect(await permit(2, 1)).toBe(true);
  expect(await share(web.mainFrame, false)).toBeNull();
});
test("confirmed sign-out closes capture and clears the selected origin", async () => {
  const main = windows[0]!;
  actions.quickCapture();
  const capture = windows.at(-1)!;
  expect(capture.destroyed).toBe(false);
  const origin = new URL(main.url).origin;
  completed({ url: `${origin}/api/auth/insforge/sign-out`, method: "POST", statusCode: 204 });
  expect(capture.destroyed).toBe(true);
  expect(cleared).toBe(origin);
});

test("reminders with identical words each notify once by id", () => {
  const main = windows[0]!;
  const event = { sender: main.webContents, senderFrame: main.webContents.mainFrame };
  main.focused = false;
  const notify = (id: string) => handlers.get("tempo:notify")(event, "Tempo Flow", "Read", id);
  openedReminders.length = 0;
  expect(notify("a")).toBe(true);
  const older = notesShown.at(-1)!;
  expect(notify("a")).toBe(false);
  expect(notify("b")).toBe(true);
  older.emit("click");
  notesShown.at(-1)!.emit("action");
  expect(openedReminders).toEqual([{ id: "a" }, { id: "b" }]);
  main.focused = true;
});
