import { expect, spyOn, test } from "bun:test";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/flow/reach/route";
import * as session from "@/lib/insforge/server-session";
import * as connect from "@/lib/server/ops/connect";

test("Reach settings forwards the exact reminder flag and uses the signed-in owner", async () => {
  const user = {
    id: "reader",
    email: "reader@example.invalid",
    emailVerified: true,
    metadata: null,
    profile: null,
    createdAt: "2026-01-01",
    updatedAt: "2026-01-01",
  };
  const gate = {
    user_id: user.id,
    email: user.email,
    legacy_convex_id: null,
    approval_status: "approved",
    is_active: true,
    deleted_at: null,
  };
  const identity = spyOn(session, "readInsforgeEntryIdentity").mockResolvedValue({ user, gate });
  const reminders = [{ taskId: "paper", dueAt: 1900000000000 }];
  const db = spyOn(connect, "rpc").mockImplementation(async (_, { a }) =>
    (a as connect.Input).includeTaskReminders === true
      ? { settings: {}, reminders }
      : { settings: {} }
  );
  const ask = (includeTaskReminders?: unknown) =>
    POST(
      new NextRequest("https://example.invalid/api/flow/reach", {
        method: "POST",
        headers: { "content-type": "application/json", "x-tempo-session": "1" },
        body: JSON.stringify({ op: "settings", userId: "other", includeTaskReminders }),
      })
    );
  try {
    for (const flag of [true, false, undefined, "true"]) {
      const response = await ask(flag);
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.settings).toHaveProperty("pushKey");
      if (flag === true) expect(body.reminders).toEqual(reminders);
      else expect(body).not.toHaveProperty("reminders");
      expect(db).toHaveBeenLastCalledWith("flow_reach", {
        u: user.id,
        op: "settings",
        a:
          flag === undefined
            ? { userId: "other" }
            : { userId: "other", includeTaskReminders: flag },
      });
    }
    for (const denied of [
      null,
      { user, gate: { ...gate, approval_status: "pending" } },
      { user, gate: { ...gate, legacy_convex_id: "agent:reader" } },
    ]) {
      identity.mockResolvedValue(denied);
      expect((await ask(true)).status).toBe(403);
    }
    expect(db).toHaveBeenCalledTimes(4);
  } finally {
    db.mockRestore();
    identity.mockRestore();
  }
});
