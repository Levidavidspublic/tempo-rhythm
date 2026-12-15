import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { parseWaitlistBody } from "../waitlist";

export type WaitlistEnv = { url?: string };

export type WaitlistSaveResult =
  | { result: "saved" }
  | { result: "limited" }
  | { result: "invalid" }
  | { result: "not_configured" }
  | { result: "unavailable"; upstream?: number };

type CookieStore = Pick<Awaited<ReturnType<typeof cookies>>, "get" | "set">;
type WaitlistServer = {
  readKey: () => string | undefined;
  cookies: () => Promise<CookieStore>;
  fetch: (url: string, init: RequestInit) => Promise<Response>;
};

const server: WaitlistServer = {
  readKey: () => process.env.INSFORGE_WAITLIST_ADMISSION_KEY,
  cookies,
  fetch: (url, init) => fetch(url, init),
};

const BROWSER_COOKIE = "tempo_waitlist_admission";
const COOKIE_SECONDS = 24 * 60 * 60;
const SIGNED_BROWSER =
  /^([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\.(\d{10})\.([0-9a-f]{64})$/;
const ADMISSION_QUERY = "SELECT tempo_waitlist_private.admit($1::text, $2::uuid) AS admission";

/** Only setting names may reach the route's configuration log. */
export function missingWaitlistEnv(
  env: WaitlistEnv,
  { readKey }: Pick<WaitlistServer, "readKey"> = server
): string[] {
  const missing: string[] = [];
  if (!env.url?.trim()) missing.push("NEXT_PUBLIC_INSFORGE_URL");
  if (!readKey()?.trim()) missing.push("INSFORGE_WAITLIST_ADMISSION_KEY");
  return missing;
}

// The route passes no browser ID. Keep a separate, host-only cookie for durable
// admission and never trust a UUID or signature from the route's own limiter.
function browserId(store: CookieStore, key: string): string {
  const now = Math.floor(Date.now() / 1000);
  const sign = (claims: string) =>
    createHmac("sha256", key).update(`tempo-waitlist-browser-v1:${claims}`).digest();
  const match = SIGNED_BROWSER.exec(store.get(BROWSER_COOKIE)?.value ?? "");
  if (match && Number(match[2]) > now) {
    const expected = sign(`${match[1]}.${match[2]}`);
    if (timingSafeEqual(expected, Buffer.from(match[3], "hex"))) return match[1];
  }

  // Only a server-issued ID is ever sent to SQL, including on the first join.
  const id = randomUUID();
  const claims = `${id}.${now + COOKIE_SECONDS}`;
  store.set(BROWSER_COOKIE, `${claims}.${sign(claims).toString("hex")}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/api/waitlist",
    maxAge: COOKIE_SECONDS,
  });
  return id;
}

/** Use InsForge's strict SQL transport. Only the routine can acknowledge a join. */
export async function saveWaitlistSignup(
  email: string,
  env: WaitlistEnv,
  runtime: WaitlistServer = server
): Promise<WaitlistSaveResult> {
  const key = runtime.readKey()?.trim();
  const origin = env.url?.trim();
  if (!key || !origin) return { result: "not_configured" };

  const input = parseWaitlistBody({ email });
  if (input.kind !== "join") return { result: "invalid" };

  try {
    const url = new URL(origin);
    if (
      url.protocol !== "https:" ||
      !url.hostname.endsWith(".insforge.app") ||
      url.port ||
      url.href !== `${url.origin}/`
    ) {
      return { result: "unavailable" };
    }
    const id = browserId(await runtime.cookies(), key);
    const response = await runtime.fetch(`${url.origin}/api/database/advance/rawsql`, {
      method: "POST",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ query: ADMISSION_QUERY, params: [input.email, id] }),
    });
    if (!response.ok) return { result: "unavailable", upstream: response.status };

    const { rows, rowCount } = await response.json();
    if (rowCount !== 1 || !Array.isArray(rows) || rows.length !== 1) {
      return { result: "unavailable" };
    }
    switch (rows[0]?.admission) {
      case "accepted":
        return { result: "saved" };
      case "limited":
        return { result: "limited" };
      case "invalid":
        return { result: "invalid" };
      default:
        return { result: "unavailable" };
    }
  } catch {
    return { result: "unavailable" };
  }
}
