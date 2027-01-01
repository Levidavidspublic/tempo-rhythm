import { z } from "zod";
import type { NextRequest } from "next/server";
import { accessRpc } from "../../../access/db";
import { isAgent, readBetaIdentity } from "../../../access/session";
import { betaAccess } from "../../../insforge/beta-admission";
import { normalizeSignInEmail } from "../../../email-link-sign-in";
import { dailyCapUsd, rpcLedger } from "../../../ai/budget";
import { readBodyLimited } from "../../read-body";
import type { Rpc } from "../connect";
import type { Budget } from "../../../parts/owner/data";

// Strip extra fields even if a future RPC grows a new column.
const count = z.number().int().nonnegative();
const time = count.max(8640000000000000);
const summary = z.object({
  at: time,
  stamp: time.nullable(),
  today: count,
  week: count,
  linkFailures: count,
  ai: time.nullable(),
  timer: time.nullable(),
  reminders: time.nullable(),
  mail: time.nullable(),
  people: z.array(z.object({ email: z.string(), at: time })),
  feedback: z.array(z.object({
    page: z.enum(["today","plan","tasks","chat","coach","settings","study","jobs","calendar","tracking","guide","Other"]),
    kind: z.enum(["Problem","Praise"]),
    state: z.enum(["new","looking","repaired"]),
    total: count,
  })).nullable(),
});

const reply = (status: number, data: unknown = {}) =>
  Response.json(data, { status, headers: { "cache-control": "private, no-store" } });
const revision = (s?: string) => (s && /^[a-f0-9]{7,40}$/i.test(s) ? s : null);

export async function ownerRoom(
  request: NextRequest,
  db: Rpc = accessRpc,
  read = readBetaIdentity,
  env: NodeJS.ProcessEnv = process.env
) {
  if (env.NEXT_PUBLIC_TEMPO_PART_OWNER !== "1") return reply(404);
  if (
    request.headers.get("x-tempo-session") !== "1" ||
    request.headers.get("content-type")?.split(";")[0] !== "application/json" ||
    ["same-site", "cross-site"].includes(request.headers.get("sec-fetch-site") ?? "")
  )
    return reply(403);
  try {
    const identity = await read(request);
    if (
      !identity ||
      identity.user.id !== env.TEMPO_OWNER_ID ||
      isAgent(identity) ||
      betaAccess(identity) !== "approved"
    )
      return reply(403);
    const raw = await readBodyLimited(request, 2048);
    if (!raw) return reply(400);
    let input: Record<string, unknown>;
    try {
      input = JSON.parse(raw);
    } catch {
      return reply(400);
    }
    const op = input?.op;
    const email = typeof input?.email === "string" ? normalizeSignInEmail(input.email) : null;
    if (
      op !== "read" &&
      !(email && (op === "approve" || (op === "undo" && Number.isSafeInteger(input.stamp))))
    )
      return reply(400);
    const out = await db("part_owner", {
      u: identity.user.id,
      op,
      a: { email, stamp: input.stamp, feedback: env.NEXT_PUBLIC_TEMPO_PART_FEEDBACK === "1" },
    });
    if (out.error) return reply(out.error === "conflict" ? 409 : 403);
    let budget: Budget | null = null;
    try {
      budget = { spent: await rpcLedger(db).spentToday("tempo"), cap: dailyCapUsd(env) };
    } catch {
      /* Keep the queue available when the ledger is offline. */
    }
    return reply(200, {
      ...summary.parse(out),
      budget,
      versions: {
        // Next embeds this literal reference when building the standalone server.
        Here: revision(process.env.TEMPO_BUILD_REVISION ?? env.TEMPO_BUILD_REVISION),
        Test: revision(env.TEMPO_TEST_REVISION),
        Live: revision(env.TEMPO_LIVE_REVISION),
      },
    });
  } catch {
    return reply(503);
  }
}
