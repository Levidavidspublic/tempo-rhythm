// Puts the language packs for speaking beside the app before a build, so that they come from our own address.
// It does nothing unless the part is on. Every file is checked against its known sum and is never committed.
//   bun scripts/ear-files.ts          only when NEXT_PUBLIC_TEMPO_PART_DICTATION is 1
//   bun scripts/ear-files.ts --now    in any case
import { createHash } from "node:crypto";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { packs, voiceFile } from "../apps/web/lib/ear/packs";
import { isTestSite, testSiteParts } from "../apps/web/lib/parts/test-site";

const flag = "NEXT_PUBLIC_TEMPO_PART_DICTATION";
// A walk brings its own stand-in for the packs: TEMPO_EAR_FILES=skip.
const wanted = process.env.TEMPO_EAR_FILES !== "skip" && (process.env[flag] === "1" || (process.env[flag]?.trim() !== "0" &&
  (testSiteParts as readonly string[]).includes(flag) && isTestSite(process.env.NEXT_PUBLIC_INSFORGE_URL)));
if (wanted || process.argv.includes("--now")) {
  const folder = join(import.meta.dir, "../apps/web/public/ear");
  const right = (bytes: Uint8Array, sum: string) => createHash("sha256").update(bytes).digest("hex") === sum;
  await Promise.all([...Object.values(packs), voiceFile].map(async ({ file, from, sha256 }) => {
    const path = join(folder, file);
    if (existsSync(path) && right(readFileSync(path), sha256)) return;
    let reply: Response | undefined;
    for (let attempt = 1; !reply; attempt++) {
      try {
        const answer = await fetch(from, { signal: AbortSignal.timeout(300_000) });
        if (!answer.ok) throw Error(`${file}: the source answered ${answer.status}`);
        reply = answer;
      } catch (error) {
        // Better no build than a microphone that can never listen.
        if (attempt === 3) throw error;
        await Bun.sleep(attempt * 3000);
      }
    }
    const bytes = new Uint8Array(await reply.arrayBuffer());
    if (!right(bytes, sha256)) throw Error(`${file}: not the file we know`);
    writeFileSync(path + ".new", bytes);
    renameSync(path + ".new", path);
    console.log(file, bytes.length);
  }));
}
