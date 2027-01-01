import type { NextRequest } from "next/server";
import { concern, conversationRoute } from "../../../ai/crisis";
import { doseReply } from "../../../ai/dose";
import { command, type Command, type Refusal } from "../../../parts/workflows/contract";
import { closing, settled } from "../../../parts/workflows/rules";
import type { Rpc } from "../connect";

const rpc: Rpc = async (name, args) => (await import("../connect")).rpc(name, args);
const LIMIT = 90_000;
const PIECE = 4000;
const OVER = 200;
const status: Record<Refusal, number> = {
  past: 400, validation: 400, session: 403, approval: 403, missing: 404, stale: 409, plan: 402, full: 409,
  agent: 409, active: 409, limit: 409, busy: 429, crew: 409, unavailable: 503,
};

/** Every text in the message, whatever field it stands in. */
function texts(value: unknown, found: string[] = []) {
  if (typeof value === "string") found.push(value);
  else if (value && typeof value === "object") for (const part of Object.values(value)) texts(part, found);
  return found;
}
/** A text far over the limit is read in overlapping pieces, so that its length never hides a word. */
function pieces(text: string) {
  const out: string[] = [];
  for (let at = 0; at === 0 || at + 200 < text.length; at += PIECE - 200) out.push(text.slice(at, at + PIECE));
  return out;
}
/**
 * The same check the crew makes before an agent hears a word. It stands before every other refusal, so it takes
 * the message as it came: too long, half, or of a person who may do nothing here.
 */
export function helpFor(raw: unknown) {
  // `closed` only repeats words that were on the screen before. It is compared below and never saved.
  const { closed, ...typed } = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : { typed: raw };
  const lines = texts(typed).filter((line) => line.trim() && !/^[0-9a-f-]{36}$/i.test(line));
  const read = [...lines, ...(lines.length > 1 ? [lines.join("\n"), lines.join(" ")] : [])].flatMap(pieces);
  const danger = read.find((line) => concern(line) === "clear");
  if (danger !== undefined) return doseReply("emergency", danger);
  const input = typed as { name?: unknown; steps?: unknown };
  const unclear = read.find((line) => concern(line) !== null);
  if (unclear !== undefined && !(typeof input.name === "string" && Array.isArray(input.steps) &&
      input.steps.every((step) => typeof step?.words === "string") &&
      closed === closing(input.name, input.steps)))
    return doseReply("emergency", unclear);
  for (const line of lines.flatMap(pieces)) {
    const own = conversationRoute(line, []).own;
    if (own && concern(line) === null) return own;
  }
}

/** One command of one signed-in person. `u` comes from the session, never from the message. */
export async function change(u: string, a: Command, db: Rpc,
  env: Record<string, string | undefined> = process.env): Promise<{ error: Refusal } | Record<string, unknown>> {
  if (a.uid !== undefined && a.uid !== u) return { error: "session" };
  const crew = env.NEXT_PUBLIC_TEMPO_CREW === "1";
  const schedules = crew && env.NEXT_PUBLIC_TEMPO_PART_WORKFLOWS === "1" && env.NEXT_PUBLIC_TEMPO_PART_AGENT_WHEN === "1";
  const events = schedules && env.NEXT_PUBLIC_TEMPO_PART_AGENT_IF === "1";
  if (a.op === "event" && !events) return { error: "crew" };
  if (a.op === "schedule" && !schedules) return { error: "crew" };
  if (a.op === "start" && !crew) return { error: "crew" };
  const { op, uid: _, ...rest } = a;
  const args = a.op === "save"
    ? { id: a.id, version: a.version, tap: a.tap, name: a.name.trim(), steps: settled(a.steps) }
    : rest;
  const out = await db(events ? "workflow_when" : schedules ? "workflow_clock" : "part_workflows", { u, op, a: args });
  // Never send a risky name to the reason line, even in a shortened form.
  if (events && out.events) {
    for (const state of Object.values(out.events as Record<string, { title: string | null }>)) {
      if (state.title && (state.title.length > 80 || concern(state.title) !== null)) state.title = null;
    }
  }
  return "error" in out ? out : { ...out, uid: u, crew };
}

