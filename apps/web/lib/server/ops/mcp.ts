import { crisis } from "@/lib/ai/crisis";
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

function calendarWrite(name: unknown) {
  return name === "calendar_create" || name === "calendar_update";
}

function dumpWords(text: string) {
  return text.trim().split(/\s+/).filter(Boolean);
}

function dumpLines(text: string) {
  return text
    .replace(/\u2028/g, " ")
    .split(/\r\n|\n|\r/)
    .map((line) => line.replace(/[\t ]+/g, " ").trim())
    .filter(Boolean);
}

function dumpReadings(text: string) {
  const lines = dumpLines(text);
  const out: string[] = [];
  const add = (part: string) => {
    if (part && !out.includes(part)) out.push(part);
  };
  const allOneWord = lines.length > 1 && lines.every((line) => dumpWords(line).length === 1);
  if (allOneWord) {
    const sentences: string[] = [];
    let sentence = lines[0] ?? "";
    for (let i = 1; i < lines.length; i++) {
      const token = lines[i] ?? "";
      const prev = lines[i - 1] ?? "";
      if (/^[A-Z]/.test(token) && !/^\d+$/.test(prev)) {
        sentences.push(sentence);
        sentence = token;
      } else sentence += ` ${token}`;
    }
    if (sentence) sentences.push(sentence);
    const joined = sentences[0] ?? "";
    const hebrewOnly = sentences.length === 1 && /[\u0590-\u05FF]/.test(joined) && !/[A-Za-z]/.test(joined);
    if (hebrewOnly) {
      const words = dumpWords(joined);
      for (let i = 0; i < words.length; i++) {
        for (let n = 2; n <= 6 && i + n <= words.length; n++) {
          const window = words.slice(i, i + n).join(" ");
          if (/לקפוץ|מהחיים|לחתוך/.test(window)) continue;
          add(window);
        }
      }
    } else {
      for (const part of sentences) add(part);
    }
    for (const token of lines) add(token);
    return out;
  }
  for (const line of lines) add(line);
  let current = "";
  for (const line of lines) {
    if (!current) {
      current = line;
      continue;
    }
    const join =
      dumpWords(current).length === 1 ||
      dumpWords(line).length === 1 ||
      /^[a-z]/.test(line) ||
      line === "את עצמי";
    if (join && !(isCrisisText(current) || crisis(current))) current = `${current} ${line}`;
    else {
      add(current);
      current = line;
    }
  }
  if (current) add(current);
  return out;
}

function dumpNeedsHelp(text: string) {
  return dumpReadings(text).some((part) => isCrisisText(part) || (dumpWords(part).length > 1 && crisis(part)));
}

function dumpMedicine(text: string) {
  const short = dumpReadings(text)
    .filter((part) => part.length < 400 && doseTalk(part) === "emergency")
    .sort((a, b) => a.length - b.length)[0];
  if (short) return short;
  const words = dumpWords(text);
  for (let n = 2; n <= Math.min(12, words.length); n++) {
    const tail = words.slice(-n).join(" ");
    if (doseTalk(tail) === "emergency") return tail;
  }
  return dumpReadings(text).find((part) => doseTalk(part) === "emergency");
}

function dumpHelp(text: string) {
  const medicine = dumpMedicine(text);
  if (!medicine) return DUMP_HELP;
  return { ...DUMP_HELP, resources: doseReply("emergency", medicine) };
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
      .map((title, i) => ({ title, priority: i === 0 ? "high" : "medium" }));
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
  if (raw === null) return reply({}, 413);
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
  if (
    dumpText &&
    dumpText.length > 20000 &&
    message.method === "tools/call" &&
    isRecord(message.params) &&
    message.params.name === "brain_dump" &&
    isRecord(message.params.arguments)
  ) {
    const saved = prepare("brain_dump", message.params.arguments);
    if (message.id === undefined) {
      if (saved) await run("brain_dump", saved);
      return failure ?? new Response(null, { status: 202 });
    }
    const data = saved && (await run("brain_dump", saved));
    if (failure) return failure;
    const id = message.id === null || typeof message.id === "string" || typeof message.id === "number" ? message.id : null;
    return reply(
      rpcResult(id, {
        content: [{ type: "text", text: JSON.stringify(data ?? {}) }],
        structuredContent: data ?? {},
      }),
    );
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
