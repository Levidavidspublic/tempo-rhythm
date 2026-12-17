import type { NextRequest } from "next/server";
import { signOutInsforge } from "@/app/sign-in/insforge-actions";
import { requestSurface } from "@/lib/surface";

export async function POST(request: NextRequest) {
  if (requestSurface(request.headers, request.nextUrl.hostname) !== "invite-beta")
    return new Response(null, { status: 404 });
  if (request.headers.get("origin") !== request.nextUrl.origin ||
      request.headers.get("sec-fetch-site") === "cross-site" ||
      request.headers.has("next-action"))
    return new Response(null, { status: 403 });
  await signOutInsforge();
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}
