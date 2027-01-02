import { createAdminClient } from "@insforge/sdk";
import { accessRpc, serverWork } from "../access/db";
import { normalizeSignInEmail } from "../email-link-sign-in";
import type { Rpc } from "../server/ops/connect";
import { betaAllowlist } from "../surface";

export type BetaIdentity = {
  user: { id: string; email: string; emailVerified: boolean };
  gate: Record<string, unknown> | null;
} | null;

export function betaAccess(identity: BetaIdentity) {
  if (!identity) return "signed-out";
  const { user, gate } = identity;
  if (
    user.emailVerified !== true ||
    typeof user.email !== "string" ||
    !normalizeSignInEmail(user.email) ||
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
  if (!identity || betaAccess(identity) !== "pending") return;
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

/**
 * Server only, after a verified code. Lets a waiting account in when an admin pre-approved its email on the Approvals
 * screen. SQL reads the verified email itself and never opens a declined account. A failure leaves the person waiting.
 */
export async function admitPreapproved(identity: BetaIdentity, db: Rpc = accessRpc): Promise<void> {
  if (!identity || betaAccess(identity) !== "pending") return;
  try {
    await serverWork(db, "admit", { id: identity.user.id });
  } catch {
    console.warn("Pre-approval check failed");
    // Still waiting. The next sign-in tries again, and an admin can approve by hand.
  }
}
