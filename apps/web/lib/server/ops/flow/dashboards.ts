import { issueDashboardToken } from "../dashboard-a2a";
import { z } from "zod";
import { checked } from "../../../dashboards/definition";
import { templates } from "../../../dashboards/words";
import { fail } from "../../../insforge/flow/contract";
import { type AreaHandler, flowSql } from "./proposals";

const key = { id: z.uuid(), version: z.number().int().positive() };
const commands = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("list") }),
  z.strictObject({ op: z.literal("pending") }),
  z.strictObject({ op: z.literal("access") }),
  z.strictObject({ op: z.literal("issue"), agent: z.uuid(), board: z.uuid() }),
  z.strictObject({ op: z.literal("revoke"), id: z.uuid() }),
  z.strictObject({
    op: z.literal("coach"),
    template: z
      .number()
      .int()
      .min(0)
      .max(templates.length - 1),
  }),
  z.strictObject({
    op: z.literal("save"),
    requestId: z.uuid().optional(),
    id: key.id.optional(),
    version: key.version.optional(),
    definition: z.unknown(),
  }),
  z.strictObject({ op: z.literal("accept"), proposal: z.uuid(), definition: z.unknown() }),
  z.strictObject({ op: z.literal("reject"), proposal: z.uuid() }),
  z.strictObject({ op: z.enum(["undo", "delete", "restore"]), ...key }),
]);

export const dashboards: AreaHandler = async ({ u, op, input, db }) => {
  const cmd = commands.safeParse({ ...input, op }).data;
  if (!cmd) return fail("validation");
  const sql = (action: string, args: Record<string, unknown>) =>
    flowSql(db, "flow_dashboards", u, action, args);
  if (cmd.op === "access" || cmd.op === "revoke")
    return flowSql(db, "dashboard_access", u, cmd.op, cmd);
  if (cmd.op === "issue") {
    const { token, hash, prefix } = await issueDashboardToken();
    const result = await flowSql(db, "dashboard_access", u, "issue", { ...cmd, hash, prefix });
    return { ...result, token };
  }
  if (cmd.op === "coach") {
    // The local coach puts decisions first and keeps the initial view short.
    const base = templates[cmd.template];
    const definition = checked({
      ...base,
      layout: "stack",
      blocks: [
        { kind: "needs", source: "approvals", settings: { limit: 3 } },
        ...base.blocks
          .filter((b) => b.kind !== "needs")
          .map((b) => ({ ...b, settings: { limit: Math.min(3, b.settings.limit) } })),
      ],
    });
    if (!definition) return fail("validation");
    return sql("suggest", { definition, origin: "coach" });
  }
  if (cmd.op === "save" || cmd.op === "accept") {
    if (cmd.op === "save" && !!cmd.id !== !!cmd.version) return fail("validation");
    const definition = checked(cmd.definition);
    if (!definition) return fail("validation");
    return sql(cmd.op, { ...cmd, definition });
  }
  return sql(cmd.op, cmd);
};
