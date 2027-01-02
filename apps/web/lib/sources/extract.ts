// Uploads (contract P07): decide what a file is and get its text. Pure, no I/O.
// TXT and Markdown are read. Images are kept as a "not read yet" source (P1 reads them).
// PDF and Word: no parser has passed the licence rule yet, so they get a plain "not supported yet".
// The raw file is never kept: callers store only the name, type, size and the text.

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const MAX_NAME_CHARS = 200;

export type SourceKind = "text" | "markdown" | "image";
export type SourceStatus = "ready" | "not_read";
export type UploadErrorCode = "too_big" | "empty" | "bad_type" | "not_supported" | "bad_text";

/** Plain server messages. The screen shows its own copy from the i18n files for each code. */
export const UPLOAD_MESSAGES: Record<UploadErrorCode, string> = {
  too_big: "This file is too big. The limit is 10 MB.",
  empty: "This file is empty.",
  bad_type: "This file type is not supported. Try a .txt or .md file.",
  not_supported:
    "PDF and Word files are not supported yet. Save it as .txt or .md, or paste the text.",
  bad_text: "This file is not plain text we can read. Try a .txt or .md file.",
};

export type Extracted =
  | { ok: true; kind: SourceKind; status: SourceStatus; text: string }
  | { ok: false; code: UploadErrorCode; message: string };

const TEXT_EXT = new Set(["txt", "text"]);
const MD_EXT = new Set(["md", "markdown"]);
const IMAGE_EXT = new Set(["png", "jpg", "jpeg", "gif", "webp"]);
const LATER_EXT = new Set(["pdf", "doc", "docx"]);

const fail = (code: UploadErrorCode): Extracted => ({
  ok: false,
  code,
  message: UPLOAD_MESSAGES[code],
});

/** File name without folders or control characters. */
function baseName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  // biome-ignore lint/suspicious/noControlCharactersInRegex: strips control characters on purpose
  return base.replace(/[\u0000-\u001f\u007f]/g, "").trim();
}
/** The same, cut to 200 characters. */
export function cleanName(name: string): string {
  const base = baseName(name);
  if (base.length <= MAX_NAME_CHARS) return base;
  const dot = base.lastIndexOf(".");
  const suffix = dot > 0 ? base.slice(dot) : "";
  if (suffix.length >= MAX_NAME_CHARS) return base.slice(-MAX_NAME_CHARS);
  return base.slice(0, MAX_NAME_CHARS - suffix.length) + suffix;
}

export function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

function startsWith(bytes: Uint8Array, sig: number[], at = 0): boolean {
  return sig.every((b, i) => bytes[at + i] === b);
}

/** Checks the first bytes, so a renamed file is not taken for an image. */
export function looksLikeImage(ext: string, bytes: Uint8Array): boolean {
  if (ext === "png") return startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (ext === "jpg" || ext === "jpeg") return startsWith(bytes, [0xff, 0xd8, 0xff]);
  if (ext === "gif") return startsWith(bytes, [0x47, 0x49, 0x46, 0x38]);
  if (ext === "webp")
    return (
      startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)
    );
  return false;
}

/** UTF-8 text with no NUL bytes. A leading BOM is dropped and line ends become \n. */
export function decodeText(bytes: Uint8Array): string | null {
  if (bytes.includes(0)) return null;
  try {
    const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes);
    return text.replace(/\r\n?/g, "\n");
  } catch {
    return null;
  }
}

/** What the file is, and its text when it can be read. Size is checked first. */
export function extractSource(name: string, size: number, bytes: Uint8Array): Extracted {
  if (size > MAX_UPLOAD_BYTES || bytes.byteLength > MAX_UPLOAD_BYTES) return fail("too_big");
  if (size === 0 || bytes.byteLength === 0) return fail("empty");
  const ext = extensionOf(baseName(name));
  if (LATER_EXT.has(ext)) return fail("not_supported");
  if (IMAGE_EXT.has(ext)) {
    return looksLikeImage(ext, bytes)
      ? { ok: true, kind: "image", status: "not_read", text: "" }
      : fail("bad_type");
  }
  if (TEXT_EXT.has(ext) || MD_EXT.has(ext)) {
    const text = decodeText(bytes);
    if (text === null) return fail("bad_text");
    if (!text.trim()) return fail("empty");
    return { ok: true, kind: MD_EXT.has(ext) ? "markdown" : "text", status: "ready", text };
  }
  return fail("bad_type");
}