/** JSON escapes hide letters from a plain scan. */
function opened(text: string) {
  return text
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)))
    .replace(/\\(["\\/bfnrt])/g, (_, mark: string) =>
      ({ "\"": "\"", "\\": "\\", "/": "/", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t" })[mark] ?? mark);
}
function heard(text: string) {
  for (const line of [text, opened(text)].flatMap(pieces))
    if (concern(line) === "clear") return doseReply("emergency", line);
}

/**
 * Looks through the body in overlapping pieces, up to the top limit, without keeping more than one piece.
 * A word across a piece border, escaped JSON letters, and a connection that breaks off are still read.
 */
async function start(request: Request) {
  const reader = request.body?.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  let carry = "";
  let help: string | undefined;
  let broken = false;
  const see = (piece: string) => {
    const window = carry + piece;
    help ??= heard(window);
    for (const part of pieces(window)) help ??= heard(part);
    carry = window.slice(-OVER);
    if (text.length < LIMIT) text += piece;
  };
  try {
    while (reader) {
      const { done, value } = await reader.read();
      if (done) break;
      const room = Math.max(0, LIMIT - size);
      const take = value.byteLength > room ? value.subarray(0, room) : value;
      size += value.byteLength;
      if (take.byteLength) see(decoder.decode(take, { stream: true }));
      if (size > LIMIT) {
        await reader.cancel();
        see(decoder.decode());
        return { text, whole: false, broken, help };
      }
    }
    see(decoder.decode());
  } catch {
    broken = true;
    try { see(decoder.decode()); } catch { /* the last bytes were cut */ }
  }
  return { text, whole: size <= LIMIT, broken, help };
}

async function person(request: NextRequest) {
  const { owner } = await import("../connect");
  return owner(request, false, async (r) => {
    if (r.headers.has("authorization")) return null;
    const { isAgent, readBetaIdentity } = await import("../../../access/session");
    const identity = await readBetaIdentity(r);
    return isAgent(identity) ? null : identity;
  });
}

const reply = (body: unknown, code = 200) =>
  Response.json(body, { status: code, headers: { "cache-control": "private, no-store" } });
const refuse = (error: Refusal, code = status[error]) => reply({ error }, code);

export async function handle(request: NextRequest, identify: (request: NextRequest) => Promise<string | null> = person,
  db: Rpc = rpc, env: Record<string, string | undefined> = process.env) {
  if (env.NEXT_PUBLIC_TEMPO_PART_WORKFLOWS !== "1") return new Response(null, { status: 404 });
  // Another website is refused without reading. Own-site words are read next, so help can come first.
  if (request.headers.get("sec-fetch-site") === "cross-site") return refuse("approval");
  try {
    const { text, whole, broken, help: seen } = await start(request);
    let raw: unknown = text;
    try {
      raw = JSON.parse(text);
    } catch {
      // Read it as plain words below, then refuse it.
    }
    const help = seen ?? helpFor(raw) ?? (typeof raw === "string" ? helpFor(opened(text)) : undefined);
    if (help) return reply({ help }, 422);
    if (request.headers.get("x-tempo-session") !== "1" ||
        !request.headers.get("content-type")?.startsWith("application/json")) return refuse("approval");
    const u = await identify(request);
    if (!u) return refuse("approval");
    if (broken) return refuse("unavailable");
    if (!whole) return refuse("validation", 413);
    if (typeof raw === "object" && raw && "op" in raw && raw.op === "event" &&
        (env.NEXT_PUBLIC_TEMPO_PART_AGENT_IF !== "1" || env.NEXT_PUBLIC_TEMPO_PART_AGENT_WHEN !== "1" ||
          env.NEXT_PUBLIC_TEMPO_CREW !== "1")) return new Response(null, { status: 404 });
    if (typeof raw === "object" && raw && "op" in raw && raw.op === "schedule" &&
        (env.NEXT_PUBLIC_TEMPO_PART_AGENT_WHEN !== "1" || env.NEXT_PUBLIC_TEMPO_CREW !== "1"))
      return new Response(null, { status: 404 });
    const a = command.safeParse(raw).data;
    if (!a) return refuse("validation");
    const out = await change(u, a, db, env);
    if (!("error" in out)) return reply(out);
    // Only our own codes leave the server.
    return refuse(String(out.error) in status ? (out.error as Refusal) : "unavailable");
  } catch {
    return refuse("unavailable");
  }
}

/** Advance open runs first. The clock can request a start, never a yes. */
export async function tickWorkflows(db: Rpc = rpc, env: Record<string, string | undefined> = process.env) {
  if (env.NEXT_PUBLIC_TEMPO_PART_WORKFLOWS !== "1" || env.NEXT_PUBLIC_TEMPO_CREW !== "1") return true;
  async function processDue(name: string, op: string) {
    const { people } = await db(name, { u: null, op: "due", a: {} });
    const all = await Promise.allSettled((Array.isArray(people) ? people : []).map((u) =>
      db(name, { u, op, a: {} })));
    return all.every((result) => result.status === "fulfilled" && !("error" in result.value));
  }
  const advanced = await processDue("part_workflows", "advance");
  if (env.NEXT_PUBLIC_TEMPO_PART_AGENT_WHEN !== "1") return advanced;
  return await processDue(env.NEXT_PUBLIC_TEMPO_PART_AGENT_IF === "1" ? "workflow_when" : "workflow_clock", "tick") && advanced;
}
