import { createHmac, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { validCode, type Plans, type PlanAccess, type Action } from "../../../parts/plans/contract";
import { readBodyLimited } from "../../read-body";
import type { Input, Rpc } from "../connect";

type Env = Record<string, string | undefined>;
type Provider = (path: string, method?: "POST" | "PATCH", body?: Input) => Promise<{
  id: string;
  status: string;
  url?: string;
  billing_cycle?: { interval: string; frequency: number };
  unit_price?: { amount: string; currency_code: string };
  unit_price_overrides?: unknown[];
  trial_period?: unknown;
  updated_at?: string;
  current_billing_period?: { ends_at: string };
  next_billed_at?: string | null;
  scheduled_change?: { action: string } | null;
  items?: { price: { id: string }; quantity: number }[];
}>;
const sandbox = (env: Env): Provider => async (path, method, body) => {
  const key = env.PADDLE_API_KEY;
  if (!key?.includes("_sdbx")) throw Error("Sandbox only");
  const response = await fetch("https://sandbox-api.paddle.com" + path, {
    method: method ?? "GET",
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
    redirect: "error", cache: "no-store", signal: AbortSignal.timeout(4000),
  });
  if (!response.ok) throw Error("Paddle unavailable");
  return (await response.json()).data;
};

export function signed(raw: string, header: string, secret: string, now = Date.now()) {
  const fields = header.split(";").map((part) => part.trim());
  const ts = fields.find((s) => /^ts=\d+$/.test(s))?.slice(3);
  if (!secret || !ts || Math.abs(Math.floor(now / 1000) - Number(ts)) > 5) return false;
  const expected = createHmac("sha256", secret).update(ts + ":" + raw).digest();
  return fields.some((s) => /^h1=[0-9a-f]{64}$/.test(s) &&
    timingSafeEqual(expected, Buffer.from(s.slice(3), "hex")));
}

const transaction = (v: unknown): v is string => typeof v === "string" && /^txn_[a-z0-9]+$/.test(v);
function revision(data: Awaited<ReturnType<Provider>>, price: unknown) {
  if (!data.updated_at || !data.status) throw Error("Incomplete subscription");
  const item = data.items?.[0];
  const matches = data.items?.length === 1 && item?.price.id === price && item?.quantity === 1;
  return {
    state: !matches && data.status === "active" ? "unrecognized" : data.status,
    changed: data.updated_at, ends: data.current_billing_period?.ends_at ?? null,
    renews: data.next_billed_at ?? null, stopping: data.scheduled_change?.action === "cancel",
  };
}

// A subscription event may arrive before its transaction. The first completed payment
// binds the subscription and re-reads its current state, including any intervening changes.
export async function webhook(raw: string, db: Rpc, paddle: Provider) {
  const { event_id: event, occurred_at: occurred, event_type: kind, data } = JSON.parse(raw);
  if (!/^evt_[a-z0-9]+$/.test(event) || !Number.isFinite(Date.parse(occurred))) throw Error("Event");
  const payment = kind === "transaction.completed";
  if (!payment && !kind.startsWith("subscription.")) return;
  const sub = payment ? data.subscription_id : data.id;
  if (!sub || !/^sub_[a-z0-9]+$/.test(sub)) return;
  if (payment && !transaction(data.id)) throw Error("Transaction");
  const a = { event, occurred, sub, ...(payment ? { txn: data.id, price: data.items?.[0]?.price?.id } : {}) };
  const binding = await db("plans_op", { u: null, op: "bind", a });
  if (!binding.price) return;
  const current = await paddle("/subscriptions/" + sub);
  if (current.id !== sub) throw Error("Subscription");
  await db("plans_op", { u: null, op: "event", a: { ...a, ...revision(current, binding.price) } });
}

const reply = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "cache-control": "private, no-store" } });
function store(u: string, env: Env, db: Rpc) {
  return (op: string, a: Input = {}) => db("plans_op", { u, op, a: {
    ...a, boss: u === env.TEMPO_PLANS_OWNER_ID, paid: env.TEMPO_PLANS_CHARGING === "sandbox",
  } });
}

// Call only after session admission. No plan is needed for help, export or deletion.
export const planAccess: PlanAccess = async (userId) => {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_PLANS !== "1") return "free";
  const { rpc } = await import("../connect");
  const result = await store(userId, process.env, rpc)("read");
  return result.access === "essential" || result.access === "voice" ? result.access : "free";
};

function limits(env: Env) {
  const cents = (value?: string) => value && /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) ? Number(value) : null;
  const essential = cents(env.TEMPO_PLANS_ESSENTIAL_AI_CENTS);
  const voice = cents(env.TEMPO_PLANS_PLUS_AI_CENTS);
  return { essential, voice: voice !== null && essential !== null && voice <= essential ? null : voice };
}

export function benefits(access: Plans["access"], env: Env) {
  return {
    monthlyAiCents: access === "free" ? 0 : limits(env)[access],
    agents: access === "voice" ? "personal-connection" : null,
    chatGPTRequiresTempoPayment: false,
  } as const;
}

