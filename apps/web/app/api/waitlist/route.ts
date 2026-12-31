import { missingWaitlistEnv, saveWaitlistSignup } from "@/lib/insforge/waitlist-signup";
import { logServerProblem } from "@/lib/server/log";
import { readBodyLimited } from "@/lib/server/read-body";
import {
  createRateLimiter,
  createWaitlistBrowserTokens,
  isSameOrigin,
  MAX_BODY_BYTES,
  parseWaitlistBody,
  waitlistDocumentId,
} from "@/lib/waitlist";
import { noWords } from "@/lib/server/help-door";

/**
 * POST /api/waitlist — the coming-soon join form.
 * Writes one pending row per email to InsForge waitlist_signups.
 * Public route. It never says whether an email was already on the list.
 * Approval is not granted here.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const allowBrowser = createRateLimiter(5, 10 * 60_000);
const allowEmail = createRateLimiter(3, 10 * 60_000);
const browsers = createWaitlistBrowserTokens();

/** JSON answer that is never cached. */
function json(body: { ok: boolean; reason?: string; upstream?: number }, status: number): Response {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}

/** Handles one join: checks the request, then writes the pending email to InsForge. */
async function answer(request: Request): Promise<Response> {
  const origin = request.headers.get("origin");
  if (!origin || !isSameOrigin(origin, request.headers.get("host"))) {
    return json({ ok: false, reason: "forbidden" }, 403);
  }
  const now = Date.now();
  const browser = browsers.read(request.headers.get("cookie"), now);
  if (!browser) {
    const response = json({ ok: false, reason: "browser_required" }, 428);
    response.headers.set("set-cookie", browsers.issue(now, process.env.NODE_ENV === "production"));
    return response;
  }
  if (!allowBrowser(browser, now)) {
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
  if (!allowEmail(await waitlistDocumentId(input.email), Date.now())) {
    return json({ ok: false, reason: "slow_down" }, 429);
  }

  const env = {
    url: process.env.NEXT_PUBLIC_INSFORGE_URL,
    apiKey: process.env.INSFORGE_API_KEY,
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
export const POST = noWords("An email address, no message.", answer);
