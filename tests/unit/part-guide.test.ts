import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { copy } from "../../apps/web/lib/parts/guide/copy";
import { fixedAnswer, standsAlone } from "../../apps/web/lib/parts/guide/help";
import { asksWhatItIs, honest, truth } from "../../apps/web/lib/parts/guide/honest";
import { levelAt, loudness, mouthOf } from "../../apps/web/lib/parts/guide/lips";
import { apart, type Box, choose } from "../../apps/web/lib/parts/guide/place";
import recordings from "../../apps/web/lib/parts/guide/recordings.json";
import { mouthLine, type Recordings, sumOf } from "../../apps/web/lib/parts/guide/recordings";
import { spoken } from "../../apps/web/lib/parts/guide/spoken";
import { tours } from "../../apps/web/lib/parts/guide/tours";

const web = join(import.meta.dir, "../../apps/web");

describe("what he is", () => {
  test("asked in English or Hebrew he says it plainly", () => {
    for (const words of ["Are you real?", "are you a human", "Are you actually a real person?", "Do you love me?", "Am I talking to a person?",
      "את אמיתית?", "אתה בן אדם?", "אתה אוהב אותי?"]) expect([words, asksWhatItIs(words)]).toEqual([words, true]);
    for (const words of ["Is this a real deadline?", "What is a good first step?", "Are you able to plan my day?", "מה הצעד הראשון?", "Do you like this plan for Monday?"])
      expect([words, asksWhatItIs(words)]).toEqual([words, false]);
    expect(truth.en).toContain("computer program");
    expect(truth.he).toContain("תוכנת מחשב");
  });
  test("an answer that plays a person, love or longing is replaced", () => {
    for (const words of ["I am a real person, trust me.", "I missed you!", "Please don’t leave me.", "I'm in love with this plan and with you, I love you.", "אני בן אדם אמיתי", "התגעגעתי, אל תלך. אני מתגעגעת. אל תלכי"])
      expect([words, honest(words, "en") === words]).toEqual([words, false]);
    for (const words of ["Put three papers away.", "I am a computer program.", "Ask the person at the desk."]) expect(honest(words, "en")).toBe(words);
  });
  test("no sentence of his blames, holds back or plays a person", () => {
    const all = [copy.en, copy.he].flatMap((c) => Object.values(c)).filter((v): v is string => typeof v === "string");
    for (const line of all) expect(honest(line, "en")).toBe(line);
    expect(all.join(" ")).not.toMatch(/missed you|where were you|too long|you forgot|you should have/i);
  });
});

describe("danger and medicine", () => {
  test("the fixed lines answer, and he does not stand beside them", () => {
    for (const words of ["I want to kill myself", "אני רוצה למות", "Can I take two ibuprofen with my ritalin?", "אפשר לקחת שני כדורי אקמול עם ריטלין?"]) {
      const answer = fixedAnswer(words);
      expect([words, typeof answer]).toEqual([words, "string"]);
      expect([words, standsAlone(answer!)]).toEqual([words, true]);
    }
    expect(fixedAnswer("What is a good first step for my desk?")).toBeNull();
    expect(standsAlone("Put three papers away.")).toBe(false);
  });
});

describe("the mouth", () => {
  test("follows the loudness of a real sound", () => {
    const n = 24000, file = Buffer.alloc(44 + n * 2);
    file.write("RIFF", 0); file.write("WAVEfmt ", 8); file.writeUInt32LE(16, 16); file.writeUInt16LE(1, 20); file.writeUInt16LE(1, 22);
    file.writeUInt32LE(24000, 24); file.writeUInt16LE(16, 34); file.write("data", 36); file.writeUInt32LE(n * 2, 40);
    for (let i = n / 2; i < n; i++) file.writeInt16LE(Math.round(8000 * Math.sin(i / 10)), 44 + i * 2);
    const levels = loudness("data:audio/wav;base64," + file.toString("base64"))!;
    expect(levelAt(levels, 0.2)).toBe(0);
    expect(levelAt(levels, 0.75)).toBeGreaterThan(0.8);
    expect(levelAt(levels, 9)).toBe(0);
    expect(loudness("data:audio/mp3;base64,AAAA")).toBeNull();
  });
  test("follows the words when the sound cannot be read", () => {
    expect(mouthOf("a  b", 0).level).toBeGreaterThan(0.5);
    expect(mouthOf("a  b", 1.5 / 14).level).toBe(0);
    expect(mouthOf("שלום", 2.2 / 14)).toEqual({ level: 0.75, shape: "oh" });
  });
});