export async function planBenefits(userId: string) {
  return benefits(await planAccess(userId), process.env);
}

export async function act(u: string, input: Action, db: Rpc, env: Env, paddle: Provider = sandbox(env)) {
  const run = store(u, env, db);
  const { op } = input;
  const code = "code" in input ? input.code : undefined;
  if (code !== undefined && !validCode(code)) return reply({}, 400);
  const read = async () => ({ ...await run("read", { code }), monthly: limits(env) }) as unknown as Plans;
  const view = await read();
  if (!view.access) return reply({}, 403);
  const order = view.order;
  const conflict = () => reply({}, 409);
  if (op === "read") return reply({ view });
  if (op === "stop" || op === "restart" || op === "make") {
    if (!view.owner) return reply({}, 403);
    if (op === "make") {
      const { cap, percent, expires, plan } = input;
      if (!Number.isInteger(cap) || cap < 1 || cap > 1000 || !Number.isInteger(percent) ||
        percent < 1 || percent > 99 || !(Date.parse(expires) > Date.now()) ||
        !["essential", "voice"].includes(plan)) return reply({}, 400);
      if (!(await run(op, { cap, percent, expires: new Date(expires).toISOString(), plan })).ok) return conflict();
    } else if (!code || !(await run(op, { code })).ok) return conflict();
  } else if (op === "preview" || op === "undo") {
    if (!code || !(await run(op, { code })).ok) return conflict();
  } else if (op === "receipt") {
    if (!transaction(input.txn) || !(await run("receipt", { txn: input.txn })).ok) return reply({}, 403);
    const { url } = await paddle("/transactions/" + input.txn + "/invoice");
    if (!url || new URL(url).protocol !== "https:") throw Error("Invoice");
    return reply({ url });
  } else if (op === "checkout") {
    if (!view.charging || input.plan !== "essential" || !env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN?.startsWith("test_")
      || !env.PADDLE_WEBHOOK_SECRET) return reply({}, 403);
    if (order) return order.state === "pending" && !order.sub
      ? reply({ transaction: order.txn }) : conflict();
    const held = await run("reserve", { code, plan: input.plan });
    if (!held.id) return conflict();
    try {
      const price = await paddle("/prices/" + held.price);
      if (price.id !== held.price || price.status !== "active" || price.trial_period !== null ||
        price.billing_cycle?.frequency !== 1 || price.billing_cycle.interval !== "month" ||
        price.unit_price?.amount !== String(held.cents) || price.unit_price?.currency_code !== "USD" ||
        price.unit_price_overrides?.length) throw Error("Price changed");
      const { id } = await paddle("/transactions", "POST", {
        items: [{ price_id: held.price, quantity: 1 }],
        ...(held.percent ? { discount: { type: "percentage", amount: String(held.percent),
          recur: false, description: "First month", restrict_to: [held.price] } } : {}),
      });
      if (!transaction(id) || !(await run("attach", { id: held.id, txn: id })).ok) throw Error("Checkout");
      return reply({ transaction: id });
    } catch (error) {
      await run("release", { id: held.id });
      throw error;
    }
  } else if (op === "discard" || op === "cancel" || op === "resume") {
    if (!order || order.id !== input.id) return conflict();
    if (op === "discard") {
      if (order.state !== "pending" || !order.txn || order.sub) return conflict();
      const canceled = await paddle("/transactions/" + order.txn, "PATCH", { status: "canceled" });
      if (canceled.status !== "canceled") return conflict();
      await run("release", { id: order.id });
    } else {
      if (!order.sub || order.stopping !== (op === "resume")) return conflict();
      const path = "/subscriptions/" + order.sub;
      const updated = op === "cancel"
        ? await paddle(path + "/cancel", "POST", { effective_from: "next_billing_period" })
        : await paddle(path, "PATCH", { scheduled_change: null });
      if (updated.id !== order.sub || !updated.updated_at) return conflict();
      await run("schedule", { id: order.id, changed: updated.updated_at, stopping: updated.scheduled_change?.action === "cancel",
        renews: updated.next_billed_at ?? null });
    }
  } else return reply({}, 400);
  return reply({ view: await read() });
}

export async function plans(request: NextRequest) {
  const signature = request.headers.get("paddle-signature");
  try {
    const { rpc, owner } = await import("../connect");
    if (signature !== null) {
      const raw = await readBodyLimited(request, 524288);
      if (!raw || !signed(raw, signature, process.env.PADDLE_WEBHOOK_SECRET ?? "")) return reply({}, 403);
      await webhook(raw, rpc, sandbox(process.env));
      return reply({ ok: true });
    }
    if (request.headers.get("x-tempo-session") !== "1" || request.headers.get("sec-fetch-site") === "cross-site"
      || !request.headers.get("content-type")?.startsWith("application/json")) return reply({}, 403);
    const u = await owner(request);
    if (!u) return reply({}, 403);
    const raw = await readBodyLimited(request, 2048);
    if (!raw) return reply({}, 400);
    return await act(u, JSON.parse(raw), rpc, process.env);
  } catch {
    return reply({}, 503);
  }
}
