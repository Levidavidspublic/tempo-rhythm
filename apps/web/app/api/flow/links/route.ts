import type { NextRequest } from "next/server";

export async function POST(request: NextRequest) {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_LINKS !== "1") return new Response(null, { status: 404 });
  const { flowRoute } = await import("@/lib/server/ops/flow/proposals");
  const { owner, rpc } = await import("@/lib/server/ops/connect");
  const { isAgent, readBetaIdentity } = await import("@/lib/access/session");
  const { links } = await import("@/lib/server/ops/parts/links");
  // A link belongs to a person. An agent reads only the name that stands in the text.
  return flowRoute(request, links, rpc, (req) =>
    owner(req, false, async () => {
      if (req.headers.has("authorization")) return null;
      const identity = await readBetaIdentity(req);
      return isAgent(identity) ? null : identity;
    }));
}
