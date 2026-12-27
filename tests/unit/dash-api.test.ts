import { expect, test } from "bun:test";
import { NextRequest } from "../../apps/web/node_modules/next/server";
import { dash } from "../../apps/web/lib/server/ops/flow/dash";
import { flowRoute } from "../../apps/web/lib/server/ops/flow/proposals";
import { betaProxy } from "../../apps/web/proxy";

const request = (body: unknown) =>
  new NextRequest("https://beta.example.invalid/api/flow/dash", {
    method: "POST",
    headers: { "content-type": "application/json", "x-tempo-session": "1" },
    body: JSON.stringify(body),
  });
const valid = {
  op: "save",
  version: 0,
  preset: "student",
  orders: { student: ["today", "study", "time"] },
};
test("only an approved session may read or change layouts", async () => {
  for (const status of ["pending", "revoked", "approved"]) {
    const response = await betaProxy(request(valid), async () => ({
      user: { id: "a", email: "a@example.invalid", emailVerified: true as const },
      gate: { user_id: "a", approval_status: status, is_active: true, deleted_at: null },
    }));
    expect(response.status).toBe(status === "approved" ? 200 : 403);
  }
  expect(
    (
      await flowRoute(
        request(valid),
        dash,
        async () => ({}),
        async () => null
      )
    ).status
  ).toBe(403);
});

test("session owns the read and write, never a request field", async () => {
  const calls: unknown[] = [];
  for (const [id, body] of [
    ["a", valid],
    ["b", { op: "read" }],
  ] as const) {
    const response = await flowRoute(
      request({ ...body, expected: id }),
      dash,
      async (name, args) => {
        calls.push([name, args]);
        return { version: 0 };
      },
      async () => id
    );
    expect(response.status).toBe(200);
  }
  const { op, ...a } = valid;
  expect(calls).toEqual([
    ["flow_dash", { u: "a", op, a }],
    ["flow_dash", { u: "b", op: "read", a: {} }],
  ]);
});

test("unknown fields, malformed layouts and unsupported operations do not reach SQL", async () => {
  for (const patch of [
    { user_id: "b" },
    { op: "remove" },
    { version: -1 },
    { preset: "constructor" },
    { orders: { student: ["jobs", "study", "today"] } },
    { orders: { student: ["study", "study", "time"] } },
    { orders: { calm: ["<script>"] } },
    { orders: { custom: [] } },
    { orders: null },
  ]) {
    const response = await flowRoute(
      request({ ...valid, expected: "a", ...patch }),
      dash,
      async () => ({}),
      async () => "a"
    );
    expect(response.status).toBe(400);
  }
});
test("a stale tab cannot write into another account", async () => {
  const response = await flowRoute(
    request({ ...valid, expected: "a" }),
    dash,
    async () => ({}),
    async () => "b"
  );
  expect(response.status).toBe(403);
});
