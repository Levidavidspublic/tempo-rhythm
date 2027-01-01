// Records every fixed English sentence of the guide with Pocket TTS by Kyutai, on this computer, without an account.
//   bun scripts/voice/record.ts <python with pocket-tts 4.0.1>      only what is new or changed; old files go
//   bun scripts/voice/record.ts <python> --all                      everything again
// The sentences come from apps/web/lib/parts/guide/spoken.ts. Needs ffmpeg with libmp3lame.
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loudness } from "../../apps/web/lib/parts/guide/lips";
import { type Recordings, sumOf } from "../../apps/web/lib/parts/guide/recordings";
import { spoken, VOICE } from "../../apps/web/lib/parts/guide/spoken";

const root = join(import.meta.dir, "../..");
const folder = join(root, "apps/web/public/guide/voice");
const index = join(root, "apps/web/lib/parts/guide/recordings.json");
const [python, all] = process.argv.slice(2);
if (!python) throw Error("Name the python that has pocket-tts.");
const hash = (text: string) => createHash("sha256").update(text).digest("hex");

// One process, one sentence after the other. The same sentence sounds the same the next time.
const SPEAK = `
import json, sys, torch, scipy.io.wavfile
from pocket_tts import TTSModel
torch.set_num_threads(4)
jobs = json.load(sys.stdin)
model = TTSModel.load_model(language="english_2026-10")
voice = model.get_state_for_audio_prompt("marius")
for job in jobs:
    torch.manual_seed(23)
    sound = model.generate_audio(voice, job["say"])
    scipy.io.wavfile.write(job["to"], model.sample_rate, (sound.clamp(-1, 1) * 32767).short().numpy())
    print(job["say"], flush=True)
`;
function run(command: string[], input?: string) {
  const out = Bun.spawnSync(command, { stdin: input ? Buffer.from(input) : undefined, stdout: "pipe", stderr: "pipe" });
  if (!out.success) throw Error(command[0] + ": " + out.stderr.toString().slice(-600));
  return out;
}

const old: Recordings = existsSync(index) ? JSON.parse(readFileSync(index, "utf8")) : {};
const work = mkdtempSync(join(tmpdir(), "guide-voice-"));
mkdirSync(folder, { recursive: true });
const jobs = spoken().map((sentence) => ({ sentence, sum: sumOf(sentence, hash) }));
const wanted = jobs.filter(({ sentence, sum }) => all || old[sentence]?.sum !== sum || !existsSync(join(folder, sum + ".mp3")));
if (wanted.length) run(["nice", "-n", "15", python, "-I", "-c", SPEAK],
  JSON.stringify(wanted.map(({ sentence, sum }) => ({ say: sentence.replaceAll("’", "'"), to: join(work, sum + ".wav") }))));

const next: Recordings = {};
for (const { sentence, sum } of jobs) {
  const file = join(folder, sum + ".mp3");
  const made = wanted.some((job) => job.sum === sum);
  if (made) {
    // No silence at the ends, but the breath of a soft first and last letter stays. Then the same loudness for all (-18 LUFS) with a ceiling, then a small file for every browser.
    const quiet = "silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.12";
    const cut = `${quiet},areverse,${quiet},areverse,afade=t=in:d=0.01`;
    const heard = run(["ffmpeg", "-hide_banner", "-i", join(work, sum + ".wav"), "-af", cut + ",apad=pad_dur=1,ebur128", "-f", "null", "-"]).stderr.toString();
    const level = Number(/I:\s+(-[\d.]+) LUFS(?![\s\S]*I:\s)/.exec(heard)?.[1]);
    if (!Number.isFinite(level)) throw Error("No loudness for: " + sentence);
    run(["ffmpeg", "-v", "error", "-y", "-i", join(work, sum + ".wav"), "-af", `${cut},volume=${(-18 - level).toFixed(2)}dB,alimiter=limit=0.84:level=0`,
      "-ar", "24000", "-ac", "1", "-c:a", "libmp3lame", "-b:a", "56k", "-map_metadata", "-1", join(work, sum + ".mp3")]);
    copyFileSync(join(work, sum + ".mp3"), file);
  }
  // The lips follow the file as it ships, so it is opened once more.
  const wav = run(["ffmpeg", "-v", "error", "-i", file, "-ac", "1", "-c:a", "pcm_s16le", "-bitexact", "-f", "wav", "-"]).stdout;
  const levels = loudness("data:audio/wav;base64," + Buffer.from(wav).toString("base64"));
  if (!levels) throw Error("No mouth for: " + sentence);
  next[sentence] = { sum, file: createHash("sha256").update(readFileSync(file)).digest("hex"), mouth: levels.map((v) => Math.round(v * 35).toString(36)).join("") };
}
for (const file of readdirSync(folder)) if (file.endsWith(".mp3") && !jobs.some(({ sum }) => file === sum + ".mp3")) rmSync(join(folder, file));
writeFileSync(index, JSON.stringify(next, null, 2) + "\n");
rmSync(work, { recursive: true });
const bytes = jobs.reduce((n, { sum }) => n + Bun.file(join(folder, sum + ".mp3")).size, 0);
console.log(`${jobs.length} sentences with ${VOICE}, ${wanted.length} recorded now, ${bytes} bytes together`);
