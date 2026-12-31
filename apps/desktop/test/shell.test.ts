import { editCases } from "./edit-cases";
import { beforeAll, test, expect, mock } from "bun:test";
import { EventEmitter } from "node:events";
import { mkdtempSync, mkdirSync, readFileSync, existsSync, copyFileSync } from "node:fs";
import { join } from "node:path";
import { writeStore, readStore, reminderHistory } from "../core/store";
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
let person = "one";
let checkAfterShow: (() => void) | undefined;
let healthChecks = 0;
let revision = "build-one";
let about = "";
let holdAbout = false;
let releaseAbout: (() => void) | undefined;
const answers: number[] = [];
let display: (input: object, reply: (streams: unknown) => void) => void;
const sources = [{ name: "Screen A" }, { name: "Window B" }];
const outside: string[] = [];
const connection: boolean[] = [];
const firstId = "4900b754-275a-44f7-b3e4-4a6fef3aee90";
const secondId = "bc6def84-e186-4274-a098-c20228180c61";
const blockingQuestion = mock(() => 0);
const questions: ((response: number) => void)[] = [];
const loads: string[] = [];
const notesShown: Array<EventEmitter & { show: () => void; close: () => void }> = [];
const desktop: { front?: Win } = {};
let lastPrompt: { parent: unknown; visible: boolean } | undefined;
let matrixExits: number | undefined;
let promptText = "";
let pageWrites = 0;
let storageAvailable = true;
class Win extends EventEmitter {
  visible = true;
  editorVersion = 0;
  top = false;
  isAlwaysOnTop = () => this.top;
  setAlwaysOnTop = (top: boolean) => { this.top = top; };
  popup = (_details: {url: string}) => ({action: "unset"});
  url = "";
  webContents = Object.assign(new EventEmitter(), {
    id: windows.length + 1,
    mainFrame: { url: "" },
    getURL: () => this.url,
    isLoadingMainFrame: () => false,
    setWindowOpenHandler: (handler: typeof this.popup) => { this.popup = handler; },
    send: (name: string, offline: boolean) => {
      if (name === "tempo:save-draft" && !this.silent) {
        handlers.get("tempo:edit")({sender: this.webContents, senderFrame: this.webContents.mainFrame},
          this.words, this.editorVersion);
      }
      if (name === "tempo:connection") connection.push(offline);
      if (name === "tempo:check" && !this.silent) {
        handlers.get("tempo:checked")({ sender: this.webContents, senderFrame: this.webContents.mainFrame },
          (this.veto && !this.lateVeto) || !!this.words);
      }
    },
    stop: noop,
  });
  constructor(public options: unknown) {
    super();
    this.top = !!(options as { alwaysOnTop?: boolean }).alwaysOnTop;
    windows.push(this);
  }
  // Model the Tasks mount: a hash-only change never runs this a second time.
  mountedTask: string | null = null;
  veto = false;
  lateVeto = false;
  silent = false;
  unload() {
    let allowed = false;
    this.webContents.emit("will-prevent-unload", { preventDefault() { allowed = true; } });
    return allowed;
  }
  refuse = false;
  getBounds = () => ({ x: 0, y: 0, width: 1100, height: 760 });
  failure = 0;
  words = "";
  loadURL(url: string) {
    loads.push(url);
    if (this.failure && url.startsWith("http")) {
      this.webContents.emit("did-start-navigation", {}, url, false, true);
      this.words = "";
      this.url = "";
      if (this.failure === 503) {
        this.webContents.emit("did-navigate", {}, url, 503);
        return Promise.resolve();
      }
      this.webContents.emit("did-fail-load", {}, this.failure, "ERR_CONNECTION_REFUSED", url, true);
      return Promise.reject(new Error("ERR_CONNECTION_REFUSED"));
    }
    if (this.refuse || (this.veto && !this.unload())) {
      this.webContents.emit("did-start-navigation", {}, url, false, true);
      return Promise.reject(new Error("ERR_ABORTED"));
    }
    if (url.split("#")[0] !== this.url.split("#")[0]) {
      this.words = "";
      const address = new URL(url);
      this.mountedTask = address.pathname === "/tasks" && address.hash.startsWith("#task-")
        ? address.hash.slice(6) : null;
    }
    this.url = this.webContents.mainFrame.url = url;
    return Promise.resolve();
  }
  isDestroyed() {
    return this.destroyed;
  }
  focused = true;
  isFocused = () => this.focused;
  isVisible = () => this.visible;
  isMinimized() {
    return false;
  }
  shown = 0;
  show = () => {
    this.visible = true;
    this.shown += 1;
  };
  focus = () => { desktop.front = this; };
  hide = () => { this.visible = false; };
  close = noop;
  destroyed = false;
  destroy = () => {
    this.destroyed = true;
  };
}
let menu: { label: string; click: () => void }[] = [];
const handlers = new Map();
let closeResult: "refuse" | "keep" | "quit" = "refuse";
let closes = 0;
const app = Object.assign(new EventEmitter(), {
  exit() { if (matrixExits !== undefined) matrixExits++; else throw Error("unexpected exit"); },
  quit() {
    const main = windows[0]!;
    let cancelled = false;
    const event = { get defaultPrevented() { return cancelled; }, preventDefault() { cancelled = true; } };
    app.emit("before-quit", event);
    if (cancelled) return;
    main.emit("close", event);
    if (closeResult === "keep") event.preventDefault();
    if (cancelled) return;
    if (closeResult === "refuse") main.unload();
    else if (!main.veto || main.unload()) {
      if (matrixExits !== undefined) matrixExits++;
      else closes++;
      main.destroy();
    }
  },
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
  fetch: async (url: string, init?: { body: string }) => {
    if (url.endsWith("/api/flow/pages")) {
      pageWrites++;
      if (matrixExits !== undefined && init) return Response.json({ saved: true, noteId: JSON.parse(init.body).attemptId });
    }
    if (url.endsWith("/health")) healthChecks++;
    if (!signedIn && url.endsWith("/refresh")) {
      await Promise.resolve();
      completed({ url, method: "POST", statusCode: 401 });
      return Response.json({ user: null }, { status: 401 });
    }
    return Response.json({ ok: true, revision, user: { id: person } }, { status: online ? 200 : 503 });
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
  dialog: { showMessageBoxSync: blockingQuestion, showMessageBox: async (_parent: unknown, options?: { detail?: string; message?: string; buttons?: string[] }) => {
    if (options?.message?.startsWith("Leave this page?")) {
      expect(options.buttons).toEqual(["Stay", "Leave"]);
      promptText = options.message + (options.detail ?? "");
      lastPrompt = {
        parent: _parent,
        visible: _parent instanceof Win && _parent.isVisible() && desktop.front === _parent &&
          !windows.some(w => !w.isDestroyed() && w.isVisible() && w.isAlwaysOnTop()),
      };
      return new Promise(resolve => questions.push(response => resolve({response})));
    }
    if (options?.detail) about = options.detail;
    if (holdAbout && options?.message === "About Tempo Flow")
      await new Promise<void>(resolve => { releaseAbout = resolve; });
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
      if (delivery) return delivery(this);
      this.emit("show");
      checkAfterShow?.();
      notesShown.push(this);
    };
    close = () => this.emit("close");
  },
  shell: {
    openExternal: async (url: string) => {
      outside.push(url);
    },
  },
  desktopCapturer: { getSources: async () => sources },
  safeStorage: {
    isEncryptionAvailable: () => storageAvailable,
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
test("only one notification for a due reminder when the main window loses focus", async () => {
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
  loads.length = 0;
  notesShown.at(-1)!.emit("click");
  await settle();
  expect(main.shown).toBeGreaterThan(before);
  expect(loads).toEqual([`${server}/today`]);
  main.focused = true;
});
test("an Open task button on the reminder notice opens that task", async () => {
  const main = windows[0]!;
  const event = { sender: main.webContents, senderFrame: main.webContents.mainFrame };
  main.focused = false;
  loads.length = 0;
  expect(handlers.get("tempo:notify")(event, "Tempo Flow", "Water the herbs", "herbs", "Open task", firstId)).toBe(true);
  const note = notesShown.at(-1)! as EventEmitter & {
    options: { actions?: Array<{ type: string; text?: string }> };
  };
  expect(note.options.actions).toEqual([{ type: "button", text: "Open task" }]);
  const before = main.shown;
  note.emit("action");
  await settle();
  expect(main.shown).toBeGreaterThan(before);
  expect(loads).toEqual([`${server}/tasks#task-${firstId}`]);
  await main.loadURL(`${server}/today`);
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

test("reminders with identical words each notify once by id", async () => {
  const main = windows[0]!;
  const event = { sender: main.webContents, senderFrame: main.webContents.mainFrame };
  main.focused = false;
  const notify = (id: string) => handlers.get("tempo:notify")(event, "Tempo Flow", "Read", id, "Open task", id === "a" ? firstId : secondId);
  loads.length = 0;
  expect(notify("a")).toBe(true);
  const older = notesShown.at(-1)!;
  expect(notify("a")).toBe(false);
  expect(notify("b")).toBe(true);
  const origin = new URL(main.url).origin;
  older.emit("click");
  await settle();
  notesShown.at(-1)!.emit("action");
  await settle();
  expect(loads).toEqual([`${origin}/tasks#task-${firstId}`, `${origin}/tasks?notice=1#task-${secondId}`]);
  main.focused = true;
});

type NativeNotice = (typeof notesShown)[number];
let delivery: ((notice: NativeNotice) => void) | undefined;
function historyFromRestart(id: string, due: number) {
  const fresh = mkdtempSync(join(root, "restart-"));
  const file = join(dir, "reminders.json");
  if (existsSync(file)) copyFileSync(file, join(fresh, "reminders.json"));
  return reminderHistory(fresh)(readStore(dir).serverUrl!, "one", id, due);
}

for (const fault of ["failed event", "exception", "close without show", "service away then restart", "two looks at once", "failure after show"]) {
  test(`notification delivery / ${fault}`, async () => {
    const main = windows[0]!;
    main.webContents.emit("did-finish-load");
    await settle();
    const event = { sender: main.webContents, senderFrame: main.webContents.mainFrame };
    main.focused = false;
    const clock = noticeClock();
    const tries: NativeNotice[] = [];
    const due = Date.now() - 5000;
    const look = () => handlers.get("tempo:notify")(event, "Task reminder", "Read", fault, "Open task", firstId, due);
    delivery = notice => {
      tries.push(notice);
      if (tries.length > 1) return void notice.emit("show");
      if (fault === "failed event") notice.emit("failed", {}, "Unavailable");
      if (fault === "exception") throw Error("Unavailable");
      if (fault === "close without show") notice.close();
      if (fault === "failure after show") {
        notice.emit("show");
        notice.emit("failed", {}, "Unavailable");
      }
    };
    try {
      look();
      expect(tries).toHaveLength(1);
      if (fault === "two looks at once") {
        expect(look()).toBe(false);
        expect(tries).toHaveLength(1);
      }
      expect(historyFromRestart(fault, due)).toBe(true);
      if (fault === "two looks at once" || fault === "service away then restart") tries[0]!.emit("show");
      else {
        expect(look()).toBe(false);
        clock.advance(10 * minute);
        expect(look()).toBe(true);
      }
      expect(look()).toBe(false);
      expect(historyFromRestart(fault, due)).toBe(false);
    } finally {
      clock.restore();
      main.focused = true;
      delivery = undefined;
    }
  });
}

test("notification delivery / service away then back, late show before and after retry", async () => {
  const main = windows[0]!;
  main.webContents.emit("did-finish-load");
  await settle();
  const event = { sender: main.webContents, senderFrame: main.webContents.mainFrame };
  const due = Date.now() - 5000;
  const clock = noticeClock();
  const tries: NativeNotice[] = [];
  const closed = new Set<NativeNotice>();
  delivery = notice => {
    tries.push(notice);
    notice.on("close", () => closed.add(notice));
  };
  main.focused = false;
  const look = (id: string) => handlers.get("tempo:notify")(event, "Task reminder", "Read", id, "Open task", firstId, due);
  try {
    for (const id of ["silent", "late", "race"]) {
      expect(look(id)).toBe(true);
      expect(look(id)).toBe(false);
      clock.advance(10 * minute);
    }
    expect(closed.size).toBe(0);
    expect(tries).toHaveLength(3);
    expect(look("silent")).toBe(true);
    expect(closed.has(tries[0]!)).toBe(true);
    tries[3]!.emit("show");
    expect(look("silent")).toBe(false);
    tries[1]!.emit("show");
    expect(look("late")).toBe(false);
    expect(look("race")).toBe(true);
    tries[2]!.emit("show");
    expect(closed.has(tries[4]!)).toBe(true);
    expect(look("race")).toBe(false);
    for (const id of ["silent", "late", "race"]) expect(historyFromRestart(id, due)).toBe(false);
    expect(tries).toHaveLength(5);
  } finally {
    clock.restore();
    main.focused = true;
    delivery = undefined;
  }
});

const minute = 60_000;
function noticeClock() {
  const real = Date.now;
  let now = real();
  Date.now = () => now;
  return {
    advance(ms: number) { now += ms; },
    restore() { Date.now = real; },
  };
}

async function serviceScenario(name: string, run: (s: {
  advance: (ms: number) => void;
  look: (index?: number) => boolean;
  calls: NativeNotice[];
  copies: Set<NativeNotice>;
  peak: () => number;
}) => void | Promise<void>) {
  const main = windows[0]!;
  main.webContents.emit("did-finish-load");
  await settle();
  const event = { sender: main.webContents, senderFrame: main.webContents.mainFrame };
  const calls: NativeNotice[] = [];
  const copies = new Set<NativeNotice>();
  const clock = noticeClock();
  const due = Date.now() - 5000;
  let peak = 0;
  main.focused = false;
  delivery = notice => {
    calls.push(notice);
    copies.add(notice);
    peak = Math.max(peak, copies.size);
    notice.on("close", () => copies.delete(notice));
  };
  const look = (index = 0) => handlers.get("tempo:notify")(event, "Task reminder", "Read",
    `${name}-${index}`, "Open task", firstId, due);
  try {
    await run({ advance: clock.advance, look, calls, copies, peak: () => peak });
  } finally {
    // End outstanding attempts before restoring wall time for the next case.
    for (const call of calls) call.emit("show");
    clock.advance(31 * minute);
    delivery = undefined;
    main.focused = true;
    clock.restore();
  }
}

for (const count of [1, 2, 20]) {
  test(`notice pacing / silent service with ${count} reminders`, () =>
    serviceScenario(`silent-${count}`, ({ advance, look, calls, peak, copies }) => {
      const poll = () => { for (let i = 0; i < count; i++) look(i); };
      poll();
      expect(calls).toHaveLength(1);
      for (let i = 0; i < 39; i++) { advance(15000); poll(); }
      expect(calls).toHaveLength(1);
      advance(15000);
      poll();
      expect(calls).toHaveLength(2);
      expect(copies.size).toBe(1);
      expect(peak()).toBe(1);
      for (let i = 0; i < 100; i++) { advance(minute); look(); }
      expect(calls).toHaveLength(2);
    }));
}
for (const seconds of [2, 8, 20, 40]) {
  test(`notice pacing / reply after ${seconds} seconds`, () =>
    serviceScenario(`delay-${seconds}`, ({ advance, look, calls }) => {
      expect(look()).toBe(true);
      advance(seconds * 1000);
      for (let i = 0; i < 20; i++) expect(look(i)).toBe(false);
      expect(calls).toHaveLength(1);
      calls[0]!.emit("show");
      expect(look()).toBe(false);
      expect(look(1)).toBe(true);
      expect(calls).toHaveLength(2);
    }));
}
test("notice pacing / error after display has only one replacement", () =>
  serviceScenario("post-error", ({ advance, look, calls, peak }) => {
    look();
    calls[0]!.emit("show");
    calls[0]!.emit("failed", {}, "Unconfirmed");
    advance(10 * minute - 1);
    expect(look()).toBe(false);
    advance(1);
    expect(look()).toBe(true);
    calls[1]!.emit("failed", {}, "Unconfirmed");
    for (let i = 0; i < 100; i++) { advance(minute); look(); }
    expect(calls).toHaveLength(2);
    expect(peak()).toBe(1);
  }));

test("notice pacing / a refusal on the replacement cannot grant a third try", () =>
  serviceScenario("last-try", ({ advance, look, calls }) => {
    expect(look()).toBe(true);
    advance(10 * minute);
    expect(look()).toBe(true);
    calls[1]!.emit("refused");
    advance(31 * minute);
    expect(look()).toBe(false);
    expect(calls).toHaveLength(2);
  }));

for (const reason of ["service away", "switched off"]) {
  test(`notice pacing / ${reason} and back`, () =>
    serviceScenario(reason, ({ advance, look, calls, copies }) => {
      for (const delay of [30000, 2 * minute, 10 * minute, 30 * minute, 30 * minute]) {
        const before = calls.length;
        expect(look()).toBe(true);
        copies.clear();
        if (reason === "switched off") calls.at(-1)!.emit("failed", {}, "Settings prevent delivery (HRESULT: -2143420143)");
        else calls.at(-1)!.emit("refused");
        advance(delay - 1);
        expect(look()).toBe(false);
        expect(look(1)).toBe(false);
        expect(calls).toHaveLength(before + 1);
        advance(1);
      }
      expect(look()).toBe(true);
      calls.at(-1)!.emit("show");
      expect(look()).toBe(false);
    }));
}

test("notice pacing / Quit while a call is open", async () =>
  serviceScenario("quit-open", async ({ look, calls }) => {
    expect(look()).toBe(true);
    expect(look(1)).toBe(false);
    const main = windows[0]!;
    const close = mock(noop);
    main.on("close", close);
    closeResult = "keep";
    const start = performance.now();
    try {
      actions.quit();
      await settle();
      expect(close).toHaveBeenCalledTimes(1);
      expect(performance.now() - start).toBeLessThan(2000);
      expect(calls).toHaveLength(1);
    } finally {
      main.off("close", close);
    }
  }));

test("one inbox look waits for each asynchronous show and drains twenty in order", async () => {
  const main = windows[0]!;
  main.webContents.emit("did-finish-load");
  await settle();
  const event = { sender: main.webContents, senderFrame: main.webContents.mainFrame };
  main.focused = false;
  let shown = 0;
  const due = Date.now() - 5000;
  delivery = notice => { setImmediate(() => { shown++; notice.emit("show"); }); };
  try {
    const { version } = handlers.get("tempo:window-away")(event, "inbox");
    expect(typeof version).toBe("number");
    for (let i = 0; i < 20; i++) {
      const offer = () => handlers.get("tempo:notify")(event, "Task reminder", "Read",
        `batch-${i}`, "Open task", firstId, due, version);
      expect(await offer()).toBe(true);
      expect(shown).toBe(i + 1);
      expect(await offer()).toBe(false);
    }
  } finally { delivery = undefined; main.focused = true; await settle(); }
});

test("only a current inbox list can protect or retire the delivered occurrence", async () => {
  const main = windows[0]!;
  main.webContents.emit("did-finish-load");
  await settle();
  const event = { sender: main.webContents, senderFrame: main.webContents.mainFrame };
  const due = Date.now() - 5000;
  const id = "still-waiting";
  main.focused = false;
  try {
    const { version } = handlers.get("tempo:window-away")(event, "inbox");
    const list = handlers.get("tempo:waiting");
    list(event, [[id, due]], version);
    expect(handlers.get("tempo:notify")(event, "Task reminder", "Read", id, "Open task", firstId, due, version)).toBe(true);
    const afterMonth = () => {
      const fresh = mkdtempSync(join(root, "later-"));
      copyFileSync(join(dir, "reminders.json"), join(fresh, "reminders.json"));
      return reminderHistory(fresh, () => Date.now() + 31 * 86400000)(readStore(dir).serverUrl!, "one", id, due);
    };
    expect(afterMonth()).toBe(false);
    list(event, [], version + 1);
    list(event, ["bad row"], version);
    expect(afterMonth()).toBe(false);
    list(event, [], version);
    expect(afterMonth()).toBe(true);
  } finally {
    main.focused = true;
  }
});

test("reminder history is on disk synchronously on show, survives reload and separates A to B to A", async () => {
  const main = windows[0]!;
  const event = { sender: main.webContents, senderFrame: main.webContents.mainFrame };
  const notify = (id: string, due: number, text = "A reminder is waiting") =>
    handlers.get("tempo:notify")(event, "Task reminder", text, id, "Open task", firstId, due);
  const due = Date.now() - 120000;
  const refresh = async (user: string) => {
    person = user;
    main.webContents.emit("did-finish-load");
    await settle();
  };
  try {
    await refresh("one");
    expect(notify("folded", due)).toBe(false);
    main.focused = false;
    checkAfterShow = () => {
      const saved = readFileSync(join(dir, "reminders.json"), "utf8");
      expect(saved).not.toContain("folded");
      expect(saved).not.toContain("reminder");
      expect(JSON.parse(saved).length).toBeGreaterThan(0);
    };
    expect(notify("folded", due)).toBe(true);
    expect(notify("second", due)).toBe(true);
    main.webContents.emit("did-navigate", {}, main.url, 200);
    await refresh("one");
    const scope = handlers.get("tempo:window-away")(event, "inbox");
    expect(typeof scope.version).toBe("number");
    expect(notify("folded", due, "Unfolded body")).toBe(false);
    expect(notify("folded", due + 60000)).toBe(true);
    await refresh("two");
    expect(handlers.get("tempo:notify")(event, "Task reminder", "Old", "late", "Open task", firstId, due, scope.version)).toBe(false);
    expect(notify("folded", due)).toBe(true);
    await refresh("one");
    expect(notify("folded", due)).toBe(false);
  } finally {
    checkAfterShow = undefined;
    main.focused = true;
    await refresh("one");
  }
});

let serial = 0;
function notice(target: unknown = firstId, action = "Open task") {
  const main = windows[0]!;
  const event = { sender: main.webContents, senderFrame: main.webContents.mainFrame };
  main.focused = false;
  expect(handlers.get("tempo:notify")(event, "Task reminder", "Read", `notice-${++serial}`, action, target)).toBe(true);
  main.focused = true;
  return notesShown.at(-1)!;
}

async function pageAt(path: string, dirty = false) {
  const main = windows[0]!;
  const origin = readStore(dir).serverUrl!;
  await main.loadURL(origin + path);
  main.webContents.emit("did-navigate", {}, main.url, 200);
  if (dirty) {
    main.words = "unfinished memory";
    handlers.get("tempo:dirty")({ sender: main.webContents, senderFrame: main.webContents.mainFrame });
  }
  loads.length = 0;
  return { main, origin };
}

test("old notice protocol opens only the confirmed person's task", async () => {
  const { main, origin } = await pageAt("/today");
  const n = notice();
  const id = (n.options as {id: string}).id;
  n.emit("close");
  const click = async () => {
    app.emit("second-instance", {}, [`tempo://notice/${id}`]);
    await settle();
    await settle();
  };
  await click();
  expect(main.url).toBe(`${origin}/tasks#task-${firstId}`);
  try {
    person = "two";
    main.webContents.emit("did-finish-load");
    await settle();
    await click();
    expect(main.url).toBe(`${origin}/today`);
  } finally {
    person = "one";
    main.webContents.emit("did-finish-load");
    await settle();
  }
});

test("second launch without link only focuses, even on a missing page with edits", async () => {
  const { main } = await pageAt("/missing", true);
  main.webContents.emit("did-navigate", {}, main.url, 404);
  main.words = "unfinished memory";
  handlers.get("tempo:dirty")({ sender: main.webContents, senderFrame: main.webContents.mainFrame });
  desktop.front = undefined;
  app.emit("second-instance", {}, ["Tempo"]);
  await settle();
  expect(desktop.front).toBe(main);
  expect(questions).toHaveLength(0);
  expect(loads).toEqual([]);
  app.emit("second-instance", {}, [`tempo://tasks#task-${firstId}`]);
  expect(questions).toHaveLength(1);
  questions.shift()!(0);
  await settle();
  expect(main.words).toBe("unfinished memory");
  app.emit("second-instance", {}, [`tempo://tasks#task-${firstId}`]);
  questions.shift()!(1);
  await settle();
  expect(new URL(main.url).hash).toBe(`#task-${firstId}`);
});

for (const path of ["/today", "/pages", "/projects", "/settings", "/notifications", "/tasks", "/tasks?notice=1#task-old"]) {
  test(`click from ${path} loads a new Tasks document with the notice target`, async () => {
    const {main, origin} = await pageAt(path);
    const before = main.url.split("#")[0];
    notice().emit("click");
    await settle();
    expect(loads).toHaveLength(1);
    expect(main.url.split("#")[0]).not.toBe(before);
    const address = new URL(main.url);
    expect(address.origin).toBe(origin);
    expect(address.pathname).toBe("/tasks");
    expect(address.hash).toBe(`#task-${firstId}`);
    expect(main.mountedTask).toBe(firstId);
    expect(address.search).not.toContain(firstId);
  });
}

test("Do now and invalid task ids go to Today", async () => {
  const { origin } = await pageAt("/pages");
  const targets = [null, "wrong", `z${firstId.slice(1)}`, firstId.slice(1), `${firstId}/next`, `${firstId}#x`, [firstId]];
  for (const target of targets) {
    notice(target).emit("click");
    await settle();
  }
  notice(firstId, "Do now").emit("action");
  await settle();
  expect(loads).toEqual(Array(targets.length + 1).fill(`${origin}/today`));
});

for (const leave of [false, true]) {
  test(`a notice closes during the nonblocking question, then ${leave ? "Leave" : "Stay"}`, async () => {
    const {main, origin} = await pageAt("/settings", true);
    const note = notice();
    note.emit("click");
    expect(blockingQuestion).not.toHaveBeenCalled();
    expect(questions).toHaveLength(0);
    await settle();
    expect(questions).toHaveLength(1);
    note.close();
    expect(loads).toHaveLength(0);
    questions.shift()!(leave ? 1 : 0);
    await settle();
    expect(loads).toEqual(leave ? [`${origin}/tasks#task-${firstId}`] : []);
    expect(main.words).toBe(leave ? "" : "unfinished memory");
    expect(main.url).toBe(leave ? `${origin}/tasks#task-${firstId}` : `${origin}/settings`);
  });
}

test("two notices and a duplicate event share one question and only the first destination", async () => {
  const { origin } = await pageAt("/pages", true);
  const first = notice();
  const second = notice(secondId);
  first.emit("action");
  first.emit("click");
  second.emit("click");
  await settle();
  expect(questions).toHaveLength(1);
  second.emit("action");
  await settle();
  expect(questions).toHaveLength(1);
  questions.shift()!(1);
  await settle();
  expect(loads).toEqual([`${origin}/tasks#task-${firstId}`]);
});

test("an answer after the window is gone does nothing", async () => {
  const { main } = await pageAt("/pages", true);
  notice().emit("click");
  await settle();
  main.destroyed = true;
  try {
    questions.shift()!(1);
    await settle();
    expect(loads).toHaveLength(0);
  } finally {
    main.destroyed = false;
  }
});

test("a refused load cannot replay a task on reconnect or on the next Open", async () => {
  const { main, origin } = await pageAt("/settings", true);
  main.refuse = true;
  try {
    notice().emit("click");
    await settle();
    questions.shift()!(1);
    await settle();
    expect(loads).toEqual([`${origin}/tasks#task-${firstId}`]);
  } finally {
    main.refuse = false;
  }
  actions.openWindow();
  online = false;
  await ticks[0]!();
  await settle();
  online = true;
  await ticks[0]!();
  await settle();
  expect(main.words).toBe("unfinished memory");
  expect(main.url).toBe(`${origin}/settings`);
  expect(loads).toHaveLength(1);
  notice().emit("click");
  await settle();
  expect(questions).toHaveLength(1);
  questions.shift()!(0);
  await settle();
});

test("withdrawn notices and an account change during Leave go to Today", async () => {
  const { origin } = await pageAt("/settings", true);
  const pending = notice();
  const withdrawn = notice(secondId);
  pending.emit("click");
  await settle();
  completed({ url: `${origin}/api/auth/insforge/sign-out`, method: "POST", statusCode: 204 });
  questions.shift()!(1);
  await settle();
  withdrawn.emit("action");
  await settle();
  expect(loads).toEqual([`${origin}/today`, `${origin}/today`]);
});

test("Stay also cancels links, shortcut settings and Change server without queuing a destination", async () => {
  const { main, origin } = await pageAt("/settings", true);
  for (const request of [
    () => app.emit("second-instance", {}, ["tempo://pages"]),
    () => menu.find(item => item.label === "Quick capture shortcut")!.click(),
    () => actions.changeServer(),
  ]) {
    request();
    expect(questions).toHaveLength(1);
    expect(blockingQuestion).not.toHaveBeenCalled();
    questions.shift()!(0);
    await settle();
    actions.openWindow();
    expect(questions).toHaveLength(0);
    expect(loads).toEqual([]);
    expect(main.words).toBe("unfinished memory");
    expect(main.url).toBe(`${origin}/settings`);
  }
});

for (const failure of [-102, 503]) {
  test(`Leave followed by a failed notice load (${failure}) shows offline and recovers without replay`, async () => {
    const { main, origin } = await pageAt("/coach", true);
    const reminder = notice();
    online = false;
    main.failure = failure;
    try {
      await ticks[0]!();
      await settle();
      expect(main.words).toBe("unfinished memory");
      reminder.emit("click");
      await settle();
      questions.shift()!(1);
      await settle();
      expect(main.url).toBe("tempo-shell://offline/");
    } finally {
      online = true;
      main.failure = 0;
    }
    await ticks[0]!();
    await settle();
    expect(main.url).toBe(`${origin}/tasks`);
  });
}

test("a page refusing Quit still accepts notices, links, shortcut settings and Change server", async () => {
  const { main, origin } = await pageAt("/journal", true);
  const reminder = notice();
  actions.quit();
  if (questions.length) questions.shift()!(1);
  await settle();
  expect(main.words).toBe("unfinished memory");
  reminder.emit("click");
  await settle();
  expect(questions).toHaveLength(1);
  questions.shift()!(1);
  await settle();
  expect(main.url).toBe(`${origin}/tasks#task-${firstId}`);
  await pageAt("/journal");
  app.emit("second-instance", {}, ["tempo://pages"]);
  expect(main.url).toBe(`${origin}/pages`);
  menu.find(item => item.label === "Quick capture shortcut")!.click();
  expect(main.url).toBe("tempo-shell://shortcut/");
  actions.changeServer();
  expect(main.url).toBe("tempo-shell://start/");
  expect(handlers.get("tempo:local")({ sender: main.webContents, senderFrame: main.webContents.mainFrame }, "cancel", "")).toBe(true);
});

test("a kept window still handles a notice after Quit", async () => {
  const { main, origin } = await pageAt("/journal");
  closeResult = "keep";
  actions.quit();
  await settle();
  notice().emit("click");
  await settle();
  expect(main.url).toBe(`${origin}/tasks#task-${firstId}`);
});

test("a missing pages link keeps the server's 404 and does not retry", async () => {
  const { main, origin } = await pageAt("/today");
  app.emit("second-instance", {}, ["tempo://pages"]);
  main.webContents.emit("did-navigate", {}, main.url, 404);
  await ticks[0]!();
  await settle();
  expect(loads).toEqual([`${origin}/pages`]);
  expect(main.url).toBe(`${origin}/pages`);
});

test("saved edits clear the Quit question, new edits bring it back", async () => {
  const { main } = await pageAt("/tasks", true);
  closeResult = "keep";
  const event = { sender: main.webContents, senderFrame: main.webContents.mainFrame };
  handlers.get("tempo:dirty")(event, false);
  actions.quit();
  await settle();
  const asked = questions.length;
  if (asked) questions.shift()!(0);
  await settle();
  expect(asked).toBe(0);
  handlers.get("tempo:dirty")(event, true);
  actions.quit();
  expect(questions).toHaveLength(1);
  questions.shift()!(0);
  await settle();
});

test("Quit protects a failed quick capture write until a successful write", async () => {
  await pageAt("/today");
  actions.quickCapture();
  await settle();
  const capture = windows.at(-1)!;
  const event = { sender: capture.webContents, senderFrame: capture.webContents.mainFrame };
  const version = handlers.get("tempo:local")(event, "read", "").version;
  const edit = handlers.get("tempo:edit");
  expect(edit(event, "keep this", -1)).toContain("Could not save");
  closeResult = "keep";
  actions.quit();
  await settle();
  expect(questions).toHaveLength(1);
  questions.shift()!(0);
  await settle();
  expect(capture.destroyed).toBe(false);
  expect(edit(event, "keep this", version)).toContain("saved");
  actions.quit();
  await settle();
  expect(questions).toHaveLength(0);
});

test("a cancelled close does not authorize the next page unload", async () => {
  const { main } = await pageAt("/journal", true);
  closeResult = "keep";
  actions.quit();
  questions.shift()!(1);
  await settle();
  await settle();
  expect(main.unload()).toBe(false);
});

test("Journal Stay keeps the field and Leave overrides exactly one page veto", async () => {
  const { main, origin } = await pageAt("/journal", true);
  main.veto = true;
  try {
    for (const answer of [0, 1]) {
      app.emit("second-instance", {}, ["tempo://today"]);
      expect(questions).toHaveLength(1);
      questions.shift()!(answer);
      await settle();
      if (!answer) expect(main.words).toBe("unfinished memory");
    }
    expect(main.url).toBe(`${origin}/today`);
    expect(main.unload()).toBe(false);
  } finally {
    main.veto = false;
  }
});

function watch(main: Win) {
  handlers.get("tempo:watch")?.({ sender: main.webContents, senderFrame: main.webContents.mainFrame });
}

test("Open takes a bare 404 back to Today only once", async () => {
  const { main, origin } = await pageAt("/pages");
  main.webContents.emit("did-navigate", {}, main.url, 404);
  actions.openWindow();
  expect(main.url).toBe(`${origin}/today`);
  main.webContents.emit("did-navigate", {}, main.url, 200);
  actions.openWindow();
  expect(loads).toEqual([`${origin}/today`]);
});

for (const route of ["/journal", "/tasks"]) {
  test(`after Leave from ${route} another notice, link and Quit still handle a page veto`, async () => {
    const { main, origin } = await pageAt(route, true);
    main.veto = true;
    closeResult = "keep";
    try {
      for (const id of [firstId, secondId]) {
        watch(main);
        notice(id).emit("click");
        await settle();
        expect(questions).toHaveLength(1);
        questions.shift()!(1);
        await settle();
        expect(main.mountedTask).toBe(id);
        main.webContents.emit("did-navigate", {}, main.url, 200);
      }
      watch(main);
      app.emit("second-instance", {}, ["tempo://today"]);
      await settle();
      expect(questions).toHaveLength(1);
      questions.shift()!(1);
      await settle();
      expect(main.url).toBe(`${origin}/today`);
      main.webContents.emit("did-navigate", {}, main.url, 200);
      watch(main);
      actions.quit();
      await settle();
      expect(questions).toHaveLength(1);
      questions.shift()!(0);
      await settle();
      expect(main.destroyed).toBe(false);
    } finally {
      main.veto = false;
    }
  });
}

test("Quit checks a restored Coach box before the next timer tick", async () => {
  const { main } = await pageAt("/coach");
  watch(main);
  main.words = "restored";
  closeResult = "keep";
  actions.quit();
  await settle();
  expect(questions).toHaveLength(1);
  questions.shift()!(0);
  await settle();
  expect(main.words).toBe("restored");
});

test("Quit sees the just-saved Journal even if the previous report said dirty", async () => {
  const { main } = await pageAt("/journal", true);
  main.words = "";
  watch(main);
  closeResult = "keep";
  actions.quit();
  await settle();
  const count = questions.length;
  if (count) questions.shift()!(0);
  await settle();
  expect(count).toBe(0);
});

test("a veto arriving after the clean report asks before following the notice or quitting", async () => {
  const { main } = await pageAt("/tasks");
  main.lateVeto = main.veto = true;
  closeResult = "quit";
  try {
    watch(main);
    notice(secondId).emit("click");
    await settle();
    await settle();
    expect(questions).toHaveLength(1);
    questions.shift()!(1);
    await settle();
    expect(main.mountedTask).toBe(secondId);
    main.webContents.emit("did-navigate", {}, main.url, 200);
    watch(main);
    actions.quit();
    await settle();
    await settle();
    expect(questions).toHaveLength(1);
    questions.shift()!(0);
    await settle();
    expect(main.destroyed).toBe(false);
  } finally {
    main.lateVeto = main.veto = false;
  }
});

test("a late clean reply cannot approve a different Quit after a timeout", async () => {
  const { main } = await pageAt("/coach");
  main.silent = true;
  closeResult = "keep";
  watch(main);
  try {
    actions.quit();
    await new Promise(resolve => setTimeout(resolve, 1100));
    expect(questions).toHaveLength(1);
    questions.shift()!(0);
    await settle();
    actions.quit();
    handlers.get("tempo:checked")({ sender: main.webContents, senderFrame: main.webContents.mainFrame }, false);
    await settle();
    expect(questions).toHaveLength(1);
    questions.shift()!(0);
    await settle();
  } finally {
    main.silent = false;
  }
});

editCases(async pending => {
  const { main } = await pageAt("/today");
  watch(main);
  closeResult = "keep";
  main.silent = true;
  const close = mock(noop);
  main.on("close", close);
  try {
    actions.quit();
    handlers.get("tempo:checked")({ sender: main.webContents, senderFrame: main.webContents.mainFrame }, pending);
    await settle();
    const asked = questions.length;
    if (asked) questions.shift()!(0);
    await settle();
    expect(main.destroyed).toBe(false);
    expect(loads).toEqual([]);
    expect(close).toHaveBeenCalledTimes(asked ? 0 : 1);
    return asked === 1;
  } finally {
    main.off("close", close);
    main.silent = false;
  }
});

test("About moves capture aside, and Quit raises the current dialog instead of stacking one", async () => {
  const { main } = await pageAt("/today");
  actions.quickCapture();
  await settle();
  const editor = windows.at(-1)!;
  editor.words = "do not send";
  const before = pageWrites;
  holdAbout = true;
  try {
    const done = actions.showAbout();
    await settle();
    expect(editor.isVisible()).toBe(false);
    expect(desktop.front === main).toBe(true);
    desktop.front = undefined;
    actions.quit();
    await settle();
    expect(desktop.front === main).toBe(true);
    expect(questions).toHaveLength(0);
    releaseAbout!();
    await done;
    expect(desktop.front === editor && editor.isAlwaysOnTop() && editor.isVisible()).toBe(true);
    expect(editor.words).toBe("do not send");
    expect(pageWrites).toBe(before);
  } finally {
    holdAbout = false;
    releaseAbout?.();
  }
});

test("a failed draft stays available on window close and a silent retry cannot trap Leave", async () => {
  const { main } = await pageAt("/today");
  actions.quickCapture();
  await settle();
  const editor = windows.at(-1)!;
  const event = { sender: editor.webContents, senderFrame: editor.webContents.mainFrame };
  editor.editorVersion = handlers.get("tempo:local")(event, "read", "").version;
  editor.words = "only copy";
  const before = pageWrites;
  matrixExits = 0;
  closeResult = "quit";
  try {
    storageAvailable = false;
    expect(handlers.get("tempo:edit")(event, editor.words, editor.editorVersion)).toContain("Could not save");
    const preventDefault = mock(noop);
    editor.emit("close", { preventDefault });
    expect(preventDefault).toHaveBeenCalledTimes(1);
    actions.quit();
    await settle();
    expect(promptText).toContain("could not be saved");
    questions.shift()!(0);
    await settle();
    expect(editor.isVisible() && editor.words === "only copy").toBe(true);
    expect(matrixExits).toBe(0);
    editor.silent = true;
    actions.quit();
    await settle();
    const start = performance.now();
    questions.shift()!(1);
    await new Promise(resolve => setTimeout(resolve, 1200));
    expect(matrixExits).toBe(1);
    expect(performance.now() - start).toBeLessThan(5000);
    expect(pageWrites).toBe(before);
  } finally {
    storageAvailable = true;
    editor.silent = false;
    editor.webContents.emit("responsive");
    main.destroyed = false;
    matrixExits = undefined;
    closeResult = "keep";
    handlers.get("tempo:edit")(event, "", editor.editorVersion);
  }
});

const quitRoutes = [
  ["tray", () => menu.find(item => item.label === "Quit")!.click()],
  ["menu", () => actions.quit()],
  ["keyboard", () => app.quit()],
] as const;

for (const note of ["never opened", "empty", "half typed", "saved draft", "failed save",
  "failed then working", "sent", "erased", "closed", "frozen"]) {
  for (const page of ["clean", "half typed", "question open", "closed", "frozen", "server stopped"]) {
    for (const [route, quit] of quitRoutes) {
      for (const leave of [false, true]) {
        test(`Quit matrix / ${note} / ${page} / ${route} / ${leave ? "Leave" : "Stay"}`, async () => {
          const main = windows[0]!;
          const previous = windows.at(-1)!;
          if (previous !== main && !previous.destroyed) {
            previous.destroy();
            previous.emit("closed");
          }
          const dirty = ["half typed", "question open", "closed", "server stopped"].includes(page);
          main.words = "";
          await pageAt("/journal", dirty);
          main.show();
          watch(main);
          closeResult = "quit";
          matrixExits = 0;
          const failed = note === "failed save" || note === "failed then working";
          const ask = failed || dirty || page === "frozen" || note === "frozen";
          let editor: Win | undefined;
          const oldOnline = online;
          try {
            if (note !== "never opened") {
              actions.quickCapture();
              await settle();
              editor = windows.at(-1)!;
              const event = { sender: editor.webContents, senderFrame: editor.webContents.mainFrame };
              const local = handlers.get("tempo:local");
              const edit = handlers.get("tempo:edit");
              editor.editorVersion = local(event, "read", "").version;
              editor.words = note === "empty" ? "" : "pending words";
              storageAvailable = !(failed || note === "sent" || note === "erased");
              const result = edit(event, editor.words, editor.editorVersion);
              expect(result).toContain(storageAvailable ? "saved" : "Could not save");
              if (note === "erased") {
                editor.words = "";
                edit(event, "", editor.editorVersion);
              }
              storageAvailable = note !== "failed save";
              if (note === "sent") {
                expect(local(event, "send", editor.words, editor.editorVersion).canStart).toBe(true);
                await settle();
              }
              if (note === "saved draft" || note === "closed") {
                expect(local(event, "read", "").text).toBe(editor.words);
                editor.destroy();
                editor.emit("closed");
                if (note === "saved draft") {
                  actions.quickCapture();
                  await settle();
                  editor = windows.at(-1)!;
                  const reopened = { sender: editor.webContents, senderFrame: editor.webContents.mainFrame };
                  editor.words = local(reopened, "read", "").text;
                  expect(editor.words).toBe("pending words");
                }
              }
              if (note === "frozen") {
                editor.silent = true;
                editor.webContents.emit("unresponsive");
              }
            }
            if (page === "closed") main.emit("close", { preventDefault: noop });
            if (page === "server stopped") {
              online = false;
              await ticks[0]!();
              await settle();
            }
            if (page === "frozen") {
              main.silent = true;
              main.webContents.emit("unresponsive");
            }
            const writes = pageWrites;
            const words = editor?.words;
            if (page === "question open") {
              app.emit("second-instance", {}, ["tempo://pages"]);
              await settle();
              expect(questions).toHaveLength(1);
              desktop.front = undefined;
            }
            const start = performance.now();
            quit();
            await settle();
            expect(questions).toHaveLength(ask ? 1 : 0);
            if (ask) {
              expect(lastPrompt?.visible).toBe(true);
              expect(desktop.front === lastPrompt?.parent).toBe(true);
              if (failed) expect(promptText).toContain("could not be saved");
              questions.shift()!(leave ? 1 : 0);
              await settle();
            }
            expect(matrixExits).toBe(!ask || leave ? 1 : 0);
            if (leave && note === "failed then working" && editor) {
              const event = { sender: editor.webContents, senderFrame: editor.webContents.mainFrame };
              const current = handlers.get("tempo:local")(event, "read", "");
              if (page === "server stopped") {
                expect(current.text).toBe("");
                const saved = JSON.parse(readFileSync(join(dir, "drafts"), "utf8"));
                expect(saved.at(-1)).toMatchObject({ user: "", heldFor: "one", text: words, pending: false });
              } else expect(current.text).toBe(words);
            }
            expect(performance.now() - start).toBeLessThan(5000);
            expect(pageWrites).toBe(writes);
            if (ask && !leave) {
              if (dirty) expect(main.words).toBe("unfinished memory");
              if (editor && note !== "closed") {
                expect(editor.destroyed).toBe(false);
                expect(editor.words).toBe(words);
                expect(editor.isVisible() && editor.isAlwaysOnTop()).toBe(true);
              }
            }
          } finally {
            storageAvailable = true;
            online = oldOnline;
            main.silent = false;
            main.webContents.emit("responsive");
            editor?.webContents.emit("responsive");
            if (editor) editor.silent = false;
            questions.shift()?.(0);
            main.destroyed = false;
            await settle();
            matrixExits = undefined;
            main.show();
            closeResult = "keep";
          }
        });
      }
    }
  }
}

for (const [source, quit] of [
  ["tray", () => menu.find(item => item.label === "Quit")!.click()],
  ["menu", () => actions.quit()],
  ["keyboard", () => app.quit()],
] as const) {
  for (const unsaved of ["main", "capture", "both"]) {
    test(`visible Quit question via ${source} with ${unsaved} edits`, async () => {
      const { main } = await pageAt("/journal", unsaved !== "capture");
      actions.quickCapture();
      await settle();
      const capture = windows.at(-1)!;
      const event = { sender: capture.webContents, senderFrame: capture.webContents.mainFrame };
      const read = () => handlers.get("tempo:local")(event, "read", "");
      const edit = handlers.get("tempo:edit");
      capture.editorVersion = read().version;
      capture.words = "keep locally";
      const before = pageWrites;
      storageAvailable = unsaved === "main";
      const result = edit(event, capture.words, capture.editorVersion);
      storageAvailable = true;
      expect(result).toContain(unsaved === "main" ? "saved" : "Could not save");
      const owner = unsaved === "main" ? main : capture;
      const close = mock(noop);
      main.on("close", close);
      closeResult = "keep";
      try {
        main.hide();
        for (const answer of [0, 1]) {
          quit();
          await settle();
          expect(questions).toHaveLength(1);
          const prompt = lastPrompt;
          actions.quickCapture();
          expect(capture.isAlwaysOnTop() && capture.isVisible()).toBe(false);
          questions.shift()!(answer);
          await settle();
          expect(prompt?.visible).toBe(true);
          expect(prompt?.parent === owner).toBe(true);
          if (!answer) {
            expect(close).not.toHaveBeenCalled();
            expect(owner.isVisible() && desktop.front === owner).toBe(true);
            if (unsaved !== "capture") expect(main.words).toBe("unfinished memory");
            actions.quickCapture();
            expect(windows.at(-1) === capture).toBe(true);
            expect(capture.words).toBe("keep locally");
          }
        }
        expect(close).toHaveBeenCalledTimes(1);
        expect(read().text).toBe("keep locally");
        expect(read().canStart).toBe(false);
        expect(pageWrites).toBe(before);
        expect(loads.filter(url => url !== "tempo-shell://capture/")).toEqual([]);
      } finally {
        main.off("close", close);
        main.show();
        edit(event, capture.words, capture.editorVersion);
      }
    });
  }
}

test("Leave closes after warning that the local retry may fail", async () => {
  const { main } = await pageAt("/today");
  actions.quickCapture();
  await settle();
  const capture = windows.at(-1)!;
  const event = { sender: capture.webContents, senderFrame: capture.webContents.mainFrame };
  capture.editorVersion = handlers.get("tempo:local")(event, "read", "").version;
  capture.words = "still here";
  const close = mock(noop);
  main.on("close", close);
  const before = pageWrites;
  storageAvailable = false;
  try {
    expect(handlers.get("tempo:edit")(event, capture.words, capture.editorVersion)).toContain("Could not save");
    actions.quit();
    await settle();
    questions.shift()!(1);
    await settle();
    expect(close).toHaveBeenCalledTimes(1);
    expect(promptText).toContain("could not be saved");
    expect(desktop.front === capture && capture.isVisible() && capture.isAlwaysOnTop()).toBe(true);
    expect(capture.words).toBe("still here");
    expect(pageWrites).toBe(before);
  } finally {
    storageAvailable = true;
    main.off("close", close);
    handlers.get("tempo:edit")(event, capture.words, capture.editorVersion);
  }
});

test("Stay cancels Quit and the next Quit asks once and closes once", async () => {
  const { main } = await pageAt("/journal", true);
  main.veto = true;
  closeResult = "quit";
  actions.quit();
  expect(questions).toHaveLength(1);
  questions.shift()!(0);
  await settle();
  expect(closes).toBe(0);
  expect(main.words).toBe("unfinished memory");
  actions.quit();
  expect(questions).toHaveLength(1);
  questions.shift()!(1);
  await settle();
  expect(questions).toHaveLength(0);
  expect(closes).toBe(1);
});

test("Linux notice worker does not hold Quit while native show is stalled", async () => {
  const { linuxNotices } = await import("../core/notice-worker");
  const { spawn } = await import("node:child_process");
  // A real child reads the pipe and stops responding during a native call.
  const child = spawn(process.execPath, ["-e", `
    process.stdin.once("data", () => {
      console.log("1 sending");
      setInterval(() => {}, 1000);
    });
  `]);
  const exited = new Promise(resolve => child.once("exit", resolve));
  const service = linuxNotices(() => child);
  const notice = service.create({ title: "Practice" }, noop);
  try {
    const started = new Promise(resolve => notice.once("sending", resolve));
    notice.show();
    await started;
    const start = performance.now();
    service.stop();
    await exited;
    expect(performance.now() - start).toBeLessThan(2000);
  } finally {
    child.kill("SIGKILL");
  }
});

test("Linux helper inherits only the parent's sandbox switch", async () => {
  const { workerSwitches } = await import("../core/notice-worker");
  expect(workerSwitches(["tempo", "--some-flag", "--no-sandbox", "--no-sandbox"])).toEqual(["--no-sandbox"]);
  expect(workerSwitches(["tempo", "--some-flag", "--no-sandbox-extra"])).toEqual([]);
  expect(workerSwitches(["tempo", "--", "--no-sandbox"])).toEqual([]);
});

test("a failed Linux launch uses the alternate transport once before sending", async () => {
  const { linuxNotices } = await import("../core/notice-worker");
  const { spawn } = await import("node:child_process");
  let starts = 0;
  const service = linuxNotices(() => spawn(process.execPath, ["-e", "process.exit(133)"]), () => {
    starts++;
    return spawn(process.execPath, ["-e", `
      process.stdin.once("data", () => console.log("1 sending\\n1 show\\n1 action"));
    `]);
  });
  try {
    const notice = service.create({ title: "Practice" }, noop);
    const events: string[] = [];
    const result = new Promise<void>(resolve => {
      for (const name of ["sending", "show", "action", "refused"]) notice.once(name, () => {
        events.push(name);
        if (name === "action" || name === "refused") resolve();
      });
    });
    notice.show();
    await result;
    expect(starts).toBe(1);
    expect(events).toEqual(["sending", "show", "action"]);
  } finally { service.stop(); }
});

test("a worker lost after sending never starts the fallback", async () => {
  const { linuxNotices } = await import("../core/notice-worker");
  const { spawn } = await import("node:child_process");
  let starts = 0;
  const service = linuxNotices(() => spawn(process.execPath, ["-e", `
    process.stdin.once("data", () => {
      process.stdout.write("1 sending\\n", () => process.exit(133));
    });
  `]), () => { starts++; throw new Error("unexpected fallback"); });
  try {
    const notice = service.create({ title: "Practice" }, noop);
    const result = new Promise<string>(resolve => {
      for (const name of ["failed", "refused"]) notice.once(name, () => resolve(name));
    });
    notice.show();
    expect(await result).toBe("failed");
    expect(starts).toBe(0);
  } finally { service.stop(); }
});

test("Linux worker and monitor stop on pipe loss even when blocked", async () => {
  if (process.platform !== "linux") return;
  const { linkedProcess } = await import("../core/notice-worker");
  const { once } = await import("node:events");
  for (const pipe of ["stdin", "stdout"] as const) {
    const child = linkedProcess("/bin/sh", ["-c", "echo ready; exec sleep 30"]);
    try {
      await once(child.stdout, "data");
      const stopped = once(child, "close");
      child[pipe].destroy();
      await stopped;
    } finally { child.kill("SIGKILL"); }
  }
});

test("Linux default action delivered just after close still reaches its notice once", async () => {
  const { linuxNotices } = await import("../core/notice-worker");
  const { spawn } = await import("node:child_process");
  const service = linuxNotices(() => spawn(process.execPath, ["-e", `
    process.stdin.once("data", () => console.log("1 sending\\n1 show\\n1 close\\n1 click"));
  `]));
  try {
    const n = service.create({ title: "Practice" }, noop);
    let clicks = 0;
    n.on("click", () => { clicks++; });
    const closed = new Promise(resolve => n.once("close", resolve));
    n.show();
    await closed;
    await settle();
    expect(clicks).toBe(1);
  } finally { service.stop(); }
});
