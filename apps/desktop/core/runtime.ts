import { noticeRoutes, restoreMacNotices, taskUuid, windowsToast } from "./activation";
import type { EventEmitter } from "node:events";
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
import { readStore, reminderHistory, reminderKey, writeStore } from "./store";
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

export type DesktopNotice = Pick<EventEmitter, "once"> & Pick<Notification, "show" | "close">;
export interface NoticeService {
  create(options: Electron.NotificationConstructorOptions, available: () => void): DesktopNotice;
  cannotReplace: boolean;
  stop(): void;
}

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
export async function startShell(platform: ShellPlatform, site = HOSTED_SERVER, allowChange = false, service?: NoticeService): Promise<void> {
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
  function activateNotice(id: string) {
    path = `/notice/${id}`;
    if (ready) openWindow();
  }
  if (platform.id === "mac") app.once("ready", (_, info) => {
    if (typeof info?.identifier === "string" && info.actionIdentifier !== "com.apple.UNNotificationDismissActionIdentifier")
      activateNotice(info.identifier);
  });
  app.on("open-url", (event, url) => {
    event.preventDefault();
    const link = pathFromTempoLink(url);
    if (link) {
      path = link;
      if (ready) openWindow();
    }
  });
  app.on("second-instance", (_, argv) => {
    const link = pathFromArgv(argv);
    if (!link) {
      if (ready) focusWindow();
      return;
    }
    path = link;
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
  let win: ShellWindow;
  let capture: BrowserWindow | undefined;
  let quitting = false;
  let target = "";
  let loading: NodeJS.Timeout | undefined;
  let down = false;
  let dirty = false;
  let captureDirty = false;
  let closingCapture = false;
  let frontDialog: (() => void) | undefined;
  const update = updates(autoUpdater, platform, store, save, ask);
  if (store.installVersion && (await update.check(false, true))) return;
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
  let launchConfirmed: (() => void) | undefined;
  const notes = captureService(
    dir,
    origin,
    () => {
      capture?.destroy();
      capture = undefined;
    },
    () => {
      if (notes.confirmedUser()) launchConfirmed?.();
      const state = notes.state();
      if (!capture && frontDialog) return;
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
  const routes = noticeRoutes(dir);
  function taskPath(task: string) {
    const current = new URL(win.webContents.getURL() || "/", origin()!);
    const query = current.pathname === "/tasks" && !current.search ? "?notice=1" : "";
    return `/tasks${query}#task-${task}`;
  }
  function home() {
    const server = origin();
    if (!server) {
      load(local("start"));
      return;
    }
    if (path?.startsWith("/notice/")) {
      const task = routes.task(path.slice(8), server, notes.confirmedUser());
      path = task ? taskPath(task) : "/today";
    } else if (path?.startsWith("/tasks#task-") && taskUuid.test(path.slice(12))) {
      path = taskPath(path.slice(12));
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
      const timer = setTimeout(() => {
        if (capture === editor) captureFrozen = true;
        finish(false);
      }, 1000);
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
  // All native questions share one parent and focus policy. A second
  // permission request must never borrow the first one's answer.
  async function ask(options: Electron.MessageBoxOptions, owner?: BrowserWindow) {
    if (frontDialog) {
      frontDialog();
      return { response: options.cancelId ?? 0, checkboxChecked: false };
    }
    const editor = capture && !capture.isDestroyed() ? capture : undefined;
    const visible = editor?.isVisible();
    const returnFocus = visible && win.isVisible();
    const parent = owner ?? win?.dialogParent;
    frontDialog = () => {
      if (owner && !owner.isDestroyed()) {
        if (owner.isMinimized()) owner.restore();
        owner.show();
        owner.focus();
      } else if (win && !win.isDestroyed()) focusWindow();
    };
    try {
      if (owner) owner.setAlwaysOnTop(false);
      else if (visible) editor?.hide();
      frontDialog();
      return await (parent ? dialog.showMessageBox(parent, options) : dialog.showMessageBox(options));
    } finally {
      frontDialog = undefined;
      if (editor && !editor.isDestroyed()) {
        if (owner) editor.setAlwaysOnTop(true);
        if (visible || owner) {
          editor.show();
          if (owner || returnFocus) editor.focus();
          else if (!win.isDestroyed()) win.focus();
        }
      }
    }
  }
  let quitRequested = false;
  let mainFrozen = false;
  let captureFrozen = false;
  async function confirmLeave(quit: boolean): Promise<boolean> {
    const editor = capture && !capture.isDestroyed() ? capture : undefined;
    const warning = captureDirty || captureFrozen;
    const answer = await ask({
      message: "Leave this page? Unsaved edits may be lost.",
      detail: warning ? "Quick capture words could not be saved or confirmed. If you quit, these words may be lost." : undefined,
      buttons: ["Stay", "Leave"],
      cancelId: 0,
      defaultId: 0,
    }, quit && captureDirty && !captureFrozen ? editor : undefined);
    if (answer.response !== 1) return false;
    if (quit || quitRequested) {
      // Do not let a failed write or a missing renderer veto an informed Leave.
      if (!warning && (captureDirty || captureFrozen)) return confirmLeave(true);
      if (captureDirty && editor && editor === capture && !editor.isDestroyed() && !captureFrozen)
        await retryDraft(editor);
    }
    return true;
  }
  let accountVersion = 0;
  async function leavePage(proceed: () => void, action: "notice" | "quit" | "link" = "link", refused = false) {
    if (asking || quitting || win.isDestroyed()) return;
    const before = accountVersion;
    const page = win.webContents.getURL();
    const current = () => !quitting && !win.isDestroyed() &&
      (before !== accountVersion ? action === "notice" : page === win.webContents.getURL());
    asking = true;
    quitRequested = action === "quit";
    try {
      if (watching && !refused && !mainFrozen) await refreshEdits();
      if (!current()) return;
      if (refused || dirty || mainFrozen || (quitRequested && (captureDirty || captureFrozen))) {
        if (!await confirmLeave(quitRequested) || !current()) return;
        if (refused || dirty || quitRequested) accepted = Symbol();
      }
    } catch {
      // A dismissed dialog never grants permission to leave.
      return;
    } finally {
      asking = false;
    }
    if (quitRequested) {
      action = "quit";
      proceed = finishQuit;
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
      const notice = link.startsWith("/notice/");
      const version = accountVersion;
      void leavePage(() => {
        path = notice && version !== accountVersion ? "/today" : link;
        home();
      }, notice ? "notice" : "link");
    }
  }
  function quickCapture() {
    showCapture(false);
  }
  function showCapture(confirmed: boolean) {
    if (frontDialog) return;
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
      window.webContents.on("unresponsive", () => { if (capture === window) captureFrozen = true; });
      window.webContents.on("responsive", () => { if (capture === window) captureFrozen = false; });
      window.on("close", event => {
        if (!quitting && !closingCapture && (captureDirty || captureFrozen)) {
          event.preventDefault();
          window.hide();
        }
      });
      window.on("closed", () => {
        if (capture !== window) return;
        capture = undefined;
        closingCapture = false;
        captureFrozen = false;
      });
      void window.loadURL(local("capture")).catch(() => {});
      if (!confirmed) void notes.sync();
    }
    capture.show();
    capture.focus();
  }
  const notifications = new Map<string, { notice: DesktopNotice; retryAt: number; inbox: boolean; cancel(): void }>();
  function dismiss(notice: DesktopNotice) {
    try { notice.close(); } catch { /* The native service may already be gone. */ }
  }
  // The OS can dismiss a notice during the question. Keep a separate strong
  // reference until the asynchronous click handler finishes.
  let openingNotice: DesktopNotice | undefined;
  function clearNotifications() {
    flight?.uncertain();
    accountVersion++;
    for (const { notice } of notifications.values()) dismiss(notice);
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
    void ask({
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
  const recordReminder = reminderHistory(dir);
  const shownNotes = new Set<string>();
  // Only one native request may be outstanding, across all inbox rows.
  const cooldown = 10 * 60_000;
  const waits = [30_000, 120_000, cooldown, 30 * 60_000];
  let refusals = 0;
  let refusedUntil = 0;
  let quietUntil = recordReminder.pauseUntil();
  let quietFor: string | undefined;
  let flight: { started: number; uncertain: () => void } | undefined;
  function refused() {
    refusedUntil = Date.now() + waits[Math.min(refusals++, waits.length - 1)]!;
  }
  function available() {
    refusedUntil = refusals = 0;
    if (!quitting) tellAway();
  }
  function stopNotices() {
    flight?.uncertain();
    service?.stop();
  }
  app.on("will-quit", stopNotices);
  ipcMain.handle("tempo:waiting", (event, items, version) => {
    const server = origin();
    const person = notes.confirmedUser();
    if (!from(event, win) || !server || !person || version !== accountVersion ||
        !Array.isArray(items) || !items.every(item => Array.isArray(item) && item.length === 2 &&
          typeof item[0] === "string" && (item[1] === null || Number.isSafeInteger(item[1])))) return;
    const waiting = recordReminder.waiting(server, person, items);
    // A silent attempt may never emit close either. Retire it once the
    // inbox no longer lists it, without withdrawing unrelated notices.
    for (const [key, attempt] of notifications) {
      if (attempt.inbox && !waiting.has(key) && attempt.retryAt && Date.now() >= attempt.retryAt) {
        notifications.delete(key);
        dismiss(attempt.notice);
      }
    }
  });
  ipcMain.handle("tempo:notify", (event, title, body, id, action, targetId, dueAt, version) => {
    if (!from(event, win) || typeof title !== "string" || typeof body !== "string") return false;
    // A reminder is for when the window is not in front, and only once.
    if (win.isFocused() && win.isVisible() && !win.isMinimized()) return false;
    const server = origin();
    const person = notes.confirmedUser();
    if (version !== undefined && (version !== accountVersion || !person)) return false;
    const due = Number.isSafeInteger(dueAt) ? dueAt : null;
    const scoped = typeof id === "string" && !!id && !!server && !!person;
    // Unscoped notifications from older clients stay in memory only.
    const key = scoped ? reminderKey(server, person, id, due) :
      createHash("sha256").update(JSON.stringify(id ? [id, due] : [title, body])).digest("hex");
    const shown = () => scoped ? recordReminder.has(key) : shownNotes.has(key);
    const now = Date.now();
    if (flight && now - flight.started >= 3000) flight.uncertain();
    if (flight || now < quietUntil || now < refusedUntil || shown()) return false;
    const prior = notifications.get(key);
    const retry = recordReminder.retryAt(key) ?? prior?.retryAt;
    if (retry && now < retry) return false;
    if (prior) {
      try { prior.notice.close(); } catch { return false; }
      if (shown()) return false;
    }
    const task = action === "Open task" && typeof targetId === "string" && taskUuid.test(targetId)
      ? targetId : null;
    let notification: DesktopNotice;
    try {
      const options: Electron.NotificationConstructorOptions = {
        id: key.slice(0, 16),
        title: title.slice(0, 120),
        body: body.slice(0, 500),
        actions: [{ type: "button", text: action === "Do now" ? "Do now" : "Open task" }],
      };
      if (platform.id === "win") {
        options.toastXml = windowsToast(options.id!, options.title!, options.body!, action === "Do now" ? "Do now" : "Open task");
      }
      if (service) notification = service.create(options, available);
      else if (Notification.isSupported()) notification = new Notification(options);
      else { refused(); return false; }
    } catch {
      refused();
      return false;
    }
    const issuedTo = accountVersion;
    let cancelled = false;
    const attempt = { notice: notification, retryAt: 0, inbox: version !== undefined,
      cancel() { cancelled = true; finish(); dismiss(notification); },
    };
    notifications.set(key, attempt);
    const release = () => {
      if (notifications.get(key) === attempt) notifications.delete(key);
    };
    function remember() {
      attempt.retryAt = Infinity;
      if (scoped) recordReminder(server!, person!, id, due);
      else if (issuedTo === accountVersion) {
        shownNotes.add(key);
        if (shownNotes.size > 1024) shownNotes.delete(shownNotes.values().next().value!);
      }
    }
    let displayed = false;
    const request = { started: Infinity, uncertain };
    flight = request;
    let timer: NodeJS.Timeout;
    function sending() {
      request.started = Date.now();
      timer = setTimeout(uncertain, 3000);
      timer.unref();
    }
    if (service) notification.once("sending", sending);
    else sending();
    let acknowledge: (() => void) | undefined;
    function finish() {
      clearTimeout(timer);
      acknowledge?.();
      if (flight === request) flight = undefined;
    }
    function uncertain() {
      if (cancelled || (attempt.retryAt && !displayed)) return;
      // A probe sends no words. Keep the pending helper request in the
      // map until account cleanup has withdrawn it from the child as well.
      if (!Number.isFinite(request.started)) {
        finish();
        return;
      }
      finish();
      displayed = false;
      quietFor = key;
      quietUntil = request.started + cooldown;
      // An unanswered Linux Notify call gives us no ID to withdraw. Never
      // create another copy if the platform cannot safely replace the first.
      if (retry || service?.cannotReplace) remember();
      else {
        attempt.retryAt = quietUntil;
        if (scoped) recordReminder.hold(key, quietUntil);
        else shownNotes.delete(key);
      }
    }
    function rejected() {
      if (displayed || (retry && Number.isFinite(request.started))) return uncertain();
      cancelled = true;
      finish();
      release();
      if (quietFor === key) quietUntil = 0;
      if (scoped && !retry && attempt.retryAt) recordReminder.forget(key);
      refused();
    }
    notification.once("refused", rejected);
    notification.once("failed", (_event, error) => {
      // Electron 45 supplies HRESULTs for denied, disabled and unavailable toasts.
      const denied = typeof error === "string" &&
        /HRESULT: -(214342014[023]|2143420155|214341989[67])\)|notifications? (?:are )?not allowed/i.test(error);
      if (!displayed && denied) rejected();
      else uncertain();
    });
    notification.once("close", () => {
      if (!displayed) uncertain();
      if (displayed || scoped) release();
    });
    notification.once("show", () => {
      finish();
      const current = notifications.get(key);
      if (cancelled || (current && current !== attempt && shown())) {
        dismiss(notification);
        return;
      }
      if (quietFor === key || Date.now() >= quietUntil) quietUntil = 0;
      refusals = refusedUntil = 0;
      displayed = true;
      remember();
      if (current && current !== attempt) {
        notifications.delete(key);
        current.cancel();
      }
      if (issuedTo !== accountVersion) {
        dismiss(notification);
        return;
      }
      notifications.set(key, attempt);
    });
    function followNotice() {
      const server = origin();
      if (!server) return;
      const url = new URL(issuedTo === accountVersion && task ? taskPath(task) : "/today", server);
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
    try {
      if (scoped && task) routes.save(key.slice(0, 16), server, person, task);
      notification.show();
      // The inbox awaits each offer. Yield until this attempt releases the
      // global slot, then check focus, account and cooldown again on the next.
      if (version !== undefined && flight === request) {
        return new Promise<boolean>(resolve => { acknowledge = () => resolve(true); });
      }
      return true;
    } catch {
      rejected();
      return false;
    }
  });
  ipcMain.handle("tempo:window-away", (event, request) => {
    if (!from(event, win)) return false;
    const away = !win.isFocused() || !win.isVisible() || win.isMinimized();
    if (request === "inbox") return away && !!notes.confirmedUser() && { version: accountVersion };
    return away;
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
    closingCapture = false;
    const saved = typeof version === "number" && notes.persist(text, version);
    captureDirty = !saved && text !== "";
    captureFrozen = false;
    draftSaved?.(!captureDirty);
    return saved ? "Draft saved on this device." : "Could not save. Keep this window open.";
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
      if (action === "send") {
        const state = notes.submit(value);
        if ("canStart" in state && state.canStart) captureDirty = false;
        return { version, ...state };
      }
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
  permissions(() => win.webContents, allowed, ask);
  const web = win.webContents;
  web.on("unresponsive", () => { mainFrozen = true; });
  web.on("responsive", () => { mainFrozen = false; });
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
    try {
      save();
    } catch {
      // A failed window-position write must not block Quit.
    }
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
        closingCapture = false;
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
  function finishQuit() {
    if (mainFrozen || captureFrozen || (watching && checked)) {
      persist();
      stopNotices();
      app.exit(0);
      return;
    }
    // Main and capture close in either order. The main page's unload
    // event may already have consumed its own Leave permission.
    closingCapture = captureDirty && !!accepted;
    confirmedQuit = true;
    try {
      app.quit();
    } finally {
      confirmedQuit = false;
    }
  }
  app.on("before-quit", (event) => {
    if (!confirmedQuit && (asking || frontDialog)) {
      event.preventDefault();
      if (asking) quitRequested = true;
      frontDialog?.();
      return;
    }
    if ((watching || dirty || captureDirty || mainFrozen || captureFrozen) && !confirmedQuit && !win.isDestroyed()) {
      event.preventDefault();
      void leavePage(finishQuit, "quit");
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
      await ask({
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
  if (platform.id === "mac") {
    void restoreMacNotices(() => Notification.getHistory(), activateNotice)
      .then(held => app.once("will-quit", () => held.clear())).catch(() => {});
  }
  const coldNotice = path?.startsWith("/notice/");
  if (coldNotice) {
    // A pending capture can wait indefinitely for its receipt. Activation
    // needs only the identity check that precedes delivery.
    const confirmed = new Promise<void>(resolve => { launchConfirmed = resolve; });
    await Promise.race([confirmed, notes.sync()]);
    launchConfirmed = undefined;
    if (quitting || win.isDestroyed()) return;
  }
  ready = true;
  home();
  openWindow();
  if (!coldNotice) void notes.sync();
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
