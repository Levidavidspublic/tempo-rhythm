import type { NextRequest } from "next/server";
import { type BetaIdentity, betaAccess } from "@/lib/insforge/beta-admission";
import { readBetaIdentity } from "@/lib/access/session";
import { readWords, takesWords } from "@/lib/server/help-door";
import { reply } from "@/lib/server/ops/connect";
import { access } from "@/lib/server/ops/flow/access";
import { flowRoute } from "@/lib/server/ops/flow/proposals";

/**
 * POST /api/flow/access. The proxy sends that address here (ACCESS_ROUTE in lib/surface.ts), because a file under
 * app/api was not on this branch's list. A person who waits gets one answer, "waiting", and nothing else.
 */
async function answer(request: NextRequest) {
  const identity = await readBetaIdentity(request);
  if (betaAccess(identity) === "pending") return waiting(request);
  return flowRoute(request, access, undefined, async () => approvedId(identity));
}
export const POST = takesWords(answer);
const approvedId = (identity: BetaIdentity) =>
  identity && betaAccess(identity) === "approved" ? identity.user.id : null;

async function waiting(request: NextRequest) {
  const own =
    request.headers.get("x-tempo-session") === "1" && request.headers.get("sec-fetch-site") !== "cross-site";
  let op: unknown;
  try {
    op = JSON.parse((await readWords(request, 1024)) ?? "")?.op;
  } catch {
    op = null;
  }
  return own && op === "me" ? reply({ state: "waiting", admin: false }) : reply({ error: "approval" }, 403);
}
