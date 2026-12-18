import { createAdminClient } from "@insforge/sdk";
import { normalizeSignInEmail } from "../email-link-sign-in";
import { betaAllowlist } from "../surface";

export type BetaIdentity = {
  user: { id: string; email: string; emailVerified: boolean };
  gate: Record<string, unknown> | null;
} | null;

export function invited(email: string, env: Record<string,string | undefined> = process.env) {
  const normalized = normalizeSignInEmail(email);
  return !!normalized && betaAllowlist(env).has(normalized);
}

export function inviteRequired(env: Record<string,string | undefined> = process.env) {
  return env.TEMPO_SURFACE?.trim() === "invite-beta" || env.BETA_ALLOWLIST_EMAILS !== undefined ||
    !!process.env.NEXT_PUBLIC_TEST_SITE;
}

export function betaAccess(identity: BetaIdentity, env: Record<string,string | undefined> = process.env) {
  if (!identity) return "signed-out";
  const { user, gate } = identity;
  if (
    user.emailVerified !== true ||
    typeof user.email !== "string" ||
    !normalizeSignInEmail(user.email) ||
    (inviteRequired(env) && !invited(user.email, env)) ||
    (process.env.NEXT_PUBLIC_TEST_SITE && (gate?.role !== "user" || gate.is_active !== true ||
      typeof gate.email !== "string" || normalizeSignInEmail(gate.email) !== normalizeSignInEmail(user.email))) ||
    !user.id.trim() ||
    !gate ||
    gate.user_id !== user.id ||
    (gate.is_active !== true && gate.is_active !== null) ||
    gate.deleted_at !== null
  )
    return "unavailable";
  const status = gate.approval_status;
  return status === "approved" || status === "pending" || status === "revoked"
    ? status
    : "unavailable";
}

/** Server only. Admission never supplies proof of access. The proxy reads the gate afresh. */
export async function approveBetaTester(
  identity: BetaIdentity,
  env: Record<string, string | undefined> = process.env,
  fetchUpstream = fetch
): Promise<void> {
  if (!identity || betaAccess(identity, env) !== "pending") return;
  const email = normalizeSignInEmail(identity.user.email);
  if (!email || !betaAllowlist(env).has(email)) return;
  const baseUrl = env.NEXT_PUBLIC_INSFORGE_URL?.trim();
  const apiKey = env.INSFORGE_API_KEY?.trim();
  if (!baseUrl || !apiKey) return;

  try {
    if (new URL(baseUrl).protocol !== "https:") return;
    const admin = createAdminClient({
      baseUrl,
      apiKey,
      retryCount: 0,
      timeout: 8000,
      fetch: Object.assign(
        (input: Parameters<typeof fetch>[0], init?: RequestInit) =>
          fetchUpstream(input, { ...init, redirect: "error", cache: "no-store" }),
        { preconnect: fetchUpstream.preconnect }
      ),
    });
    // A revocation, deactivation or deletion between verification and this PATCH must win.
    await admin.database
      .from("account_gate")
      .update({
        approval_status: "approved",
        approval_updated_by: "beta-allowlist",
        approval_updated_at: Date.now(),
      })
      .eq("user_id", identity.user.id)
      .eq("approval_status", "pending")
      .is("deleted_at", null)
      .or("is_active.is.true,is_active.is.null");
  } catch {
    // Keep the verified session pending. Never forward provider errors or account details.
  }
}
