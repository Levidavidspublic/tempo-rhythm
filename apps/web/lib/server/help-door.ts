// The one help door of the server. Every address that takes words of a person stands behind it.
// `flowRoute` and the chat are behind it already, so a new area needs nothing. Any other address exports
// `takesWords(handler)`, or `noWords(reason, handler)` when nobody writes to it.
// tests/unit/help-once.test.tsx asks every address, and is red when one refuses words of danger without help.
import { findDanger, readTurn } from "./help-scan";
import { phoneLine } from "../ai/crisis";
import { MAX_TEXT } from "../ai/text-normalization";
import { doseTalk, line, talkOf } from "../ai/dose";
import { readBodyLimited } from "./read-body";

/** A body over its limit is refused, but still read for words of danger up to here. */
const MAX_READ = 2 * 1024 * 1024;
/** Before anybody is known, only a body of a usual size is read. */
const MAX_UNKNOWN = 256 * 1024;
/** The word lists take a text of any danger above their own size. Long texts are read in pieces that overlap. */
const PIECE = 100_000;
const OVERLAP = 1_000;

const bodies = new WeakMap<Request, string | null>();

/** The raw body for a handler, or null when it is over `limit`. The door keeps what was read, also over the limit. */
export async function readWords(request: Request, limit: number, known = true): Promise<string | null> {
  const raw = await readBodyLimited(request, known ? Math.max(limit, MAX_READ) : limit).catch(() => null);
  bodies.set(request, raw);
  const over = Number(request.headers.get("content-length")) > limit ||
    (raw !== null && raw.length * 3 > limit && Buffer.byteLength(raw) > limit);
  return over ? null : raw;
}

/** For an address with a reader of its own: what came in, so that the door reads it too. */
export const holdWords = (request: Request, raw: string | null) => void bodies.set(request, raw);

/** What `readWords` read, whole, also when it was over the limit. */
export const heard = (request: Request) => bodies.get(request) ?? null;

/**
 * A long text in pieces that the word lists can read, one piece for a usual text. A piece ends with a sentence where
 * there is one: half a sentence can say something nobody wrote. The pieces overlap, so nothing is lost between them.
 */
export function* pieces(text: string): Generator<string> {
  let start = 0;
  while (text.length - start > PIECE) {
    let end = start + PIECE;
    const stop = Math.max(...[".", "!", "?", "\n"].map((mark) => text.lastIndexOf(mark, end - 1)));
    if (stop >= end - OVERLAP) end = stop + 1;
    yield text.slice(start, end);
    const from = end - OVERLAP;
    const next = /[.!?\n]/.exec(text.slice(from, end - 1));
    start = next ? from + next.index + 1 : from;
  }
  yield text.slice(start);
}

/**
 * The help line for a message in a talk, or null. A short answer like "what now" can mean the turn before it, so the
 * talk is read along. An ordinary message stays ordinary, whatever was said before, and so does a long one.
 */
export function talkHelp(text: string, history: unknown): string | null {
  const turns = (Array.isArray(history) ? history : []).filter((turn): turn is { role: string; content: string } =>
    !!turn && typeof turn === "object" && typeof turn.content === "string" && ["user", "assistant"].includes(turn.role));
  const earlier = talkOf(turns.slice(-20), (turn) => turn.content, (turn) => turn.role === "user").words;
  const recent = earlier.slice(-3);
  const message = text.trim();
  const context = recent.map((turn) => {
    if (turn.length <= MAX_TEXT) return turn;
    // Only a confirmed emergency can give an ordinary short question that meaning.
    return findDanger(turn)?.risk === "clear" ? line("emergency", turn) : "";
  });
  const danger = findDanger(message, context);
  if (danger) return line("emergency", danger.words);
  if (recent.some((turn) => turn.length > MAX_TEXT)) {
    // doseTalk checks for a dose and a repeat anywhere in its last three
    // inputs. Keep the dose beside each piece, even if the repeat came first.
    const parts = recent.flatMap((turn) => turn.length <= MAX_TEXT ? [turn] : [...pieces(turn)]);
    const dose = parts.find((part) => doseTalk(part) === "dose");
    if (dose) for (const part of parts.toReversed()) {
      for (const words of message.length <= MAX_TEXT ? [message] : pieces(message))
        if (doseTalk(words, [dose, part]) === "emergency") return line("emergency", words);
    }
  }
  return null;
}

/** Everything in a body that a person writes now. Not what was said before, by anybody. */
function* written(value: unknown): Generator<string> {
  if (typeof value === "string") {
    // Pictures and files are no words.
    if (!/^(?:data:[^\s]*|[\w+/=-]{200,})$/.test(value)) yield value;
  } else if (Array.isArray(value)) {
    for (const item of value) yield* written(item);
  } else if (value && typeof value === "object") {
    if ("role" in value && ["assistant", "system", "tool"].includes(String(value.role))) return;
    for (const [key, item] of Object.entries(value)) if (key !== "history") yield* written(item);
  }
}

