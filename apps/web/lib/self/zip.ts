// Reads the .md and .txt files of a ZIP. RAM-ONLY: in the browser's memory, never on a disk and never sent.
// The same checks as the skills upload on the server (lib/server/ops/skills.ts), with the browser's own inflate.
/** pack: the same for all files of one ZIP. */
export type Doc = { name: string; text: string; pack?: string };

export const MAX_BYTES = 4_000_000;
const MAX_FILES = 500;

export class FileError extends Error {}
const refuse = (why: string): never => {
  throw new FileError(why);
};
const BROKEN = "This ZIP can’t be read.";

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crc32(bytes: Uint8Array) {
  let c = 0xffffffff;
  for (const byte of bytes) c = CRC[(c ^ byte) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Stops as soon as more comes out than may, so a small ZIP cannot fill the memory. */
async function inflate(input: Uint8Array<ArrayBuffer>, most: number): Promise<Uint8Array> {
  const reader = new Blob([input]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read().catch(() => refuse(BROKEN));
    if (done) break;
    size += value.length;
    if (size > most) {
      void reader.cancel().catch(() => {});
      refuse("The files in this ZIP are too big. The most is 4 MB.");
    }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

export function decode(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return refuse("This file is not plain text.");
  }
}

export async function unzip(bytes: Uint8Array<ArrayBuffer>): Promise<Doc[]> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  try {
    let end = bytes.length - 22;
    const first = Math.max(0, end - 65535);
    while (end >= first && view.getUint32(end, true) !== 0x06054b50) end--;
    if (end < first) refuse(BROKEN);
    const count = view.getUint16(end + 10, true);
    let at = view.getUint32(end + 16, true);
    let left = MAX_BYTES;
    const docs: Doc[] = [];
    for (let i = 0; i < count; i++) {
      if (view.getUint32(at, true) !== 0x02014b50) refuse(BROKEN);
      const flags = view.getUint16(at + 8, true);
      const method = view.getUint16(at + 10, true);
      const checksum = view.getUint32(at + 16, true);
      const size = view.getUint32(at + 20, true);
      const length = view.getUint16(at + 28, true);
      const offset = view.getUint32(at + 42, true);
      const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + length));
      at += 46 + length + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
      if (!/\.(?:md|txt)$/i.test(name) || /(?:^|\/)(?:__MACOSX\/|\.)/.test(name)) continue;
      if (flags & 1) refuse("This ZIP has a password. Take it off and try again.");
      if (docs.length >= MAX_FILES) refuse("This ZIP has too many files. The most is 500.");
      if (view.getUint32(offset, true) !== 0x04034b50) refuse(BROKEN);
      const start = offset + 30 + view.getUint16(offset + 26, true) + view.getUint16(offset + 28, true);
      if (start + size > end) refuse(BROKEN);
      const input = bytes.subarray(start, start + size);
      const data = method === 8 ? await inflate(input, left) : method === 0 ? input : refuse(BROKEN);
      left -= data.length;
      if (left < 0 || crc32(data) !== checksum) refuse(BROKEN);
      docs.push({ name, text: decode(data) });
    }
    if (!docs.length) refuse("There is no .md or .txt file in this ZIP.");
    return docs;
  } catch (error) {
    // A cut-off file ends in a read past its end.
    if (error instanceof FileError) throw error;
    return refuse(BROKEN);
  }
}

/** The texts of one chosen file: itself, or everything readable in a ZIP. */
export async function readFile(file: File): Promise<Doc[]> {
  if (file.size > MAX_BYTES) refuse("This file is too big. The most is 4 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (/\.zip$/i.test(file.name)) return unzip(bytes);
  if (!/\.(?:md|txt)$/i.test(file.name)) refuse("Choose .md, .txt or .zip files.");
  return [{ name: file.name, text: decode(bytes) }];
}
