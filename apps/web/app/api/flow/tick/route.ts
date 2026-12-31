import type { NextRequest } from "next/server";
import { readBodyLimited } from "@/lib/server/read-body";
import { budgetRpc } from "@/lib/ai/budget";
import { reply, rpc } from "@/lib/server/ops/connect";
import { CRON_HEADER, cronAllowed } from "@/lib/surface";
import { runTick, tickClock } from "./run";

/** The one wake-up address. A scheduler calls it every minute with the TEMPO_CRON_SECRET header. */
export async function POST(request: NextRequest) {
  if (!cronAllowed(request.headers.get(CRON_HEADER))) return reply({ error: "forbidden" }, 403);
  const now = tickClock((await readBodyLimited(request, 1024)) ?? "");
  // Let an idle period end and notify admins even when no new questions arrive.
  // The ledger uses its own clock. Notices cannot prevent reminders from running.
  const [out] = await Promise.all([runTick(now), budgetRpc(rpc, "summary", {}).catch(() => null)]);
  if (process.env.NEXT_PUBLIC_TEMPO_PART_MESSAGES === "1") {
    try { await (await import("@/lib/server/ops/parts/messages")).forward(); }
    catch { return reply({ ...out, ok: false }, 503); }
  }
  try {
    if (process.env.NEXT_PUBLIC_TEMPO_PART_MEDTIMES === "1" &&
        !(await (await import("@/lib/server/ops/parts/medtimes")).medicineTick(rpc)))
      return reply({ ...out, ok: false }, 503);
    if (process.env.NEXT_PUBLIC_TEMPO_PART_WAYS === "1")
      await (await import("@/lib/server/ops/parts/ways")).tickWays(rpc);
  } catch {
    return reply({ ...out, ok: false }, 503);
  }
  return reply(out, out.ok ? 200 : 503);
}
