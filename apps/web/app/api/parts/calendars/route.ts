import type { NextRequest } from "next/server";
async function serve(request: NextRequest) {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_CALENDARS !== "1") return new Response(null, { status: 404 });
  return (await import("@/lib/server/ops/parts/calendars")).calendars(request);
}
export { serve as GET, serve as POST };
