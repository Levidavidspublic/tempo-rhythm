import type { NextRequest } from "next/server";
import { page } from "../../../../components/parts/switchboard/page";
import { isAccessAdmin, isAgent, readBetaIdentity } from "../../../access/session";
import { betaAccess, type BetaIdentity } from "../../../insforge/beta-admission";
import { names, parts, report, type Environment } from "../../../parts/switchboard/catalog";
import { proofs } from "../../../parts/switchboard/proofs";
import { requestSurface } from "../../../surface";

type Access = {
  identity(request: NextRequest): Promise<BetaIdentity>;
  admin(identity: BetaIdentity): Promise<boolean>;
};

const headers = {
  "Cache-Control": "private, no-store",
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

export async function ownerPage(request: NextRequest, enabled: string[], env: Environment,
  access: Access = { identity: readBetaIdentity, admin: isAccessAdmin }) {
  const closed = () => new Response(null, { status: 404, headers });
  const owner = env.TEMPO_SWITCHBOARD_OWNER_ID?.trim();
  if (!owner || !enabled.includes("NEXT_PUBLIC_TEMPO_PART_SWITCHBOARD")) return closed();
  try {
    const identity = await access.identity(request);
    if (!identity || identity.user.id !== owner || betaAccess(identity) !== "approved" ||
      isAgent(identity) || !(await access.admin(identity))) return closed();
    if (request.nextUrl.searchParams.has("names")) {
      return new Response(names(parts), { headers: { ...headers, "Content-Type": "text/plain; charset=utf-8",
        "Content-Disposition": 'attachment; filename="tempo-settings.txt"' } });
    }
    const settings = Object.create(env);
    for (const part of parts) settings[part.flag] = enabled.includes(part.flag) ? "1" : "0";
    const rows = report(settings, await proofs(env.TEMPO_SWITCHBOARD_PROOFS));
    return new Response(page(rows, /^he\b/i.test(request.headers.get("accept-language") ?? "")),
      { headers: { ...headers, "Content-Type": "text/html; charset=utf-8" } });
  } catch {
    return new Response("This page is unavailable. Try again later.", { status: 503, headers });
  }
}

export function serve(request: NextRequest, enabled: string[]) {
  if (requestSurface(request.headers, request.nextUrl.hostname) !== "invite-beta") {
    return new Response(null, { status: 404, headers });
  }
  return ownerPage(request, enabled, process.env);
}
