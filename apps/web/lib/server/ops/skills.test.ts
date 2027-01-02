import { expect, spyOn, test } from "bun:test";
import { crc32, deflateRawSync } from "node:zlib";
import { unzip } from "../../self/zip";
import { skills } from "./skills";

/** A ZIP with these texts in it, each as its own SKILL.md. */
function zip(texts: Buffer[]) {
  const [files, list]: [Buffer[], Buffer[]] = [[], []];
  let offset = 0;
  texts.forEach((text, i) => {
    const name = Buffer.from(`s${i}/SKILL.md`), data = deflateRawSync(text);
    const head = Buffer.alloc(30), entry = Buffer.alloc(46);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(name.length, 26);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(8, 10);
    entry.writeUInt32LE(crc32(text), 16);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(offset, 42);
    files.push(head, name, data);
    list.push(entry, name);
    offset += 30 + name.length + data.length;
  });
  const end = Buffer.alloc(22), listed = Buffer.concat(list);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(texts.length, 8);
  end.writeUInt16LE(texts.length, 10);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...files, listed, end]).toString("base64");
}
const skill = (size: number) => Buffer.from("---\nname: Plan\ndescription: Plans a day\n---\n".padEnd(size, "a"));
const send = async (archives: string[]) => {
  const saved: unknown[] = [];
  const db = async (_name: string, args: Record<string, unknown>) => (saved.push((args.a as { items: unknown[] }).items.length), {});
  const done = await skills("u", { op: "import", files: archives.map((data, i) => ({ name: `${i}.zip`, data })) }, db as never).then(() => true, () => false);
  return { done, saved };
};

test("all ZIP files of one import share one budget, and nothing is unpacked beyond it", async () => {
  const big = zip(Array.from({ length: 30 }, () => skill(131_000)));
  let out = 0;
  // What the import keeps in memory is what it reads as text.
  const read = spyOn(TextDecoder.prototype, "decode");
  try {
    // 20 archives of 3.9 MB each, in a request of a few kilobytes.
    expect(await send(Array.from({ length: 20 }, () => big))).toEqual({ done: false, saved: [] });
    for (const [bytes] of read.mock.calls) out += (bytes as Uint8Array | undefined)?.byteLength ?? 0;
  } finally {
    read.mockRestore();
  }
  expect(out).toBeLessThan(4_100_000);
});
test("the count is one for all ZIP files too, and what fits is saved as before", async () => {
  const many = zip(Array.from({ length: 251 }, () => skill(60)));
  expect(await send([many, many])).toEqual({ done: false, saved: [] });
  expect(await send([many])).toEqual({ done: true, saved: [251] });
  expect(await send([zip([skill(60)]), zip([skill(131_000), skill(80)])])).toEqual({ done: true, saved: [3] });
});

test("coach steps use the first 500 characters and insert task words literally", async () => {
  const db = async (_name: string, { op }: { op: string }) => op === "index"
    ? { items: [{ id: "one", name: "Plan", description: "Plan a day" }] }
    : { name: "Plan", body: "- Sort {{task}}\n" + "a".repeat(498) + "{{task}}\n" + "{{task}}".repeat(70) };
  const text = "Plan $&";
  expect(await skills("u", { op: "coach", text }, db as never)).toEqual({
    name: "Plan", steps: ["Sort " + text, "a".repeat(498) + "Pl", text.repeat(70)],
  });
}, 2000);

test("Markdown and ZIP share four million UTF-8 bytes in either order", async () => {
  const archive = { name: "plans.zip", data: zip(Array.from({ length: 30 }, () => skill(131_000))) };
  const page = (extra: string) => ({
    name: "notes.md",
    data: Buffer.concat([skill(1000), Buffer.from("日".repeat(23_000) + extra)]).toString("base64"),
  });
  const saved: number[] = [];
  const submit = (files: (typeof archive)[]) => skills("u", { op: "import", files }, async (_, { a }) => {
    saved.push((a as { items: unknown[] }).items.length);
    return {};
  });
  await submit([page(""), archive]);
  await submit([archive, page("")]);
  for (const files of [[page("a"), archive], [archive, page("a")]]) {
    const read = spyOn(TextDecoder.prototype, "decode");
    try {
      await expect(submit(files)).rejects.toThrow();
      const documents = read.mock.calls.map(([bytes]) => bytes?.byteLength ?? 0).filter((size) => size >= 1000);
      expect(documents.reduce((sum, size) => sum + size, 0)).toBeLessThanOrEqual(4_000_000);
    } finally {
      read.mockRestore();
    }
  }
  expect(saved).toEqual([31, 31]);
});

