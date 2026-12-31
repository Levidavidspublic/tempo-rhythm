import { expect, test } from "bun:test";
import { NextRequest } from "next/server";
import { betaProxy } from "../../proxy";

const user = { id: "local", email: "local@example.invalid", emailVerified: true };
const gate = { user_id: user.id, is_active: true, deleted_at: null };

function reload() {
  const request = new NextRequest("https://local.example.invalid/today?view=mine", {
    headers: { "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" },
  });
  request.cookies.set("insforge_access_token", crypto.randomUUID());
  return request;
}

test("a missing account gate retries the document privately and rechecks approval", async () => {
  const waiting = await betaProxy(reload(), async () => ({ user, gate: null }));
  expect(waiting.status).toBe(503);
  expect(waiting.headers.get("refresh")).toBe("5");
  expect(waiting.headers.get("cache-control")).toContain("no-store");
  expect(waiting.headers.has("location")).toBe(false);
  expect(waiting.headers.has("x-middleware-next")).toBe(false);
  expect(waiting.cookies.getAll()).toHaveLength(0);
  const page = await waiting.text();
  for (const words of ["Connecting again...", 'href="tel:101"', 'href="tel:1201"', "Reach out to someone you trust."])
    expect(page).toContain(words);

  for (const approval_status of ["revoked", "approved"]) {
    const response = await betaProxy(reload(), async () => ({
      user,
      gate: { ...gate, approval_status },
    }));
    expect(response.headers.has("refresh")).toBe(false);
    expect(response.headers.has("x-middleware-next")).toBe(approval_status === "approved");
    expect(response.status).toBe(approval_status === "approved" ? 200 : 307);
  }
});

test("an in-app navigation during an outage cannot redirect to sign-in", async () => {
  const request = new NextRequest("https://local.example.invalid/tasks", {
    headers: { rsc: "1" },
  });
  request.cookies.set("insforge_access_token", crypto.randomUUID());
  const waiting = await betaProxy(request, async () => null);
  expect(waiting.status).toBe(503);
  expect(waiting.headers.has("location")).toBe(false);
  expect(waiting.headers.has("x-middleware-next")).toBe(false);
  expect(waiting.headers.get("cache-control")).toContain("no-store");
});
