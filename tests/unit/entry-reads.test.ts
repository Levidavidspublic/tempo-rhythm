import { expect, test } from "bun:test";
import { createTempoBackend, type TempoClient } from "../../packages/utils/src/tempo-backend";

test("opening a day starts both account details together and checks the result", async () => {
  const id = "db8425d7-8fa9-4ff4-89ba-70066e38060e";
  const user = { id, email: "leaf@example.org", emailVerified: true };
  const events: string[] = [];
  const ok = (data: unknown) => ({ data, error: null });
  const client = {
    restoreSession: async () => ok({ user }),
    auth: {
      getCurrentUser: async () => {
        events.push("current");
        return ok({ user });
      },
    },
    database: {
      from: (table: string) => ({
        select: () => ({
          async eq() {
            if (table === "profiles") {
              events.push("profile");
              await new Promise(resolve => setTimeout(resolve, 10));
              events.push("ready");
              return ok([{ user_id: id, name: "Leaf", full_name: null, onboarded_at: 1 }]);
            }
            events.push("account");
            return ok([{
              user_id: id, email: user.email, approval_status: "approved",
              is_active: true, deleted_at: null, role: "user", user_type: "free",
            }]);
          },
        }),
      }),
      async rpc() {
        events.push("premium");
        return ok(false);
      },
    },
  };
  const backend = createTempoBackend(client as unknown as TempoClient);
  expect((await backend.restore()).status).toBe("approved");
  expect(events).toEqual([
    "current", "account", "profile", "premium", "ready", "current", "account", "current",
  ]);
});
