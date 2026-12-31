// The one help door of the server. Every address that takes words of a person stands behind it.
// `flowRoute` and the chat are behind it already, so a new area needs nothing. Any other address exports
// `takesWords(handler)`, or `noWords(reason, handler)` when nobody writes to it.
// tests/unit/help-once.test.tsx asks every address, and is red when one refuses words of danger without help.
import { crisis, phoneLine } from "../ai/crisis";
import { line } from "../ai/dose";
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

/** What `readWords` read, whole, also when it was over the limit. */
export const heard = (request: Request) => bodies.get(request) ?? null;

/** Everything in a body that a person can have written. Not what the coach or an agent said before. */
function* written(value: unknown): Generator<string> {
  if (typeof value === "string") {
    // Pictures and files are no words.
    if (!/^(?:data:[^\s]*|[\w+/=-]{200,})$/.test(value)) yield value;
  } else if (Array.isArray(value)) {
    for (const item of value) yield* written(item);
  } else if (value && typeof value === "object") {
    if ("role" in value && ["assistant", "system", "tool"].includes(String(value.role))) return;
    for (const item of Object.values(value)) yield* written(item);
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
  let left = MAX_READ;
  for (const text of written(body)) {
    const own = text.split("\n").filter((row) => !phoneLine(row)).join("\n").slice(0, left);
    left -= own.length;
    for (let at = 0; at < own.length; at += PIECE - OVERLAP)
      if (crisis(own.slice(at, at + PIECE))) return line("emergency", own);
    if (left <= 0) break;
  }
  return null;
}

/** The refusal keeps its status and code, so a screen never takes unsaved words for saved. The help line stands in it. */
async function besideRefusal(response: Response, help: string) {
  const body: unknown = await response.clone().json().catch(() => null);
  if (body && typeof body === "object" && "help" in body) return response;
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  if (!headers.get("content-type")?.includes("json")) headers.set("content-type", "application/json");
  return new Response(JSON.stringify({ ...(body && typeof body === "object" ? body : {}), help }), { status: response.status, headers });
}

type Answer = (raw: string) => Response | null;
const kind = Symbol.for("tempo.help-door");

/**
 * Puts help before every refusal of `handler`: length, id, version, limit, session, rights, model, or a failure.
 * What is refused leaves only through here, together with the raw words that came in.
 * `answer`: for an address whose screen shows a reply of its own, like the chat.
 */
export function takesWords<A extends [Request, ...unknown[]]>(
  handler: (...args: A) => Response | Promise<Response>,
  answer?: Answer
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
    if (response && (response.status < 400 || (response.status === 404 && !response.body))) return response;
    const raw = bodies.has(request)
      ? bodies.get(request)
      : await readBodyLimited(request, MAX_UNKNOWN).catch(() => null);
    const own = raw && answer?.(raw);
    if (own) return own;
    const help = raw && helpFor(raw);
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
