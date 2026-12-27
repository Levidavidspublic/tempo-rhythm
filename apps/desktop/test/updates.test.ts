import { test, expect, mock } from "bun:test";
import { EventEmitter } from "node:events";
import type { ShellStore } from "../core/store";
import type { ShellPlatform } from "../core/types";
const messages: string[] = [];
let choice = 0;
mock.module("electron", () => ({
  app: { isPackaged: true, getVersion: () => "0.0.1" },
  dialog: {
    showMessageBox: async ({ message }: { message: string }) => {
      messages.push(message);
      return { response: choice };
    },
  },
  shell: {},
}));
test("only an approved matching final download installs silently on next start", async () => {
  const { updates } = await import("../core/updates");
  const store = { lastUpdateCheck: 0 } as ShellStore;
  const calls: boolean[][] = [];
  const platform = { id: "win", canAutoUpdate: () => true } as ShellPlatform;
  let feed = {};
  let version = "0.0.2";
  const fake = Object.assign(new EventEmitter(), {
    autoInstallOnAppQuit: true,
    setFeedURL: (value: object) => {
      feed = value;
    },
    checkForUpdates: async () => ({ isUpdateAvailable: true, updateInfo: { version } }),
    downloadUpdate: async () => {
      fake.emit("update-downloaded", { version });
    },
    quitAndInstall: (...options: boolean[]) => calls.push(options),
  });
  const start = () => updates(fake as never, platform, store, () => {});
  await start().check();
  expect(store.installVersion).toBeUndefined();
  expect(fake.autoInstallOnAppQuit).toBe(false);
  expect(feed).toEqual({
    provider: "github",
    owner: "Levidavidspublic",
    repo: "tempo-rhythm",
    releaseType: "release",
  });
  choice = 1;
  await start().check();
  expect(store.installVersion).toBe("0.0.2");
  expect(calls).toEqual([]);
  version = "0.0.3";
  choice = 0;
  await start().check(false, true);
  expect(calls).toEqual([]);
  expect(store.installVersion).toBeUndefined();
  version = "0.0.2";
  choice = 1;
  await start().check();
  await start().check(false, true);
  expect(calls).toEqual([[true, true]]);
  expect(store.installVersion).toBeUndefined();
});
test("manual-only release check distinguishes current, offline and available", async () => {
  const { updates } = await import("../core/updates");
  const original = globalThis.fetch;
  const platform = { id: "win", canAutoUpdate: () => false } as ShellPlatform;
  const check = updates({} as never, platform, {} as ShellStore, () => {}).check;
  let version = "0.0.1";
  try {
    globalThis.fetch = Object.assign(
      async () =>
        Response.json(
          { tag_name: version, draft: false, prerelease: false },
          { status: version ? 200 : 503 }
        ),
      { preconnect: () => {} }
    );
    await check();
    expect(messages.at(-1)).toContain("up to date");
    version = "";
    await check();
    expect(messages.at(-1)).toContain("could not check");
    choice = 0;
    version = "0.0.2";
    await check(false);
    expect(messages.at(-1)).toContain("new version");
    const count = messages.length;
    await check(false);
    expect(messages.length).toBe(count);
    await check();
    expect(messages.length).toBe(count + 1);
  } finally {
    globalThis.fetch = original;
  }
});

test("a loopback feed is used only for this computer", async () => {
  const { updateFeed } = await import("../core/updates");
  const previous = process.env.TEMPO_UPDATE_FEED;
  try {
    delete process.env.TEMPO_UPDATE_FEED;
    expect(updateFeed()).toEqual({
      provider: "github",
      owner: "Levidavidspublic",
      repo: "tempo-rhythm",
      releaseType: "release",
    });
    process.env.TEMPO_UPDATE_FEED = "http://127.0.0.1:8765/updates/";
    expect(updateFeed()).toEqual({
      provider: "generic",
      url: "http://127.0.0.1:8765/updates/",
    });
    process.env.TEMPO_UPDATE_FEED = "https://example.com/updates/";
    expect(updateFeed().provider).toBe("github");
  } finally {
    if (previous === undefined) delete process.env.TEMPO_UPDATE_FEED;
    else process.env.TEMPO_UPDATE_FEED = previous;
  }
});

test("manual checks repeat Later and report the scheduled version", async () => {
  const { updates } = await import("../core/updates");
  const store = {} as ShellStore;
  const fake = Object.assign(new EventEmitter(), {
    setFeedURL: () => {},
    checkForUpdates: async () => ({ isUpdateAvailable: true, updateInfo: { version: "0.0.2" } }),
    downloadUpdate: async () => fake.emit("update-downloaded", { version: "0.0.2" }),
  });
  const { check } = updates(
    fake as never,
    { canAutoUpdate: () => true } as ShellPlatform,
    store,
    () => {}
  );
  choice = 0;
  await check();
  const count = messages.length;
  await check(false);
  expect(messages.length).toBe(count);
  choice = 1;
  await check();
  expect(messages.length).toBe(count + 1);
  expect(store.installVersion).toBe("0.0.2");
  await check();
  expect(messages.at(-1)).toContain("next start");
});
