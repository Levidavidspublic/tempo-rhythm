import { findDanger } from "@/lib/ai/help-scan";
import { immediateHelp } from "@/lib/ai/immediate-help";
import { doseReply, doseTalk } from "@/lib/ai/dose";
import { selfHarmOverLines } from "@/lib/ai/self-harm-lines";
import { CRISIS_CARD, crisisCardText, isCrisisText } from "@/convex/lib/crisisWords";
import { dayBoundsMs, isValidTimeZone, localDateOf } from "@/convex/lib/mcp/dates";
import { handleRpc, SUPPORTED_PROTOCOL_VERSIONS } from "@/convex/lib/mcp/dispatch";
import { isRecord, parseRequest, rpcError, rpcResult } from "@/convex/lib/mcp/jsonrpc";
import { isTokenShaped, hashToken, parseBearer } from "@/convex/lib/mcp/token";
import { LINES } from "@/lib/ai/dose-lines";
import { holdWords, readWords } from "../help-door";
import { type Input, reply, rpc } from "./connect";

const DUMP_HELP = {
  crisis: true,
  accepted: false,
  created: 0,
  plan: { priorities: [] },
  resources: crisisCardText(CRISIS_CARD),
};

/**
 * A refusal without a look at the words: nobody is known, the minute is used up, or the request is broken. So the fixed
 * help always stands in it, in both languages. The door is told that there is nothing to read.
 */
function refuse(request: Request, status: number, message: string, code = -32600, headers: Record<string, string> = {}) {
  holdWords(request, null);
  return reply(rpcError(null, code, message, { ...DUMP_HELP, help: LINES.emergency.join("\n") }), status, headers);
}

function calendarWrite(name: unknown) {
  return name === "calendar_create" || name === "calendar_update";
}

/**
 * The agent address stops all that the live site stops there, and every wish or overdose the reader over lines finds.
 * It does not ask the wider reader of the writing fields: that one takes "send it" for a doubt, and an agent's plan
 * would be refused.
 */
function dumpNeedsHelp(text: string) {
  return isCrisisText(text) || doseTalk(text) === "emergency" || selfHarmOverLines(text) !== null;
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

function helpReply(value: Record<string, unknown>, text: string, line?: string) {
  if (value.id === undefined) return new Response(null, { status: 202 });
  const id = value.id === null || typeof value.id === "string" || typeof value.id === "number" ? value.id : null;
  const help = line ? { ...DUMP_HELP, resources: line } : dumpHelp(text);
  return reply(
    rpcResult(id, {
      content: [{ type: "text", text: JSON.stringify(help) }],
      structuredContent: help,
    }),
  );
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

export async function mcp(request: Request, db = rpc) {
  const unauthorized = () =>
    refuse(request, 401, "Missing or invalid token", -32600, {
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
    return refuse(request, 403, "Origin not allowed");
  const token = parseBearer(request.headers.get("authorization"));
  if (!token || !isTokenShaped(token)) return unauthorized();
  const h = await hashToken(token);
  let failure: Response | undefined;
  async function run(op = "auth", a: Input = {}) {
    try {
      const result = await db("connect_mcp", { h, op, a });
      if (result.status === 401) failure = unauthorized();
      if (result.status === 403) failure = refuse(request, 403, "ACCOUNT_PENDING_APPROVAL");
      if (result.status === 429) failure = refuse(request, 429, "Rate limit", -32600, { "retry-after": "60" });
      return result;
    } catch {
      failure = refuse(request, 503, "Unavailable", -32603);
      return null;
    }
  }
  // Who asks comes before what they send. Until the database knows the token, nothing of the body is read.
  await run();
  if (failure) return failure;
  const raw = await readWords(request, 262144, false);
  if (raw === null) {
    const numbers = LINES.emergency.join("\n");
    return refuse(request, 413, `The request is too large and was not read.\n\n${numbers}\n\n${DUMP_HELP.resources}`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return refuse(request, 400, "Parse error", -32700);
  }
  const dumpText = dumpTextOf(parsed);
  if (dumpText && isRecord(parsed)) {
    if (dumpNeedsHelp(dumpText)) return helpReply(parsed, dumpText);
    if (immediateHelp(dumpText)) {
      const danger = findDanger(dumpText);
      if (danger) return helpReply(parsed, dumpText, danger.line);
    }
  }
  const version = request.headers.get("mcp-protocol-version");
  if (version && !SUPPORTED_PROTOCOL_VERSIONS.some((v) => v === version))
    return refuse(request, 400, "Unsupported protocol version");
  const message = parseRequest(parsed);
  if (!message) return refuse(request, 400, "Invalid request");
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
