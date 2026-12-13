/**
 * Saves a coming-soon join to InsForge `waitlist_signups`.
 * Uses the public anon key. The table policy accepts only a pending row.
 */

export type WaitlistEnv = {
  url?: string;
  anonKey?: string;
};

export type WaitlistSaveResult =
  | { result: "saved" }
  | { result: "not_configured" }
  | { result: "unavailable"; upstream?: number };

type WaitlistFetch = (url: string, init: RequestInit) => Promise<Response>;

const TABLE_PATH = "/api/database/records/waitlist_signups";

/** Names of the public settings that are missing. Never returns a value. */
export function missingWaitlistEnv(env: WaitlistEnv): string[] {
  const missing: string[] = [];
  if (!env.url?.trim()) missing.push("NEXT_PUBLIC_INSFORGE_URL");
  if (!env.anonKey?.trim()) missing.push("NEXT_PUBLIC_INSFORGE_ANON_KEY");
  return missing;
}

function recordsUrl(baseUrl: string): string | null {
  try {
    const url = new URL(baseUrl);
    if (url.protocol !== "https:") return null;
    return `${url.origin}${TABLE_PATH}`;
  } catch {
    return null;
  }
}

/** Inserts one pending signup. A repeat of the same email still counts as saved. */
export async function saveWaitlistSignup(
  email: string,
  env: WaitlistEnv,
  fetchImpl: WaitlistFetch = fetch
): Promise<WaitlistSaveResult> {
  if (missingWaitlistEnv(env).length > 0) return { result: "not_configured" };
  const url = recordsUrl(env.url ?? "");
  const anonKey = env.anonKey?.trim();
  if (!url || !anonKey) return { result: "unavailable" };

  try {
    const response = await fetchImpl(url, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
      headers: {
        // InsForge routes x-api-key to admin authentication before anonymous access.
        Authorization: `Bearer ${anonKey}`,
        "Content-Type": "application/json",
        // Anon may insert a pending row and may not read the table back.
        Prefer: "return=minimal",
      },
      body: JSON.stringify([{ email, source: "coming-soon", approved: false }]),
    });
    if (response.ok || response.status === 409) return { result: "saved" };
    return { result: "unavailable", upstream: response.status };
  } catch {
    return { result: "unavailable" };
  }
}
