import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile, lstat } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { pathToFileURL } from "node:url";
import { startWorker } from "./private";
import type { Engine } from "./service";

const licenses = {
  runtime: "MIT",
  weights: "CC-BY-4.0",
  caro_davy: "CC0-1.0",
  peter_yearsley: "CC0-1.0",
};
type Name = keyof typeof licenses;
type Files = Record<Name, string>;

// The commissioning operator supplies a reviewed, read-only local bundle.
// Hashes verify that bundle, not the legal provenance of the manifest itself.
export async function validate(dir: string, value: unknown): Promise<Files> {
  const manifest = value as { model: string; assets: Record<string, string>[] };
  if (
    !isAbsolute(dir) ||
    manifest?.model !== "kyutai/pocket-tts-without-voice-cloning" ||
    !Array.isArray(manifest.assets) ||
    manifest.assets.length !== 4
  )
    throw Error("Expected four non-cloning assets");
  const files = {} as Files;
  for (const name of Object.keys(licenses) as Name[]) {
    const asset = manifest.assets.find((a) => a.name === name);
    if (
      !asset ||
      asset.license !== licenses[name] ||
      typeof asset.revision !== "string" ||
      !/^[a-f0-9]{40}$/.test(asset.revision) ||
      typeof asset.file !== "string" ||
      !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(asset.file)
    )
      throw Error("Missing asset approval");
    const path = join(dir, asset.file);
    if (!(await lstat(path)).isFile() || Object.values(files).includes(path))
      throw Error("Expected distinct local files");
    const hash = createHash("sha256");
    for await (const part of createReadStream(path)) hash.update(part);
    if (hash.digest("hex") !== asset.sha256) throw Error("Asset mismatch");
    files[name] = path;
  }
  return files;
}

if (import.meta.main) {
  const [dir, socket, pid] = process.argv.slice(2);
  if (!isAbsolute(dir) || !/^\d+$/.test(pid))
    throw Error("Expected absolute bundle, socket and web PID");
  await startWorker(socket, Number(pid), async () => {
    const manifest = JSON.parse(await readFile(join(dir, "manifest.json"), "utf8"));
    const { runtime, ...assets } = await validate(dir, manifest);
    const adapter = await import(pathToFileURL(runtime).href);
    const engine: Engine = await adapter.default(assets);
    if (typeof engine !== "function") throw Error("No engine");
    return engine;
  });
  process.stdout.write("Ready\n");
}
