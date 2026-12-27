import { expect, mock, test } from "bun:test";
import { mkdtempSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { EventEmitter } from "node:events";
const root = join(import.meta.dir, "../.local-tests");
mkdirSync(root, { recursive: true });
const dir = mkdtempSync(join(root, "delivery-"));
const server = "http://127.0.0.1:3171";
let who = "one",
  online = true,
  confirm = false;
const saved = new Map<string, string>();
const requests: string[] = [];
const ses = {
  cookies: new EventEmitter(),
  clearStorageData: async () => {},
  clearCache: async () => {},
  async fetch(url: string, init: RequestInit) {
    requests.push(url);
    if (!online) throw new Error();
    if (url.endsWith("/refresh")) return Response.json({ user: { id: who } });
    if (url !== `${server}/api/flow/pages`) throw new Error();
    const input = JSON.parse(String(init.body));
    if (input.op !== "from_template") throw new Error();
    saved.set(input.attemptId, input.body);
    if (!confirm) throw new Error();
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
test("offline send, restart, account change, lost acknowledgement and confirmed retry", async () => {
  const { captureService } = await import("../core/capture");
  const restart = () =>
    captureService(
      dir,
      () => server,
      () => {},
      () => {}
    );
  const first = restart();
  await first.sync();
  online = false;
  expect(first.edit("local words")).toBe(true);
  expect(first.submit("local words").locked).toBe(true);
  await new Promise((resolve) => setImmediate(resolve));
  const second = restart();
  expect(second.state().text).toBeUndefined();
  online = true;
  who = "two";
  await second.sync();
  expect(second.state().text).toBe("");
  expect(saved.size).toBe(0);
  who = "one";
  await second.sync();
  expect(second.state().text).toBe("local words");
  expect(saved.size).toBe(1);
  const third = restart();
  confirm = true;
  await third.sync();
  expect([...saved.values()]).toEqual(["local words"]);
  expect(third.state().text).toBe("");
  expect(
    requests.every(
      (url) => url === `${server}/api/auth/insforge/refresh` || url === `${server}/api/flow/pages`
    )
  ).toBe(true);
});
