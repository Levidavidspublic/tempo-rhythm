import { z } from "zod";
import { generateToken, hashToken, isTokenShaped, parseBearer } from "@/convex/lib/mcp/token";
import { findDanger } from "../../ai/help-scan";
import { readWords, takesWords } from "../help-door";
import type { Input, Rpc } from "./connect";

const id = z.uuid();
const words = z
  .string()
  .max(4000)
  .refine((s) => !!s.trim());
const acknowledged = z.literal(true).optional();
const ownerCommand = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("list"), after: id.optional(), link: id.optional(), before: id.optional() }),
  z.strictObject({
    op: z.literal("register"),
    program: z.enum(["Cloudroom", "Claude", "Codex", "OpenMausBot", "Another one"]),
    expires: z.iso.datetime(),
    rights: z.array(z.enum(["read", "propose", "change"])).max(3),
  }),
  z.strictObject({ op: z.literal(["test", "stop"]), id }),
  z.strictObject({ op: z.literal("send"), id, words, acknowledged }),
  z.strictObject({ op: z.literal("reply"), id, words, job: id, question: id, acknowledged }),
]);
const tools = {
  inbox: ["Check assigned work and replies", z.strictObject({})],
  taken: ["Accept an assignment", z.strictObject({ job: id })],
  working: ["Report progress", z.strictObject({ job: id, words })],
  asks: ["Ask the owner a question", z.strictObject({ job: id, words })],
  done: ["Return the result", z.strictObject({ job: id, words })],
  read: ["Read Tempo tasks", z.strictObject({})],
  propose: ["Suggest a task for review", z.strictObject({ words })],
  change: ["Add a task to Tempo", z.strictObject({ words: words.max(280) })],
} as const;
const message = z.strictObject({
  message: z.strictObject({
    messageId: z.string().min(1),
    role: z.literal("ROLE_USER"),
    parts: z.tuple([z.strictObject({ data: z.record(z.string(), z.unknown()) })]),
  }),
});
const envelope = z.object({
  jsonrpc: z.literal("2.0"),
  id: z.union([z.number(), z.string()]).optional(),
  method: z.string(),
  params: z
    .object({
      name: z.string().optional(),
      arguments: z.unknown().optional(),
      protocolVersion: z.string().optional(),
    })
    .optional(),
});
const digest = (token: string) => hashToken("Tempo link:" + token);
const response = (body: unknown, status: number, media: string) =>
  Response.json(body, {
    status,
    headers: {
      "content-type": media,
      "cache-control": "private, no-store",
      ...(status === 401 ? { "WWW-Authenticate": 'Bearer realm="tempo-link"' } : {}),
    },
  });

