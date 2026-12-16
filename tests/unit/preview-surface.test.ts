import { describe, expect, test } from "bun:test";
import { contractFromHealth } from "../e2e/preview-surface";

const healthy = { ok: true, service: "tempo-web", proof: "P-CLAUDE", commit: "abc1234", revision: null };

describe("preview smoke surface detection", () => {
  test("the full app gets the sign-in contract", () => {
    expect(contractFromHealth(200, { ...healthy, surface: "app" })).toBe("auth");
  });

  test("launch-only and the legacy coming-soon surface get the public landing contract", () => {
    expect(contractFromHealth(200, { ...healthy, surface: "launch-only" })).toBe("launch-only");
    expect(contractFromHealth(200, { ...healthy, surface: "coming-soon" })).toBe("launch-only");
  });

  test("the invite beta gets its own contract", () => {
    expect(contractFromHealth(200, { ...healthy, surface: "invite-beta" })).toBe("invite-beta");
  });

  test("an unknown surface fails instead of being skipped or guessed", () => {
    for (const surface of [
      "",
      "App",
      " app",
      "Invite-Beta",
      " invite-beta",
      "invite_beta",
      "typo",
      "__proto__",
      "toString",
    ]) {
      expect(() => contractFromHealth(200, { ...healthy, surface })).toThrow(/Unknown served surface/);
    }
  });

  test("a deployment without the surface signal fails", () => {
    expect(() => contractFromHealth(200, healthy)).toThrow(/no surface field/);
    expect(() => contractFromHealth(200, { ...healthy, surface: null })).toThrow(/no surface field/);
    expect(() => contractFromHealth(200, { ...healthy, surface: ["app"] })).toThrow(/no surface field/);
  });

  test("an unhealthy, foreign or unreadable health answer fails", () => {
    expect(() => contractFromHealth(404, { ...healthy, surface: "app" })).toThrow(/HTTP 404/);
    expect(() => contractFromHealth(500, null)).toThrow(/HTTP 500/);
    expect(() => contractFromHealth(200, null)).toThrow(/JSON object/);
    expect(() => contractFromHealth(200, "app")).toThrow(/JSON object/);
    expect(() => contractFromHealth(200, [{ ...healthy, surface: "app" }])).toThrow(/JSON object/);
    expect(() => contractFromHealth(200, { ...healthy, ok: false, surface: "app" })).toThrow(/healthy tempo-web/);
    expect(() => contractFromHealth(200, { ...healthy, service: "other", surface: "app" })).toThrow(
      /healthy tempo-web/
    );
  });
});