/** The fixed help line for the raw text of a request, or null. Nothing is stored, logged or sent anywhere. */
export function helpFor(raw: string): string | null {
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    body = raw;
  }
  if (body && typeof body === "object" && "op" in body && body.op === "ask" && "text" in body && typeof body.text === "string")
    return talkHelp(body.text, "history" in body ? body.history : null);
  let left = MAX_READ;
  for (const text of written(body)) {
    const own = text.split("\n").filter((row) => !phoneLine(row)).join("\n").slice(0, left);
    left -= own.length;
    if (findDanger(own)) return line("emergency", own);
    if (left <= 0) break;
  }
  return null;
}

/** The refusal keeps its status and code, so a screen never takes unsaved words for saved. The help line stands in it. */
async function besideRefusal(response: Response, help: string) {
  const body: unknown = await response.clone().json().catch(() => null);
  if (body && typeof body === "object" && "help" in body) return response;
  if (body && typeof body === "object" && "jsonrpc" in body) return beside(response, inRpc(body as Record<string, unknown>, help));
  return beside(response, { ...(body && typeof body === "object" ? body : {}), help });
}
function beside(response: Response, body: object) {
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  if (!headers.get("content-type")?.includes("json")) headers.set("content-type", "application/json");
  return new Response(JSON.stringify(body), { status: response.status, headers });
}
/** JSON-RPC has two places for it, and strict clients drop an answer with any other field. */
function inRpc(body: Record<string, unknown>, help: string) {
  if (body.error && typeof body.error === "object") {
    // What the refusal says itself stays, like the fixed help of a request that is too large.
    const { data } = body.error as { data?: unknown };
    return { ...body, error: { ...body.error, data: { ...(data && typeof data === "object" ? data : {}), help } } };
  }
  const result = body.result as { content?: unknown[] } | undefined;
  return { ...body, result: { ...result, content: [...(result?.content ?? []), { type: "text", text: help }] } };
}
/** JSON-RPC refuses with status 200. Those answers are small, and only they are read here. */
export async function rpcRefuses(response: Response) {
  const body = await response.clone().json().catch(() => null);
  return !!body && typeof body === "object" && ("error" in body || (body as { result?: { isError?: unknown } }).result?.isError === true);
}

// Match Coach's anonymous limits. Only the message is scanned beyond the retained body.
const readUnknown = (request: Request) => readTurn(request, MAX_UNKNOWN, 1024 * 1024)
  .catch(() => ({ raw: null, danger: null }));

/** The help line for a request refused before anybody has read it. */
export async function doorHelp(request: Request): Promise<string | null> {
  const { raw, danger } = await readUnknown(request);
  return danger ? line("emergency", danger.words) : raw ? helpFor(raw) : null;
}

type Answer = (raw: string, status: number) => Response | null;
const kind = Symbol.for("tempo.help-door");

/**
 * Puts help before every refusal of `handler`: length, id, version, limit, session, rights, model, or a failure.
 * What is refused leaves only through here, together with the raw words that came in.
 * `answer`: for an address whose screen shows a reply of its own, like the chat.
 * `refuses`: for an address that can refuse with status 200.
 */
export function takesWords<A extends [Request, ...unknown[]]>(
  handler: (...args: A) => Response | Promise<Response>,
  answer?: Answer,
  refuses?: (response: Response) => Promise<boolean>
) {
  const door = async (...args: A): Promise<Response> => {
    const [request] = args;
    let response: Response | undefined;
    let failure: unknown;
    try {
      response = await handler(...args);
    } catch (error) {
      failure = error;
    }
    // An address that is switched off is closed. It has no body, and says nothing.
    if (response && (response.status < 400 ? !(await refuses?.(response)) : response.status === 404 && !response.body)) return response;
    const unread = !bodies.has(request);
    const scan = unread && answer ? await readUnknown(request) : null;
    const raw = scan ? scan.raw : unread ? await readBodyLimited(request, MAX_UNKNOWN).catch(() => null) : bodies.get(request);
    const own = raw && answer?.(raw, response?.status ?? 503);
    if (own) return own;
    const help = scan?.danger ? line("emergency", scan.danger.words) : raw && helpFor(raw);
    if (help) return besideRefusal(response ?? Response.json({}, { status: 503, headers: { "cache-control": "private, no-store" } }), help);
    if (response) return response;
    throw failure;
  };
  return Object.assign(door, { [kind]: "words" });
}

/** For an address that takes no words of a person. The reason is for whoever reads the code, and for the test. */
export function noWords<F extends (...args: never[]) => unknown>(reason: string, handler: F): F {
  return Object.assign((...args: Parameters<F>) => handler(...args), { [kind]: reason }) as unknown as F;
}

/** "words", the reason why there are none, or undefined for an address that said nothing. */
export const doorOf = (handler: unknown) =>
  (handler as Record<symbol, string | undefined> | undefined)?.[kind];
