import type { NextRequest } from "next/server";
import { owner, rpc } from "@/lib/server/ops/connect";
import { executor } from "@/lib/server/ops/executor";

export async function GET(request: NextRequest) {
  let result = "failed";
  try {
    const id = await owner(request);
    if (id) {
      const accounts = request.nextUrl.searchParams.get("state")?.startsWith("accounts.");
      await executor(id, rpc, undefined, accounts).callback(request.nextUrl.searchParams);
      result = "connected";
    }
  } catch {
    /* Never include codes, state or upstream errors in redirects. */
  }
  return new Response(null, {
    status: 303,
    headers: {
      location: "/settings/integrations?executor=" + result,
      "cache-control": "private, no-store",
      "referrer-policy": "no-referrer",
    },
  });
}
