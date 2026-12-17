import { expect, spyOn, test } from "bun:test";
import { NextRequest } from "next/server";
import { POST } from "../../app/api/auth/insforge/sign-out/route";
import * as actions from "../../app/sign-in/insforge-actions";
import { betaScreens, routes } from "../../components/flow/routes";
import { betaProxy } from "../../proxy";
import { betaSignOutPath } from "../surface";
import { uuid } from "./flow/contract";
import { SESSION_REQUEST_HEADER } from "./session-header";

const origin = "https://beta.example.com";
const user = { id: uuid(), email: "tester@example.com", emailVerified: true };
function identity(approval_status = "approved") {
  return { user, gate: { user_id: user.id, approval_status, is_active: true, deleted_at: null } };
}
const approved = async () => identity();

function request(path: string, method = "GET", headers?: Record<string, string>) {
  return new NextRequest(origin + path, { method, headers });
}

test("the same Flow URL checks signed-out, pending, approved and revoked access on each read", async () => {
  const decisions = [null, identity("pending"), identity(), identity("revoked")];
  const read = async () => decisions.shift() ?? null;
  for (const status of [307, 307, 200, 307]) {
    const response = await betaProxy(request("/notes"), read);
    expect(response.status).toBe(status);
    expect(response.headers.get("cache-control")).toContain("no-store");
    if (status === 307)
      expect(new URL(response.headers.get("location")!).pathname).toBe("/sign-in");
  }
});

test("every enabled Flow destination accepts only approved GET and HEAD, never server actions", async () => {
  const paths = [...betaScreens].map((s) => routes[s].path.replace(":id", uuid()));
  paths.push("/week/2026-W01", "/templates/run/daily", "/p/" + uuid());
  for (const path of paths) {
    for (const method of ["GET", "HEAD"]) {
      expect(
        (await betaProxy(request(path, method), approved)).headers.get("x-middleware-next")
      ).toBe("1");
    }
    for (const headers of [{}, { "next-action": "anything" }] as Record<string, string>[]) {
      expect((await betaProxy(request(path, "POST", headers), approved)).status).toBe(404);
    }
  }
});

test("approved sessions cannot open paid, admin, unverified Plan or unknown destinations", async () => {
  for (const path of [
    "/billing",
    "/checkout",
    "/trial",
    "/billing/trial-end",
    "/plan",
    "/admin/approvals",
    "/api/mcp",
    "/sign-up",
    "/unknown",
    "/notes/no",
    "/week/2026-W55",
    "/tasks/extra",
    "/notes/" + uuid() + "/more",
  ]) {
    expect((await betaProxy(request(path), approved)).status).toBe(404);
  }
});

test("only the exact same-origin POST invokes InsForge sign-out", async () => {
  const env = {
    TEMPO_SURFACE: "invite-beta",
    BETA_ALLOWLIST_EMAILS: user.email,
    NEXT_PUBLIC_DATA_BACKEND: "insforge",
  };
  const before = Object.keys(env).map((key) => [key, process.env[key]] as const);
  const signOut = spyOn(actions, "signOutInsforge").mockResolvedValue(undefined);
  try {
    Object.assign(process.env, env);
    for (const headers of [
      {},
      { origin: "https://other.example" },
      { origin, [SESSION_REQUEST_HEADER]: "1", "sec-fetch-site": "cross-site" },
      { origin, [SESSION_REQUEST_HEADER]: "1", "next-action": "x" },
    ] as Record<string, string>[]) {
      const bad = request(betaSignOutPath, "POST", headers);
      expect((await betaProxy(bad, approved)).ok).toBe(false);
      expect((await POST(bad)).status).toBe(403);
    }
    expect(signOut).not.toHaveBeenCalled();
    expect((await betaProxy(request(betaSignOutPath), approved)).status).toBe(404);
    const good = new NextRequest("http://localhost:3000" + betaSignOutPath, {
      method: "POST",
      headers: { origin: "https://tempoflow.dev", [SESSION_REQUEST_HEADER]: "1", "sec-fetch-site": "same-origin" },
    });
    expect((await betaProxy(good, approved)).headers.get("x-middleware-next")).toBe("1");
    expect((await POST(good)).status).toBe(204);
    expect(signOut).toHaveBeenCalledTimes(1);
  } finally {
    signOut.mockRestore();
    for (const [key, value] of before) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
