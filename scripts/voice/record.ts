// Records every fixed English sentence of the guide with Pocket TTS by Kyutai, on this computer, without an account.
//   bun scripts/voice/record.ts <python>            only what is new or changed; files that nobody says any more go
//   bun scripts/voice/record.ts <python> --all      the whole set again, each sentence with the take that was kept
//   bun scripts/voice/record.ts <python> --choose   the whole set, with new takes to choose from
// <python> has pocket-tts 4.0.1. To choose takes it needs faster-whisper as well. ffmpeg needs libmp3lame.
//
// A voice made elsewhere: --list prints the numbered sentences; put 1.wav, 2.wav ... into a folder, then
//   bun scripts/voice/record.ts --from <folder> --voice "name · tool"
// The sentences come from apps/web/lib/parts/guide/spoken.ts.
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loudness } from "../../apps/web/lib/parts/guide/lips";
import { type Recordings, sumOf } from "../../apps/web/lib/parts/guide/recordings";
import { spoken } from "../../apps/web/lib/parts/guide/spoken";

const MARIUS = "marius · pocket-tts 4.0.1 english_2026-10 · 8 steps";
const root = join(import.meta.dir, "../..");
const folder = join(root, "apps/web/public/guide/voice");
const index = join(root, "apps/web/lib/parts/guide/recordings.json");
const args = process.argv.slice(2);
if (args[0] === "--list") {
  for (const [i, sentence] of spoken().entries()) console.log(`${i + 1}\t${sentence}`);
  process.exit(0);
}
const from = args[0] === "--from" ? args[1] : undefined;
const voice = from ? args[args.indexOf("--voice") + 1] : MARIUS;
if (!args[0] || (from && !args.includes("--voice"))) throw Error("Name the python that has pocket-tts, or --from and --voice.");
const hash = (text: string) => createHash("sha256").update(text).digest("hex");

// One process, one sentence after the other. A take is a number, and the same number sounds the same again.
// Without a number: three takes, and the calmest one whose words a speech reader writes down exactly. If there is none, more.
const SPEAK = `
import json, re, sys, numpy, torch, scipy.io.wavfile, scipy.signal
from pocket_tts import TTSModel
torch.set_num_threads(4)
jobs = json.load(sys.stdin)
model = TTSModel.load_model(language="english_2026-10", sampler_decode_steps=8)
voice = model.get_state_for_audio_prompt("marius")
reader = None
def speak(text, take):
    torch.manual_seed(take)
    return model.generate_audio(voice, text).clamp(-1, 1).numpy()
def letters(text):
    text = text.lower().replace("’", "'").replace("tavy", "tavi").replace("alright", "all right")
    return re.sub(r"[^a-z0-9]", "", text)
for job in jobs:
    take = job.get("take")
    if take:
        sound = speak(job["say"], take)
    else:
        if reader is None:
            from faster_whisper import WhisperModel
            reader = WhisperModel("small.en", device="cpu", compute_type="int8", cpu_threads=4)
        good = []
        for n in range(1, 13):
            sound = speak(job["say"], n)
            small = scipy.signal.resample_poly(sound, 2, 3).astype(numpy.float32)
            text = " ".join(part.text.strip() for part in reader.transcribe(small, beam_size=5)[0])
            exact = letters(text) == letters(job["say"])
            loud = numpy.where(numpy.abs(sound) > 0.01)[0]
            if exact: good.append(((loud[-1] - loud[0]) / model.sample_rate, n, sound))
            print(job["say"][:40], n, "exact" if exact else "NOT: " + text, file=sys.stderr, flush=True)
            if n >= 3 and good: break
        if not good: raise SystemExit("No exact take of: " + job["say"])
        _, take, sound = max(good, key=lambda one: one[0])
    scipy.io.wavfile.write(job["to"], model.sample_rate, (sound * 32767).astype("int16"))
    print(json.dumps({"to": job["to"], "take": take}), flush=True)
`;
function run(command: string[], input?: string) {
  const out = Bun.spawnSync(command, { stdin: input ? Buffer.from(input) : undefined, stdout: "pipe", stderr: "pipe" });
  if (!out.success) throw Error(command[0] + ": " + out.stderr.toString().slice(-900));
  return out;
}

