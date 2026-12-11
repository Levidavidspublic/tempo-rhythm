import { missingWaitlistEnv, saveWaitlistSignup } from "@/lib/insforge/waitlist-signup";
import { logServerProblem } from "@/lib/server/log";
import { readBodyLimited } from "@/lib/server/read-body";
import { createRateLimiter, isSameOrigin, MAX_BODY_BYTES, parseWaitlistBody } from "@/lib/waitlist";

/**
 * POST /api/waitlist — the coming-soon join form.
 * Writes one pending row per email to InsForge waitlist_signups.
 * Public route. It never says whether an email was already on the list.
 * Approval is not granted here.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const allow = createRateLimiter(5, 10 * 60_000);

/** JSON answer that is never cached. */
function json(body: { ok: boolean; reason?: string; upstream?: number }, status: number): Response {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}

/** Handles one join: checks the request, then writes the pending email to InsForge. */
export async function POST(request: Request): Promise<Response> {
  if (!isSameOrigin(request.headers.get("origin"), request.headers.get("host"))) {
    return json({ ok: false, reason: "forbidden" }, 403);
  }
  const visitor = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (!allow(visitor, Date.now())) {
    return json({ ok: false, reason: "slow_down" }, 429);
  }

  const raw = await readBodyLimited(request, MAX_BODY_BYTES);
  if (raw === null) {
    return json({ ok: false, reason: "invalid" }, 400);
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ ok: false, reason: "invalid" }, 400);
  }
  const input = parseWaitlistBody(body);
  if (input.kind === "invalid") {
    return json({ ok: false, reason: "invalid" }, 400);
  }
  if (input.kind === "ignore") {
    return json({ ok: true }, 200);
  }

  const env = {
    url: process.env.NEXT_PUBLIC_INSFORGE_URL,
    anonKey: process.env.NEXT_PUBLIC_INSFORGE_ANON_KEY,
  };
  const missing = missingWaitlistEnv(env);
  if (missing.length > 0) {
    logServerProblem("waitlist", `not configured; missing: ${missing.join(", ")}`);
    return json({ ok: false, reason: "not_configured" }, 503);
  }

  const saved = await saveWaitlistSignup(input.email, env);
  if (saved.result === "saved") return json({ ok: true }, 200);
  const upstream = saved.result === "unavailable" ? saved.upstream : undefined;
  logServerProblem(
    "waitlist",
    `InsForge did not accept the join${upstream ? ` (${upstream})` : ""}`
  );
  return json(
    upstream
      ? { ok: false, reason: "unavailable", upstream }
      : { ok: false, reason: "unavailable" },
    502
  );
}
