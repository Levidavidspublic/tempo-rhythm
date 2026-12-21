import { expect, test } from "bun:test";
import { NextRequest, type NextFetchEvent } from "next/server";
import proxy from "../../proxy";
import { POST as mcp } from "../../app/api/mcp/route";
import { POST as settings } from "../../app/api/connect/[action]/route";

test("only configured invite beta passes exact connector paths to their own auth gates", async () => {
  const env = {
    TEMPO_SURFACE: "invite-beta",
    NEXT_PUBLIC_DATA_BACKEND: "insforge",
    BETA_ALLOWLIST_EMAILS: "local@example.invalid",
  };
  const before = Object.keys(env).map((key) => [key, process.env[key]] as const);
  try {
    Object.assign(process.env, env);
    const request = (path: string, method = "POST", headers = {}) =>
      new NextRequest("https://beta.example.invalid" + path, { method, headers });
    const route = (r: NextRequest) => proxy(r, {} as NextFetchEvent);
    const paths = [
      "/api/mcp",
      ...["tokens", "executor", "memory", "skills", "agents"].map((s) => "/api/connect/" + s),
    ];
    for (const path of paths) {
      expect((await route(request(path))).headers.get("x-middleware-next")).toBe("1");
      expect((await route(request(path, "POST", { "next-action": "bad" }))).status).toBe(404);
      expect((await route(request(path, "POST", { "x-nextjs-data": "1" }))).status).toBe(404);
    }
    expect(
      (await route(request("/api/connect/callback", "GET"))).headers.get("x-middleware-next")
    ).toBe("1");
    expect((await mcp(request("/api/mcp"))).status).toBe(401);
    expect(
      (
        await settings(request("/api/connect/tokens"), {
          params: Promise.resolve({ action: "tokens" }),
        })
      ).status
    ).toBe(403);
    expect((await route(request("/api/connect/tokens/extra"))).ok).toBe(false);
    for (const off of [
      { NEXT_PUBLIC_DATA_BACKEND: "convex" },
      { BETA_ALLOWLIST_EMAILS: "" },
      { TEMPO_SURFACE: "launch-only" },
      { TEMPO_SURFACE: "coming-soon" },
    ]) {
      Object.assign(process.env, env, off);
      for (const path of paths) expect((await route(request(path))).status).toBe(404);
    }
  } finally {
    for (const [key, value] of before)
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
  }
});
