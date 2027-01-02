// Link fetching (contract P08, TRD §5 link rules). Server only.
// - https only, default port, no user name or password in the link.
// - Every host is resolved and checked against private, loopback, link-local, metadata and other
//   non-public ranges before connecting, and again after each redirect (3 redirects at most).
// - The connection goes to the addresses that were checked. The name is not looked up a second time,
//   so an answer that changes in between (DNS rebinding) leads nowhere.
// - 10 seconds for the whole fetch, 2 MB at most, only web pages and plain text.
// - No cookies or credentials are sent. Redirects are followed by hand, never by fetch.
// - HTML becomes plain text: scripts, styles and other non-text parts are removed.
import { lookup } from "node:dns/promises";
import { request } from "node:https";
import { isIP } from "node:net";
import { pipeline, Readable } from "node:stream";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";

export const LINK_MAX_BYTES = 2 * 1024 * 1024;
export const LINK_TIMEOUT_MS = 10_000;
export const LINK_MAX_REDIRECTS = 3;
export const LINK_MAX_URL_CHARS = 2048;

export type LinkErrorCode =
  | "bad_url"
  | "not_https"
  | "blocked_address"
  | "dns_failed"
  | "too_many_redirects"
  | "timeout"
  | "too_big"
  | "bad_type"
  | "http_error"
  | "empty"
  | "network";

/** Plain server messages. The screen shows its own copy from the i18n files for each code. */
export const LINK_MESSAGES: Record<LinkErrorCode, string> = {
  bad_url: "That doesn't look like a web link. Check it and try again.",
  not_https: "Only secure links (https://) can be added.",
  blocked_address: "This link points to a private or local address, so it can't be added.",
  dns_failed: "We couldn't find that website. Check the link.",
  too_many_redirects: "This link jumps too many times. Try the link of the final page.",
  timeout: "The page took too long to answer (over 10 seconds).",
  too_big: "This page is too big. The limit is 2 MB.",
  bad_type: "This link is not a web page or a text file, so it can't be read.",
  http_error: "The website didn't send the page. It may be gone or need a sign-in.",
  empty: "We found no text on this page.",
  network: "We couldn't reach that page. Try again in a moment.",
};

export const ALLOWED_LINK_TYPES = new Set([
  "text/html",
  "application/xhtml+xml",
  "text/plain",
  "text/markdown",
]);

export type Resolver = (host: string) => Promise<string[]>;
export type Fetcher = (url: string, init: RequestInit) => Promise<Response>;
/** `connect` makes the sender for the checked addresses of one hop. A `fetcher` stands in for all of them. */
export type LinkDeps = { resolve?: Resolver; fetcher?: Fetcher; connect?: (addresses: readonly string[]) => Fetcher; timeoutMs?: number };

export type LinkResult =
  | {
      ok: true;
      url: string;
      finalUrl: string;
      title: string;
      text: string;
      mime: string;
      size: number;
    }
  | { ok: false; code: LinkErrorCode; message: string };

class LinkStop extends Error {
  constructor(readonly code: LinkErrorCode) {
    super(code);
  }
}

const failure = (code: LinkErrorCode): LinkResult => ({
  ok: false,
  code,
  message: LINK_MESSAGES[code],
});

// ---------- Address checks ----------

/** IPv4 dotted quad to a 32-bit number. Null when it is not one. */
export function parseV4(text: string): number | null {
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(text)) return null;
  const parts = text.split(".").map(Number);
  if (parts.some((p) => p > 255)) return null;
  return ((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3];
}

/** IPv6 text to 8 groups. Accepts `::`, a zone id and a dotted IPv4 tail. Null when invalid. */
export function parseV6(input: string): number[] | null {
  let s = input.toLowerCase();
  if (s.startsWith("[") && s.endsWith("]")) s = s.slice(1, -1);
  const zone = s.indexOf("%");
  if (zone >= 0) s = s.slice(0, zone);
  const halves = s.split("::");
  if (halves.length > 2) return null;
  const parsePart = (part: string): number[] | null => {
    if (part === "") return [];
    const out: number[] = [];
    const groups = part.split(":");
    for (let i = 0; i < groups.length; i++) {
      const g = groups[i];
      if (i === groups.length - 1 && g.includes(".")) {
        const v4 = parseV4(g);
        if (v4 === null) return null;
        out.push(v4 >>> 16, v4 & 0xffff);
        continue;
      }
      if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
      out.push(Number.parseInt(g, 16));
    }
    return out;
  };
  const head = parsePart(halves[0]);
  const tail = halves.length === 2 ? parsePart(halves[1]) : [];
  if (!head || !tail) return null;
  if (halves.length === 1) return head.length === 8 ? head : null;
  const fill = 8 - head.length - tail.length;
  if (fill < 1) return null;
  return [...head, ...Array.from({ length: fill }, () => 0), ...tail];
}

