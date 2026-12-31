import { z } from "zod";
import { createHash, randomBytes } from "node:crypto";
import type { NextRequest } from "next/server";
import { flowRoute, flowSql, type AreaHandler } from "../flow/proposals";
import { rpc, reply } from "../connect";
import { fail } from "../../../insforge/flow/contract";
import { sheetSchema, previewSchema } from "../../../parts/workshop/model";
import { concern } from "../../../ai/crisis";

const id = z.uuid();
const commands = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("list") }),
  z.strictObject({ op: z.enum(["open", "stop"]), id }),
  z.strictObject({
    op: z.literal("save"),
    id: id.optional(),
    version: z.int().nonnegative(),
    sheet: sheetSchema,
  }),
  z.strictObject({ op: z.literal("share"), id, expires: z.iso.date(), snapshot: previewSchema }),
]);
const digest = (token: string) => createHash("sha256").update(token).digest("hex");
export const workshop: AreaHandler = async ({ u, op, input, db }) => {
  const cmd = commands.safeParse({ ...input, op }).data;
  if (!cmd) return fail("validation");
  if (cmd.op === "save") {
    const { title, rows, board } = cmd.sheet;
    if (
      [title, ...rows.map((r) => r.text), board?.purpose ?? ""].some((s) => concern(s) === "clear")
    )
      return fail("validation");
  }
  if (cmd.op === "share") {
    if ([cmd.snapshot.title, ...cmd.snapshot.lines].some((s) => concern(s) === "clear"))
      return fail("validation");
    const token = randomBytes(32).toString("hex");
    const result = await flowSql(db, "flow_workshop", u, op, { ...cmd, digest: digest(token) });
    return { ...result, token };
  }
  return flowSql(db, "flow_workshop", u, op, cmd);
};
export async function post(request: NextRequest) {
  const token = request.headers.get("x-workshop-view");
  if (token === null) return flowRoute(request, workshop);
  if (/^[a-f0-9]{64}$/.test(token)) {
    try {
      const result = await rpc("workshop_read", { d: digest(token) });
      const snapshot = previewSchema.safeParse(result.snapshot);
      if (snapshot.success)
        return reply(snapshot.data, 200, { "Cache-Control": "private, no-store" });
    } catch {
      /* Same reply for every unavailable link. */
    }
  }
  return reply({}, 404);
}
