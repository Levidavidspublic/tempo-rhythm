import type { NextRequest } from "next/server";
import { readBodyLimited } from "@/lib/server/read-body";
import { reply } from "@/lib/server/ops/connect";
import { CRON_HEADER, cronAllowed } from "@/lib/surface";
import { runTick, tickClock } from "./run";

/** The one wake-up address. A scheduler calls it every minute with the TEMPO_CRON_SECRET header. */
export async function POST(request: NextRequest) {
  if (!cronAllowed(request.headers.get(CRON_HEADER))) return reply({ error: "forbidden" }, 403);
  const out = await runTick(tickClock((await readBodyLimited(request, 1024)) ?? ""));
  if (process.env.NEXT_PUBLIC_TEMPO_PART_MESSAGES === "1") {
    try { await (await import("@/lib/server/ops/parts/messages")).forward(); }
    catch { return reply({ ...out, ok: false }, 503); }
  }
  return reply(out, out.ok ? 200 : 503);
}
