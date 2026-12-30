import { expect, test } from "bun:test";
import { local, stats } from "./twenty";

test("the runner rejects a remote target before setup", () => {
  const result = Bun.spawnSync([process.execPath, "scripts/load/twenty.ts", "https://example.invalid"]);
  expect(result.exitCode).not.toBe(0);
  expect(result.stderr.toString()).toContain("Only fixed local origins allowed");
  expect(result.stdout.length).toBe(0);
});

test("a remote SDK environment is refused before the build", () => {
  const result = Bun.spawnSync([process.execPath, "scripts/load/twenty.ts"], {
    env: { NEXT_PUBLIC_INSFORGE_URL: "https://remote.example.invalid" },
  });
  expect(result.exitCode).not.toBe(0);
  expect(result.stderr.toString()).toContain("Only fixed local origins allowed");
  expect(result.stdout.length).toBe(0);
});

test("only exact loopback origins can be selected", () => {
  for (const value of [
    "http://127.0.0.1:4187@example.invalid",
    "https://127.0.0.1.example.invalid:4188",
    "http://10.0.0.1",
    "//example.invalid",
    "http://[::ffff:192.0.2.1]",
    "http://localhost:4187",
  ]) {
    expect(() => local(value)).toThrow();
  }
  expect(local("http://127.0.0.1:4187")).toBe("http://127.0.0.1:4187");
});
test("nearest rank keeps the nineteenth of twenty samples", () => {
  expect(stats(Array.from({ length: 20 }, (_, i) => 20 - i))).toEqual({
    n: 20,
    p50: 10,
    p95: 19,
  });
  expect(stats([7])).toEqual({ n: 1, p50: 7, p95: 7 });
});
