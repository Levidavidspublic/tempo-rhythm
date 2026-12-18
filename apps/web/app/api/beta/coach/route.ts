import type { NextRequest } from "next/server";
import { coachReply } from "../../../../../../packages/ai/src/router";
import { betaAccess } from "@/lib/insforge/beta-admission";
import { readInsforgeEntryIdentity } from "@/lib/insforge/server-session";
import { cappedFetch } from "@/lib/test-budget";
import { testLock, unavailable } from "@/lib/test-site";

export async function POST(request: NextRequest) {
  const locked = await testLock(request);
  if (locked) return locked;
  if (betaAccess(await readInsforgeEntryIdentity(request)) !== "approved")
    return new Response(null, { status: 403 });
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json")
    return new Response(null, { status: 415 });
  const input = await request.json().catch(() => null);
  const dial = input?.dial ?? 5;
  if (
    typeof input?.message !== "string" ||
    !input.message.trim() ||
    input.message.length > 3000 ||
    !Number.isInteger(dial) ||
    dial < 0 ||
    dial > 10
  )
    return new Response(null, { status: 400 });
  try {
    const text = await coachReply(input.message, dial, cappedFetch);
    return Response.json({ text }, { headers: { "cache-control": "no-store" } });
  } catch {
    return unavailable();
  }
}
