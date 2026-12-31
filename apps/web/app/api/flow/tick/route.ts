import type { NextRequest } from "next/server";
import { readBodyLimited } from "@/lib/server/read-body";
import { budgetRpc } from "@/lib/ai/budget";
import { reply, rpc } from "@/lib/server/ops/connect";
import { CRON_HEADER, cronAllowed } from "@/lib/surface";
import { runTick, tickClock } from "./run";
import { noWords } from "@/lib/server/help-door";

// Leave time for the scheduler to receive a reply before its next minute.
// A timeout never retries a claim or exposes the provider's error.
async function bounded<T>(work: () => Promise<T>, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const deadline = new Promise<T>((resolve) => {
      timer = setTimeout(() => resolve(fallback), 45_000);
    });
    return await Promise.race([work(), deadline]);
  } catch {
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}

async function forwardMessages() {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_MESSAGES === "1")
    await (await import("@/lib/server/ops/parts/messages")).forward();
  return true;
}

/** The one wake-up address. A scheduler calls it every minute with the TEMPO_CRON_SECRET header. */
async function answer(request: NextRequest) {
  if (!cronAllowed(request.headers.get(CRON_HEADER))) return reply({ error: "forbidden" }, 403);
  const now = tickClock((await readBodyLimited(request, 1024)) ?? "");
  const tasks: Promise<boolean>[] = [];
  if (process.env.NEXT_PUBLIC_TEMPO_PART_MEDTIMES === "1") {
    tasks.push(bounded(async () => {
      const { medicineTick } = await import("@/lib/server/ops/parts/medtimes");
      return medicineTick(rpc);
    }, false));
  }
  if (process.env.NEXT_PUBLIC_TEMPO_PART_WAYS === "1") {
    tasks.push(bounded(async () => {
      await (await import("@/lib/server/ops/parts/ways")).tickWays(rpc);
      return true;
    }, false));
  }
  if (tasks.length) {
    const [out, , ...results] = await Promise.all([
      bounded(() => runTick(now), { ok: false, reach: "failed", jobs: "failed", updates: "failed" }),
      bounded(() => budgetRpc(rpc, "summary", {}), null),
      bounded(forwardMessages, false),
      ...tasks,
    ]);
    if (!out.ok || results.includes(false)) return reply({ ...out, ok: false }, 503);
    return reply(out);
  }

  // Let an idle period end and notify admins even when no new questions arrive.
  // The ledger uses its own clock. Notices cannot prevent reminders from running.
  const [out] = await Promise.all([runTick(now), budgetRpc(rpc, "summary", {}).catch(() => null)]);
  if (!(await forwardMessages().catch(() => false))) return reply({ ...out, ok: false }, 503);
  return reply(out, out.ok ? 200 : 503);
}
export const POST = noWords("The scheduler sends a time.", answer);
