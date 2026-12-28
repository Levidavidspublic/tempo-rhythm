import { getAccessTokenCookieName, createServerClient } from "@insforge/sdk/ssr";
import type { NextRequest } from "next/server";
import { betaAccess } from "@/lib/insforge/beta-admission";
import { readInsforgeEntryIdentity } from "@/lib/insforge/server-session";
import { noRedirect, testLock, unavailable } from "@/lib/test-site";

const resources = new Set([
  "profiles",
  "account_gate",
  "tasks",
  "notes",
  "templates",
  "habits",
  "habit_check_ins",
  "goals",
  "calendar_events",
  "day_plans",
  "focus_blocks",
  "user_preferences",
  "coach_settings",
  "conversations",
  "messages",
  "notifications",
  "memories",
  "nags",
  "flow_items",
]);
const operations = new Set([
  "flow_add_plan",
  "flow_archive",
  "flow_connection_status",
  "flow_ensure_profile",
  "flow_save_linked",
  "flow_write_time_block",
  "has_complimentary_premium",
]);

export async function POST(request: NextRequest) {
  const locked = await testLock(request);
  if (locked) return locked;
  const identity = await readInsforgeEntryIdentity(request);
  const accessToken = request.cookies.get(getAccessTokenCookieName())?.value;
  if (!identity || !accessToken || betaAccess(identity) !== "approved")
    return new Response(null, { status: 403 });
  try {
    const { path, method, body, prefer, accept } = await request.json();
    if (path === "/api/auth/sessions/current" && method === "GET") {
      const { id, email, emailVerified } = identity.user;
      return Response.json(
        { user: { id, email, emailVerified } },
        { headers: { "cache-control": "no-store" } }
      );
    }
    const match =
      typeof path === "string" &&
      /^\/api\/database\/(records|rpc)\/([a-z_]+)(?:\?[^#\s]*)?$/.exec(path);
    if (
      !match ||
      (match[1] === "rpc"
        ? !operations.has(match[2]) || method !== "POST"
        : !resources.has(match[2]) ||
          !["GET", "POST", "PATCH"].includes(method) ||
          (match[2] === "account_gate" && method !== "GET")) ||
      (body != null && typeof body !== "string")
    )
      return new Response(null, { status: 400 });

    // Only the verified user's SDK headers go upstream. Never copy caller authorization.
    const client = createServerClient({
      accessToken,
      retryCount: 0,
      fetch: noRedirect,
      baseUrl: process.env.NEXT_PUBLIC_INSFORGE_URL,
      anonKey: process.env.NEXT_PUBLIC_INSFORGE_ANON_KEY,
    });
    const http = client.getHttpClient();
    const headers = new Headers(http.getHeaders());
    headers.set("content-type", "application/json");
    if (typeof prefer === "string") headers.set("prefer", prefer);
    if (typeof accept === "string") headers.set("accept", accept);
    const response = await http.rawFetch(http.baseUrl + path, {
      method,
      headers,
      body,
      signal: request.signal,
    });
    const out = new Headers({ "cache-control": "no-store" });
    for (const key of ["content-type", "content-range"]) {
      const value = response.headers.get(key);
      if (value) out.set(key, value);
    }
    return new Response(response.body, { status: response.status, headers: out });
  } catch {
    return unavailable();
  }
}
