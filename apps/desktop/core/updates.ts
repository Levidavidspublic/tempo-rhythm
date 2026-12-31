import { app, dialog, shell } from "electron";
import type { autoUpdater } from "electron-updater";
import type { ShellStore } from "./store";
import type { ShellPlatform } from "./types";

const repo = "Levidavidspublic/tempo-rhythm";
const day = 86400000;
export function updates(
  updater: typeof autoUpdater,
  platform: ShellPlatform,
  store: ShellStore,
  save: () => void,
  ask: (options: Electron.MessageBoxOptions) => Promise<Electron.MessageBoxReturnValue> = options => dialog.showMessageBox(options)
) {
  let checking = false;

  async function tell(message: string) {
    await ask({ message, buttons: ["OK"] });
  }
  async function manual(asked: boolean) {
    const response = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error();
    const release = (await response.json()) as {
      tag_name: string;
      draft: boolean;
      prerelease: boolean;
    };
    const version = /^v?(\d+\.\d+\.\d+)$/.exec(release.tag_name)?.[1];
    if (!version || release.draft !== false || release.prerelease !== false) throw new Error();
    if (version.localeCompare(app.getVersion(), "en", { numeric: true }) <= 0) {
      if (asked) await tell("Tempo is up to date.");
      return;
    }
    if (!asked && store.announcedVersion === version) return;
    store.announcedVersion = version;
    save();
    const answer = await ask({
      message: "A new version is here",
      buttons: ["Later", "Open download page"],
      cancelId: 0,
      defaultId: 0,
    });
    if (answer.response === 1) await shell.openExternal(`https://github.com/${repo}/releases`);
  }
  async function check(asked = true, startup = false) {
    if (!app.isPackaged || checking) {
      if (asked)
        await tell(
          checking
            ? "Tempo is already checking for updates."
            : "Updates are available in installed builds."
        );
      return;
    }
    checking = true;
    const approved = startup ? store.installVersion : undefined;
    let starting = startup;
    store.lastUpdateCheck = Date.now();
    save();
    try {
      if (!platform.canAutoUpdate()) {
        await manual(asked);
        return;
      }
      updater.autoDownload = false;
      updater.autoInstallOnAppQuit = false;
      updater.allowPrerelease = false;
      updater.allowDowngrade = false;
      updater.logger = null;
      updater.setFeedURL(updateFeed());
      const run = async () => {
        const result = await updater.checkForUpdates();
        if (!result) throw new Error();
        if (!result.isUpdateAvailable) {
          store.installVersion = undefined;
          save();
          if (asked) await tell("Tempo is up to date.");
          return;
        }
        const version = result.updateInfo.version;
        if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error();
        if (!starting && approved) return;
        if (!startup && store.installVersion === version) {
          if (asked) await tell("This update installs at the next start.");
          return;
        }
        if (!approved && !asked && store.announcedVersion === version) return;
        if (store.installVersion && store.installVersion !== version) {
          store.installVersion = undefined;
          save();
        }
        let downloaded = false;
        const ready = (event: { version: string }) => {
          downloaded = event.version === version;
        };
        updater.on("update-downloaded", ready);
        try {
          await updater.downloadUpdate();
        } finally {
          updater.off("update-downloaded", ready);
        }
        if (!downloaded) throw new Error();
        if (approved === version) {
          if (starting) {
            store.installVersion = undefined;
            save();
            updater.quitAndInstall(true, true);
            return true;
          }
          return;
        }
        store.announcedVersion = version;
        save();
        const choice = await ask({
          message: "A new version is ready",
          buttons: ["Later", "Install at next start"],
          cancelId: 0,
          defaultId: 0,
        });
        if (choice.response === 1) {
          store.installVersion = version;
          save();
        }
      };
      if (!approved) return await run();
      return await Promise.race([
        run(),
        new Promise<void>((resolve) => setTimeout(resolve, 15000).unref()),
      ]);
    } catch {
      if (asked) await tell("Tempo could not check for updates. Try again later.");
    } finally {
      checking = false;
      starting = false;
    }
  }
  function schedule() {
    const delay = Math.max(0, Math.min(day, store.lastUpdateCheck + day - Date.now()));
    setTimeout(() => {
      void check(false);
      setInterval(() => void check(false), day).unref();
    }, delay).unref();
  }
  return { check, schedule };
}

export function updateFeed():
  | { provider: "generic"; url: string }
  | {
      provider: "github";
      owner: string;
      repo: string;
      releaseType: "release";
    } {
  const local = loopbackFeed(process.env.TEMPO_UPDATE_FEED);
  if (local) return { provider: "generic", url: local };
  return {
    provider: "github",
    owner: "Levidavidspublic",
    repo: "tempo-rhythm",
    releaseType: "release",
  };
}

function loopbackFeed(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:") return null;
    if (url.hostname !== "127.0.0.1" && url.hostname !== "localhost") return null;
    if (url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}
