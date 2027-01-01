import type { NextRequest } from "next/server";
import { concern } from "../../../ai/crisis";
import {
  allows,
  exampleWays,
  entitlement,
  state,
  type Ways,
  profile,
  offer,
  valid,
  validLimits,
  type Book,
  type Change,
  type Plans,
} from "../../../parts/accounts";

import type { KeyStop } from "../../../ai/stops";
import type { Rpc } from "../connect";
import { readWords, takesWords } from "../../help-door";

const rpc: Rpc = async (name, args) => (await import("../connect")).rpc(name, args);

const read = async (db: Rpc, u: string) =>
  (await db("part_accounts", { u, op: "read", a: {} })) as unknown as Book;

async function planBook(db: Rpc, u: string) {
  const book = await read(db, u);
  if (process.env.NEXT_PUBLIC_TEMPO_PART_PLANS !== "1") return book;
  const { act } = await import("./plans");
  const response = await act(u, { op: "read" }, db, process.env);
  if (!response.ok) throw Error("Plan unavailable");
  const { view } = await response.json();
  const tier = view.access === "voice" ? 50 : view.access === "essential" ? 20 : 0;
  return { ...book, plan: tier as Book["plan"], allowances: {
    included20: view.monthly.essential, included50: view.monthly.voice,
  } };
}

const stops = { "Check key": "untested", Paused: "paused", "Day limit reached": "day", "Month limit reached": "month" } as const;

export async function chatAccess(db: Rpc, u: string, key?: { id: string; version?: number }):
  Promise<{ monthly?: number; name?: string; stop?: KeyStop } | null> {
  const book = await planBook(db, u);
  if (!key) {
    const { included, monthly } = entitlement(book.plan, book.allowances);
    return included && monthly !== null && Number.isSafeInteger(monthly) && monthly > 0 ? { monthly } : null;
  }
  if (!allows(book.plan, "ownKey")) return { stop: "plan" };
  const account = book.accounts.find(row => row.id === key.id);
  if (!account) return {};
  if (!allows(book.plan, "severalAccounts")) return { stop: "named" };
  if (account.version !== key.version) return { stop: "removed" };
  const now = state(account);
  if (now !== "Ready") return { stop: stops[now] };
  return { name: account.name };
}

export async function mayUseKey(db: Rpc, u: string) {
  return allows((await planBook(db, u)).plan, "ownKey");
}

// The Plans voucher writer changes the server-side grant. Never take a tier from a request.
export const grants = (db: Rpc): Plans => ({
  async voucher(person) {
    return (await read(db, person)).plan;
  },
});
export async function canStart(
  person: string,
  feature: "rooms" | "agents" | "agentToAgent" | "severalAccounts",
  plans = grants(rpc)
) {
  return (
    process.env.NEXT_PUBLIC_TEMPO_PART_ACCOUNTS === "1" &&
    allows(await plans.voucher(person), feature)
  );
}

