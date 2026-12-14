import { normalizeSignInEmail } from "../email-link-sign-in";
import { decideEntryRedirect } from "../rootEntry";

type ConvexEntryIdentity = Readonly<{
  _id: string;
  email?: string;
  emailVerified?: boolean;
  approvalStatus?: string;
  isActive?: boolean;
  deletedAt?: number;
}>;

type InsforgeEntryIdentity = Readonly<{
  user: { id: string; email: string; emailVerified: boolean };
  gate: Record<string, unknown> | null;
}>;

export const PAIRING_RECOVERY_QUERY = "pairingRejected";

export function decidePairedEntry(
  input: Parameters<typeof decideEntryRedirect>[0],
  hasInsforgeSession: boolean
) {
  const redirect = decideEntryRedirect(input);
  if (redirect && !input.isAuthenticated && hasInsforgeSession) {
    // A valid InsForge session still needs proof that both sessions match an approved account.
    return { redirect: `${redirect}&${PAIRING_RECOVERY_QUERY}=1`, denied: true };
  }
  return { redirect, denied: false };
}

export async function hasPairedEntryIdentity(
  readConvex: () => Promise<ConvexEntryIdentity | null>,
  readInsforge: () => Promise<InsforgeEntryIdentity | null>
): Promise<boolean> {
  try {
    const [convex, insforge] = await Promise.all([readConvex(), readInsforge()]);
    if (!convex || !insforge?.gate) return false;

    const { user, gate } = insforge;
    const email = normalizeSignInEmail(convex.email ?? "");
    return (
      email !== null &&
      convex.emailVerified === true &&
      convex.approvalStatus !== "revoked" &&
      convex.isActive !== false &&
      convex.deletedAt === undefined &&
      user.emailVerified === true &&
      typeof user.email === "string" &&
      normalizeSignInEmail(user.email) === email &&
      typeof gate.email === "string" &&
      normalizeSignInEmail(gate.email) === email &&
      gate.user_id === user.id &&
      gate.approval_status === "approved" &&
      (gate.is_active === true || gate.is_active === null) &&
      gate.deleted_at === null &&
      convex._id.trim().length > 0 &&
      gate.legacy_convex_id === convex._id
    );
  } catch {
    return false;
  }
}
