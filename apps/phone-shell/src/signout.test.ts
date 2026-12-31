import { describe, expect, test } from "bun:test";
import { clearOnSignOut, signedOut } from "./signout";

describe("sign-out", () => {
  test("leaving for sign-in clears the previous person", () => {
    expect(signedOut("https://tempo.example/tasks", "https://tempo.example/sign-in")).toBe(true);
    expect(signedOut("https://tempo.example/sign-in", "https://tempo.example/sign-in")).toBe(false);
    expect(signedOut("https://tempo.example/tasks", "https://tempo.example/today")).toBe(false);
    expect(clearOnSignOut()).toEqual({
      notifications: true,
      drafts: true,
      webStorage: true,
      cache: true,
      share: true,
    });
  });
});
