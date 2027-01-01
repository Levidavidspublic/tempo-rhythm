// The one help door of the server. Every address that takes words of a person stands behind it.
// `flowRoute` and the chat are behind it already, so a new area needs nothing. Any other address exports
// `takesWords(handler)`, or `noWords(reason, handler)` when nobody writes to it.
// tests/unit/help-once.test.tsx asks every address, and is red when one refuses words of danger without help.
import { findDanger } from "../ai/help-scan";
import { readPrefix } from "./help-scan";
import { phoneLine } from "../ai/crisis";
import { line, talkOf } from "../ai/dose";
import { readBodyLimited } from "./read-body";

/** A body over its limit is refused, but still read for words of danger up to here. */
const MAX_READ = 2 * 1024 * 1024;
/** Before anybody is known, only a body of a usual size is read. */
const MAX_UNKNOWN = 256 * 1024;
/** The word lists take a text of any danger above their own size. Long texts are read in pieces that overlap. */
const PIECE = 100_000;
const OVERLAP = 1_000;

const bodies = new WeakMap<Request, string | null>();

/**
 * The raw body for a handler, or null when it is over `limit`. The door keeps what was read, also over the limit.
 * `cut`: for an address that can read half a body. The door then also keeps what came before the body broke off (true)
 * or went past what the door reads (false).
 */
export async function readWords(request: Request, limit: number, known = true, cut?: (broke: boolean) => void): Promise<string | null> {
  let arrived: string | undefined;
  const raw = await readBodyLimited(request, known ? Math.max(limit, MAX_READ) : limit, cut && ((text, broke) => {
    arrived = text;
    cut(broke);
  })).catch(() => null);
  bodies.set(request, raw ?? arrived ?? null);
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
  const danger = findDanger(text.trim(), earlier);
  return danger ? danger.line ?? line("emergency", danger.words) : null;
}

function excluded(value: object) {
  return ("role" in value && typeof value.role === "string" && /^(?:assistant|system|tool|agent|ROLE_AGENT)$/i.test(value.role)) ||
    ("type" in value && typeof value.type === "string" && /^(?:file|picture|image|audio|video)$/i.test(value.type));
}

/** Everything in a body that a person writes now. Not what was said before, by anybody. */
function* written(value: unknown, skipMessage = false): Generator<string> {
  if (typeof value === "string") {
    // Pictures and files are no words.
    if (!/^(?:data:[^\s]*|[\w+/=-]{200,})$/.test(value)) yield value;
  } else if (Array.isArray(value)) {
    for (const item of value) yield* written(item);
  } else if (value && typeof value === "object") {
    if (excluded(value)) return;
    for (const [key, item] of Object.entries(value)) {
      if (skipMessage && key === "text") continue;
      if (!/^(?:history|pictures?|images?|files?|fileData|base64|attachments?|audio|video)$/i.test(key)) yield* written(item);
    }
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
  let messageRead = false;
  if (body && typeof body === "object" && "op" in body && body.op === "ask" && "text" in body && typeof body.text === "string") {
    if (excluded(body)) return null;
    const help = talkHelp(body.text, "history" in body ? body.history : null);
    if (help) return help;
    messageRead = true;
  }
  let left = MAX_READ;
  for (const text of written(body, messageRead)) {
    const own = text.split("\n").filter((row) => !phoneLine(row)).join("\n").slice(0, left);
    left -= own.length;
    const danger = findDanger(own);
    if (danger) return danger.line ?? line("emergency", own);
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

// Complete an interrupted JSON string and its containers before selecting fields.
// A raw search of the prefix could mistake a file or an assistant reply for a message.
function closePrefix(raw: string) {
  if (!/^\s*[[{]/.test(raw)) return raw;
  const ends: string[] = [];
  let quoted = false;
  let value = false;
  let end = 0;
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (quoted) {
      if (c === "\\") {
        const next = i + (raw[i + 1] === "u" ? 6 : 2);
        if (next > raw.length) raw = raw.slice(0, i);
        i = next - 1;
      } else if (c === '"') {
        quoted = false;
        if (value) end = i + 1;
      }
    } else if (c === '"') quoted = true;
    else if (c === ":") value = true;
    else if (c === "," || c === "{" || c === "[") {
      if (c !== ",") ends.push(c === "{" ? "}" : "]");
      value = ends.at(-1) === "]";
      end = c === "," ? i : i + 1;
    } else if (c === "}" || c === "]") {
      ends.pop();
      end = i + 1;
    }
  }
  // Drop a partial key or primitive. Keep even a partial string value.
  return (quoted && value ? raw + '"' : raw.slice(0, end)) + ends.reverse().join("");
}

// An oversized body can supply help but can never become an accepted chat turn.
async function readUnknown(request: Request) {
  const most = 1024 * 1024;
  let raw = "";
  let bytes = 0;
  try {
    for await (const chunk of readPrefix(request, most)) {
      // A raw NUL cannot occur in JSON. Stop before buffering a binary upload.
      if (chunk.part.includes("\0")) return { raw: null, help: null };
      raw += chunk.part;
      bytes = chunk.bytes;
    }
  } catch {
    bytes = most + 1;
  }
  if (bytes <= MAX_UNKNOWN) return { raw, help: null };
  return { raw: null, help: helpFor(bytes >= most ? closePrefix(raw) : raw) };
}

/** The help line for a request refused before anybody has read it. */
export async function doorHelp(request: Request): Promise<string | null> {
  const { raw, help } = await readUnknown(request);
  return raw ? helpFor(raw) : help;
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
    const scan = unread ? await readUnknown(request) : null;
    const raw = scan ? scan.raw : bodies.get(request);
    const own = raw && answer?.(raw, response?.status ?? 503);
    if (own) return own;
    const help = scan?.help ?? (raw && helpFor(raw));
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
