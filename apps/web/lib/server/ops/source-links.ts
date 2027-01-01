// Link fetching (contract P08): POST /api/sources/link with JSON {url, chatId?}.
// The page is fetched under the rules in lib/sources/fetch-link.ts, cut into chunks and stored
// with `source_link_store` (insforge/migrations/20261221050000_tempo-source-links.sql), which also
// stores the source in the same transaction. A refused or failed fetch is saved as a `failed`
// link with its reason code, and nothing else is stored.
import type { NextRequest } from "next/server";
import { isChatId } from "../../conversationHistory";
import { ChunkLimit, chunkText } from "../../sources/chunk";
import {
  fetchLink,
  LINK_MAX_URL_CHARS,
  LINK_MESSAGES,
  type LinkDeps,
  type LinkErrorCode,
} from "../../sources/fetch-link";
import { owner, type Rpc, reply, rpc } from "./connect";
import { readBytesLimited } from "./sources";

const BODY_MAX_BYTES = 8 * 1024;
const NAME_MAX_CHARS = 200;

export type LinkedSource = {
  id: string;
  linkId: string;
  name: string;
  kind: "text" | "markdown";
  status: "ready";
  chunks: number;
  url: string;
};

export type LinkReply =
  | { source: LinkedSource }
  | {
      error: string;
      code: LinkErrorCode | "unavailable";
      link: { id: string; status: "failed" } | null;
    };

const STATUS: Record<LinkErrorCode | "unavailable", number> = {
  bad_url: 400,
  not_https: 400,
  blocked_address: 400,
  dns_failed: 422,
  too_many_redirects: 422,
  timeout: 504,
  too_big: 413,
  bad_type: 415,
  http_error: 422,
  empty: 422,
  network: 502,
  unavailable: 503,
};

function cleanLine(text: string, limit = NAME_MAX_CHARS): string {
  return (
    text
      // biome-ignore lint/suspicious/noControlCharactersInRegex: strips control characters on purpose
      .replace(/[\u0000-\u001f\u007f]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, limit)
  );
}

/** The page title, or the site and path when the page has no title. */
export function linkName(title: string, url: string): string {
  const fromTitle = cleanLine(title);
  if (fromTitle) return fromTitle;
  try {
    const u = new URL(url);
    return cleanLine(`${u.hostname}${u.pathname === "/" ? "" : u.pathname}`) || "Link";
  } catch {
    return "Link";
  }
}

async function saveFailed(
  u: string,
  rawUrl: string,
  code: LinkErrorCode,
  chatId: string | null,
  db: Rpc
): Promise<{ id: string; status: "failed" } | null> {
  const url = cleanLine(rawUrl.slice(0, LINK_MAX_URL_CHARS * 2), LINK_MAX_URL_CHARS);
  if (!url) return null;
  try {
    const row = await db("source_link_store", {
      u,
      op: "add",
      a: { url, status: "failed", error_code: code, conversation_id: chatId },
    });
    return typeof row.id === "string" ? { id: row.id, status: "failed" } : null;
  } catch {
    return null;
  }
}

/** Fetches one link and stores it. A failed fetch is saved as a failed link. */
export async function linkOp(
  u: string,
  rawUrl: string,
  chatId: string | null,
  db: Rpc,
  deps: LinkDeps = {}
): Promise<LinkReply> {
  const got = await fetchLink(rawUrl, deps);
  if (!got.ok) {
    return {
      error: got.message,
      code: got.code,
      link: await saveFailed(u, rawUrl, got.code, chatId, db),
    };
  }
  let chunks: string[];
  try {
    chunks = chunkText(got.text);
  } catch (error) {
    if (!(error instanceof ChunkLimit)) throw error;
    return { error: error.message, code: "too_big", link: await saveFailed(u, rawUrl, "too_big", chatId, db) };
  }
  if (chunks.length === 0) {
    return {
      error: LINK_MESSAGES.empty,
      code: "empty",
      link: await saveFailed(u, rawUrl, "empty", chatId, db),
    };
  }
  const kind = got.mime === "text/markdown" ? "markdown" : "text";
  const name = linkName(got.title, got.finalUrl);
  try {
    const row = await db("source_link_store", {
      u,
      op: "add",
      a: {
        url: got.url,
        final_url: got.finalUrl,
        status: "ready",
        conversation_id: chatId,
        source: { name, kind, mime: got.mime, size: got.size, status: "ready", chunks },
      },
    });
    if (typeof row.id !== "string" || typeof row.source_id !== "string") {
      throw Error("Unavailable");
    }
    return {
      source: {
        id: row.source_id,
        linkId: row.id,
        name,
        kind,
        status: "ready",
        chunks: chunks.length,
        url: got.finalUrl,
      },
    };
  } catch {
    return {
      error: "That link didn't save. Try again in a moment.",
      code: "unavailable",
      link: null,
    };
  }
}

/** POST /api/sources/link. Same guards as the upload route, but the body is a small JSON object. */
export async function sourcesLinkRoute(
  request: NextRequest,
  db: Rpc = rpc,
  identity = owner,
  deps: LinkDeps = {}
) {
  if (
    request.headers.get("x-tempo-session") !== "1" ||
    request.headers.get("sec-fetch-site") === "cross-site" ||
    !request.headers.get("content-type")?.startsWith("application/json")
  )
    return reply({}, 403);
  try {
    const u = await identity(request);
    if (!u) return reply({}, 403);
    const bytes = await readBytesLimited(request, BODY_MAX_BYTES);
    if (!bytes) return reply({ error: LINK_MESSAGES.bad_url, code: "bad_url", link: null }, 413);
    let body: { url?: unknown; chatId?: unknown } | null;
    try {
      body = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      return reply({}, 400);
    }
    const url = body?.url;
    if (typeof url !== "string" || !url.trim()) {
      return reply({ error: LINK_MESSAGES.bad_url, code: "bad_url", link: null }, 400);
    }
    const chatValue = body?.chatId;
    const chatId = typeof chatValue === "string" && isChatId(chatValue) ? chatValue : null;
    const out = await linkOp(u, url, chatId, db, deps);
    return reply(out, "code" in out ? STATUS[out.code] : 200);
  } catch {
    return reply({}, 503);
  }
}
