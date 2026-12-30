import type { NextRequest } from "next/server";
import { readBetaIdentity } from "@/lib/access/session";
import { betaAccess } from "@/lib/insforge/beta-admission";
import { agentLink } from "@/lib/server/ops/agent-link";
import { rpc } from "@/lib/server/ops/connect";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ protocol: string }> }
) {
  return agentLink(request, (await context.params).protocol, rpc, async () => {
    const identity = await readBetaIdentity(request);
    if (
      !identity ||
      betaAccess(identity) !== "approved" ||
      String(identity.gate?.legacy_convex_id).startsWith("agent:")
    )
      return null;
    return identity.user.id;
  });
}
