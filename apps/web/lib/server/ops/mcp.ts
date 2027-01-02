import { parseTempoBlocks } from "@tempo/utils";
import { doseReply, doseTalk } from "@/lib/ai/dose";
import { CRISIS_CARD, crisisCardText, isCrisisText } from "@/convex/lib/crisisWords";
import { dayBoundsMs, isValidTimeZone, localDateOf } from "@/convex/lib/mcp/dates";
import { handleRpc, SUPPORTED_PROTOCOL_VERSIONS } from "@/convex/lib/mcp/dispatch";
import { isRecord, parseRequest, rpcError, rpcResult } from "@/convex/lib/mcp/jsonrpc";
import { isTokenShaped, hashToken, parseBearer } from "@/convex/lib/mcp/token";
import { readBodyLimited } from "../read-body";
import { type Input, reply, rpc } from "./connect";

const DUMP_HELP = {
  crisis: true,
  accepted: false,
  created: 0,
  plan: { priorities: [] },
  resources: crisisCardText(CRISIS_CARD),
};

// Words that were not read may hold danger, so the refusal carries the fixed help.
function tooLarge() {
  const message = `The request is too large and was not read.\n\n${DUMP_HELP.resources}`;
  return reply(rpcError(null, -32600, message, DUMP_HELP), 413);
}

function calendarWrite(name: unknown) {
  return name === "calendar_create" || name === "calendar_update";
}

// The agent address stops what the live site stops there, and nothing else. What people write is read more widely elsewhere.
function dumpNeedsHelp(text: string) {
  return isCrisisText(text);
}

function dumpHelp(text: string) {
  if (doseTalk(text) !== "emergency") return DUMP_HELP;
  return { ...DUMP_HELP, resources: doseReply("emergency", text) };
}

function dumpTextOf(value: unknown) {
  if (!isRecord(value) || value.method !== "tools/call" || !isRecord(value.params)) return null;
  if (value.params.name !== "brain_dump" || !isRecord(value.params.arguments)) return null;
  return typeof value.params.arguments.text === "string" ? value.params.arguments.text : null;
}

function helpReply(value: Record<string, unknown>, text: string) {
  if (value.id === undefined) return new Response(null, { status: 202 });
  const id = value.id === null || typeof value.id === "string" || typeof value.id === "number" ? value.id : null;
  const help = dumpHelp(text);
  return reply(
    rpcResult(id, {
      content: [{ type: "text", text: JSON.stringify(help) }],
      structuredContent: help,
    }),
  );
}

function prepare(name: string, a: Input): Input | null {
  if (typeof a.title === "string" && !a.title.trim()) return null;
  // Each task block goes to the database with its place, so connect_mcp can link it to a task as the editor does.
  if ((name === "note_create" || name === "note_update") && typeof a.body === "string") {
    const body = a.body;
    let cursor = 0;
    let start = 1;
    const links = parseTempoBlocks(body).flatMap((part) => {
      if (part.kind !== "valid" || part.block.type !== "task") return [];
      start += Array.from(body.slice(cursor, part.start)).length;
      cursor = part.start;
      return [{ id: part.block.id, source: part.source, start, block: part.block }];
    });
    return { ...a, links };
  }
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

export async function mcp(request: Request, db = rpc) {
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
  const raw = await readBodyLimited(request, 262144);
  if (raw === null) return tooLarge();
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return reply(rpcError(null, -32700, "Parse error"), 400);
  }
  const dumpText = dumpTextOf(parsed);
  if (dumpText && dumpNeedsHelp(dumpText) && isRecord(parsed)) return helpReply(parsed, dumpText);
  const version = request.headers.get("mcp-protocol-version");
  if (version && !SUPPORTED_PROTOCOL_VERSIONS.some((v) => v === version)) return reply({}, 400);
  const message = parseRequest(parsed);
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
  // The shared dispatcher validates the original tool schema. Extract only
  // this InsForge extension, leaving every other argument for validation.
  let keepBoth: Input[] | undefined;
  const params = message.params;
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
