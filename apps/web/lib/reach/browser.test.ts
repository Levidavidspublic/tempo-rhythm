import { afterEach, expect, test } from "bun:test";
import { checkPush, currentPush, stopPush } from "./browser";

const before = Object.getOwnPropertyDescriptor(globalThis, "navigator");
afterEach(() => before && Object.defineProperty(globalThis, "navigator", before));
/** A browser whose push details are these, or that cannot tell. */
function browser(push: () => Promise<unknown>) {
  const serviceWorker = { getRegistration: async () => ({ pushManager: { getSubscription: push } }) };
  Object.defineProperty(globalThis, "navigator", { value: { serviceWorker }, configurable: true });
}
const broken = () => Promise.reject(Error("the browser cannot tell"));

test("turning messages off fails out loud when the browser cannot tell", async () => {
  browser(broken);
  let dropped = 0;
  await expect(stopPush(async () => dropped++)).rejects.toThrow("cannot tell");
  await expect(checkPush(async () => true, async () => dropped++)).rejects.toThrow("cannot tell");
  expect(dropped).toBe(0);
  // Signing out goes on all the same.
  expect(await currentPush()).toBeNull();
});
test("none is still none, and one is turned off here and on the server", async () => {
  browser(async () => null);
  expect(await stopPush(async () => { throw Error("not asked"); })).toBeUndefined();
  expect(await checkPush(async () => true, async () => {})).toBe(false);
  const done: string[] = [];
  browser(async () => ({ toJSON: () => ({}), unsubscribe: async () => done.push("here") }));
  await stopPush(async () => done.push("server"));
  expect(done).toEqual(["server", "here"]);
});
