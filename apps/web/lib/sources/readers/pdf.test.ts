import assert from "node:assert/strict";
import { test } from "node:test";
import { CHUNK_MAX_CHARS, MAX_CHUNKS } from "../chunk";
import { MAX_UPLOAD_BYTES } from "../extract";
import { MAX_PDF_PAGE_CHARS, MAX_PDF_PAGES, readPdf } from "./pdf";

// ASCII-only fixtures. Offsets and stream lengths are byte counts. No external files.
function pdf(pages: string[]) {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${4 + 2 * i} 0 R`).join(" ")}] >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  for (const text of pages) {
    // Keep even the boundary cases inside the media box. PDF.js clips off-page glyphs.
    const scale = Math.min(100, 4000 / text.length);
    const runs = text.match(/.{1,10000}/g)?.map((run) => `(${run}) Tj`).join(" ");
    const content = text ? `BT /F1 12 Tf ${scale} Tz 40 700 Td ${runs} ET` : "";
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${objects.length + 2} 0 R >>`,
      `<< /Length ${content.length} >>\nstream\n${content}\nendstream`
    );
  }
  let body = "%PDF-1.7\n";
  let table = "0000000000 65535 f \n";
  for (const [i, object] of objects.entries()) {
    table += `${String(body.length).padStart(10, "0")} 00000 n \n`;
    body += `${i + 1} 0 obj\n${object}\nendobj\n`;
  }
  return input(`${body}xref\n0 ${objects.length + 1}\n${table}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${body.length}\n%%EOF\n`);
}

function input(value: string) {
  const bytes = new TextEncoder().encode(value);
  return { size: bytes.length, bytes };
}

test("all twelve physical pages have independent passages, including page nine", async () => {
  const pages = Array.from({ length: 12 }, (_, i) => `Passage number ${i + 1}`);
  const file = pdf(pages);
  const result = await readPdf(file);
  assert(result.ok);
  assert.equal(result.total, 12);
  assert.equal(result.read, 12);
  assert.deepEqual(result.skipped, []);
  assert.equal(result.partial, false);
  assert.deepEqual(result.chunks, pages.map((text, ord) => ({ page: ord + 1, ord, text })));
  assert.equal(result.chunks[8].text, "Passage number 9");
  assert.equal(file.bytes.length, file.size);
});

test("leading, middle and trailing empty pages retain physical positions", async () => {
  const result = await readPdf(pdf(["", "Second", "", "Fourth", ""]));
  assert(result.ok);
  assert.equal(result.total, 5);
  assert.equal(result.read, 2);
  assert.deepEqual(result.skipped, [1, 3, 5]);
  assert.deepEqual(result.chunks.map((c) => c.page), [2, 4]);
  assert.equal(result.partial, false);
});

test("textless pages and whitespace produce a clear no-text outcome", async () => {
  const result = await readPdf(pdf(["", "   "]));
  assert(!result.ok);
  assert.equal(result.code, "no_text");
  assert.match(result.message, /no readable text/i);
});

test("empty, malformed and unsupported input are distinct from no text", async () => {
  for (const [file, code] of [
    [input(""), "empty"],
    [input("not a PDF"), "unsupported"],
    [input("%PDF-1.7\nbroken\n%%EOF"), "invalid_pdf"],
    [input("%PDF-3.0\n%%EOF"), "unsupported"],
    [{ ...pdf(["tiny"]), size: MAX_UPLOAD_BYTES + 1 }, "too_big"],
    [{ size: 1, bytes: new Uint8Array(MAX_UPLOAD_BYTES + 1) }, "too_big"],
  ] as const) {
    const result = await readPdf(file);
    assert(!result.ok);
    assert.equal(result.code, code);
  }
});

test("a page at the character limit fits, a longer page stops before that page", async () => {
  const full = "a".repeat(MAX_PDF_PAGE_CHARS);
  const result = await readPdf(pdf([full, `${full}b`, "Later"]));
  assert(result.ok);
  assert.equal(result.chunks.map((c) => c.text).join(""), full);
  assert(result.chunks.every((c) => c.text.length <= CHUNK_MAX_CHARS));
  assert.equal(result.read, 1);
  assert.equal(result.partial, true);
  assert.equal(result.stop?.reason, "page_size");
  assert.equal(result.stop?.page, 2);
  assert.deepEqual(result.last, { page: 1, ord: result.chunks.length - 1 });
});

test("page ceiling reports the unread tail even when earlier pages are empty", async () => {
  const result = await readPdf(pdf(["Start", ...Array(MAX_PDF_PAGES).fill("")]));
  assert(result.ok);
  assert.equal(result.total, MAX_PDF_PAGES + 1);
  assert.equal(result.stop?.reason, "page_count");
  assert.equal(result.skipped.length, MAX_PDF_PAGES - 1);
  assert.deepEqual(result.last, { page: 1, ord: 0 });
});

test("only an actual extra piece cuts off the book, even mid-page", async () => {
  const first = Array(MAX_CHUNKS - 1).fill("First");
  const exact = await readPdf(pdf([...first, "Last", ""]));
  assert(exact.ok);
  assert.equal(exact.chunks.length, MAX_CHUNKS);
  assert.equal(exact.partial, false);
  assert.deepEqual(exact.skipped, [MAX_CHUNKS + 1]);
  const over = await readPdf(pdf([...first, "z".repeat(CHUNK_MAX_CHARS + 1)]));
  assert(over.ok);
  assert.equal(over.chunks.length, MAX_CHUNKS);
  assert.equal(over.read, MAX_CHUNKS - 1);
  assert.equal(over.partial, true);
  assert.equal(over.stop?.reason, "chunk_count");
  assert.deepEqual(over.last, { page: MAX_CHUNKS, ord: MAX_CHUNKS - 1 });
  assert.equal(over.chunks[MAX_CHUNKS - 1].text.length, CHUNK_MAX_CHARS);
});
