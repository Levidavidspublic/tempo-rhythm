import type { NextRequest } from "next/server";

export async function POST(request: NextRequest) {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_ROADMAP !== "1")
    return new Response(null, { status: 404 });

  const { roadmap } = await import("../../../lib/server/ops/parts/roadmap");
  const { owner, reply } = await import("../../../lib/server/ops/connect");
  const { isAgent, readBetaIdentity } = await import("../../../lib/access/session");
  if (request.headers.has("authorization")) return reply({}, 403);
  return roadmap(request, (req) =>
    owner(req, false, async (input) => {
      const identity = await readBetaIdentity(input);
      return isAgent(identity) ? null : identity;
    })
  );
}
