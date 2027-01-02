import { expect, test } from "bun:test";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { installVoice } from "../../apps/web/lib/parts/livevoice/build";

const pack = { bytes: 3, sha256: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad" };

test("only 1 downloads the pinned release and only verified bytes reach static", async () => {
  const dist = await mkdtemp(join(tmpdir(), "voice-"));
  const dir = join(dist, "static/livevoice");
  const urls: string[] = [];
  const request = async (url: string) => {
    urls.push(url);
    return new Response(["ab", "abd", "abc"][urls.length - 1]);
  };
  try {
    for (const value of [undefined, "0", "true", " 1", "1 "]) {
      await installVoice(value, dist, request, pack);
    }
    expect(urls).toEqual([]);
    expect(await readdir(dist)).toEqual([]);
    await installVoice("1", dist, request, pack);
    expect(urls).toEqual(Array(3).fill("https://github.com/Levidavidspublic/tempo-rhythm/releases/download/livevoice-v1/marius-2m.js"));
    expect(await readFile(join(dir, pack.sha256 + ".js"), "utf8")).toBe("abc");
  } finally {
    await rm(dist, { recursive: true });
  }
});

test("a missing or broken release stops after three attempts without breaking the build", async () => {
  const dist = await mkdtemp(join(tmpdir(), "voice-"));
  let calls = 0;
  try {
    await installVoice("1", dist, async () => {
      calls++;
      if (calls === 1) return new Response("abc", { status: 404 });
      if (calls === 2) throw Error("offline");
      return new Response("abcd");
    }, pack);
    expect(calls).toBe(3);
    expect(await readdir(dist)).toEqual([]);
  } finally {
    await rm(dist, { recursive: true });
  }
});
