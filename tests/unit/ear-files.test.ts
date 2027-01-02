import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bringEarFiles } from "../../scripts/ear-files";

const words = (text: string) => new TextEncoder().encode(text);
const file = (name: string) => ({ file: name + ".pack", from: "https://packs.invalid/" + name, bytes: words(name).length,
  sha256: createHash("sha256").update(name).digest("hex") });
async function build(answer: (name: string, call: number) => Response | Promise<Response>, before?: string) {
  const folder = mkdtempSync(join(tmpdir(), "ear-"));
  const calls: string[] = [];
  try {
    if (before !== undefined) writeFileSync(join(folder, "one.pack"), before);
    const missing = await bringEarFiles({ folder, pause: 0, files: [file("one"), file("two")], get: async (address) => {
      const name = address.split("/").at(-1)!;
      calls.push(name);
      return answer(name, calls.filter((call) => call === name).length);
    } });
    return { missing, calls: calls.length, kept: Object.fromEntries(readdirSync(folder).map((name) => [name, readFileSync(join(folder, name), "utf8")])) };
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

test("both files come once and are kept", async () => {
  expect(await build((name) => new Response(name))).toEqual({ missing: [], calls: 2, kept: { "one.pack": "one", "two.pack": "two" } });
  expect((await build((name) => new Response(name), "one")).calls).toBe(1);
});
test("a source that is down never stops the build, and the other file still comes", async () => {
  const down = (name: string) => { if (name === "one") throw new TypeError("no network"); return new Response(name); };
  expect(await build(down)).toEqual({ missing: ["one.pack"], calls: 4, kept: { "two.pack": "two" } });
  expect((await build(() => new Response("", { status: 503 }))).missing).toEqual(["one.pack", "two.pack"]);
});
test("a wrong, short, long or broken file is not kept", async () => {
  for (const body of ["oneX", "on", "two", ""]) expect((await build((name) => new Response(name === "one" ? body : name))).kept).toEqual({ "two.pack": "two" });
  const broken = () => new Response(new ReadableStream({ start(stream) { stream.enqueue(words("o")); stream.error(Error("cut")); } }));
  expect((await build(broken)).missing).toEqual(["one.pack", "two.pack"]);
});
test("a second try that works is enough", async () => {
  expect((await build((name, call) => (call === 1 ? new Response("", { status: 500 }) : new Response(name)))).missing).toEqual([]);
});
test("an invalid value of the switch downloads nothing", async () => {
  const run = Bun.spawnSync([process.execPath, join(import.meta.dir, "../../scripts/ear-files.ts")], {
    env: { ...process.env, NEXT_PUBLIC_TEMPO_PART_DICTATION: "true" }, stdout: "pipe", stderr: "pipe" });
  expect([run.exitCode, run.stdout.toString(), run.stderr.toString()]).toEqual([0, "", ""]);
});
