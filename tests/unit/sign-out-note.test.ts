import { afterEach, beforeEach, expect, test } from "bun:test";
import { current, remember } from "../../apps/web/lib/parts/offline/vault";
import { leftHere, meet, newMark, signOutKey, signOutNotes, whoLeft } from "../../apps/web/lib/self/discard";

// The note of a chosen sign-out stays after the next sign-in. The pages outside the workspace must read it the same way.
const names = ["localStorage", "sessionStorage"] as const;
const before = names.map((name) => Object.getOwnPropertyDescriptor(globalThis, name));
const noWindow = !("window" in globalThis);
beforeEach(() => {
  for (const name of names) {
    const kept: Record<string, string> = {};
    const store = Object.create({
      getItem: (key: string) => kept[key] ?? null,
      setItem: (key: string, value: string) => { kept[key] = store[key] = String(value); },
      removeItem: (key: string) => { delete kept[key]; delete store[key]; },
    });
    Object.defineProperty(globalThis, name, { configurable: true, value: store });
  }
  // A page looks for its storage there.
  if (noWindow) Object.defineProperty(globalThis, "window", { configurable: true, value: globalThis });
});
afterEach(() => {
  if (noWindow) Reflect.deleteProperty(globalThis, "window");
  names.forEach((name, i) => {
    if (before[i]) Object.defineProperty(globalThis, name, before[i]);
    else Reflect.deleteProperty(globalThis, name);
  });
});
const leave = (id: string) => {
  const mark = newMark();
  localStorage.setItem(signOutKey(id), mark);
  return { id, mark };
};

test("the offline copy opens again after the next sign-in, and closes at every sign-out", () => {
  remember("fern", signOutNotes());
  expect(current()).toBe("fern");
  leave("fern");
  expect(() => current()).toThrow();
  remember("fern", signOutNotes());
  expect(current()).toBe("fern");
  leave("fern");
  expect(() => current()).toThrow();
  // A sign-out while the server was asked still counts.
  const asked = signOutNotes();
  leave("fern");
  remember("fern", asked);
  expect(() => current()).toThrow();
});

test("a page outside the workspace knows an old sign-out from a new one", () => {
  // No sign-in seen in this tab: any note counts.
  const first = leave("moss");
  expect(leftHere("moss")).toBe(true);
  expect(whoLeft(first)).toBe("moss");
  meet("moss", signOutNotes());
  expect(leftHere("moss")).toBe(false);
  // The same message comes late, and is about the time before this sign-in.
  expect(whoLeft(first)).toBeUndefined();
  const second = leave("moss");
  expect(leftHere("moss")).toBe(true);
  expect(whoLeft(second)).toBe("moss");
  // A tab of an earlier version names only the person. Other shapes say nothing.
  expect(whoLeft("moss")).toBe("moss");
  for (const odd of [undefined, null, 7, {}, { mark: "1" }]) expect(whoLeft(odd)).toBeUndefined();
});
