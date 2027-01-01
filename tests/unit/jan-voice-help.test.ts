import { expect, test } from "bun:test";
import { playAnswer, stopSpeaking } from "../../apps/web/components/chat/ReadAloudButton";
import { MEDICINE_LINES as warnings } from "../../apps/web/lib/ai/dose";
import { DOSE_EN as en, DOSE_HE as he, LINES as replies, MORE as rest } from "../../apps/web/lib/ai/dose-lines";

test("local reading is synchronous, language-specific and independent of consent", async () => {
  const prior = Object.getOwnPropertyDescriptor(globalThis, "window");
  const flag = process.env.NEXT_PUBLIC_TEMPO_PART_HELP_VOICE;
  const said: SpeechSynthesisUtterance[] = [];
  let checks = 0;
  const deny = async () => { checks++; return false; };
  const english = { lang: "en-GB", localService: true };
  const hebrew = { lang: "iw-IL", localService: true };
  const voices = [
    { lang: "he-IL", default: true, localService: false },
    { lang: "en-US", default: true },
    { lang: "fr-FR", localService: true }, english, hebrew,
  ];
  const synth = Object.assign(new EventTarget(), {
    cancel() {},
    getVoices: () => voices,
    speak: (u: SpeechSynthesisUtterance) => said.push(u),
  });
  Object.defineProperty(globalThis, "window", { configurable: true, value: {
    SpeechSynthesisUtterance: class { constructor(public text: string) {} },
    speechSynthesis: synth,
  } });
  try {
    process.env.NEXT_PUBLIC_TEMPO_PART_HELP_VOICE = "1";
    const fixedLines = [
      ...Object.values(replies).flat(), ...warnings.split("\n"), ...rest, en, he,
      replies.dose[0].slice(en.length).trim(), replies.dose[1].slice(he.length).trim(),
    ];
    for (const line of fixedLines) for (const text of [line, `Before. ${line} After.`]) {
      said.length = 0;
      const pending = playAnswer("a", text, /[א-ת]/.test(line) ? "en" : "he", deny);
      expect(said).toHaveLength(1);
      expect(said[0].voice).toBe(/[א-ת]/.test(line) ? hebrew : english);
      expect(said[0].text).toBe(text);
      await pending;
      expect(said).toHaveLength(1);
      expect(checks).toBe(0);
    }
    said.length = 0;
    await playAnswer("a", "The bus number is 101.", "en", deny);
    expect(checks).toBe(1);
    expect(said).toHaveLength(0);
    const local = voices.pop();
    if (!local) throw Error("Expected Hebrew voice");
    const waiting = playAnswer("a", replies.emergency[1], "en", deny);
    voices.push(local);
    synth.dispatchEvent(new Event("voiceschanged"));
    synth.dispatchEvent(new Event("voiceschanged"));
    await waiting;
    expect(checks).toBe(1);
    expect(said).toHaveLength(1);
    expect(said[0].voice).toBe(hebrew);
    said.length = 0;
    voices.pop();
    const delayed = playAnswer("a", replies.emergency[1], "en", deny);
    stopSpeaking();
    voices.push(local);
    synth.dispatchEvent(new Event("voiceschanged"));
    await delayed;
    expect(checks).toBe(1);
    expect(said).toHaveLength(0);
    voices.pop();
    await playAnswer("a", replies.emergency[1], "en", deny);
    expect(checks).toBe(2);
    expect(said).toHaveLength(0);
    voices.push(local);
    synth.dispatchEvent(new Event("voiceschanged"));
    expect(said).toHaveLength(0);
    for (const value of ["0", "true", ""]) {
      process.env.NEXT_PUBLIC_TEMPO_PART_HELP_VOICE = value;
      await playAnswer("a", replies.emergency[0], "en", deny);
    }
    expect(checks).toBe(5);
    const pending = playAnswer("b", "A later answer", "en", async () => true);
    stopSpeaking();
    await pending;
    expect(said).toHaveLength(0);
  } finally {
    stopSpeaking();
    if (flag === undefined) Reflect.deleteProperty(process.env, "NEXT_PUBLIC_TEMPO_PART_HELP_VOICE");
    else process.env.NEXT_PUBLIC_TEMPO_PART_HELP_VOICE = flag;
    if (prior) Object.defineProperty(globalThis, "window", prior);
    else Reflect.deleteProperty(globalThis, "window");
  }
});
