import { describe, expect, test } from "bun:test";
import { isReleaseBuild } from "./release-build";

describe("isReleaseBuild", () => {
  test.each([
    ["GITHUB_REF_NAME", "release"],
    ["VERCEL_GIT_COMMIT_REF", "release"],
    ["TEMPO_RELEASE_BUILD", "1"],
  ])("recognizes %s independently of the checkout", (name, value) => {
    expect(isReleaseBuild({ [name]: value }, () => "integration")).toBe(true);
  });

  test("recognizes a release checkout without provider settings", () => {
    expect(isReleaseBuild({}, () => "release")).toBe(true);
  });

  test("an integration checkout alone is not a release", () => {
    expect(isReleaseBuild({}, () => "integration")).toBe(false);
  });

  test("a missing checkout is safe without release settings", () => {
    expect(isReleaseBuild({}, () => {
      throw new Error("No Git checkout");
    })).toBe(false);
  });
});
