import type { APIRequestContext } from "@playwright/test";

/**
 * Which contract the preview smoke test checks, read from the deployment itself.
 *
 * - "auth": the full app (`TEMPO_SURFACE=app`): sign-in, sign-up and the signed-out redirect.
 * - "launch-only": the public surfaces (`launch-only`, and the legacy `coming-soon`): only the landing
 *   page, the waitlist and health answer; /sign-in, /sign-up and app routes are 404.
 * - "invite-beta": the private beta (`TEMPO_SURFACE=invite-beta`): the landing page and waitlist answer,
 *   /sign-in shows the InsForge email-code form with no password field, signed-out /sign-up and /today
 *   redirect to /sign-in, and checkout is 404.
 *
 * The signal is `surface` in /api/health, the same `getSurface()` value the proxy routes by
 * (apps/web/lib/surface.ts). Any other value, a missing field or an unreadable health answer throws,
 * so the smoke suite fails instead of skipping or guessing. A new surface must be added here with its
 * own contract before the smoke test accepts it.
 */
export type SmokeContract = "auth" | "launch-only" | "invite-beta";

const CONTRACTS: Readonly<Record<string, SmokeContract>> = {
  app: "auth",
  "launch-only": "launch-only",
  "coming-soon": "launch-only",
  "invite-beta": "invite-beta",
};

/** Maps the /api/health answer to a smoke contract. Throws on anything it does not recognise. */
export function contractFromHealth(status: number, body: unknown): SmokeContract {
  if (status !== 200) {
    throw new Error(`Cannot detect the served surface: /api/health answered HTTP ${status}`);
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new Error("Cannot detect the served surface: /api/health did not answer a JSON object");
  }
  const health = body as Record<string, unknown>;
  if (health.ok !== true || health.service !== "tempo-web") {
    throw new Error("Cannot detect the served surface: /api/health is not a healthy tempo-web answer");
  }
  if (typeof health.surface !== "string") {
    throw new Error(
      "Cannot detect the served surface: /api/health has no surface field (deployment older than the surface signal)"
    );
  }
  const contract = Object.hasOwn(CONTRACTS, health.surface) ? CONTRACTS[health.surface] : undefined;
  if (!contract) {
    throw new Error(
      `Unknown served surface "${health.surface}": add its contract to tests/e2e/preview-surface.ts`
    );
  }
  return contract;
}

/** Reads /api/health from the preview and returns the contract to check. Never skips. */
export async function readSmokeContract(
  request: APIRequestContext,
  baseURL: string
): Promise<SmokeContract> {
  const response = await request.get(new URL("/api/health", baseURL).toString(), {
    headers: { "cache-control": "no-store" },
    maxRedirects: 0,
  });
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  return contractFromHealth(response.status(), body);
}
