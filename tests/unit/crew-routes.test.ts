import { expect, test } from "bun:test";
import {
  NextRequest,
  type NextFetchEvent,
} from "../../apps/web/node_modules/next/server";
import proxy, { betaProxy } from "../../apps/web/proxy";
import { GET, POST } from "../../apps/web/app/api/a2a/tasks/[id]/route";

test("only crew task reads and cancellation reach bearer admission in beta", async () => {
  const env = {
    TEMPO_SURFACE: "invite-beta",
    NEXT_PUBLIC_DATA_BACKEND: "insforge",
    BETA_ALLOWLIST_EMAILS: "garden@example.invalid",
    NEXT_PUBLIC_TEMPO_CREW: "1",
  };
  const saved = Object.keys(env).map((key) => [key, process.env[key]] as const);
  const route = (req: NextRequest) => proxy(req, {} as NextFetchEvent);
  const id = crypto.randomUUID();
  const path = "/api/a2a/tasks/" + id;
  const request = (
    suffix: string,
    method: string,
    headers?: Record<string, string>,
  ) =>
    new NextRequest("https://beta.example.invalid" + path + suffix, {
      method,
      headers,
    });
  const read = async () => {
    throw Error("Unexpected browser session lookup");
  };
  try {
    Object.assign(process.env, env);
    for (const [suffix, method, handler] of [
      ["", "GET", GET],
      [":cancel", "POST", POST],
    ] as const) {
      const req = request(suffix, method);
      expect((await route(req)).headers.get("x-middleware-next")).toBe("1");
      expect(
        (await handler(req, { params: Promise.resolve({ id: id + suffix }) }))
          .status,
      ).toBe(401);

      for (const header of [
        "cookie",
        "origin",
        "next-action",
        "x-nextjs-data",
      ]) {
        expect(
          (
            await betaProxy(
              request(suffix, method, { [header]: "present" }),
              read,
            )
          ).status,
        ).toBe(404);
      }
    }
    for (const [suffix, method] of [
      ["", "POST"],
      ["", "HEAD"],
      [":cancel", "GET"],
      [":cancel", "DELETE"],
      [":CANCEL", "POST"],
      ["/", "GET"],
      ["x", "GET"],
      ["/extra", "GET"],
      ["%3Acancel", "POST"],
    ]) {
      expect((await betaProxy(request(suffix, method), read)).status).toBe(404);
    }
    for (const off of [
      { TEMPO_SURFACE: "launch-only" },
      { TEMPO_SURFACE: "coming-soon" },
      { BETA_ALLOWLIST_EMAILS: "" },
      { NEXT_PUBLIC_DATA_BACKEND: "convex" },
    ]) {
      Object.assign(process.env, env, off);
      expect((await route(request("", "GET"))).status).toBe(404);
      expect((await route(request(":cancel", "POST"))).status).toBe(404);
    }
    Object.assign(process.env, env, { NEXT_PUBLIC_TEMPO_CREW: "0" });
    expect((await betaProxy(request("", "GET"), read)).status).toBe(404);
    expect((await betaProxy(request(":cancel", "POST"), read)).status).toBe(
      404,
    );
  } finally {
    for (const [key, value] of saved)
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
  }
});
