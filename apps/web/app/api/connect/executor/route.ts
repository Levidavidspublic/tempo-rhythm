import { z } from "zod";
import { services } from "@/lib/connected-services";
import type { NextRequest } from "next/server";
import { connect, owner, reply, rpc } from "@/lib/server/ops/connect";
import { accounts } from "@/lib/server/ops/accounts";
import { readWords, takesWords } from "@/lib/server/help-door";

const server = z.url({ protocol: /^https$/ });
const builtIn = z.enum(Object.keys(services));
const service = z.union([builtIn, server]);
const account = z.string().regex(/^(acc|app)_[\w-]+$/);
const challenge = z.uuid().optional();
const command = z.union([
  z.strictObject({ op: z.enum(["start", "list"]) }),
  z.strictObject({ op: z.literal("signOut"), challenge }),
  z.strictObject({ op: z.literal("connect"), service }),
  z.strictObject({ op: z.enum(["import", "removeServer"]), service: server, challenge }),
  z.strictObject({ op: z.literal("disconnect"), service, account, challenge }),
  z.strictObject({ op: z.literal("call"), service: builtIn, account, tool: z.literal("read") }),
  z.strictObject({
    op: z.literal("call"), service: z.literal("todoist"), account,
    tool: z.literal("addTask"), text: z.string().max(500).refine(value => !!value.trim()), challenge,
  }),
  z.strictObject({
    op: z.literal("call"), service: server, account, tool: z.string().regex(/^[\w.-]{1,128}$/),
    input: z.record(z.string(), z.unknown()), challenge,
  }),
]);

async function answer(request: NextRequest) {
  const h = request.headers;
  if (h.get("x-tempo-accounts") !== "1") return connect(request, "executor");
  if (
    h.get("x-tempo-session") !== "1" ||
    !h.get("content-type")?.startsWith("application/json") ||
    (h.has("sec-fetch-site") && h.get("sec-fetch-site") !== "same-origin")
  )
    return reply({}, 403);
  const raw = await readWords(request, 16384);
  if (raw === null) return reply({}, 413);
  let input: z.infer<typeof command>;
  try {
    input = command.parse(JSON.parse(raw));
  } catch {
    return reply({}, 400);
  }
  try {
    const user = await owner(request, input.op === "signOut");
    if (!user) return reply({}, 403);
    return reply(await accounts(user, input, rpc));
  } catch {
    return reply({}, 503);
  }
}
export const POST = takesWords(answer);
