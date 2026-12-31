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