const v4 = (a: number, b: number, c: number, d: number) =>
  ((a << 24) >>> 0) + (b << 16) + (c << 8) + d;

/** Non-public IPv4 ranges: [network, prefix length]. */
const V4_BLOCKED: readonly [number, number][] = [
  [v4(0, 0, 0, 0), 8], // "this network"
  [v4(10, 0, 0, 0), 8], // private
  [v4(100, 64, 0, 0), 10], // carrier-grade NAT
  [v4(127, 0, 0, 0), 8], // loopback
  [v4(169, 254, 0, 0), 16], // link-local, cloud metadata (169.254.169.254)
  [v4(172, 16, 0, 0), 12], // private
  [v4(192, 0, 0, 0), 24], // IETF protocol assignments
  [v4(192, 0, 2, 0), 24], // documentation
  [v4(192, 88, 99, 0), 24], // 6to4 relay
  [v4(192, 168, 0, 0), 16], // private
  [v4(198, 18, 0, 0), 15], // benchmarking
  [v4(198, 51, 100, 0), 24], // documentation
  [v4(203, 0, 113, 0), 24], // documentation
  [v4(224, 0, 0, 0), 4], // multicast
  [v4(240, 0, 0, 0), 4], // reserved and broadcast
];

function isBlockedV4(addr: number): boolean {
  return V4_BLOCKED.some(([net, prefix]) => {
    const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
    return (addr & mask) >>> 0 === net;
  });
}

function isBlockedV6(h: number[]): boolean {
  const tail4 = (a: number, b: number) => ((a << 16) >>> 0) + b;
  const zeros = (from: number, to: number) => h.slice(from, to).every((x) => x === 0);
  if (zeros(0, 6)) return true; // ::, ::1 and the old IPv4-compatible range
  if (zeros(0, 5) && h[5] === 0xffff) return isBlockedV4(tail4(h[6], h[7])); // IPv4-mapped
  if (h[0] === 0x64 && h[1] === 0xff9b && zeros(2, 6)) return isBlockedV4(tail4(h[6], h[7])); // NAT64
  if (h[0] === 0x64 && h[1] === 0xff9b && h[2] === 1) return true; // local NAT64
  if (h[0] === 0x100 && zeros(1, 4)) return true; // discard-only
  if ((h[0] & 0xfe00) === 0xfc00) return true; // unique local, includes fd00:ec2::254 metadata
  if ((h[0] & 0xffc0) === 0xfe80) return true; // link-local
  if ((h[0] & 0xffc0) === 0xfec0) return true; // old site-local
  if ((h[0] & 0xff00) === 0xff00) return true; // multicast
  if (h[0] === 0x2001 && h[1] === 0xdb8) return true; // documentation
  if (h[0] === 0x2001 && h[1] === 0) return true; // Teredo
  if (h[0] === 0x2002) return isBlockedV4(tail4(h[1], h[2])); // 6to4
  return false;
}

/** True for any address that is not plainly public. Anything that does not parse is blocked. */
export function isBlockedAddress(address: string): boolean {
  const four = parseV4(address);
  if (four !== null) return isBlockedV4(four);
  const six = parseV6(address);
  if (six) return isBlockedV6(six);
  return true;
}

// ---------- Link checks ----------

const LOCAL_SUFFIXES = [".localhost", ".local", ".internal", ".home.arpa", ".lan"];

/** The link as a URL, or why it is refused. Does not look anything up. */
export function parseLinkUrl(raw: string): URL | LinkErrorCode {
  const text = raw.trim();
  if (!text || text.length > LINK_MAX_URL_CHARS) return "bad_url";
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return "bad_url";
  }
  if (url.protocol !== "https:") return "not_https";
  if (url.username || url.password) return "bad_url";
  if (url.port && url.port !== "443") return "bad_url";
  const host = hostOf(url);
  if (!host) return "bad_url";
  if (host === "localhost" || LOCAL_SUFFIXES.some((s) => host.endsWith(s))) {
    return "blocked_address";
  }
  url.hash = "";
  return url;
}

