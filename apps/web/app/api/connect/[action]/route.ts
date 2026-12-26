import type { NextRequest } from "next/server";
import { GONE_HEADER } from "@/lib/access/client";
import { goneRoute } from "@/lib/access/delete";
import { connect } from "@/lib/server/ops/connect";

export async function POST(request: NextRequest, context: { params: Promise<{ action: string }> }) {
  const { action } = await context.params;
  // Was this account deleted? Whoever asks has no session any more, and this is an address the proxy opens without one.
  if (action === "tokens" && request.headers.has(GONE_HEADER)) return goneRoute(request);
  return connect(request, action);
}
