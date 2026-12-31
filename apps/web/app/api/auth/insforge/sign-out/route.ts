import type { NextRequest } from "next/server";
import { signOutInsforge } from "@/app/sign-in/insforge-actions";
import { requestSurface, sameOriginSignOut } from "@/lib/surface";
import { noWords } from "@/lib/server/help-door";

async function answer(request: NextRequest) {
  if (requestSurface(request.headers, request.nextUrl.hostname) !== "invite-beta")
    return new Response(null, { status: 404 });
  if (!sameOriginSignOut(request)) return new Response(null, { status: 403 });
  await signOutInsforge();
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}
export const POST = noWords("No body is read.", answer);
