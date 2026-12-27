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
	type WebContents,
} from "electron";
import { autoUpdater } from "electron-updater";
import { capturePage, firstStartPage, offlinePage, shortcutPage, updatePage } from "./pages";
import { readStore, writeStore } from "./store";
import type { ShellActions, ShellPlatform } from "./types";
import {
	HOSTED_SERVER,
	isAllowedInShell,
	isSafeExternal,
	joinServerPath,
	LOCAL_SCHEME,
	parseServerAddress,
	pathFromTempoLink,
} from "./urls";

const DAY_MS = 24 * 60 * 60 * 1000;
const RELEASES = "https://github.com/Levidavidspublic/tempo-rhythm/releases";

let started = false;

export async function startShell(platform: ShellPlatform): Promise<void> {
	if (started) return;
	started = true;

	protocol.registerSchemesAsPrivileged([
		{
			scheme: LOCAL_SCHEME,
			privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
		},
	]);

	const locked = app.requestSingleInstanceLock();
	if (!locked) {
		app.quit();
		return;
	}

	await app.whenReady();

	const userData = app.getPath("userData");
	const store = readStore(userData);
	let mainWindow: BrowserWindow | null = null;
	let captureWindow: BrowserWindow | null = null;
	let tray: Tray | null = null;
	let lastGoodUrl: string | null = null;
	let typedDraft: Record<string, string> = {};
	let pendingCapture: string | null = null;
	let pendingPath: string | null = pathFromArgv(process.argv);
	let updateAsked = false;
	let askedForUpdate = false;
	let quitting = false;

	const save = () => writeStore(userData, store);

	const serverUrl = (): URL | null => (store.serverUrl ? parseServerAddress(store.serverUrl) : null);

	const actions: ShellActions = {
		openWindow,
		quickCapture,
		changeServer,
		checkForUpdate,
		quit,
	};

	registerLocalPages();
	hardenSession(platform);
	bindIpc();
	bindProtocolClient();

	app.on("second-instance", (_event, argv) => {
		const path = pathFromArgv(argv);
		if (path) openPath(path);
		else openWindow();
	});

	app.on("open-url", (event, url) => {
		event.preventDefault();
		const path = pathFromTempoLink(url);
		if (path) openPath(path);
	});

	app.on("before-quit", () => {
		quitting = true;
	});

	app.on("window-all-closed", () => {
		if (process.platform !== "darwin") app.quit();
	});

	platform.buildMenu(actions);
	tray = makeTray(platform);
	registerShortcut();
	openWindow();
	if (pendingPath) openPath(pendingPath);
	scheduleUpdateCheck();

	function persistWindow() {
		if (!mainWindow || mainWindow.isDestroyed()) return;
		const bounds = mainWindow.getBounds();
		store.window = { width: bounds.width, height: bounds.height, x: bounds.x, y: bounds.y };
		save();
	}

	function makeWindow(): BrowserWindow {
		const place = store.window;
		const win = new BrowserWindow({
			width: place.width,
			height: place.height,
			x: place.x,
			y: place.y,
			show: false,
			webPreferences: {
				preload: join(__dirname, "preload.js"),
				contextIsolation: true,
				sandbox: true,
				nodeIntegration: false,
				webSecurity: true,
				allowRunningInsecureContent: false,
				additionalArguments: [
					`--tempo-version=${app.getVersion()}`,
					`--tempo-platform=${platform.id}`,
				],
			},
		});
		win.webContents.setWindowOpenHandler(({ url }) => {
			openOutside(url);
			return { action: "deny" };
		});
		win.webContents.on("will-navigate", (event, url) => {
			if (handleLocalNavigation(url)) {
				event.preventDefault();
				return;
			}
			const origin = serverUrl()?.origin ?? null;
			if (!isAllowedInShell(url, origin)) {
				event.preventDefault();
				openOutside(url);
			}
		});
		win.webContents.on("did-fail-load", (_event, code, _desc, url, isMain) => {
			if (!isMain || code === -3) return;
			if (url.startsWith(`${LOCAL_SCHEME}:`)) return;
			void showOffline(win);
		});
		win.webContents.on("did-finish-load", () => {
			const current = win.webContents.getURL();
			if (!current.startsWith(`${LOCAL_SCHEME}:`)) {
				lastGoodUrl = current;
				void restoreDraft(win);
				void fillCapture(win);
			}
		});
		win.on("close", (event) => {
			persistWindow();
			if (!quitting) {
				event.preventDefault();
				win.hide();
			}
		});
		win.on("resize", persistWindow);
		win.on("move", persistWindow);
		win.once("ready-to-show", () => win.show());
		return win;
	}

	function openWindow() {
		const fresh = !mainWindow || mainWindow.isDestroyed();
		if (fresh) mainWindow = makeWindow();
		if (!mainWindow) return;
		if (mainWindow.isMinimized()) mainWindow.restore();
		mainWindow.show();
		mainWindow.focus();
		if (fresh || pendingPath) loadHome(mainWindow);
	}

	function loadHome(win: BrowserWindow) {
		const server = serverUrl();
		if (!server) {
			void win.loadURL(`${LOCAL_SCHEME}://start`);
			return;
		}
		const path = pendingPath ?? "/";
		pendingPath = null;
		void win.loadURL(joinServerPath(server, path));
	}

	function openPath(path: string) {
		pendingPath = path;
		openWindow();
	}

	function quickCapture() {
		const server = serverUrl();
		if (!server) {
			openWindow();
			return;
		}
		if (!captureWindow || captureWindow.isDestroyed()) {
			captureWindow = new BrowserWindow({
				width: 520,
				height: 440,
				minWidth: 480,
				minHeight: 400,
				alwaysOnTop: true,
				webPreferences: {
					preload: join(__dirname, "preload.js"),
					contextIsolation: true,
					sandbox: true,
					nodeIntegration: false,
					webSecurity: true,
					additionalArguments: [
						`--tempo-version=${app.getVersion()}`,
						`--tempo-platform=${platform.id}`,
					],
				},
			});
			captureWindow.webContents.setWindowOpenHandler(({ url }) => {
				openOutside(url);
				return { action: "deny" };
			});
			captureWindow.on("closed", () => {
				captureWindow = null;
			});
		}
		void captureWindow.loadURL(`${LOCAL_SCHEME}://capture`);
		captureWindow.show();
		captureWindow.focus();
	}

	function changeServer() {
		store.serverUrl = null;
		save();
		openWindow();
		if (mainWindow) void mainWindow.loadURL(`${LOCAL_SCHEME}://start`);
	}

	function quit() {
		quitting = true;
		app.quit();
	}

	async function showOffline(win: BrowserWindow) {
		typedDraft = await readDraft(win);
		void win.loadURL(`${LOCAL_SCHEME}://offline`);
	}

	async function readDraft(win: BrowserWindow): Promise<Record<string, string>> {
		try {
			const draft = (await win.webContents.executeJavaScript(
				`(() => {
					const out = {};
					for (const el of document.querySelectorAll("input, textarea")) {
						const key = el.id || el.name;
						if (key && "value" in el) out[key] = String(el.value ?? "");
					}
					return out;
				})()`,
				true,
			)) as Record<string, string>;
			return draft && typeof draft === "object" ? draft : {};
		} catch {
			return {};
		}
	}

	async function restoreDraft(win: BrowserWindow) {
		const keys = Object.keys(typedDraft);
		if (keys.length === 0) return;
		const payload = JSON.stringify(typedDraft);
		typedDraft = {};
		try {
			await win.webContents.executeJavaScript(
				`(() => {
					const draft = ${payload};
					for (const [key, value] of Object.entries(draft)) {
						const el = document.getElementById(key) || document.querySelector('[name="' + key.replaceAll('"', "") + '"]');
						if (el && "value" in el) el.value = value;
					}
				})()`,
				true,
			);
		} catch {
			// The page may not have those fields. The next visit starts clean.
		}
	}

	function showShortcut() {
		openWindow();
		if (mainWindow) void mainWindow.loadURL(`${LOCAL_SCHEME}://shortcut`);
	}

	function handleLocalNavigation(url: string): boolean {
		let parsed: URL;
		try {
			parsed = new URL(url);
		} catch {
			return false;
		}
		if (parsed.protocol !== `${LOCAL_SCHEME}:`) return false;
		if (parsed.hostname === "choose") {
			applyChoice(parsed);
			return true;
		}
		if (parsed.hostname === "retry") {
			if (mainWindow) {
				if (lastGoodUrl) void mainWindow.loadURL(lastGoodUrl);
				else loadHome(mainWindow);
			}
			return true;
		}
		if (parsed.hostname === "shortcut") {
			applyShortcut(parsed.searchParams.get("keys"));
			return true;
		}
		if (parsed.hostname === "capture") {
			const text = parsed.searchParams.get("text") ?? "";
			sendCapture(text);
			return true;
		}
		return false;
	}

	function applyChoice(parsed: URL) {
		const mode = parsed.searchParams.get("mode");
		if (mode === "hosted") {
			store.serverUrl = HOSTED_SERVER;
			save();
			if (mainWindow) loadHome(mainWindow);
			return;
		}
		const address = parsed.searchParams.get("address") ?? "";
		const server = parseServerAddress(address);
		if (!server) {
			if (mainWindow) {
				void mainWindow.loadURL(
					`${LOCAL_SCHEME}://start?error=${encodeURIComponent("Use https, or an address on this same computer.")}`,
				);
			}
			return;
		}
		store.serverUrl = server.origin;
		save();
		if (mainWindow) loadHome(mainWindow);
	}

	function sendCapture(text: string) {
		const server = serverUrl();
		if (!server) return;
		const trimmed = text.trim();
		pendingCapture = trimmed || null;
		const path = trimmed ? `/brain-dump?note=${encodeURIComponent(trimmed)}` : "/brain-dump";
		openPath(path);
		captureWindow?.close();
	}

	async function fillCapture(win: BrowserWindow) {
		const text = pendingCapture;
		if (!text) return;
		const current = win.webContents.getURL();
		if (!current.includes("/brain-dump")) return;
		pendingCapture = null;
		const payload = JSON.stringify(text);
		try {
			await win.webContents.executeJavaScript(
				`(() => {
					const text = ${payload};
					const find = () => {
						const label = [...document.querySelectorAll("label")].find((el) => /on your mind/i.test(el.textContent || ""));
						return (label && label.htmlFor && document.getElementById(label.htmlFor)) || document.querySelector("textarea");
					};
					const put = (el) => {
						const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value")?.set;
						if (setter) setter.call(el, text);
						else el.value = text;
						el.dispatchEvent(new Event("input", { bubbles: true }));
						el.dispatchEvent(new Event("change", { bubbles: true }));
					};
					const ready = find();
					if (ready) {
						put(ready);
						return true;
					}
					return new Promise((resolve) => {
						const start = Date.now();
						const timer = setInterval(() => {
							const el = find();
							if (el) {
								clearInterval(timer);
								put(el);
								resolve(true);
							} else if (Date.now() - start > 3000) {
								clearInterval(timer);
								resolve(false);
							}
						}, 100);
					});
				})()`,
				true,
			);
		} catch {
			// The brain dump page may not be ready. The person can still type there.
		}
	}

	function openOutside(url: string) {
		if (!isSafeExternal(url)) return;
		void shell.openExternal(url);
	}

	function makeTray(plat: ShellPlatform): Tray {
		const next = new Tray(plat.trayIcon);
		next.setToolTip("Tempo Flow");
		next.setContextMenu(
			Menu.buildFromTemplate([
				{ label: "Open", click: () => openWindow() },
				{ label: "Quick capture", click: () => quickCapture() },
				{ label: "Quick capture shortcut", click: () => showShortcut() },
				{ label: "Quit", click: () => quit() },
			]),
		);
		next.on("click", () => openWindow());
		return next;
	}

	function registerShortcut() {
		globalShortcut.unregisterAll();
		if (!store.shortcut) return;
		try {
			globalShortcut.register(store.shortcut, () => quickCapture());
		} catch {
			// A shortcut the system refuses stays off.
		}
	}

	function bindProtocolClient() {
		if (process.defaultApp) {
			if (process.argv.length >= 2) {
				app.setAsDefaultProtocolClient("tempo", process.execPath, [join(process.argv[1] ?? "")]);
			}
		} else {
			app.setAsDefaultProtocolClient("tempo");
		}
	}

	function registerLocalPages() {
		protocol.handle(LOCAL_SCHEME, (request) => {
			const url = new URL(request.url);
			if (
				url.hostname === "choose" ||
				url.hostname === "retry" ||
				(url.hostname === "shortcut" && url.searchParams.has("keys")) ||
				(url.hostname === "capture" && url.searchParams.has("text"))
			) {
				handleLocalNavigation(url.toString());
				return new Response(firstStartPage(), { headers: { "content-type": "text/html; charset=utf-8" } });
			}
			let html = firstStartPage();
			if (url.hostname === "start") {
				html = firstStartPage(url.searchParams.get("error") ?? "");
			} else if (url.hostname === "offline") {
				html = offlinePage();
			} else if (url.hostname === "update") {
				html = updatePage(url.searchParams.get("href") || RELEASES);
			} else if (url.hostname === "capture") {
				html = capturePage();
			} else if (url.hostname === "shortcut") {
				html = shortcutPage(store.shortcut);
			}
			return new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
		});
	}

	function hardenSession(plat: ShellPlatform) {
		session.defaultSession.setPermissionRequestHandler((contents, permission, callback) => {
			if (!senderAllowed(contents)) {
				callback(false);
				return;
			}
			if (permission === "notifications") {
				callback(true);
				return;
			}
			if (permission === "media") {
				void askOnce("media").then(callback);
				return;
			}
			if (permission === "display-capture") {
				void askOnce("screen").then(callback);
				return;
			}
			callback(false);
		});
		session.defaultSession.setPermissionCheckHandler((contents, permission) => {
			if (!contents || !senderAllowed(contents)) return false;
			if (permission === "notifications") return true;
			if (permission === "media") return store.allowMedia;
			if (permission === "display-capture") return store.allowScreen;
			return false;
		});
		void plat;
	}

	async function askOnce(kind: "media" | "screen"): Promise<boolean> {
		if (kind === "media" && store.askedMedia) return store.allowMedia;
		if (kind === "screen" && store.askedScreen) return store.allowScreen;
		const result = await dialog.showMessageBox({
			type: "question",
			buttons: ["Not now", "Allow"],
			defaultId: 0,
			cancelId: 0,
			message: kind === "media" ? "Allow the microphone?" : "Allow screen sharing?",
			detail: "Tempo asks only when a page needs it.",
		});
		const allowed = result.response === 1;
		if (kind === "media") {
			store.askedMedia = true;
			store.allowMedia = allowed;
		} else {
			store.askedScreen = true;
			store.allowScreen = allowed;
		}
		save();
		return allowed;
	}

	function senderAllowed(contents: WebContents | null): boolean {
		if (!contents) return false;
		if (mainWindow && contents.id === mainWindow.webContents.id) return true;
		if (captureWindow && contents.id === captureWindow.webContents.id) return true;
		return false;
	}

	function ipcAllowed(event: IpcMainInvokeEvent): boolean {
		const frame = event.senderFrame;
		if (!frame) return false;
		if (!senderAllowed(event.sender)) return false;
		const origin = serverUrl()?.origin ?? null;
		return isAllowedInShell(frame.url, origin);
	}

	function bindIpc() {
		ipcMain.handle("tempo:notify", (event, title: unknown, body: unknown) => {
			if (!ipcAllowed(event)) return false;
			if (typeof title !== "string" || typeof body !== "string") return false;
			if (!Notification.isSupported()) return false;
			new Notification({ title: title.slice(0, 120), body: body.slice(0, 500) }).show();
			return true;
		});
		ipcMain.handle("tempo:setBadge", (event, count: unknown) => {
			if (!ipcAllowed(event)) return false;
			if (typeof count !== "number" || !Number.isFinite(count)) return false;
			app.setBadgeCount(Math.max(0, Math.floor(count)));
			return true;
		});
	}

	function scheduleUpdateCheck() {
		const now = Date.now();
		if (now - store.lastUpdateCheck >= DAY_MS) void checkForUpdate(false);
		setInterval(() => {
			void checkForUpdate(false);
		}, DAY_MS).unref();
	}

	async function checkForUpdate(asked = true) {
		askedForUpdate = asked;
		store.lastUpdateCheck = Date.now();
		save();
		if (!platform.canAutoUpdate()) {
			if (asked && app.isPackaged) await tellNewVersion();
			return;
		}
		try {
			autoUpdater.autoDownload = true;
			autoUpdater.autoInstallOnAppQuit = false;
			autoUpdater.allowPrerelease = false;
			const feed = process.env.TEMPO_UPDATE_FEED;
			if (feed) {
				autoUpdater.setFeedURL({ provider: "generic", url: feed });
			}
			autoUpdater.removeAllListeners("update-downloaded");
			autoUpdater.once("update-downloaded", () => {
				if (updateAsked) return;
				updateAsked = true;
				void dialog
					.showMessageBox({
						type: "info",
						buttons: ["Later", "Install at next start"],
						defaultId: 1,
						message: "A new version is ready",
						detail: "It will install the next time Tempo starts. Your work stays as it is.",
					})
					.then((choice) => {
						if (choice.response === 1) {
							app.once("will-quit", () => {
								autoUpdater.quitAndInstall(platform.id === "win", true);
							});
						}
					});
			});
			const result = await autoUpdater.checkForUpdates();
			if (asked && !result) await tellNewVersion();
		} catch {
			if (askedForUpdate) await tellNewVersion();
		}
	}

	function applyShortcut(raw: string | null) {
		const next = raw?.trim() ? raw.trim() : null;
		store.shortcut = next;
		save();
		registerShortcut();
		if (mainWindow) loadHome(mainWindow);
	}

	async function tellNewVersion() {
		if (!mainWindow) return;
		void mainWindow.loadURL(`${LOCAL_SCHEME}://update?href=${encodeURIComponent(RELEASES)}`);
	}

	void tray;
}

function pathFromArgv(argv: string[]): string | null {
	for (const item of argv) {
		const path = pathFromTempoLink(item);
		if (path) return path;
	}
	return null;
}