const before: Recordings = existsSync(index) ? JSON.parse(readFileSync(index, "utf8")) : { voice, files: {} };
const old = before.voice === voice ? before.files : {};
const work = mkdtempSync(join(tmpdir(), "guide-voice-"));
mkdirSync(folder, { recursive: true });
const jobs = spoken().map((sentence, i) => ({ sentence, sum: sumOf(voice, sentence, hash), n: i + 1 }));
const again = !!from || args.includes("--all") || args.includes("--choose");
const wanted = jobs.filter(({ sentence, sum }) => again || old[sentence]?.sum !== sum || !existsSync(join(folder, sum + ".mp3")));
const takes = new Map<string, number | undefined>(jobs.map(({ sentence, sum }) => [sum, old[sentence]?.sum === sum ? old[sentence].take : undefined]));
const raw = ({ sum, n }: { sum: string; n: number }) => (from ? join(from, n + ".wav") : join(work, sum + ".wav"));
if (!from && wanted.length) {
  const out = run(["nice", "-n", "15", args[0], "-I", "-c", SPEAK], JSON.stringify(wanted.map((job) => ({
    say: job.sentence.replaceAll("’", "'"), to: raw(job), take: args.includes("--choose") ? undefined : takes.get(job.sum),
  }))));
  const told = out.stderr.toString().split("\n").filter((line) => / (exact|NOT: .*)$/.test(line));
  if (told.length) console.log(told.join("\n"));
  for (const line of out.stdout.toString().split("\n").filter((text) => text.startsWith("{"))) {
    const { to, take } = JSON.parse(line) as { to: string; take: number };
    takes.set(to.slice(-16, -4), take);
  }
}

const files: Recordings["files"] = {};
for (const job of jobs) {
  const { sentence, sum } = job;
  const file = join(folder, sum + ".mp3");
  if (wanted.includes(job)) {
    // No silence at the ends, but the breath of a soft first and last letter stays. Then the same loudness for all
    // (-18 LUFS) with a ceiling, then a small file for every browser.
    const quiet = "silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.12";
    const cut = `${quiet},areverse,${quiet},areverse,afade=t=in:d=0.01`;
    const heard = run(["ffmpeg", "-hide_banner", "-i", raw(job), "-af", cut + ",apad=pad_dur=1,ebur128", "-f", "null", "-"]).stderr.toString();
    const level = Number(/I:\s+(-[\d.]+) LUFS(?![\s\S]*I:\s)/.exec(heard)?.[1]);
    if (!Number.isFinite(level)) throw Error("No loudness for: " + sentence);
    run(["ffmpeg", "-v", "error", "-y", "-i", raw(job), "-af", `${cut},volume=${(-18 - level).toFixed(2)}dB,alimiter=limit=0.84:level=0`,
      "-ar", "24000", "-ac", "1", "-c:a", "libmp3lame", "-b:a", "56k", "-map_metadata", "-1", join(work, sum + ".mp3")]);
    copyFileSync(join(work, sum + ".mp3"), file);
  }
  // The lips follow the file as it ships, so it is opened once more.
  const wav = run(["ffmpeg", "-v", "error", "-i", file, "-ac", "1", "-c:a", "pcm_s16le", "-bitexact", "-f", "wav", "-"]).stdout;
  const levels = loudness("data:audio/wav;base64," + Buffer.from(wav).toString("base64"));
  if (!levels) throw Error("No mouth for: " + sentence);
  const take = from ? undefined : takes.get(sum);
  files[sentence] = { sum, ...(take && { take }), file: createHash("sha256").update(readFileSync(file)).digest("hex"), mouth: levels.map((v) => Math.round(v * 35).toString(36)).join("") };
}
for (const file of readdirSync(folder)) if (file.endsWith(".mp3") && !jobs.some(({ sum }) => file === sum + ".mp3")) rmSync(join(folder, file));
writeFileSync(index, JSON.stringify({ voice, files }, null, 2) + "\n");
rmSync(work, { recursive: true });
const bytes = jobs.reduce((n, { sum }) => n + Bun.file(join(folder, sum + ".mp3")).size, 0);
console.log(`${jobs.length} sentences with ${voice}, ${wanted.length} recorded now, ${bytes} bytes together`);
