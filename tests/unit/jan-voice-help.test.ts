import { expect, spyOn, test } from "bun:test";
import { playAnswer, stopSpeaking } from "../../apps/web/components/chat/ReadAloudButton";
import { available } from "../../apps/web/lib/ai/answers";
import { doseReply, MEDICINE_LINES } from "../../apps/web/lib/ai/dose";
import { DOSE_EN, DOSE_HE, LINES, MORE } from "../../apps/web/lib/ai/dose-lines";
import { aiKeys } from "../../apps/web/lib/server/ops/ai-keys";
import type { Rpc } from "../../apps/web/lib/server/ops/connect";
import { acknowledgedAccounts, owner } from "./first-words-fixture";

acknowledgedAccounts();

const fixed = [
  ...Object.values(LINES).flat(), ...MEDICINE_LINES.split("\n"), DOSE_EN, DOSE_HE, ...MORE,
  doseReply("dose", "dose"), doseReply("dose", "מנה"),
  LINES.dose[0].slice(DOSE_EN.length).trim(), LINES.dose[1].slice(DOSE_HE.length).trim(),
  LINES.emergency[0].replaceAll(" ", "\n"),
];
const ordinary = "Call the pharmacy about the opening hours of store 101.";

test("after the account check each fixed reply speaks once synchronously with all requests blocked", async () => {
  const prior = Object.getOwnPropertyDescriptor(globalThis, "window");
  const spoken: SpeechSynthesisUtterance[] = [];
  const requests = spyOn(globalThis, "fetch").mockRejectedValue(Error("offline"));
  Object.defineProperty(globalThis, "window", { configurable: true, value: {
    SpeechSynthesisUtterance: class { constructor(public text: string) {} },
    speechSynthesis: {
      cancel() {},
      getVoices: () => ["en", "he"].flatMap(lang => [
        { lang, localService: false, default: true }, { lang, localService: true },
      ]),
      speak: (u: SpeechSynthesisUtterance) => spoken.push(u),
    },
  } });
  try {
    for (const line of fixed) for (const text of [line, `Before. “${line}” After.`]) {
      spoken.length = 0;
      const playing = playAnswer("reply", text, "en");
      const whole = [{ text: text.replaceAll("\n", " "), voice: { localService: true } }];
      expect(spoken).toMatchObject(whole);
      await playing;
      expect(spoken).toHaveLength(1);
      expect(spoken).toMatchObject(whole);
      expect(requests).not.toHaveBeenCalled();
    }

    for (const tempo of ["quick", "deep"]) {
      spoken.length = 0;
      requests.mockResolvedValueOnce(Response.json({ tempo }));
      await playAnswer("normal", ordinary, "en");
      expect(spoken).toHaveLength(1);
      expect(spoken[0].text).toBe(ordinary);
      expect(spoken[0].rate).toBe(tempo === "deep" ? 0.85 : undefined);
    }
    const late = Promise.withResolvers<Response>();
    requests.mockReturnValueOnce(late.promise);
    const pending = playAnswer("late", ordinary, "en");
    spoken.length = 0;
    await playAnswer("help", LINES.emergency[0], "en");
    late.resolve(Response.json({ tempo: "deep" }));
    await pending;
    expect(spoken.map(u => u.text)).toEqual([LINES.emergency[0]]);
    expect(requests).toHaveBeenCalledTimes(3);
  } finally {
    stopSpeaking();
    requests.mockRestore();
    if (prior) Object.defineProperty(globalThis, "window", prior);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("fixed lines inside answers bypass even a saved Google voice on the server", async () => {
  const calls: unknown[] = [];
  const voice = { provider: "google", model: available("voice", "google")[0], id: owner, version: 1 };
  const db: Rpc = async (_, { op }) => {
    calls.push(op);
    return op === "list" ? { choices: { voice } } : { key: null };
  };
  const send = async () => { calls.push("send"); throw Error("offline"); };
  const read = (text: string) => aiKeys(owner, { op: "voice", text }, { db, env: {}, fetch: send });
  for (const line of fixed) {
    expect(await read(`Before. ${line} After.`)).toEqual({ tempo: "quick" });
    expect(calls).toEqual([]);
  }
  // A missing saved voice still reaches resolution for an ordinary answer.
  expect(await read(ordinary)).toMatchObject({ code: "missing" });
  expect(calls).toEqual(["list", "resolve"]);
});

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
      ...Object.values(LINES).flat(), ...MEDICINE_LINES.split("\n"), ...MORE, DOSE_EN, DOSE_HE,
      LINES.dose[0].slice(DOSE_EN.length).trim(), LINES.dose[1].slice(DOSE_HE.length).trim(),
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
    const waiting = playAnswer("a", LINES.emergency[1], "en", deny);
    voices.push(local);
    synth.dispatchEvent(new Event("voiceschanged"));
    synth.dispatchEvent(new Event("voiceschanged"));
    await waiting;
    expect(checks).toBe(1);
    expect(said).toHaveLength(1);
    expect(said[0].voice).toBe(hebrew);
    said.length = 0;
    voices.pop();
    const delayed = playAnswer("a", LINES.emergency[1], "en", deny);
    stopSpeaking();
    voices.push(local);
    synth.dispatchEvent(new Event("voiceschanged"));
    await delayed;
    expect(checks).toBe(1);
    expect(said).toHaveLength(0);
    voices.pop();
    await playAnswer("a", LINES.emergency[1], "en", deny);
    expect(checks).toBe(2);
    expect(said).toHaveLength(0);
    voices.push(local);
    synth.dispatchEvent(new Event("voiceschanged"));
    expect(said).toHaveLength(0);
    for (const value of ["0", "true", ""]) {
      process.env.NEXT_PUBLIC_TEMPO_PART_HELP_VOICE = value;
      await playAnswer("a", LINES.emergency[0], "en", deny);
    }
    expect(checks).toBe(5);
    expect(said).toHaveLength(0);
  } finally {
    stopSpeaking();
    if (flag === undefined) Reflect.deleteProperty(process.env, "NEXT_PUBLIC_TEMPO_PART_HELP_VOICE");
    else process.env.NEXT_PUBLIC_TEMPO_PART_HELP_VOICE = flag;
    if (prior) Object.defineProperty(globalThis, "window", prior);
    else Reflect.deleteProperty(globalThis, "window");
  }
});