function hostOf(url: URL): string {
  return url.hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "");
}

export const resolveHost: Resolver = async (host) =>
  (await lookup(host, { all: true, verbatim: true })).map((a) => a.address);

/** Refuses the host when it is, or resolves to, any non-public address. Gives the addresses it checked. */
async function checkHost(url: URL, resolve: Resolver): Promise<string[]> {
  const host = hostOf(url);
  if (isIP(host)) {
    if (isBlockedAddress(host)) throw new LinkStop("blocked_address");
    return [host];
  }
  let addresses: string[];
  try {
    addresses = await resolve(host);
  } catch {
    throw new LinkStop("dns_failed");
  }
  if (addresses.length === 0) throw new LinkStop("dns_failed");
  if (addresses.some(isBlockedAddress)) throw new LinkStop("blocked_address");
  return addresses;
}

const UNPACK: Record<string, () => NodeJS.ReadWriteStream> = {
  gzip: createGunzip,
  "x-gzip": createGunzip,
  deflate: createInflate,
  br: createBrotliDecompress,
};

/** The answer as fetch gives it. Only the headers that are read here. */
function answerOf(res: Readable & { statusCode?: number; headers: Record<string, unknown> }): Response {
  const status = res.statusCode ?? 0;
  const headers = new Headers();
  for (const name of ["content-type", "content-length", "location"]) {
    const value = res.headers[name];
    if (typeof value === "string") headers.set(name, value);
  }
  if (status === 204 || status === 205 || status === 304) {
    res.resume();
    return new Response(null, { status, headers });
  }
  // Nothing packed is asked for. Some servers send it all the same.
  const packed = String(res.headers["content-encoding"] ?? "identity").trim().toLowerCase();
  const unpack = UNPACK[packed];
  if (!unpack && packed !== "identity" && packed !== "") throw new TypeError("unknown encoding");
  const body = unpack ? (pipeline(res, unpack(), () => {}) as unknown as Readable) : res;
  return new Response(Readable.toWeb(body) as unknown as ReadableStream<Uint8Array>, { status, headers });
}

/**
 * A fetch that connects to these checked addresses and to nothing else. The name in the link stays for the certificate
 * and the Host header. It never follows a redirect: the caller checks the next address first.
 */
export function fetchFrom(addresses: readonly string[]): Fetcher {
  // The older kind first: not every server has a way out for the newer one.
  const found = addresses.map((address) => ({ address, family: isIP(address) })).sort((a, b) => a.family - b.family);
  return (link, init) =>
    new Promise((resolve, reject) => {
      const url = new URL(link);
      const host = hostOf(url);
      const req = request(
        {
          hostname: host,
          port: url.port || 443,
          path: url.pathname + url.search,
          method: init.method,
          headers: { ...Object.fromEntries(new Headers(init.headers)), host: url.host, "accept-encoding": "identity", connection: "close" },
          servername: isIP(host) ? "" : host,
          lookup: (_name, options, done) =>
            options.all ? done(null, found) : done(null, found[0].address, found[0].family),
          // Its own connection, never one that was opened for another address.
          agent: false,
          signal: init.signal ?? undefined,
        },
        (res) => {
          try {
            resolve(answerOf(res));
          } catch (error) {
            req.destroy();
            reject(error);
          }
        }
      );
      req.on("error", reject);
      req.end();
    });
}

// ---------- Body ----------

async function readLimited(res: Response, maxBytes: number): Promise<Uint8Array | null> {
  if (!res.body) return new Uint8Array(0);
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return null;
      }
      parts.push(value);
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // already released
    }
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.byteLength;
  }
  return out;
}

function decodeBody(bytes: Uint8Array, contentType: string): string {
  const label = /charset\s*=\s*"?([\w.:-]+)"?/i.exec(contentType)?.[1] ?? "utf-8";
  try {
    return new TextDecoder(label).decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

// ---------- HTML to text ----------

const NAMED: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  copy: "©",
};

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    if (entity[0] === "#") {
      const hex = entity[1] === "x" || entity[1] === "X";
      const cp = Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
      const valid = cp > 0 && cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff);
      return valid ? String.fromCodePoint(cp) : " ";
    }
    return NAMED[entity.toLowerCase()] ?? match;
  });
}