export async function accounts(
  u: string,
  input: (Change & { revision: string }) | { op: "read" | "stop" },
  db: Rpc,
  test = async (id: string) =>
    (
      await (
        await import("../ai-keys")
      ).aiKeys(u, { op: "test", id }, { db, env: process.env })
    ).ok === true,
  ways: Ways = exampleWays
) {
  const book = await read(db, u);
  function view(result: Record<string, unknown>) {
    if (!Array.isArray(result.keys)) return result;
    return { ...result, keys: result.keys.filter((key) => ways.acceptsOwnKey(key.provider)) };
  }
  if (input.op === "read") return view(book);
  if (input.op === "stop") return view(await db("part_accounts", { u, op: "stop", a: {} }));
  if (!("revision" in input) || input.revision !== book.revision) return { error: "changed" };
  if (!allows(book.plan, "severalAccounts") && !["remove", "finish"].includes(input.op))
    return { error: "plan" };
  const a: Record<string, unknown> = { revision: book.revision };
  switch (input.op) {
    case "save": {
      if (!valid(input.profile)) return { error: "invalid" };
      const item = profile(input.profile);
      const risks = [item.name, item.word, item.name + "\n" + item.word].map((s) => concern(s));
      if (
        risks.includes("clear") ||
        (risks.includes("maybe") && input.closed !== JSON.stringify([item.word, item.name]))
      )
        return { error: "help" };
      const saved = book.accounts.find((k) => k.id === item.id);
      const key = saved ?? book.keys.find((k) => k.id === item.id);
      if (!key || !ways.acceptsOwnKey(key.provider) || key.version !== input.version)
        return { error: "changed" };
      if (!saved?.tested && !(await test(item.id))) return { error: "refused" };
      Object.assign(a, { profile: item, version: key.version, provider: key.provider });
      break;
    }
    case "bind": {
      if (
        !validLimits(input.limits) ||
        !["keep", "stop"].includes(input.running) ||
        ![input.room, input.agent, input.account].every((v) => typeof v === "string")
      )
        return { error: "invalid" };
      const {
        room,
        agent,
        account,
        running,
        limits: { job, daily, monthly },
      } = input;
      Object.assign(a, { room, agent, account, running, limits: { job, daily, monthly } });
      break;
    }
    case "fallback": {
      const job = book.jobs.find((j) => j.id === input.id);
      const next = job && offer(job, book.accounts);
      if (
        !job ||
        !next ||
        next.id !== input.account ||
        next.version !== input.version ||
        !ways.acceptsOwnKey(next.provider)
      )
        return { error: "fallback" };
      Object.assign(a, { id: job.id, account: next.id, version: next.version });
      break;
    }
    case "move":
    case "remove":
    case "wait":
    case "finish":
    case "approve":
      if (typeof input.id !== "string") return { error: "invalid" };
      a.id = input.id;
      break;
    default:
      return { error: "invalid" };
  }
  return view(await db("part_accounts", { u, op: input.op, a }));
}

// Server-only Rooms port. Every retry, voice or helper step needs its own id and a hard ceiling.
export type Step = {
  id: string;
  job: string;
  room: string;
  agent: string;
  model: string;
  maximum: number;
  unknown: boolean;
};
export async function practiceStep(
  u: string,
  step: Step,
  cost: number | null,
  db: Rpc = rpc,
  ways: Ways = exampleWays
) {
  if (!(await canStart(u, "agents", grants(db)))) return { error: "plan" };
  if (
    !Number.isSafeInteger(step.maximum) ||
    step.maximum <= 0 ||
    (cost === null ? !step.unknown : !Number.isSafeInteger(cost) || cost < 0 || cost > step.maximum)
  )
    return { error: "limit" };
  const eligible = (await read(db, u)).accounts
    .filter((k) => ways.acceptsOwnKey(k.provider))
    .map((k) => k.id);
  const hold = await db("part_accounts", { u, op: "reserve", a: { ...step, eligible } });
  if (!hold.account) return hold;
  const settled = await db("part_accounts", { u, op: "settle", a: { id: step.id, cost } });
  return settled.accepted
    ? { ...hold, answer: "Practice answer", payer: "metered", id: step.id, cost }
    : { error: "stopped" };
}

async function answerAccounts(
  request: NextRequest,
  db: Rpc = rpc,
  identity?: (request: NextRequest) => Promise<string | null>
) {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_ACCOUNTS !== "1")
    return new Response(null, { status: 404 });
  const { reply, owner } = await import("../connect");
  if (
    request.headers.get("x-tempo-session") !== "1" ||
    request.headers.get("sec-fetch-site") === "cross-site" ||
    request.headers.get("content-type")?.split(";")[0] !== "application/json"
  )
    return reply({}, 403);
  try {
    const u = await (identity ?? owner)(request);
    if (!u) return reply({}, 403);
    const raw = await readWords(request, 8192);
    if (!raw) return reply({}, 413);
    const body = JSON.parse(raw);
    if (!body || typeof body.op !== "string") return reply({}, 400);
    // A tab that was left open through a sign-in change changes nothing for the next person.
    const { expectedUser, ...input } = body;
    if (expectedUser !== undefined && expectedUser !== u) return reply({ error: "person" }, 403);
    const { PRESETS } = await import("../../../ai/byok");
    const out = await accounts(u, input, db, undefined, {
      acceptsOwnKey: provider => PRESETS.some(p => p.id === provider),
    });
    return reply(out, "error" in out ? (out.error === "plan" ? 403 : 400) : 200);
  } catch {
    return reply({ error: "unavailable" }, 503);
  }
}
export const accountsRoute = takesWords(answerAccounts);
