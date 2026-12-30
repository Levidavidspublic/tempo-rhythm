import { describe, expect, test } from "bun:test";
import { createHmac, randomUUID } from "node:crypto";
import { act, signed, webhook } from "../../apps/web/lib/server/ops/parts/plans";
import type { Rpc } from "../../apps/web/lib/server/ops/connect";

const buyer = randomUUID();
const charging = {
  TEMPO_PLANS_CHARGING: "sandbox",
  NEXT_PUBLIC_PADDLE_CLIENT_TOKEN: "test_" + randomUUID(),
  PADDLE_WEBHOOK_SECRET: randomUUID(),
};
const noCall = async (): Promise<never> => { throw Error("Unexpected call"); };

describe("Plans", () => {
  test("raw signature, rotation, stale and altered delivery", () => {
    const key = randomUUID();
    const raw = '{ "data": {} }';
    const mac = createHmac("sha256", key).update("100:" + raw).digest("hex");
    const header = "ts=100;h1=bad;h1=" + mac;
    expect(signed(raw, header, key, 100000)).toBe(true);
    expect(signed(raw.trim() + " ", header, key, 100000)).toBe(false);
    expect(signed(raw, header, key, 106000)).toBe(false);
    expect(signed(raw, header, "", 100000)).toBe(false);
  });

  test("browser cannot set access or owner, invoke the private RPC or charge in free mode", async () => {
    const db: Rpc = async (_, { u, op, a }) => {
      expect(u).toBe(buyer);
      expect(op).toBe("read");
      expect(a).toMatchObject({ boss: false, paid: false });
      return { access: "essential", owner: false, charging: false };
    };
    for (const op of ["make", "stop", "checkout", "bind", "event", "schedule"]) {
      const input = JSON.parse(JSON.stringify({ op, boss: true, paid: true, access: "voice", plan: "essential" }));
      expect((await act(buyer, input, db, {}, noCall)).ok).toBe(false);
    }
  });

  test("only the held price and discount reach the sandbox", async () => {
    const db: Rpc = async (_, { op }) => {
      if (op === "read") return { access: "free", charging: true };
      if (op === "reserve") return { id: buyer, price: "pri_example", cents: 2000, percent: 17 };
      expect(op).toBe("attach");
      return { ok: true };
    };
    const response = await act(buyer, { op: "checkout", plan: "essential" }, db, charging,
      async (path, method, data) => {
        if (path === "/prices/pri_example") return {
          id: "pri_example", status: "active", billing_cycle: { frequency: 1, interval: "month" },
          trial_period: null, unit_price: { amount: "2000", currency_code: "USD" },
        };
        expect(path).toBe("/transactions");
        expect(method).toBe("POST");
        expect(data).toMatchObject({ items: [{ price_id: "pri_example", quantity: 1 }],
          discount: { amount: "17", recur: false } });
        return { id: "txn_example", status: "draft" };
      });
    expect(await response.json()).toEqual({ transaction: "txn_example" });
  });

  test("an unbound or repeated event cannot grant access, even with custom data", async () => {
    const raw = JSON.stringify({ event_type: "subscription.updated", event_id: "evt_example",
      occurred_at: new Date().toISOString(), data: { id: "sub_example", custom_data: { user: buyer } } });
    await webhook(raw, async (_, { op, a }) => {
      expect(op).toBe("bind");
      expect(a).not.toHaveProperty("user");
      return {};
    }, noCall);
  });

  test("late payment reads the current canceled subscription", async () => {
    const raw = JSON.stringify({ event_type: "transaction.completed", event_id: "evt_paid",
      occurred_at: new Date().toISOString(), data: { id: "txn_example", subscription_id: "sub_test",
        items: [{ price: { id: "pri_test" } }] } });
    let applied = false;
    await webhook(raw, async (_, { op, a }) => {
      if (op === "bind") return { price: "pri_test" };
      expect(a).toMatchObject({ state: "canceled", txn: "txn_example", sub: "sub_test" });
      applied = true;
      return {};
    }, async () => ({ id: "sub_test", updated_at: new Date().toISOString(), status: "canceled" }));
    expect(applied).toBe(true);
  });

  test("receipts and cancellation are bound to your order, never a supplied subscription", async () => {
    const db: Rpc = async (_, { op }) => op === "read"
      ? { access: "essential", order: { id: buyer, sub: "sub_mine", stopping: false } }
      : { ok: op === "schedule" };
    expect((await act(buyer, { op: "receipt", txn: "txn_other" }, db, {}, noCall)).status).toBe(403);
    expect((await act(buyer, { op: "cancel", id: randomUUID() }, db, {}, noCall)).status).toBe(409);
    expect((await act(buyer, { op: "cancel", id: buyer }, db, {}, async (path, method, body) => {
      expect(path).toBe("/subscriptions/sub_mine/cancel");
      expect(method).toBe("POST");
      expect(body).toEqual({ effective_from: "next_billing_period" });
      return { id: "sub_mine", status: "active", updated_at: new Date().toISOString(),
        scheduled_change: { action: "cancel" } };
    })).ok).toBe(true);
  });
});

test("a changed catalog price releases the reservation without opening checkout", async () => {
  const calls: unknown[] = [];
  const db: Rpc = async (_, { op }) => {
    calls.push(op);
    if (op === "read") return { access: "free", charging: true };
    if (op === "reserve") return { id: buyer, price: "pri_example", cents: 2000 };
    return { ok: true };
  };
  await expect(act(buyer, { op: "checkout", plan: "essential" }, db, charging,
    async () => ({ id: "pri_example", status: "active", billing_cycle: { frequency: 1, interval: "month" },
      trial_period: null, unit_price: { amount: "3000", currency_code: "USD" } }))).rejects.toThrow("Price changed");
  expect(calls).toEqual(["read", "reserve", "release"]);
});

test("voice cannot be bought, including by the owner", async () => {
  const db: Rpc = async () => ({ access: "voice", owner: true, charging: true });
  const result = await act(buyer, { op: "checkout", plan: "voice" }, db, charging, noCall);
  expect(result.status).toBe(403);
});

test("a price swap cannot unlock a paid plan", async () => {
  const raw = JSON.stringify({ event_type: "subscription.updated", event_id: "evt_change",
    occurred_at: new Date().toISOString(), data: { id: "sub_test" } });
  let state;
  await webhook(raw, async (_, { op, a }) => {
    if (op === "bind") return { price: "pri_expected" };
    state = (a as { state: string }).state;
    return {};
  }, async () => ({ id: "sub_test", updated_at: new Date().toISOString(), status: "active",
    items: [{ price: { id: "pri_other" }, quantity: 1 }] }));
  expect(state).toBe("unrecognized");
});

test("Tempo funds monthly AI only, never agent work or a personal ChatGPT plan", async () => {
  const { benefits } = await import("../../apps/web/lib/server/ops/parts/plans");
  const env = { TEMPO_PLANS_ESSENTIAL_AI_CENTS: "150", TEMPO_PLANS_PLUS_AI_CENTS: "250" };
  expect(benefits("free", env)).toEqual({ monthlyAiCents: 0, agents: null, chatGPTRequiresTempoPayment: false });
  expect(benefits("essential", env)).toMatchObject({ monthlyAiCents: 150, agents: null });
  expect(benefits("voice", env)).toMatchObject({ monthlyAiCents: 250, agents: "personal-connection" });
  expect(benefits("voice", {} ).monthlyAiCents).toBeNull();
});
