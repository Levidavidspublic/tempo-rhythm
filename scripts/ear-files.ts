// Puts the language packs for speaking beside the app before a build, so that they come from our own address.
// It does nothing unless the part is on. Every file is checked against its known sum and is never committed.
// A file that cannot be had never stops a build: the microphone then says so, and typing goes on.
//   bun scripts/ear-files.ts          only when NEXT_PUBLIC_TEMPO_PART_DICTATION is 1, or unset on the test site
//   bun scripts/ear-files.ts --now    in any case
import { createHash } from "node:crypto";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type PackFile, packs, voiceFile } from "../apps/web/lib/ear/packs";
import { dictationWanted, isTestSite } from "../apps/web/lib/parts/test-site";

type Get = (address: string, options: { signal: AbortSignal }) => Promise<Response>;
/** Returns the names of the files that are missing. It never throws. */
export async function bringEarFiles({ folder = join(import.meta.dir, "../apps/web/public/ear"),
  files = [...Object.values(packs), voiceFile] as PackFile[], get = fetch as Get, pause = 3000 } = {}) {
  const right = (bytes: Uint8Array, sum: string) => createHash("sha256").update(bytes).digest("hex") === sum;
  async function bring({ from, bytes: size, sha256 }: PackFile) {
    // The time limit also holds while the file is coming.
    const reply = await get(from, { signal: AbortSignal.timeout(45_000) });
    if (!reply.ok || !reply.body) throw Error(`the source answered ${reply.status}`);
    const bytes = new Uint8Array(size);
    let here = 0;
    for await (const piece of reply.body) {
      // Throws when more comes than the file can hold.
      bytes.set(piece, here);
      here += piece.length;
    }
    if (here !== size || !right(bytes, sha256)) throw Error("not the file we know");
    return bytes;
  }
  const missing = await Promise.all(files.map(async (file) => {
    for (let attempt = 1; ; attempt++) {
      try {
        const path = join(folder, file.file);
        if (existsSync(path) && right(readFileSync(path), file.sha256)) return;
        const bytes = await bring(file);
        writeFileSync(path + ".new", bytes);
        renameSync(path + ".new", path);
        console.log(file.file, bytes.length);
        return;
      } catch (error) {
        if (attempt === 3) {
          console.warn(`Building without ${file.file} for speaking: ${error instanceof Error ? error.message : "unknown"}`);
          return file.file;
        }
        await Bun.sleep(attempt * pause);
      }
    }
  }));
  return missing.filter((name) => name !== undefined);
}

if (import.meta.main) {
  // A walk brings its own stand-in for the packs: TEMPO_EAR_FILES=skip.
  const wanted = process.env.TEMPO_EAR_FILES !== "skip" && dictationWanted(process.env, isTestSite(process.env.NEXT_PUBLIC_INSFORGE_URL));
  if (wanted || process.argv.includes("--now")) await bringEarFiles();
}
