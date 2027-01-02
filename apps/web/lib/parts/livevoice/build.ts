import { createHash } from "node:crypto";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import pack from "./pack.json";

const release = "https://github.com/Levidavidspublic/tempo-rhythm/releases/download/livevoice-v1/marius-2m.js";

export async function installVoice(
  flag: string | undefined,
  dist: string,
  request: (url: string, init: RequestInit) => Promise<Response> = fetch,
  expected: Pick<typeof pack, "bytes" | "sha256"> = pack,
) {
  if (flag !== "1") return;
  const dir = join(dist, "static/livevoice");
  const file = join(dir, expected.sha256 + ".js");
  const temp = join(dist, "livevoice.tmp");
  for (let attempt = 1; attempt <= 3; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 45_000);
    try {
      const response = await request(release, { signal: controller.signal });
      if (!response.ok || !response.body) throw Error("release unavailable");
      const reader = response.body.getReader();
      const data = Buffer.alloc(expected.bytes);
      let size = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        data.set(value, size);
        size += value.length;
      }
      if (size !== expected.bytes || createHash("sha256").update(data).digest("hex") !== expected.sha256) {
        throw Error("invalid voice file");
      }
      await mkdir(dir, { recursive: true });
      await writeFile(temp, data);
      await rename(temp, file);
      return;
    } catch {
      if (attempt === 3) console.warn("Building without the English voice. Could not install a verified download after 3 attempts.");
    } finally {
      clearTimeout(timeout);
      controller.abort();
    }
  }
}
