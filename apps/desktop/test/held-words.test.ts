import { expect, mock, test } from "bun:test";
import { EventEmitter } from "node:events";
import { mkdirSync, mkdtempSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "../.local-tests");
mkdirSync(root, { recursive: true });
const server = "http://127.0.0.1:3171";
let online = false;
let signedIn = false;
const arrivals: string[] = [];
const saved = new Map<string, string>();
const ses = {
  cookies: new EventEmitter(),
  clearStorageData: async () => {},
  clearCache: async () => {},
  async fetch(url: string, init: RequestInit) {
    if (!online) throw new Error("offline");
    if (url.endsWith("/refresh")) {
      if (!signedIn) return new Response(null, { status: 401 });
      return Response.json({ user: { id: "reader" } });
    }
    if (url !== `${server}/api/flow/pages`) throw new Error(url);
    const input = JSON.parse(String(init.body));
    arrivals.push(input.attemptId);
    saved.set(input.attemptId, input.body);
    return Response.json({ saved: true, noteId: input.attemptId });
  },
};
mock.module("electron", () => ({
  session: { defaultSession: ses },
  safeStorage: {
    isEncryptionAvailable: () => true,
    getSelectedStorageBackend: () => "gnome_libsecret",
    encryptString: (s: string) => Buffer.from(s),
    decryptString: (b: Buffer) => b.toString(),
  },
}));

test("quick capture keeps words with no sign-in and no connection, then sends one note once", async () => {
  const { captureService } = await import("../core/capture");
  const profile = mkdtempSync(join(root, "held-words-"));
  const start = () =>
    captureService(
      profile,
      () => server,
      () => {},
      () => {}
    );
  online = false;
  signedIn = false;
  arrivals.length = 0;
  const first = start();
  await first.sync();
  expect(first.edit("milk and a quiet walk")).toBe(true);
  expect(first.state().locked).toBe(false);
  expect(first.state().text).toBe("milk and a quiet walk");
  expect(first.state().message).toBe(process.platform === "darwin" ? "Kept on this Mac." : "Kept on this device.");
  const held = first.submit("milk and a quiet walk");
  expect(held.text).toBe("milk and a quiet walk");
  expect(arrivals).toHaveLength(0);

  const second = start();
  expect(second.state().text).toBe("milk and a quiet walk");
  online = true;
  signedIn = true;
  await second.sync();
  expect(arrivals).toHaveLength(1);
  expect(saved.get(arrivals[0])).toBe("milk and a quiet walk");
  await second.sync();
  expect(arrivals).toHaveLength(1);
  expect(second.state().text).toBe("");
});

test("closing the app keeps a signed-in offline note on screen", async () => {
  const { captureService } = await import("../core/capture");
  const profile = mkdtempSync(join(root, "offline-restart-"));
  const start = () =>
    captureService(
      profile,
      () => server,
      () => {},
      () => {}
    );
  online = true;
  signedIn = true;
  arrivals.length = 0;
  const first = start();
  await first.sync();
  online = false;
  first.submit("tea after the walk");
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(first.state().text).toBe("tea after the walk");
  expect(first.state().message).toBe(process.platform === "darwin" ? "Kept on this Mac." : "Kept on this device.");
  expect(arrivals).toHaveLength(0);

  const second = start();
  expect(second.state().text).toBe("tea after the walk");
  expect(second.state().message).toBe(process.platform === "darwin" ? "Kept on this Mac." : "Kept on this device.");
  expect(second.state().locked).toBe(true);
});
