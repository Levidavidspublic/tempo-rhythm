import { getDocument, type PDFPageProxy, type TextItem } from "unpdf/pdfjs";
import { chunkText, MAX_CHUNKS } from "../chunk";
import { MAX_UPLOAD_BYTES, UPLOAD_MESSAGES } from "../extract";

export const MAX_PDF_PAGES = 2500;
export const MAX_PDF_PAGE_CHARS = 60000;

type Stop = { page: number; reason: "page_count" | "page_size" | "chunk_count" | "page_error" };
type Location = { page: number; ord: number };
const messages = {
  too_big: UPLOAD_MESSAGES.too_big,
  empty: UPLOAD_MESSAGES.empty,
  unsupported: "Choose a supported PDF with readable text.",
  invalid_pdf: "This PDF could not be read. Try exporting it again.",
  no_text: "This PDF has no readable text. Try a PDF with selectable text.",
  limit: "This PDF reached the reading limit before any text could be kept. Try a smaller PDF.",
};

export type PdfResult =
  | { ok: false; code: keyof typeof messages; message: string }
  | {
      ok: true;
      total: number;
      read: number;
      skipped: number[];
      partial: boolean;
      stop: Stop | null;
      last: Location;
      chunks: (Location & { text: string })[];
    };

function fail(code: keyof typeof messages): PdfResult {
  return { ok: false, code, message: messages[code] };
}

// Stream one page. Never present an incomplete page as a blank or a full read.
async function pageText(page: PDFPageProxy): Promise<string | null> {
  const stream: ReadableStream<{ items: TextItem[] }> = page.streamTextContent();
  const reader = stream.getReader();
  let text = "";
  let items = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return text.trim();
      for (const item of value.items) {
        if (++items > MAX_PDF_PAGE_CHARS || text.length + item.str.length + Number(item.hasEOL) > MAX_PDF_PAGE_CHARS) {
          await reader.cancel(new Error("Page text limit reached"));
          return null;
        }
        text += item.str;
        if (item.hasEOL) text += "\n";
      }
    }
  } finally {
    reader.releaseLock();
  }
}

/** Server only. One-based physical pages, zero-based global passage ordinals. */
export async function readPdf(file: { size: number; bytes: Uint8Array }): Promise<PdfResult> {
  const { size, bytes } = file;
  if (size > MAX_UPLOAD_BYTES || bytes.length > MAX_UPLOAD_BYTES) return fail("too_big");
  if (!size || !bytes.length) return fail("empty");
  if (!/^%PDF-(1\.[0-7]|2\.0)[\r\n]/.test(new TextDecoder().decode(bytes.subarray(0, 9)))) {
    return fail("unsupported");
  }

  try {
    const task = getDocument({
      data: new Uint8Array(bytes),
      disableFontFace: true,
      useSystemFonts: true,
      useWorkerFetch: false,
      useWasm: false,
      enableXfa: false,
      isOffscreenCanvasSupported: false,
      isImageDecoderSupported: false,
      stopAtErrors: true,
      verbosity: 0,
    });
    try {
      const document = await task.promise;
      const total = document.numPages;
      const chunks: (Location & { text: string })[] = [];
      const skipped: number[] = [];
      let read = 0;
      let stop: Stop | null = null;
      for (let page = 1; page <= total; page++) {
        if (page > MAX_PDF_PAGES) {
          stop = { page, reason: "page_count" };
          break;
        }
        let text: string | null;
        try {
          const proxy = await document.getPage(page);
          try {
            text = await pageText(proxy);
          } finally {
            proxy.cleanup();
          }
        } catch {
          stop = { page, reason: "page_error" };
          break;
        }
        if (text === null) {
          stop = { page, reason: "page_size" };
          break;
        }
        if (!text) {
          skipped.push(page);
          continue;
        }
        // At 60k characters, joining blocks below 80 characters keeps a single
        // page below chunkText's 2,000-piece cap. Probe the next actual piece.
        for (const piece of chunkText(text)) {
          if (chunks.length === MAX_CHUNKS) {
            stop = { page, reason: "chunk_count" };
            break;
          }
          chunks.push({ page, ord: chunks.length, text: piece });
        }
        if (stop) break;
        read++;
      }
      const last = chunks.at(-1);
      if (!last) return fail(!stop ? "no_text" : stop.reason === "page_error" ? "invalid_pdf" : "limit");
      return {
        ok: true,
        total,
        read,
        skipped,
        partial: stop !== null,
        stop,
        last: { page: last.page, ord: last.ord },
        chunks,
      };
    } finally {
      await task.destroy();
    }
  } catch (error) {
    return fail(error instanceof Error && error.name === "PasswordException" ? "unsupported" : "invalid_pdf");
  }
}
