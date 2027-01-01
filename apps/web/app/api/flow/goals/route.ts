import type { NextRequest } from "next/server";

export async function POST(request: NextRequest) {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_GOALBOARD !== "1") return new Response(null, { status: 404 });
  const { owner } = await import("@/lib/server/ops/connect");
  const { isAgent, readBetaIdentity } = await import("@/lib/access/session");
  const { goals } = await import("@/lib/server/ops/parts/goalboard");
  // Only a signed-in person. Never the agent account or a token.
  return goals(request, undefined, (req) =>
    owner(req, false, async (r) => {
      if (r.headers.has("authorization")) return null;
      const identity = await readBetaIdentity(r);
      return isAgent(identity) ? null : identity;
    })
  );
}
