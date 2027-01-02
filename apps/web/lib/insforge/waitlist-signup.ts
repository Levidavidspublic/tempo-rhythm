/**
 * Saves a coming-soon join to InsForge `waitlist_signups`.
 * Only the server saves a pending row.
 */

export type WaitlistEnv = {
  url?: string;
  apiKey?: string;
};

export type WaitlistSaveResult =
  | { result: "saved" }
  | { result: "not_configured" }
  | { result: "unavailable"; upstream?: number };

type WaitlistFetch = (url: string, init: RequestInit) => Promise<Response>;

const TABLE_PATH = "/api/database/records/waitlist_signups";

/** Names of the server settings that are missing. Never returns a value. */
export function missingWaitlistEnv(env: WaitlistEnv): string[] {
  const missing: string[] = [];
  if (!env.url?.trim()) missing.push("NEXT_PUBLIC_INSFORGE_URL");
  if (!env.apiKey?.trim()) missing.push("INSFORGE_API_KEY");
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
  const apiKey = env.apiKey?.trim();
  if (!url || !apiKey) return { result: "unavailable" };

  try {
    const response = await fetchImpl(url, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
      headers: {
        "x-api-key": apiKey,
        "Content-Type": "application/json",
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
