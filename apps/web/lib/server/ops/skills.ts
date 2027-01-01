import { inflateRawSync } from "node:zlib";
import { crc32 } from "node:zlib";
import type { Input, Rpc } from "./connect";

const max = 131072;
/** What one import may hold, all its files together. */
const most = { docs: 500, bytes: 4000000 };
function invalid(): never {
  throw Error("Invalid skill");
}
const decoder = new TextDecoder("utf-8", { fatal: true });

function decodeDocument(bytes: Buffer, left: typeof most) {
  if (!left.docs || bytes.length > left.bytes) invalid();
  left.docs--;
  left.bytes -= bytes.length;
  return decoder.decode(bytes);
}

// No files are extracted to disk. Bound both compressed input and actual inflation.
// `left` is what the whole import may still take. Every ZIP of it takes from the same.
function unzip(buf: Buffer, left: typeof most) {
  let end = buf.length - 22;
  const earliest = Math.max(0, end - 65535);
  for (; end >= earliest; end--) {
    if (buf.readUInt32LE(end) !== 0x06054b50 || end + 22 + buf.readUInt16LE(end + 20) !== buf.length) continue;
    const count = buf.readUInt16LE(end + 10);
    if (count === buf.readUInt16LE(end + 8) && count <= 4096 &&
        buf.readUInt32LE(end + 16) + Math.max(count * 46, buf.readUInt32LE(end + 12)) <= end) break;
  }
  if (end < earliest) invalid();
  let at = buf.readUInt32LE(end + 16);
  const docs: string[] = [];
  for (let i = 0; i < buf.readUInt16LE(end + 10); i++) {
    if (buf.readUInt32LE(at) !== 0x02014b50) invalid();
    const length = buf.readUInt16LE(at + 28);
    const path = decoder.decode(buf.subarray(at + 46, at + 46 + length));
    const offset = buf.readUInt32LE(at + 42);
    const size = buf.readUInt32LE(at + 20);
    const method = buf.readUInt16LE(at + 10);
    const checksum = buf.readUInt32LE(at + 16);
    const flags = buf.readUInt16LE(at + 8);
    at += 46 + length + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32);
    if (!/(^|\/)SKILL\.md$/i.test(path) || path.startsWith("__MACOSX/")) continue;
    if (
      flags & 1 ||
      path.includes("..") ||
      path.startsWith("/") ||
      path.includes("\\") ||
      buf.readUInt32LE(offset) !== 0x04034b50 ||
      !left.docs
    )
      invalid();
    const start = offset + 30 + buf.readUInt16LE(offset + 26) + buf.readUInt16LE(offset + 28);
    if (start + size > end) invalid();
    const input = buf.subarray(start, start + size);
    const doc =
      method === 8
        ? inflateRawSync(input, { maxOutputLength: Math.max(1, Math.min(max, left.bytes)) })
        : method === 0
          ? input
          : invalid();
    if (doc.length > max || crc32(doc) !== checksum) invalid();
    docs.push(decodeDocument(doc, left));
  }
  return docs;
}

function parse(raw: string) {
  const doc = raw.replace(/\r\n/g, "\n");
  const parts = /^---[ \t]*\n([\s\S]+?)\n---[ \t]*\n([\s\S]+)$/.exec(doc);
  if (!parts || doc.length > max) invalid();
  function field(key: string) {
    const lines = parts?.[1].split("\n") ?? [];
    const index = lines.findIndex((line) => line.startsWith(key + ":"));
    if (index < 0) invalid();
    let value = lines[index]
      .slice(key.length + 1)
      .trim()
      .replace(/^[>|][-+]?$/, "");
    for (const line of lines.slice(index + 1)) {
      if (/^\S/.test(line)) break;
      value += " " + line.trim();
    }
    return value.trim().replace(/^(['"])(.*)\1$/, "$2");
  }
  return { name: field("name"), description: field("description"), body: parts[2].trim() };
}
const words = (s: string) =>
  s
    .toLowerCase()
    .match(/[\p{L}\p{N}]{3,}/gu)
    ?.filter(
      (w) => !["the", "for", "and", "with", "this", "use", "when", "you", "can", "from"].includes(w)
    ) ?? [];

export async function skills(u: string, a: Input, db: Rpc) {
  const run = (op: string, input: Input = {}) => db("connect_library", { u, op, a: input });
  if (a.op === "list") return run("list");
  if (a.op === "toggle" && typeof a.enabled === "boolean")
    return run("toggle", { id: a.id, enabled: a.enabled });
  if (a.op === "remove") return run("remove", { id: a.id });
  if (a.op === "import" && Array.isArray(a.files)) {
    const left = { ...most };
    const docs = a.files.flatMap((file) => {
      if (typeof file.name !== "string" || typeof file.data !== "string") invalid();
      if (!left.docs && /\.md$/i.test(file.name)) invalid();
      const bytes = Buffer.from(file.data, "base64");
      if (/\.zip$/i.test(file.name)) return unzip(bytes, left);
      if (!/\.md$/i.test(file.name)) invalid();
      return [decodeDocument(bytes, left)];
    });
    if (!docs.length) invalid();
    return run("import", { items: docs.map(parse) });
  }
  if (a.op === "coach" && typeof a.text === "string" && a.text.length <= 20000) {
    const task = new Set(words(a.text));
    const { items } = await run("index");
    if (!Array.isArray(items)) invalid();
    let score = 0;
    let chosen: Input | undefined;
    for (const entry of items) {
      const match = (s: string) => [...new Set(words(s))].filter((w) => task.has(w)).length;
      const weight = match(entry.name) * 3 + match(entry.description);
      if (weight > score) {
        score = weight;
        chosen = entry;
      }
    }
    if (!chosen) return {};
    const { name, body } = await run("load", { id: chosen.id, description: chosen.description });
    const taskText = a.text.slice(0, 500);
    // A short task may shrink each placeholder. A long one can cross the cut.
    const marker = "{{task}}";
    const prefix = taskText.length < marker.length ? 500 * marker.length : 500 + marker.length - 1;
    const steps = String(body)
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("#"))
      .slice(0, 6)
      .map((line) =>
        line
          .replace(/^([-*]|\d+\.)\s+/, "")
          .slice(0, prefix)
          .replaceAll(marker, () => taskText)
          .slice(0, 500)
      );
    return { name, steps };
  }
  return invalid();
}