test("a ZIP comment can end with another end signature", async () => {
  const archive = Buffer.from(zip([skill(80)]), "base64");
  expect(await send([archive.toString("base64")])).toEqual({ done: true, saved: [1] });
  archive.writeUInt16LE(4, archive.length - 2);
  const commented = Buffer.concat([archive, Buffer.from([80, 75, 5, 6])]);
  expect(await send([commented.toString("base64")])).toEqual({ done: true, saved: [1] });
});

test("a matching count in a ZIP comment cannot replace the directory", async () => {
  const archive = Buffer.from(zip([skill(80)]), "base64");
  const comment = Buffer.alloc(22);
  comment.writeUInt32LE(0x06054b50, 0);
  comment.writeUInt16LE(1, 8);
  comment.writeUInt16LE(1, 10);
  comment.writeUInt32LE(46, 12);
  archive.writeUInt16LE(comment.length, archive.length - 2);
  for (const offset of [0, archive.length - 46]) {
    comment.writeUInt32LE(offset, 16);
    expect(await send([Buffer.concat([archive, comment]).toString("base64")])).toEqual({ done: true, saved: [1] });
  }
});

function withRecord(kind: string) {
  const archive = Buffer.from(zip([skill(80)]), "base64");
  const directory = archive.length - 22;
  const end = archive.subarray(directory);
  const start = end.readUInt32LE(16);
  end.writeUInt32LE(directory - start, 12);
  if (kind === "trailing bytes") return Buffer.concat([archive, Buffer.from("extra")]);
  const record = Buffer.alloc(kind === "ZIP64" ? 76 : 9);
  if (kind === "ZIP64") {
    record.writeUInt32LE(0x06064b50, 0);
    record.writeUInt32LE(44, 4);
    record.writeUInt16LE(45, 12);
    record.writeUInt16LE(45, 14);
    record.writeUInt32LE(1, 24);
    record.writeUInt32LE(1, 32);
    record.writeUInt32LE(directory - start, 40);
    record.writeUInt32LE(start, 48);
    record.writeUInt32LE(0x07064b50, 56);
    record.writeUInt32LE(directory, 64);
    record.writeUInt32LE(1, 72);
  } else {
    record.writeUInt32LE(0x05054b50, 0);
    record.writeUInt16LE(3, 4);
  }
  return Buffer.concat([archive.subarray(0, directory), record, end]);
}

for (const kind of ["ZIP64", "digital signature", "trailing bytes"]) {
  test("skills accept a directory with " + kind, async () => {
    expect(await send([withRecord(kind).toString("base64")])).toEqual({ done: true, saved: [1] });
  });
  test("notes accept a directory with " + kind, async () => {
    expect(await unzip(new Uint8Array(withRecord(kind)))).toEqual([{ name: "s0/SKILL.md", text: skill(80).toString() }]);
  });
}

test("four zero bytes after the directory leave notes and skills readable", async () => {
  const zipFile = Buffer.from(zip([skill(80)]), "base64");
  const padded = Buffer.concat([zipFile.subarray(0, -22), Buffer.alloc(4), zipFile.subarray(-22)]);
  expect(await send([padded.toString("base64")])).toEqual({ done: true, saved: [1] });
  expect(await unzip(new Uint8Array(padded))).toEqual([{ name: "s0/SKILL.md", text: skill(80).toString() }]);
});

test("notes use the total count while skills require matching counts", async () => {
  const archive = Buffer.from(zip([skill(80)]), "base64");
  archive.writeUInt16LE(0, archive.length - 14);
  expect(await send([archive.toString("base64")])).toEqual({ done: false, saved: [] });
  expect(await unzip(new Uint8Array(archive))).toEqual([{ name: "s0/SKILL.md", text: skill(80).toString() }]);
});