/** Parts of a page that are never text a person reads. Removed with everything inside them. */
const DROP_TAGS = new Set([
  "script",
  "style",
  "noscript",
  "template",
  "svg",
  "math",
  "iframe",
  "object",
  "embed",
  "canvas",
  "title",
]);
const RAW_TEXT = new Set(["script", "style", "title", "iframe", "noscript", "textarea"]);
/** Never closed in any page, so nothing stands inside. */
const VOID_TAGS = new Set(["embed"]);
/** `<svg/>` is closed by itself in every page, `<script/>` only in XHTML. */
const SELF_CLOSING = new Set(["svg", "math"]);
const BLOCK_TAGS =
  /^<\/?(?:p|div|section|article|main|header|footer|nav|aside|h[1-6]|ul|ol|table|tr|blockquote|pre|figure|figcaption|dl|dt|dd|hr|address|details|summary)\b/i;

function separator(tag: string) {
  if (/^<br\s*\/?>$/i.test(tag)) return "\n";
  if (/^<li\b/i.test(tag)) return "\n\n- ";
  return BLOCK_TAGS.test(tag) ? "\n\n" : " ";
}

/** Read each tag once. An unfinished tag stops at the next "<" and stays visible. */
export function htmlToText(html: string, xhtml = false): { title: string; text: string } {
  const tags = /<!--|<\/?[a-z!?]/gi;
  const containers: string[] = [];
  const open = new Map<string, number>();
  let title: string | undefined;
  let visible = "";
  let at = 0;
  for (let match = tags.exec(html); match; match = tags.exec(html)) {
    if (match[0] === "<!--") {
      if (!containers.length) visible += html.slice(at, match.index) + " ";
      const close = html.indexOf("-->", tags.lastIndex);
      at = tags.lastIndex = close < 0 ? html.length : close + 3;
      continue;
    }

    // Only an attribute value can open a quote. Remember the first possible
    // end so a missing quote cannot swallow a later tag or force a rescan.
    let quote = "";
    let tagEnd = 0;
    let previous = "";
    let cursor = tags.lastIndex;
    for (; cursor < html.length; cursor++) {
      const c = html[cursor];
      if (quote) {
        if (c === quote) quote = "";
        else if (c === ">" && !tagEnd) tagEnd = cursor + 1;
        else if (c === "<" && tagEnd && /[a-z/!?]/i.test(html[cursor + 1]) && !html.startsWith("<!--", cursor)) break;
      } else if (c === "<") break;
      else if (c === ">") {
        tagEnd = ++cursor;
        break;
      } else if ((c === '"' || c === "'") && previous === "=") {
        quote = c;
        tagEnd = 0;
      }
      if (!/\s/.test(c)) previous = c;
    }
    tags.lastIndex = cursor;
    const tag = html.slice(match.index, tagEnd || cursor);
    const name = /^<\/?([^\s/>]+)/.exec(tag)?.[1]?.toLowerCase() ?? "";
    if (!tagEnd && !DROP_TAGS.has(name)) continue;
    if (!containers.length) visible += html.slice(at, match.index);
    if (!tagEnd) {
      at = html.length;
      break;
    }
    at = tagEnd;
    if (!DROP_TAGS.has(name) && name !== "textarea") {
      if (!containers.length) visible += separator(tag);
      continue;
    }
    if (tag.startsWith("</")) {
      // Ignore unmatched closes in constant time. Each open element is popped at most once.
      if (open.get(name)) {
        while (containers.length) {
          const closed = containers.pop()!;
          open.set(closed, (open.get(closed) ?? 1) - 1);
          if (closed === name) break;
        }
      }
      continue;
    }
    if (!containers.length) visible += " ";
    const foreign = open.get("svg") || open.get("math") || SELF_CLOSING.has(name);
    if (VOID_TAGS.has(name) || (tag.endsWith("/>") && (xhtml || foreign))) continue;
    if (!RAW_TEXT.has(name)) {
      containers.push(name);
      open.set(name, (open.get(name) ?? 0) + 1);
      continue;
    }
    const close = new RegExp(`</${name}\\s*>`, "gi");
    close.lastIndex = at;
    const end = close.exec(html);
    if (!containers.length && name === "textarea") visible += html.slice(at, end?.index) + " ";
    if (!containers.length && name === "title" && title === undefined && end) {
      const inner = html.slice(at, end.index).replace(/<[^<>]*>/g, " ");
      title = decodeEntities(inner).replace(/\s+/g, " ").trim();
    }
    at = tags.lastIndex = end ? close.lastIndex : html.length;
  }
  const s = decodeEntities(visible + (containers.length ? "" : html.slice(at)))
    // biome-ignore lint/suspicious/noControlCharactersInRegex: strips control characters on purpose
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ")
    .replace(/\r\n?/g, "\n");
  const text = s
    .split("\n")
    .map((line) => line.replace(/[ \t\u00a0]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { title: title ?? "", text };
}

// ---------- Fetch ----------

const REDIRECTS = new Set([301, 302, 303, 307, 308]);

const REQUEST_HEADERS = {
  accept: "text/html,application/xhtml+xml,text/plain;q=0.9,text/markdown;q=0.9",
  "user-agent": "TempoFlowLinkReader/1.0",
};

async function drop(res: Response) {
  await res.body?.cancel().catch(() => {});
}

/** Fetches one link under the rules above. Never throws. */
export async function fetchLink(raw: string, deps: LinkDeps = {}): Promise<LinkResult> {
  const resolve = deps.resolve ?? resolveHost;
  const connect = deps.connect ?? fetchFrom;
  const first = parseLinkUrl(raw);
  if (typeof first === "string") return failure(first);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deps.timeoutMs ?? LINK_TIMEOUT_MS);
  const deadline = new Promise<never>((_, reject) => {
    controller.signal.addEventListener("abort", () => reject(new LinkStop("timeout")), {
      once: true,
    });
  });
  deadline.catch(() => {});
  const race = <T>(p: Promise<T>) => Promise.race([p, deadline]);

  try {
    let url = first;
    for (let hop = 0; ; hop++) {
      const addresses = await race(checkHost(url, resolve));
      const send = deps.fetcher ?? connect(addresses);
      const res = await race(
        send(url.toString(), {
          method: "GET",
          redirect: "manual",
          credentials: "omit",
          cache: "no-store",
          referrerPolicy: "no-referrer",
          headers: REQUEST_HEADERS,
          signal: controller.signal,
        })
      );
      if (REDIRECTS.has(res.status)) {
        await drop(res);
        if (hop >= LINK_MAX_REDIRECTS) throw new LinkStop("too_many_redirects");
        const location = res.headers.get("location");
        if (!location) throw new LinkStop("http_error");
        let next: URL;
        try {
          next = new URL(location, url);
        } catch {
          throw new LinkStop("bad_url");
        }
        const checked = parseLinkUrl(next.toString());
        if (typeof checked === "string") throw new LinkStop(checked);
        url = checked;
        continue;
      }
      if (!res.ok) {
        await drop(res);
        throw new LinkStop("http_error");
      }
      const contentType = res.headers.get("content-type") ?? "";
      const mime = contentType.split(";")[0].trim().toLowerCase();
      if (!ALLOWED_LINK_TYPES.has(mime)) {
        await drop(res);
        throw new LinkStop("bad_type");
      }
      const declared = Number(res.headers.get("content-length"));
      if (Number.isFinite(declared) && declared > LINK_MAX_BYTES) {
        await drop(res);
        throw new LinkStop("too_big");
      }
      const bytes = await race(readLimited(res, LINK_MAX_BYTES));
      if (!bytes) throw new LinkStop("too_big");
      const decoded = decodeBody(bytes, contentType);
      const page =
        mime === "text/html" || mime === "application/xhtml+xml"
          ? htmlToText(decoded, mime === "application/xhtml+xml")
          : { title: "", text: decoded.replace(/\r\n?/g, "\n").trim() };
      if (!page.text) throw new LinkStop("empty");
      return {
        ok: true,
        url: first.toString(),
        finalUrl: url.toString(),
        title: page.title,
        text: page.text,
        mime,
        size: bytes.byteLength,
      };
    }
  } catch (error) {
    if (error instanceof LinkStop) return failure(error.code);
    if (controller.signal.aborted) return failure("timeout");
    return failure("network");
  } finally {
    clearTimeout(timer);
    // Whatever is still open is closed, also a page that was not read to its end.
    controller.abort();
  }
}
