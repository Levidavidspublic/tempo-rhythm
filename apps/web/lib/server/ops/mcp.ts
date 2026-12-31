import { selfHarm } from "@/lib/ai/crisis";
import { CRISIS_CARD, crisisCardText } from "@/convex/lib/crisisWords";
import { dayBoundsMs, isValidTimeZone, localDateOf } from "@/convex/lib/mcp/dates";
import { handleRpc, SUPPORTED_PROTOCOL_VERSIONS } from "@/convex/lib/mcp/dispatch";
import { isRecord, parseRequest, rpcError, rpcResult } from "@/convex/lib/mcp/jsonrpc";
import { isTokenShaped, hashToken, parseBearer } from "@/convex/lib/mcp/token";
import { readBodyLimited } from "../read-body";
import { type Input, reply, rpc, type Rpc } from "./connect";

const DUMP_HELP = {
  crisis: true,
  accepted: false,
  created: 0,
  plan: { priorities: [] },
  resources: crisisCardText(CRISIS_CARD),
};

let rpcForMcp: Rpc | undefined;
/** Tests of POST /api/mcp set the store. Production leaves this unset. */
export function setMcpRpc(db?: Rpc) {
  rpcForMcp = db;
}

function calendarWrite(name: unknown) {
  return name === "calendar_create" || name === "calendar_update";
}

function prepare(name: string, a: Input): Input | null {
  if (typeof a.title === "string" && !a.title.trim()) return null;
  if (name === "today_plan_get") {
    const timezone = String(a.timezone ?? "UTC");
    if (!isValidTimeZone(timezone)) return null;
    const date = String(a.date ?? localDateOf(timezone, Date.now()));
    if (
      !/^\d{4}-\d\d-\d\d$/.test(date) ||
      !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date
    )
      return null;
    return { timezone, date, ...dayBoundsMs(date, timezone) };
  }
  if (name === "calendar_list") {
    const span = Number(a.toMs) - Number(a.fromMs);
    if (span <= 0 || span > 32 * 86400000) return null;
  }
  if (name === "brain_dump") {
    const plan = String(a.text)
      .split(/[\n;]+/)
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 6)
      .map((title, i) => ({ title: title.slice(0, 280), priority: i === 0 ? "high" : "medium" }));
    return plan.length ? { plan, accept: a.accept === true } : null;
  }
  return a;
}

export async function mcp(request: Request, db = rpcForMcp ?? rpc) {
  const unauthorized = () =>
    reply(rpcError(null, -32600, "Missing or invalid token"), 401, {
      "WWW-Authenticate": 'Bearer realm="tempo-mcp"',
    });
  const origin = request.headers.get("origin");
  if (
    origin &&
    !(process.env.TEMPO_MCP_ALLOWED_ORIGINS ?? "")
      .split(",")
      .map((s) => s.trim())
      .includes(origin)
  )
    return reply({}, 403);
  const token = parseBearer(request.headers.get("authorization"));
  if (!token || !isTokenShaped(token)) return unauthorized();
  const h = await hashToken(token);
  const version = request.headers.get("mcp-protocol-version");
  if (version && !SUPPORTED_PROTOCOL_VERSIONS.some((v) => v === version)) return reply({}, 400);
  const raw = await readBodyLimited(request, 262144);
  if (raw === null) return reply({}, 413);
  let message: ReturnType<typeof parseRequest>;
  try {
    message = parseRequest(JSON.parse(raw));
  } catch {
    return reply(rpcError(null, -32700, "Parse error"), 400);
  }
  if (!message) return reply(rpcError(null, -32600, "Invalid request"), 400);
  let checked = false;
  let failure: Response | undefined;
  async function run(op = "auth", a: Input = {}) {
    checked = true;
    try {
      const result = await db("connect_mcp", { h, op, a });
      if (result.status === 401) failure = unauthorized();
      if (result.status === 403)
        failure = reply(rpcError(null, -32600, "ACCOUNT_PENDING_APPROVAL"), 403);
      if (result.status === 429)
        failure = reply(rpcError(null, -32600, "Rate limit"), 429, { "retry-after": "60" });
      return result;
    } catch {
      failure = reply({}, 503);
      return null;
    }
  }
  // Check the whole dump before schema length, the six-line cut, or a store.
  const params = message.params;
  if (
    message.method === "tools/call" &&
    isRecord(params) &&
    params.name === "brain_dump" &&
    isRecord(params.arguments) &&
    typeof params.arguments.text === "string" &&
    selfHarm(params.arguments.text) === "clear"
  ) {
    await run();
    if (failure) return failure;
    if (message.id === undefined) return new Response(null, { status: 202 });
    return reply(
      rpcResult(message.id ?? null, {
        content: [{ type: "text", text: JSON.stringify(DUMP_HELP) }],
        structuredContent: DUMP_HELP,
      }),
    );
  }
  // The shared dispatcher validates the original tool schema. Extract only
  // this InsForge extension, leaving every other argument for validation.
  let keepBoth: Input[] | undefined;
  if (message.method === "tools/call" && isRecord(params) && calendarWrite(params.name)
    && isRecord(params.arguments)) {
    const { keepBoth: hits, ...args } = params.arguments;
    if (Array.isArray(hits) && hits.every(isRecord)) {
      keepBoth = hits;
      params.arguments = args;
    }
  }
  const response = await handleRpc(message, async (tool, args) => {
    const a = prepare(tool.name, args);
    if (a && keepBoth) a.keepBoth = keepBoth;
    const data = a && (await run(tool.name, a));
    if (!data || data.failed) return { ok: false, message: "Check the values and item ID." };
    if (calendarWrite(tool.name) && data.overlap) {
      data.message = "Nothing saved. Offer the nearest free time if available. To keep both, ask first, then retry with overlap.hits as keepBoth.";
    }
    return { ok: true, data };
  });
  if (!checked) await run();
  if (failure) return failure;
  if (message.method === "tools/list" && response && "result" in response) {
    const { tools } = response.result as { tools: { name: string; description: string; inputSchema: { properties: Input } }[] };
    for (const tool of tools) {
      if (calendarWrite(tool.name)) {
        tool.inputSchema = {
          ...tool.inputSchema,
          properties: {
            ...tool.inputSchema.properties,
            keepBoth: {
              type: "array",
              items: { type: "object" },
              description: "Copy overlap.hits only after the person chooses Keep both.",
            },
          },
        };
      }
      if (tool.name === "brain_dump")
        tool.description = "Plan up to six lines in order. Set accept to save as tasks.";
      Object.assign(tool, {
        annotations: {
          readOnlyHint: tool.name.endsWith("_list") || tool.name === "today_plan_get",
        },
      });
    }
  }
  return response ? reply(response) : new Response(null, { status: 202 });
}
