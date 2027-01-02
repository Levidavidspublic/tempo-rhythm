import type { NextRequest } from "next/server";
import { BudgetError, chatWithBudget, estimateUsd, rpcLedger } from "../ai/budget";
import { priceFor } from "../ai/prices";
import { isFakeMode, ProviderError, type ChatInput, type ProviderDeps } from "../ai/provider";
import { NoticeRequired } from "./first-words";
import { owner, reply, rpc, type Rpc } from "./ops/connect";

type Env = Record<string, string | undefined>;
type Check = { name: string; ok: boolean; lastGood: string | null; missing: string[]; detail: string };

export function checks(env: Env, state: Record<string, unknown>): Check[] {
  const now = new Date().toISOString();
  const setup = (name: string, keys: string[], detail: string): Check => {
    const missing = keys.filter(key => !env[key]?.trim());
    return { name, ok: false, lastGood: null, missing, detail: missing.length ? "Setup incomplete" : detail };
  };
  const observed = (name: string, keys: string[], stamp: unknown, detail: string) => {
    const row = setup(name, keys, "No successful check on this account yet");
    if (typeof stamp === "number" && Number.isSafeInteger(stamp) && stamp > 0) {
      row.lastGood = new Date(stamp).toISOString();
      if (!row.missing.length) {
        row.ok = true;
        row.detail = detail;
      }
    }
    return row;
  };
  const coach = setup("Coach", ["TEMPO_DEFAULT_MODEL", "DEEPINFRA_API_KEY"], "No successful check yet");
  coach.lastGood = typeof state.lastGood === "string" ? state.lastGood : null;
  coach.ok = !coach.missing.length && state.ok === true && !!coach.lastGood;
  if (coach.ok) coach.detail = "Short question answered";
  else if (state.ok === false) coach.detail = "Last check did not finish successfully";
  return [
    ...["Database", "Sign-in"].map(name => ({ name, ok: true, lastGood: now, missing: [], detail: "Admin session verified" })),
    coach,
    observed("Voice", [], state.voice, "Spoken sentence recorded"),
    observed("Reminders timer", ["TEMPO_CRON_SECRET"], state.reminder, "Reminder processed"),
    observed("Push", ["TEMPO_VAPID_PUBLIC_KEY", "TEMPO_VAPID_PRIVATE_KEY", "TEMPO_VAPID_SUBJECT"], state.push, "Push service accepted a reminder"),
    observed("E-mail", ["NEXT_PUBLIC_INSFORGE_URL", "NEXT_PUBLIC_INSFORGE_ANON_KEY"], state.email, "Sign-in code received and verified"),
    observed("Connections", ["TEMPO_CONNECTIONS_KEY", "EXECUTOR_MCP_URL", "SITE_URL", "TEMPO_EXECUTOR_ENABLED"], state.connection, "Tool call succeeded"),
  ];
}

export async function coachStatus(request: NextRequest, db: Rpc = rpc, identity = owner,
  env: Env = process.env, send: ProviderDeps["fetch"] = (url, init) => fetch(url, init)) {
  const post = request.method === "POST";
  if (post && (request.headers.get("x-tempo-session") !== "1" || request.headers.get("sec-fetch-site") === "cross-site"))
    return reply({}, 403);
  try {
    const u = await identity(request);
    if (!u) return reply({}, 403);
    const check = (op: string) => db("coach_check", { u, op });
    let state = await check("read");
    if (state.admin !== true) return reply({}, 403);
    if (!post) return reply({ checks: checks(env, state) });
    const model = env.TEMPO_DEFAULT_MODEL ?? "";
    const input: ChatInput = { userId: u, model, intensity: "fast", maxTokens: 32, once: { provider: "deepinfra", intensityApplied: true },
      messages: [{ role: "user", content: "What is two plus two? Answer with one digit." }], signal: request.signal };
    if (!priceFor(model).known || model === "fake" || isFakeMode(env) || !env.DEEPINFRA_API_KEY || estimateUsd(input, model) > 0.01)
      return reply({ error: "Check the DeepInfra model, price and setup first." }, 409);
    state = await check("reserve");
    if (state.admin !== true) return reply({}, 403);
    if (state.limited) return reply({ error: "Ten checks used. Try tomorrow (UTC)." }, 429);
    const probe = state.probe;
    if (typeof probe !== "string") return reply({ error: "Could not reserve the check." }, 503);
    const start = Date.now();
    let sent = false;
    try {
      const result = await chatWithBudget(input, { ledger: rpcLedger(db), deps: {
        env: { ...env, TOGETHER_API_KEY: undefined },
        sleep: async () => {},
        fetch: async (url, init) => {
          if (sent) throw new Error("Single attempt only");
          sent = true;
          return send(url, { ...init, redirect: "error" });
        },
      } });
      if (!sent || !/^4[.!]?$/.test(result.text.trim())) throw new ProviderError("bad_response");
      try {
        state = await db("coach_check", { u, op: "good", probe });
      } catch {
        return reply({ error: "The coach answered, but the result could not be saved. Try later." }, 503);
      }
      if (state.admin !== true) return reply({}, 403);
      return reply({ checks: checks(env, state), elapsedMs: Date.now() - start });
    } catch (error) {
      const code = error instanceof ProviderError || error instanceof BudgetError ? error.code :
        error instanceof NoticeRequired ? "first_words" : "unavailable";
      console.warn(JSON.stringify({ place: "probe", code, model, elapsedMs: Date.now() - start }));
      return reply({ error: error instanceof ProviderError || error instanceof BudgetError || error instanceof NoticeRequired
        ? error.message : "Could not check the coach. Try later.", checks: checks(env, state) }, 503);
    }
  } catch {
    return reply({ error: "Could not verify access or reach the database." }, 503);
  }
}
