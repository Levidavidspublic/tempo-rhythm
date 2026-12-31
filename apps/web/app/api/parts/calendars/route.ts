import type { NextRequest } from "next/server";
import { takesWords } from "@/lib/server/help-door";

const closed = () => new Response(null, { status: 404 });
const denied = () =>
  Response.json({}, { status: 403, headers: { "cache-control": "private, no-store" } });

function ownOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host") ?? new URL(request.url).host;
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

async function calendarsOn() {
  return process.env.NEXT_PUBLIC_TEMPO_PART_CALENDARS === "1";
}

export async function GET(request: NextRequest) {
  if (!(await calendarsOn())) return closed();
  return (await import("@/lib/server/ops/parts/calendars")).calendars(request);
}

async function answer(request: NextRequest) {
  if (!(await calendarsOn())) return closed();
  if (!ownOrigin(request) || request.headers.has("authorization")) return denied();
  const { isAgent, readBetaIdentity } = await import("@/lib/access/session");
  const identity = await readBetaIdentity(request);
  if (!identity || isAgent(identity)) return denied();
  return (await import("@/lib/server/ops/parts/calendars")).calendars(request);
}
export const POST = takesWords(answer);

export async function PUT() {
  return closed();
}
export async function PATCH() {
  return closed();
}
export async function DELETE() {
  return closed();
}
export async function HEAD() {
  return closed();
}
export async function OPTIONS() {
  return closed();
}
