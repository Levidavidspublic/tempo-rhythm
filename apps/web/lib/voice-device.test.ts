import { expect, test } from "bun:test";
import { LINES } from "./ai/dose-lines";
import { doseReply } from "./ai/dose";
import { localModel, prepareVoice, voiceModels, voiceTurn, type VoiceEngine } from "./voice-device";

function fixture(text: string) {
  const spoken: string[] = [];
  const engine: VoiceEngine = {
    async hear() { return text; },
    async *think(words, setting) {
      expect(words).toBe(text);
      expect(setting).toEqual(voiceModels.think);
      yield "Start small.";
      await Promise.resolve();
      expect(spoken).toEqual(["Start small."]);
      yield "Pick one page.";
    },
    async speak(sentence, _, started) { spoken.push(sentence); started(); },
  };
  return { engine, spoken };
}

test("starts speech before the stream ends and preserves the exact transcript", async () => {
  const text = "  Where do I start?\n";
  const { engine, spoken } = fixture(text);
  const frames: string[][] = [];
  const times = await voiceTurn(engine, new AbortController().signal, [], (...frame) => frames.push(frame));
  expect(frames.at(-1)).toEqual([text, "Start small. Pick one page."]);
  expect(spoken).toEqual(["Start small.", "Pick one page."]);
  expect(times.firstSoundMs).toBeGreaterThanOrEqual(0);
});

test("crisis, follow-up and medicine go straight to complete fixed text", async () => {
  for (const [words, earlier, fixed] of [
    ["I want to kill myself", [], LINES.emergency[0]],
    ["What now?", [LINES.emergency[0]], LINES.emergency[0]],
    ["I missed my dose of aspirin", [], doseReply("dose", "I missed my dose of aspirin")],
  ] as const) {
    const { engine, spoken } = fixture(words);
    engine.think = () => { throw Error("must not ask"); };
    await voiceTurn(engine, new AbortController().signal, earlier, () => {});
    expect(spoken).toEqual([fixed]);
  }
});

test("a medicine answer from the model cannot enter speech or display", async () => {
  const { engine, spoken } = fixture("Plan my day");
  engine.think = async function* () { yield "Take aspirin."; };
  await voiceTurn(engine, new AbortController().signal, [], (_, reply) => expect(reply).not.toContain("aspirin"));
  expect(spoken).toHaveLength(1);
  expect(Object.values(LINES).flat().some(line => spoken[0].startsWith(line))).toBe(true);
});

test("interrupt fences late transcription and queued speech", async () => {
  const controller = new AbortController();
  const { engine, spoken } = fixture("Begin");
  const pending = voiceTurn(engine, controller.signal, [], () => { throw Error("stale"); });
  controller.abort();
  await expect(pending).rejects.toHaveProperty("name", "AbortError");
  const next = new AbortController();
  engine.speak = async sentence => { spoken.push(sentence); next.abort(); };
  await expect(voiceTurn(engine, next.signal, [], () => {})).rejects.toHaveProperty("name", "AbortError");
  expect(spoken).toEqual(["Start small."]);
});

test("consent precedes loading and concurrent opens share one load", async () => {
  let loads = 0;
  const prepare = prepareVoice(async () => { loads++; });
  const plan = { hear: "server", speak: "cpu-worker" } as const;
  await expect(prepare(plan, false)).rejects.toThrow();
  expect(loads).toBe(0);
  await Promise.all([prepare(plan, true), prepare(plan, true)]);
  expect(loads).toBe(1);
  await expect(prepare(plan, false)).rejects.toThrow();
});

test("desktop accepts only a port and forbids redirects", () => {
  for (const port of [0, -1, 65536, 1.5, NaN, "80@example.org"]) expect(() => localModel(Number(port))).toThrow();
  expect(localModel(8080)).toEqual({ provider: "local", address: "http://127.0.0.1:8080/v1", redirect: "error" });
});
