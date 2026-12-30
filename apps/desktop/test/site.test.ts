import { expect, test } from "bun:test";
import { buildOrigin, webVersion } from "../core/urls";

test("one hosted origin per build, no credentials or remote plain HTTP", () => {
  expect(buildOrigin()).toBe("https://www.tempoflow.dev");
  expect(buildOrigin("http://localhost:3691/")).toBe("http://localhost:3691");
  expect(buildOrigin("https://test.example.invalid")).toBe("https://test.example.invalid");
  for (const bad of ["", "http://example.invalid", "https://a@b", "https://a/path", "https://a?q", "file:///"])
    expect(() => buildOrigin(bad)).toThrow();
});

test("About uses the current server revision, and handles local and offline builds", () => {
  expect(webVersion({ ok: true, revision: "v2", commit: "local" })).toBe("v2");
  expect(webVersion({ ok: true, commit: "local" })).toBe("local");
  expect(webVersion({ ok: true, revision: "line\nbreak" })).toBe("unavailable");
  expect(webVersion(null)).toBe("unavailable");
});

test("Linux has no publisher verifier, even when running an AppImage", async () => {
  const { mock } = await import("bun:test");
  mock.module("electron", () => ({ app: { isPackaged: true }, Menu: {} }));
  const before = process.env.APPIMAGE;
  try {
    process.env.APPIMAGE = "/tmp/example.AppImage";
    const { platform } = await import("../linux/platform");
    expect(platform.canAutoUpdate()).toBe(false);
  } finally {
    if (before === undefined) delete process.env.APPIMAGE;
    else process.env.APPIMAGE = before;
  }
});
