// Uploads (contract P07): POST /api/sources/upload. One file per request, 10 MB at most.
// The file is read in memory, cut into chunks and stored with `source_store`
// (insforge/migrations/20261221040000_tempo-sources.sql). The raw file is never stored.
import type { NextRequest } from "next/server";
import { isChatId } from "../../conversationHistory";
import { chunkText } from "../../sources/chunk";
import {
  cleanName,
  extensionOf,
  extractSource,
  MAX_UPLOAD_BYTES,
  type SourceKind,
  type SourceStatus,
  UPLOAD_MESSAGES,
  type UploadErrorCode,
} from "../../sources/extract";
import type { PdfResult } from "../../sources/readers/pdf";
import { owner, type Rpc, reply, rpc } from "./connect";

/** Room for the multipart wrapping around a 10 MB file. */
const FORM_OVERHEAD_BYTES = 64 * 1024;

export type PdfReading = Omit<Extract<PdfResult, { ok: true }>, "ok" | "chunks">;

export type UploadedSource = {
  reading?: PdfReading;
  id: string;
  name: string;
  kind: SourceKind;
  status: SourceStatus;
  chunks: number;
};

export type UploadReply =
  | { source: UploadedSource }
  | { error: string; code: UploadErrorCode | "pdf" | "unavailable" };

const STATUS: Record<UploadErrorCode | "pdf" | "unavailable", number> = {
  pdf: 422,
  too_big: 413,
  empty: 400,
  bad_type: 415,
  not_supported: 415,
  bad_text: 415,
  unavailable: 503,
};

/** Reads the body as bytes, up to `maxBytes`. Null when it is larger or breaks off. */
export async function readBytesLimited(
  request: Request,
  maxBytes: number
): Promise<Uint8Array<ArrayBuffer> | null> {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) return null;
  if (!request.body) return new Uint8Array(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(new ArrayBuffer(total));
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

/** Checks one file and stores its text. Nothing is stored when the file is refused. */
export async function uploadOp(
  u: string,
  file: { name: string; size: number; type: string; bytes: Uint8Array },
  chatId: string | null,
  db: Rpc
): Promise<UploadReply> {
  const name = cleanName(file.name);
  if (!name) return { error: UPLOAD_MESSAGES.bad_type, code: "bad_type" };
  let reading: PdfReading | undefined;
  let chunks: string[] | Extract<PdfResult, { ok: true }>["chunks"];
  let kind: SourceKind;
  let status: SourceStatus;
  if (extensionOf(name) === "pdf") {
    const { readPdf } = await import("../../sources/readers/pdf");
    const result = await readPdf(file);
    if (!result.ok) {
      return { error: result.message, code: result.code === "too_big" ? "too_big" : "pdf" };
    }
    const { read, total, skipped, partial, stop, last } = result;
    reading = { read, total, skipped, partial, stop, last };
    chunks = result.chunks;
    kind = "pdf";
    status = "ready";
  } else {
    const found = extractSource(name, file.size, file.bytes);
    if (!found.ok) return { error: found.message, code: found.code };
    ({ kind, status } = found);
    chunks = status === "ready" ? chunkText(found.text) : [];
    if (status === "ready" && chunks.length === 0) {
      return { error: UPLOAD_MESSAGES.empty, code: "empty" };
    }
  }
  try {
    const row = await db("source_store", {
      u,
      op: "add",
      a: {
        name,
        kind,
        mime: file.type.slice(0, 120) || null,
        size: file.size,
        status,
        conversation_id: chatId,
        chunks,
        ...(reading && { reading }),
      },
    });
    if (typeof row.id !== "string") throw Error("Unavailable");
    return {
      source: { id: row.id, name, kind, status, chunks: chunks.length, ...(reading && { reading }) },
    };
  } catch {
    return { error: "That file didn't upload. Try again in a moment.", code: "unavailable" };
  }
}

/** POST /api/sources/upload. Same guards as /api/chat, but the body is multipart form data. */
export async function sourcesUploadRoute(request: NextRequest, db: Rpc = rpc, identity = owner) {
  if (
    request.headers.get("x-tempo-session") !== "1" ||
    request.headers.get("sec-fetch-site") === "cross-site" ||
    !request.headers.get("content-type")?.startsWith("multipart/form-data")
  )
    return reply({}, 403);
  try {
    const u = await identity(request);
    if (!u) return reply({}, 403);
    const bytes = await readBytesLimited(request, MAX_UPLOAD_BYTES + FORM_OVERHEAD_BYTES);
    if (!bytes) return reply({ error: UPLOAD_MESSAGES.too_big, code: "too_big" }, 413);
    const form = await new Response(bytes, {
      headers: { "content-type": request.headers.get("content-type") ?? "" },
    }).formData();
    const action = form.get("action");
    if (action) {
      const id = form.get("id");
      if (!isChatId(id)) return reply({}, 400);
      const a: Record<string, unknown> = { id };
      if (action === "passage") {
        const chunkId = form.get("chunkId");
        const page = Number(form.get("page"));
        const ord = Number(form.get("ord"));
        if (!isChatId(chunkId) || !Number.isInteger(page) || page < 1 ||
            !form.has("ord") || !Number.isInteger(ord) || ord < 0) return reply({}, 400);
        Object.assign(a, { chunkId, page, ord });
      } else if (action === "remove" && form.get("confirmed") === "yes") {
        a.confirmed = true;
      } else if (action !== "archive" && action !== "restore") {
        return reply({}, 400);
      }
      return reply(await db("source_store", { u, op: action, a }));
    }
    const file = form.get("file");
    if (!file || typeof file === "string") return reply({}, 400);
    if (extensionOf(cleanName(file.name)) === "pdf" && form.get("confirmed") !== "yes") {
      return reply({ error: "Confirm before reading this PDF.", code: "pdf" }, 400);
    }
    const chatValue = form.get("chatId");
    const chatId = typeof chatValue === "string" && isChatId(chatValue) ? chatValue : null;
    const out = await uploadOp(
      u,
      {
        name: file.name,
        size: file.size,
        type: file.type,
        bytes: new Uint8Array(await file.arrayBuffer()),
      },
      chatId,
      db
    );
    return reply(out, "code" in out ? STATUS[out.code] : 200);
  } catch {
    return reply({}, 503);
  }
}
