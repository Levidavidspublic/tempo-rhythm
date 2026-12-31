import { mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  Notification,
  protocol,
  session,
  shell,
  Tray,
  type IpcMainInvokeEvent,
} from "electron";
import { autoUpdater } from "electron-updater";
import { aboutDetail, aboutText } from "./build-server";
import { captureService } from "./capture";
import { capturePage, firstStartPage, offlinePage, shortcutPage } from "./pages";
import { installMenu } from "./menu";
import { permissions } from "./permissions";
import { readStore, writeStore } from "./store";
import { createWinWindow, type ShellWindow } from "../win/window";
import type { ShellActions, ShellPlatform } from "./types";
import { updates } from "./updates";
import {
  HOSTED_SERVER,
  webVersion,
  isSafeExternal,
  joinServerPath,
  LOCAL_SCHEME,
  parseServerAddress,
  pathFromTempoLink,
} from "./urls";

const taskUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let started = false;
let tray: Tray;
const local = (page: string) => `${LOCAL_SCHEME}://${page}/`;
function fromBrowserWindow(window: BrowserWindow): ShellWindow {
  return {
    webContents: window.webContents,
    dialogParent: window,
    loadURL: (url) => window.loadURL(url),
    show: () => window.show(),
    hide: () => window.hide(),
    focus: () => window.focus(),
    isVisible: () => window.isVisible(),
    isFocused: () => window.isFocused(),
    isMinimized: () => window.isMinimized(),
    restore: () => window.restore(),
    getBounds: () => window.getBounds(),
    isDestroyed: () => window.isDestroyed(),
    on: ((event: "move" | "resize" | "blur" | "minimize" | "hide" | "close", listener: (...args: never[]) => void) => {
      window.on(event as "close", listener as never);
    }) as ShellWindow["on"],
  };
}
export async function startShell(platform: ShellPlatform, site = HOSTED_SERVER, allowChange = false): Promise<void> {
  if (started) return;
  started = true;
  protocol.registerSchemesAsPrivileged([
    { scheme: LOCAL_SCHEME, privileges: { standard: true, secure: true } },
  ]);
  // Test builds must never inherit production cookies, drafts or saved server choices.
  if (site !== HOSTED_SERVER) {
    const id = createHash("sha256").update(site).digest("hex").slice(0, 16);
    const profile = join(app.getPath("userData"), `test-${id}`);
    mkdirSync(profile, { recursive: true });
    app.setPath("userData", profile);
  }
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return;
  }
  let path = pathFromArgv(process.argv);
  let ready = false;
  app.on("open-url", (event, url) => {
    event.preventDefault();
    const link = pathFromTempoLink(url);
    if (link) {
      path = link;
      if (ready) openWindow();
    }
  });
  app.on("second-instance", (_, argv) => {
    path = pathFromArgv(argv) ?? path;
    if (ready) openWindow();
  });
  if (platform.id === "win") app.setAppUserModelId("dev.tempoflow.desktop");
  await app.whenReady();
  const dir = app.getPath("userData"),
    store = readStore(dir);
  store.serverUrl = allowChange ? store.serverUrl ?? site : site;
  let previousServer: string | null = null;
  const save = () => writeStore(dir, { ...store, serverUrl: store.serverUrl ?? previousServer });
  save();
  const origin = () =>
    store.serverUrl ? (parseServerAddress(store.serverUrl)?.origin ?? null) : null;
  const allowed = (url: string) =>
    typeof url === "string" && !!origin() && parseServerAddress(url)?.origin === origin();
  const update = updates(autoUpdater, platform, store, save);
  if (store.installVersion && (await update.check(false, true))) return;
  let win: ShellWindow;
  let capture: BrowserWindow | undefined;
  let quitting = false;
  let target = "";
  let loading: NodeJS.Timeout | undefined;
  let down = false;
  let dirty = false;
  let captureDirty = false;
  let quitPrompt = false;
  let accepted: symbol | undefined;
  let onVeto: (() => void) | undefined;
  function navigate(url: string) {
    const attempt = onVeto;
    const permission = accepted;
    return win.loadURL(url).finally(() => {
      if (accepted === permission) accepted = undefined;
      if (onVeto === attempt) onVeto = undefined;
    });
  }
  let probing = false;
  let generation = 0;
  const ses = session.defaultSession;
  let prompted: string | undefined;
  const notes = captureService(
    dir,
    origin,
    () => {
      capture?.destroy();
      capture = undefined;
    },
    () => {
      const state = notes.state();
      if (!capture && quitPrompt) return;
      if (!capture && state.offer && state.offer !== prompted && !quitting) showCapture(true);
      prompted = state.offer;
      capture?.webContents.send("tempo:state", state);
    },
    () => {
      clearNotifications();
      showSignIn();
    },
    clearNotifications
  );
  const prefs = {
    preload: join(__dirname, "preload.js"),
    contextIsolation: true,
    sandbox: true,
    nodeIntegration: false,
    webSecurity: true,
    allowRunningInsecureContent: false,
    additionalArguments: [`--tempo-version=${app.getVersion()}`, `--tempo-platform=${platform.id}`],
  };
  function outside(url: string) {
    if (isSafeExternal(url) && !new URL(url).username && !new URL(url).password)
      void shell.openExternal(url).catch(() => {});
  }
  function guard(window: { webContents: BrowserWindow["webContents"] }, remote: boolean) {
    const contents = window.webContents;
    contents.setWindowOpenHandler(({ url }) => {
      if (remote && allowed(contents.getURL())) outside(url);
      return { action: "deny" };
    });
    function navigate(event: Electron.Event, url: string) {
      if (remote && allowed(url)) return;
      event.preventDefault();
      if (remote && allowed(contents.getURL())) outside(url);
    }
    contents.on("will-navigate", navigate);
    contents.on("will-redirect", (event, url) => {
      if (remote && allowed(url)) return;
      event.preventDefault();
      if (remote && event.isMainFrame && allowed(target)) outside(url);
    });
    contents.on("will-frame-navigate", (event) => {
      if (!event.isMainFrame && (!remote || !allowed(event.url))) event.preventDefault();
    });
  }
  function load(url: string) {
    clearTimeout(loading);
    dirty = false;
    down = false;
    notFound = false;
    if (allowed(url)) {
      target = url;
      timeout();
    }
    void navigate(url).catch((error) => {
      if (error?.errno === -3 || error?.code === "ERR_ABORTED" || error?.message === "ERR_ABORTED") return;
      if (target === url && allowed(url)) offline();
    });
  }
  function timeout() {
    clearTimeout(loading);
    loading = setTimeout(() => {
      loading = undefined;
      void probe();
    }, 15000);
  }
  function offline() {
    clearTimeout(loading);
    loading = undefined;
    if (!allowed(target) || down) return;
    down = true;
    notes.offline();
    if (dirty) {
      win.webContents.send("tempo:connection", true);
      return;
    }
    void win.loadURL(local("offline")).catch(() => {});
  }
  async function probe() {
    const server = origin();
    if (!server || probing || (loading && win.webContents.isLoadingMainFrame())) return;
    const current = generation;
    probing = true;
    try {
      const response = await ses.fetch(`${server}/api/health`, {
        cache: "no-store",
        credentials: "omit",
        redirect: "error",
        signal: AbortSignal.timeout(6000),
      });
      if (!response.ok || !((await response.json()) as { ok?: boolean }).ok) throw new Error();
      if (current !== generation) return;
      if (down) {
        down = false;
        if (dirty) win.webContents.send("tempo:connection", false);
        else if (allowed(target)) load(target);
      }
      void notes.sync(true);
    } catch {
      if (current === generation) offline();
    } finally {
      probing = false;
    }
  }
  function showSignIn() {
    const server = origin();
    if (!server || win.isDestroyed() || down) return;
    const current = win.webContents.getURL();
    try {
      const path = new URL(current).pathname;
      if (path === "/sign-in" || path.startsWith("/sign-in/") || path === "/sign-up") return;
    } catch {
      return;
    }
    load(joinServerPath(new URL(server), "/sign-in"));
  }
  function home() {
    const server = origin();
    if (!server) {
      load(local("start"));
      return;
    }
    const url = joinServerPath(new URL(server), path ?? "/today");
    path = null;
    load(url);
  }
  let notFound = false;
  let watching = false;
  let checked: ((pending: boolean) => void) | undefined;
  function refreshEdits() {
    return new Promise<void>((resolve) => {
      // Replies carry only a boolean. Drain a timed-out reply before
      // sending another request so it cannot approve a later action.
      if (checked) {
        dirty = true;
        resolve();
        return;
      }
      const timer = setTimeout(() => {
        checked = () => { checked = undefined; };
        dirty = true;
        resolve();
      }, 1000);
      checked = (pending) => {
        clearTimeout(timer);
        checked = undefined;
        dirty = pending;
        resolve();
      };
      try {
        win.webContents.send("tempo:check");
      } catch {
        checked(true);
      }
    });
  }
  let asking = false;
  let draftSaved: ((saved: boolean) => void) | undefined;
  function retryDraft(editor: BrowserWindow) {
    return new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => finish(false), 1000);
      function finish(saved: boolean) {
        clearTimeout(timer);
        draftSaved = undefined;
        resolve(saved);
      }
      draftSaved = finish;
      try {
        editor.webContents.send("tempo:save-draft");
      } catch {
        finish(false);
      }
    });
  }
  async function confirmLeave(quit: boolean) {
    const editor = quit && capture && !capture.isDestroyed() ? capture : undefined;
    const owner = captureDirty ? editor : undefined;
    quitPrompt = quit;
    try {
      if (owner) {
        owner.setAlwaysOnTop(false);
        if (owner.isMinimized()) owner.restore();
        owner.show();
        owner.focus();
      } else if (quit) {
        // Keep the editor alive without covering the main window's dialog.
        editor?.hide();
        focusWindow();
      }
      const answer = await dialog.showMessageBox(owner ?? win.dialogParent, {
        message: "Leave this page? Unsaved edits may be lost.",
        buttons: ["Stay", "Leave"],
        cancelId: 0,
        defaultId: 0,
      });
      if (answer.response !== 1) return false;
      if (!quit || !captureDirty) return true;
      // A failed local write must never turn into a submission or a lost note.
      return !!owner && owner === capture && !owner.isDestroyed() && await retryDraft(owner);
    } finally {
      quitPrompt = false;
      if (owner && !owner.isDestroyed()) {
        owner.setAlwaysOnTop(true);
        owner.focus();
      } else if (quit && !win.isDestroyed()) focusWindow();
    }
  }
  let accountVersion = 0;
  async function leavePage(proceed: () => void, action: "notice" | "quit" | "link" = "link", refused = false) {
    if (asking || quitting || win.isDestroyed()) return;
    const before = accountVersion;
    const page = win.webContents.getURL();
    const current = () => !quitting && !win.isDestroyed() &&
      (before !== accountVersion ? action === "notice" : page === win.webContents.getURL());
    asking = true;
    try {
      if (watching && !refused) await refreshEdits();
      if (!current()) return;
      if (refused || dirty || (action === "quit" && captureDirty)) {
        if (!await confirmLeave(action === "quit") || !current()) return;
        if (refused || dirty) accepted = Symbol();
      }
    } catch {
      // A dismissed dialog never grants permission to leave.
      return;
    } finally {
      asking = false;
    }
    // A page may start refusing after the check. Keep the action only for
    // this attempt, and retry it only after an explicit Leave.
    onVeto = accepted ? undefined : () => {
      setImmediate(() => {
        if (current()) void leavePage(proceed, action, true);
      });
    };
    proceed();
  }
  function focusWindow() {
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  }
  function openWindow() {
    focusWindow();
    if ((path || notFound) && origin()) {
      const link = path ?? "/today";
      path = null;
      void leavePage(() => {
        path = link;
        home();
      });
    }
  }
  function quickCapture() {
    showCapture(false);
  }
  function showCapture(confirmed: boolean) {
    if (quitPrompt) return;
    if (!origin()) {
      openWindow();
      return;
    }
    if (!capture || capture.isDestroyed()) {
      const window = new BrowserWindow({
        width: 500,
        height: 420,
        useContentSize: true,
        minWidth: 460,
        minHeight: 400,
        alwaysOnTop: true,
        autoHideMenuBar: true,
        webPreferences: prefs,
      });
      if (!confirmed) notes.open();
      capture = window;
      guard(window, false);
      window.on("closed", () => {
        if (capture === window) capture = undefined;
      });
      void window.loadURL(local("capture")).catch(() => {});
      if (!confirmed) void notes.sync();
    }
    capture.show();
    capture.focus();
  }
  const notifications = new Set<Notification>();
  // The OS can dismiss a notice during the question. Keep a separate strong
  // reference until the asynchronous click handler finishes.
  let openingNotice: Notification | undefined;
  function clearNotifications() {
    accountVersion++;
    for (const notification of notifications) notification.close();
    notifications.clear();
    shownNotes.clear();
    if (win && !win.isDestroyed()) win.webContents.send("tempo:clear-reminders");
    app.setBadgeCount(0);
  }
  function changeServer() {
    if (!allowChange) return;
    void leavePage(() => {
      generation++;
      clearNotifications();
      notes.reset();
      path = null;
      target = "";
      previousServer = origin() ?? previousServer;
      store.serverUrl = null;
      home();
      openWindow();
    });
  }
  function shortcut() {
    globalShortcut.unregisterAll();
    if (!store.shortcut) return;
    try {
      if (globalShortcut.register(store.shortcut, quickCapture)) return;
    } catch {}
    void dialog.showMessageBox({
      message: "Quick capture shortcut unavailable. Choose another in the tray menu.",
    });
  }
  function from(
    event: IpcMainInvokeEvent,
    window: { webContents: BrowserWindow["webContents"]; isDestroyed(): boolean } | undefined,
    page?: string
  ) {
    if (
      !window ||
      window.isDestroyed() ||
      event.sender !== window.webContents ||
      !event.senderFrame ||
      event.senderFrame !== event.sender.mainFrame
    )
      return false;
    const url = event.senderFrame.url;
    return url === event.sender.getURL() && (page ? url === local(page) : allowed(url));
  }
  const shownNotes = new Set<string>();
  ipcMain.handle("tempo:notify", (event, title, body, id, action, targetId) => {
    if (
      !from(event, win) ||
      typeof title !== "string" ||
      typeof body !== "string" ||
      !Notification.isSupported()
    )
      return false;
    // A reminder is for when the window is not in front, and only once.
    if (win.isFocused() && win.isVisible() && !win.isMinimized()) return false;
    const key = typeof id === "string" && id ? `reminder:${id}` : `${title}\n${body}`;
    if (shownNotes.has(key)) return false;
    shownNotes.add(key);
    // Linux notice servers can dismiss a body click without a click event. The Open task button still reaches the shell.
    const notification = new Notification({
      title: title.slice(0, 120),
      body: body.slice(0, 500),
      actions: [{ type: "button", text: action === "Do now" ? "Do now" : "Open task" }],
    });
    notifications.add(notification);
    notification.once("close", () => notifications.delete(notification));
    const issuedTo = accountVersion;
    const task = action === "Open task" && typeof targetId === "string" && taskUuid.test(targetId)
      ? targetId : null;
    function followNotice() {
      const server = origin();
      if (!server) return;
      const url = new URL("/today", server);
      if (issuedTo === accountVersion && task) {
        url.pathname = "/tasks";
        // A fragment-only change does not mount Tasks again. Alternate
        // the query when already there, even for consecutive notices.
        const current = new URL(win.webContents.getURL() || "/", server);
        if (current.pathname === "/tasks" && !current.search) url.search = "?notice=1";
        url.hash = `task-${task}`;
      }
      // A page can veto this navigation. Never queue it for a retry.
      void navigate(url.href).catch(() => {});
    }
    const openFromNotice = () => {
      if (openingNotice || asking || quitting || win.isDestroyed()) return;
      openingNotice = notification;
      setImmediate(async () => {
        try {
          if (quitting || win.isDestroyed()) return;
          focusWindow();
          await leavePage(followNotice, "notice");
        } finally {
          openingNotice = undefined;
        }
      });
    };
    notification.once("click", openFromNotice);
    notification.once("action", openFromNotice);
    notification.show();
    return true;
  });
  ipcMain.handle("tempo:window-away", (event) => {
    if (!from(event, win)) return false;
    return !win.isFocused() || !win.isVisible() || win.isMinimized();
  });
  ipcMain.handle("tempo:setBadge", (event, count) => {
    if (!from(event, win) || typeof count !== "number" || !Number.isFinite(count)) return false;
    app.setBadgeCount(Math.max(0, Math.floor(count)));
    return true;
  });
  ipcMain.handle("tempo:watch", (event) => {
    if (from(event, win)) watching = true;
  });
  ipcMain.handle("tempo:checked", (event, value) => {
    if (from(event, win)) checked?.(value !== false);
  });
  ipcMain.handle("tempo:dirty", (event, value) => {
    if (!from(event, win)) return;
    dirty = value !== false;
    if (dirty) accepted = undefined;
  });
  ipcMain.handle("tempo:edit", (event, text, version) => {
    if (!from(event, capture, "capture") || typeof text !== "string") return false;
    captureDirty = !(typeof version === "number" && notes.persist(text, version));
    draftSaved?.(!captureDirty);
    return captureDirty ? "Could not save. Keep this window open." : "Draft saved on this device.";
  });
  let error = "";
  ipcMain.handle("tempo:local", (event, action, value, version) => {
    if (typeof value !== "string") return false;
    if (from(event, capture, "capture")) {
      if (action === "read") return notes.state();
      if (version !== notes.state().version) return notes.state();
      if (action === "yes" || action === "decline") {
        const state = notes.answer(value, action === "yes");
        if (action === "yes") void notes.sync();
        return state;
      }
      if (action === "send") return { version, ...notes.submit(value) };
      if (action === "another") return notes.another();
    }
    if (action === "shortcut" && from(event, win, "shortcut")) {
      store.shortcut = value.trim() || null;
      save();
      shortcut();
      home();
      return true;
    }
    if (action === "cancel" && previousServer && from(event, win, "start") && !origin()) {
      store.serverUrl = previousServer;
      previousServer = null;
      error = "";
      save();
      home();
      void notes.sync();
      return true;
    }
    if ((action === "choose" || action === "hosted") && from(event, win, "start") && !origin()) {
      const server = parseServerAddress(action === "hosted" ? site : value);
      error = server ? "" : "Use https, or an address on this same computer.";
      store.serverUrl = server?.origin ?? null;
      if (server) {
        previousServer = null;
        save();
      }
      home();
      void notes.sync();
      return true;
    }
    return false;
  });
  protocol.handle(LOCAL_SCHEME, (request) => {
    const url = request.url;
    const html =
      url === local("start")
        ? firstStartPage(error, !!previousServer)
        : url === local("capture")
          ? capturePage()
          : url === local("offline")
            ? offlinePage()
            : url === local("shortcut")
              ? shortcutPage(store.shortcut)
              : null;
    return new Response(html, {
      status: html ? 200 : 404,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "content-security-policy": "frame-ancestors 'none'",
      },
    });
  });
  const { width, height, x, y } = store.window;
  win =
    platform.id === "win"
      ? createWinWindow({ width, height, x, y, show: false, webPreferences: prefs })
      : fromBrowserWindow(new BrowserWindow({ width, height, x, y, show: false, webPreferences: prefs }));
  guard(win, true);
  permissions(() => win.webContents, allowed);
  const web = win.webContents;
  ses.webRequest.onErrorOccurred((details) => {
    if (
      details.webContentsId === web.id &&
      details.resourceType === "xhr" &&
      details.error !== "net::ERR_ABORTED" &&
      allowed(details.url)
    )
      void probe();
  });
  web.on("render-process-gone", () => {
    dirty = false;
    offline();
  });
  function resumeAddress(url: string) {
    const address = new URL(url);
    // Reconnection restores the page, never a one-time task selection.
    if (address.pathname !== "/tasks" || !address.hash.startsWith("#task-")) return url;
    address.hash = "";
    return address.href;
  }
  web.on("did-start-navigation", (_event, url, inPlace, main) => {
    if (main && allowed(url)) {
      target = resumeAddress(url);
      if (!inPlace) {
        down = false;
        timeout();
      }
    }
  });
  web.on("did-navigate-in-page", (_, url, main) => {
    if (main && allowed(url)) target = resumeAddress(url);
  });
  web.on("did-navigate", (_, url, status) => {
    accepted = undefined;
    onVeto = undefined;
    watching = false;
    checked?.(true);
    notFound = status === 404 && allowed(url);
    if (!allowed(url)) return;
    target = resumeAddress(url);
    down = false;
    dirty = false;
    if (status >= 500) offline();
  });
  web.on("did-finish-load", () => {
    clearTimeout(loading);
    loading = undefined;
    if (allowed(web.getURL()) && !down) void notes.sync();
  });
  web.on("did-fail-load", (_, code, _desc, url, main) => {
    // A failed document replaced the editor. An aborted navigation kept it.
    if (!main || code === -3 || !allowed(url) || resumeAddress(url) !== target) return;
    dirty = false;
    down = false;
    offline();
  });
  ses.webRequest.onBeforeRequest((details, callback) => {
    if (
      allowed(details.url) &&
      details.method === "POST" &&
      new URL(details.url).pathname === "/api/auth/insforge/sign-out"
    )
      notes.pause();
    callback({});
  });
  ses.webRequest.onCompleted((details) => {
    const server = origin();
    if (!server || !allowed(details.url)) return;
    const route = new URL(details.url).pathname;
    if (
      route === "/api/auth/insforge/sign-out" &&
      details.method === "POST" &&
      details.statusCode === 204
    ) {
      generation++;
      notes.signOut(server);
      clearNotifications();
      dirty = false;
      web.send("tempo:signed-out");
    } else if (route === "/api/auth/insforge/refresh" && details.statusCode === 401)
      notes.signedOut();
    else if (
      details.webContentsId === web.id &&
      details.statusCode >= 500 &&
      route.startsWith("/api/")
    )
      void probe();
  });
  let movement: NodeJS.Timeout | undefined;
  function persist() {
    clearTimeout(movement);
    store.window = win.getBounds();
    save();
  }
  function moved() {
    clearTimeout(movement);
    movement = setTimeout(persist, 300);
  }
  win.on("move", moved);
  win.on("resize", moved);
  const tellAway = () => {
    if (!win.isDestroyed()) win.webContents.send("tempo:window-away");
  };
  win.on("blur", tellAway);
  win.on("minimize", tellAway);
  win.on("hide", tellAway);
  function checkCancellation(event: { preventDefault(): void }) {
    const permission = accepted;
    queueMicrotask(() => {
      if ("defaultPrevented" in event && event.defaultPrevented && permission === accepted) {
        accepted = undefined;
        onVeto = undefined;
        quitting = false;
      }
    });
  }
  win.on("close", (event) => {
    persist();
    if (!quitting) {
      event.preventDefault();
      win.hide();
    } else checkCancellation(event);
  });
  let confirmedQuit = false;
  app.on("before-quit", (event) => {
    if ((watching || dirty || captureDirty) && !confirmedQuit && !win.isDestroyed()) {
      event.preventDefault();
      void leavePage(() => {
        confirmedQuit = true;
        try {
          app.quit();
        } finally {
          confirmedQuit = false;
        }
      }, "quit");
      return;
    }
    quitting = true;
    checkCancellation(event);
    // Another listener can cancel before-quit or close without an unload event.
    setImmediate(() => {
      if (!win.isDestroyed()) quitting = false;
    });
  });
  web.on("will-prevent-unload", (event) => {
    // In Electron, preventing this event permits the requested unload.
    if (accepted) {
      accepted = undefined;
      event.preventDefault();
    } else {
      dirty = true;
      onVeto?.();
    }
    onVeto = undefined;
    quitting = false;
  });
  app.on("window-all-closed", () => {
    if (platform.id !== "mac") app.quit();
  });
  const actions: ShellActions = {
    openWindow,
    quickCapture,
    changeServer,
    allowChangeServer: allowChange,
    async showAbout() {
      const server = origin();
      let version = "unavailable";
      if (server) {
        try {
          const response = await ses.fetch(`${server}/api/health`, {
            credentials: "omit", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5000),
          });
          if (response.ok) version = webVersion(await response.json());
        } catch { /* Offline. The installed version is still available. */ }
      }
      await dialog.showMessageBox(win.dialogParent, {
        message: "About Tempo Flow",
        detail: [
          (platform.id === "mac" ? aboutText : aboutDetail)(app.getVersion(), version),
          server,
        ].join("\n"),
      });
    },
    checkForUpdate: () => void update.check(),
    quit: () => app.quit(),
  };
  installMenu(platform, actions);
  tray = new Tray(platform.trayIcon);
  tray.setToolTip("Tempo Flow");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Open", click: openWindow },
      { label: "Quick capture", click: quickCapture },
      {
        label: "Quick capture shortcut",
        click: () => {
          void leavePage(() => {
            target = "";
            load(local("shortcut"));
            openWindow();
          });
        },
      },
      { label: "Quit", click: actions.quit },
    ])
  );
  tray.on("click", openWindow);
  if (app.isPackaged) app.setAsDefaultProtocolClient("tempo");
  shortcut();
  ready = true;
  home();
  openWindow();
  void notes.sync();
  setInterval(() => void probe(), 4000).unref();
  update.schedule();
}
function pathFromArgv(argv: string[]) {
  for (const item of argv) {
    const path = pathFromTempoLink(item);
    if (path) return path;
  }
  return null;
}