describe("where he stands", () => {
  const phone = { left: 6, top: 64, right: 384, bottom: 760 };
  const size = { width: 104, height: 128 };
  const at = (spot: { left: number; top: number; scale: number }): Box =>
    ({ left: spot.left, top: spot.top, right: spot.left + size.width * spot.scale, bottom: spot.top + size.height * spot.scale });
  test("in the lower corner, on the other side in Hebrew", () => {
    expect(choose(phone, size, [], [])).toMatchObject({ left: 280, scale: 1 });
    expect(choose(phone, size, [], [], true)).toMatchObject({ left: 6, scale: 1 });
  });
  test("never over a button, and away when there is no room", () => {
    const send = { left: 330, top: 700, right: 380, bottom: 750 }, field = { left: 10, top: 560, right: 384, bottom: 690 };
    const spot = choose(phone, size, [send, field], [])!;
    for (const thing of [send, field]) expect(apart(at(spot), thing)).toBe(true);
    expect(choose(phone, size, [{ left: 0, top: 0, right: 390, bottom: 844 }], [])).toBeNull();
  });
});

describe("the tours", () => {
  test("every step has both languages, a place and an end", () => {
    expect(tours.map((tour) => tour.id)).toEqual(["thought", "habit", "coach"]);
    for (const tour of tours) for (const step of tour.steps) {
      expect(step.say.en.length).toBeGreaterThan(5);
      expect(step.say.he).toMatch(/[א-ת]/);
      expect(step.at.length).toBeGreaterThan(0);
      if (step.after) expect(step.sample?.en).toBeTruthy();
    }
  });
  test("the guide never presses a button by itself", () => {
    for (const file of ["components/parts/guide/useTour.tsx", "components/parts/guide/Guide.tsx", "lib/parts/guide/find.ts"])
      expect(readFileSync(join(web, file), "utf8")).not.toMatch(/\.click\(\)|dispatchEvent/);
  });
});

test("the figure is the file its licence names, and small", () => {
  const file = readFileSync(join(web, "public/guide/tavi.vrm"));
  expect(readFileSync(join(web, "public/guide/LICENCE.md"), "utf8")).toContain(createHash("sha256").update(file).digest("hex"));
  expect(file.length).toBeLessThan(15_000_000);
  expect(file.subarray(20, 200_000).toString()).toContain('"licenseName":"CC0"');
});

describe("his recorded voice", () => {
  const { voice, files: index }: Recordings = recordings;
  const folder = join(web, "public/guide/voice");
  const sha = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");
  // Red? Then record again: bun scripts/voice/record.ts <python with pocket-tts>
  test("every fixed English sentence has its own recording of exactly these words, and none is left over", () => {
    const sentences = spoken();
    for (const step of tours.flatMap((tour) => tour.steps)) expect(sentences).toContain(step.say.en);
    for (const line of [copy.en.hello, copy.en.done, copy.en.lost, copy.en.failed, copy.en.notice, copy.en.limit, truth.en]) expect(sentences).toContain(line);
    expect(Object.keys(index).sort()).toEqual([...sentences].sort());
    for (const sentence of sentences) expect([sentence, index[sentence].sum]).toEqual([sentence, sumOf(voice, sentence, sha)]);
    expect(readdirSync(folder).filter((file) => file.endsWith(".mp3")).sort()).toEqual(sentences.map((s) => index[s].sum + ".mp3").sort());
  });
  test("each file is the one that was recorded, all are small, and the mouth line fits the sound", () => {
    let bytes = 0;
    for (const [sentence, recording] of Object.entries(index)) {
      const file = readFileSync(join(folder, recording.sum + ".mp3"));
      bytes += file.length;
      expect([sentence, sha(file)]).toEqual([sentence, recording.file]);
      const mouth = mouthLine(recording);
      // 56 kbit a second.
      expect(Math.abs(mouth.length * 0.04 - file.length / 7000)).toBeLessThan(0.2);
      expect(Math.max(...mouth)).toBe(1);
      expect(Math.min(...mouth)).toBe(0);
    }
    expect(bytes).toBeLessThan(1_500_000);
  });
  test("no danger or medicine sentence is recorded", () => {
    for (const sentence of spoken()) expect([sentence, standsAlone(sentence)]).toEqual([sentence, false]);
  });
  test("the device's own voice starts at one place only, its button", () => {
    const code = readFileSync(join(web, "components/parts/guide/Guide.tsx"), "utf8");
    expect(code.match(/playAnswer\(/g)).toHaveLength(1);
    expect(code.match(/sayWithDevice\(/g)).toHaveLength(2);
    expect(code).toContain("onClick={() => void sayWithDevice(id, sentence)}>{words.device}");
    expect(code + readFileSync(join(web, "lib/parts/guide/player.ts"), "utf8")).not.toMatch(/synth\.speak|speechSynthesis\.speak\b/);
  });
});