async function answerLink(
  req: Request,
  protocol: string,
  db: Rpc,
  identify: () => Promise<string | null>
) {
  const knows = process.env.NEXT_PUBLIC_TEMPO_PART_AGENT_KNOWS === "1"
    ? await import("./agent-knows") : null;
  if (protocol === "knows" && !knows) return new Response(null, { status: 404 });
  const a2a = protocol === "message:send";
  const media = a2a ? "application/a2a+json" : "application/json";
  const json = (body: unknown, status = 200) =>
    response(body, status, a2a && status >= 400 ? "application/problem+json" : media);
  try {
    if (req.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== media)
      return json({}, 415);
    if (req.headers.has("x-tempo-keys") || /^Bearer ak_/i.test(req.headers.get("authorization") ?? "")) {
      if (process.env.NEXT_PUBLIC_TEMPO_PART_AGENT_CONNECT !== "1") return new Response(null, { status: 404 });
      const { connectKey } = await import("../../parts/agent-connect/server");
      return await connectKey(req, protocol, db, identify, answerLink);
    }
    const raw = await readWords(req, 32768);
    if (!raw) return json({}, 400);
    const body: unknown = JSON.parse(raw);
    const extra = process.env.NEXT_PUBLIC_TEMPO_PART_WAYS === "1"
      ? await import("../../parts/ways/permissions") : null;
    const operation = extra ? "ways_link" : "agent_link";
    if (protocol === "owner" || protocol === "knows") {
      if (
        req.headers.get("x-tempo-session") !== "1" ||
        req.headers.has("authorization") ||
        req.headers.get("sec-fetch-site") === "cross-site"
      )
        return json({}, 403);
      const danger = body && typeof body === "object" && "words" in body && typeof body.words === "string"
        ? findDanger(body.words) : null;
      if (danger?.line) return json({ help: danger.line }, 422);
      const u = await identify();
      // A page that still belongs to somebody else does nothing for whoever is signed in now.
      if (!u || (req.headers.get("x-tempo-owner") ?? u) !== u) return json({}, 403);
      if (protocol === "knows" && knows) {
        if (req.headers.get("x-tempo-owner") !== u) return json({}, 403);
        const result = await knows.personal(db, u, body);
        return result.status ? json({}, Number(result.status)) : json({ ...result, owner: u });
      }
      const a = extra ? extra.owner(body, ownerCommand) : ownerCommand.parse(body);
      if ("words" in a) {
        const risk = danger?.risk;
        if (risk === "clear" || (risk === "maybe" && !a.acknowledged)) return json({}, 422);
      }
      const token = a.op === "register" ? generateToken() : null;
      const result = await db(operation, {
        u,
        h: null,
        op: a.op,
        a: token ? { ...a, digest: await digest(token) } : a,
      });
      if (result.status) return json({}, Number(result.status));
      if (a.op === "list") return json({ ...result, owner: u });
      return json(token ? { ...result, token } : result);
    }
    if (!a2a && protocol !== "mcp") return json({}, 404);
    const token = parseBearer(req.headers.get("authorization"));
    if (!token || !isTokenShaped(token) || req.headers.has("cookie") || req.headers.has("origin"))
      return json({}, 401);
    const rpc = a2a ? null : envelope.parse(body);
    const data = a2a ? message.parse(body).message.parts[0].data : rpc?.params?.arguments;
    if (data && typeof data === "object" && "words" in data && typeof data.words === "string") {
      const danger = findDanger(data.words);
      if (danger?.line) return a2a ? json({ help: danger.line }, 422) : json({
        jsonrpc: "2.0", id: rpc?.id ?? null,
        result: { isError: true, content: [{ type: "text", text: danger.line }] },
      });
    }
    const h = await digest(token);
    const run = (op: string, a: Input = {}) => db(operation, { u: null, h, op, a });
    const auth = await run("auth");
    if (auth.status) return json({}, Number(auth.status));
    const respond = (result: unknown) => json({ jsonrpc: "2.0", id: rpc?.id, result });
    const error = (code: number, status = 200) =>
      json({
        jsonrpc: "2.0",
        id: rpc?.id ?? null,
        error: { code, message: "Check the method and fields." },
      }, status);
    if (rpc?.method === "notifications/initialized") return new Response(null, { status: 202 });
    if (rpc && rpc.id === undefined) return error(-32600);
    if (rpc?.method === "initialize") {
      const v = rpc.params?.protocolVersion;
      return respond({
        protocolVersion:
          v && ["2025-03-26", "2025-06-18", "2025-11-25"].includes(v) ? v : "2025-11-25",
        capabilities: { tools: {} },
        serverInfo: { name: "Tempo", version: "1.0.0" },
      });
    }
    if (rpc?.method === "ping") return respond({});
    const available: Record<string, readonly [string, z.ZodType<Input>]> = {
      ...tools, ...extra?.pageTools, ...knows?.tools,
    };
    const allowed = (name: string) => name === "suggest_memory"
      ? Array.isArray(auth.rights) && auth.rights.includes("propose")
      :
      (!["read", "propose", "change"].includes(name) && !(extra && Object.hasOwn(extra.pageTools, name))) ||
      (Array.isArray(auth.rights) && auth.rights.includes(name));
    if (rpc?.method === "tools/list")
      return respond({
        tools: Object.entries(available)
          .filter(([name]) => allowed(name))
          .map(([name, [description, schema]]) => ({
            name,
            description,
            inputSchema: z.toJSONSchema(schema),
          })),
      });
    if (rpc && rpc.method !== "tools/call") return error(-32601);
    const { op, ...args } = a2a
      ? message.parse(body).message.parts[0].data
      : { op: rpc?.params?.name };
    if (typeof op !== "string" || !Object.hasOwn(available, op))
      return a2a ? json({}, 400) : error(-32602);
    if (!allowed(op)) return a2a ? json({}, 403) : error(-32602, 403);
    const toolError = (text: string) =>
      respond({ isError: true, content: [{ type: "text", text }] });
    const fields = (a2a ? args : (rpc?.params?.arguments ?? {})) as Input;
    // What an agent tells its owner about a job is saved as it is. The page shows help or the medicine lines beside it.
    if (extra && !["working", "asks", "done"].includes(op)) {
      const text = [fields.title, fields.body, fields.words]
        .filter((v): v is string => typeof v === "string").join("\n");
      const answer = text && extra.localAnswer(text);
      if (answer) return a2a ? json({ message: answer }, 422) : toolError(answer);
    }
    const parsed = available[op][1].safeParse(fields);
    if (!parsed.success)
      return a2a ? json({}, 400) : toolError("Check the tool arguments against its input schema.");
    let result: Input;
    try {
      result = knows && Object.hasOwn(knows.tools, op)
        ? await knows.linked(db, h, op, parsed.data)
        : await run(op, parsed.data);
    } catch {
      return a2a ? json({}, 503) : toolError("Tempo is unavailable. Check activity before retrying.");
    }
    if (result.status) {
      const status = Number(result.status);
      if (a2a) return json({}, status);
      if (status === 401 || status === 403) return error(-32602, status);
      return toolError(status === 409
        ? "The assignment has changed. Check inbox before continuing."
        : "Tempo could not complete the tool call. Check activity before retrying.");
    }
    return a2a
      ? json({
          message: {
            messageId: crypto.randomUUID(),
            role: "ROLE_AGENT",
            parts: [{ data: result }],
          },
        })
      : respond({
          isError: false,
          content: [{ type: "text", text: JSON.stringify(result) }],
          structuredContent: result,
        });
  } catch (e) {
    return json({}, e instanceof SyntaxError || e instanceof z.ZodError ? 400 : 503);
  }
}
export const agentLink = takesWords(answerLink);
