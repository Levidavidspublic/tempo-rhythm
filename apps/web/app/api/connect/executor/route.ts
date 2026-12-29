import type { NextRequest } from "next/server";
import { connect, owner, reply, rpc } from "@/lib/server/ops/connect";
import { accounts } from "@/lib/server/ops/accounts";
import { readBodyLimited } from "@/lib/server/read-body";

export async function POST(request: NextRequest) {
  const h = request.headers;
  if (h.get("x-tempo-accounts") !== "1") return connect(request, "executor");
  if (
    h.get("x-tempo-session") !== "1" ||
    !h.get("content-type")?.startsWith("application/json") ||
    (h.has("sec-fetch-site") && h.get("sec-fetch-site") !== "same-origin")
  )
    return reply({}, 403);
  try {
    const raw = await readBodyLimited(request, 16384);
    if (!raw) return reply({}, 413);
    const input = JSON.parse(raw);
    const user = await owner(request, input.op === "signOut");
    if (!user) return reply({}, 403);
    return reply(await accounts(user, input, rpc));
  } catch {
    return reply({}, 503);
  }
}
