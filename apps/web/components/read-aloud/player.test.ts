import { setTimeout as delay } from "node:timers/promises";
import { expect, test } from "bun:test";
import { createSpeechPlayer } from "./player";
const pcm = (body: BodyInit) => new Response(body, { headers: { "Content-Type": "audio/pcm" } });
test("starts immediately, at most two 40ms frames ahead, stop empties and aborts", async () => {
  const events: string[] = [],
    words: string[] = [],
    frames: number[] = [];
  let aborted = false,
    stopped = false;
  const p = createSpeechPlayer({
    request: async (text, signal) => {
      words.push(text);
      signal.onabort = () => {
        aborted = true;
      };
      return pcm(new Uint8Array(9600));
    },
    output: () => ({
      play: (bytes) => {
        frames.push(bytes.length);
        return new Promise(() => {});
      },
      stop: () => {
        stopped = true;
      },
    }),
    onTiming: (event) => events.push(event),
  });
  p.speak("First.");
  p.speak("Second.");
  expect(words).toEqual(["First."]);
  await delay(10);
  expect(frames).toEqual([1920, 1920]);
  expect(events).toContain("firstByte");
  expect(events).toContain("scheduled");
  p.stop();
  expect(aborted && stopped).toBe(true);
  expect(words).toEqual(["First."]);
});
test("only explicit browser permission, no replay on denial, errors or late responses", async () => {
  const heard: string[] = [];
  const player = createSpeechPlayer({
    request: async (word) => new Response(null, { status: word === "Read." ? 204 : 403 }),
    fallback: async (word) => {
      heard.push(word);
    },
  });
  player.speak("Denied.");
  await delay(5);
  player.speak("Read.");
  await delay(5);
  player.speak("Read.");
  player.stop();
  await delay(5);
  expect(heard).toEqual(["Read."]);
  createSpeechPlayer({
    textOnly: true,
    request: async () => {
      heard.push("sent");
      return pcm("");
    },
  }).speak("Quiet.");
  expect(heard).toEqual(["Read."]);
});
test("split samples and complete sentences play in order", async () => {
  const played: number[] = [];
  const p = createSpeechPlayer({
    request: async (word) =>
      pcm(
        new ReadableStream({
          start(c) {
            c.enqueue(Uint8Array.of(word.charCodeAt(0)));
            c.enqueue(Uint8Array.of(0));
            c.close();
          },
        })
      ),
    output: () => ({
      play: async (data) => {
        played.push(data[0]);
      },
      stop() {},
    }),
  });
  p.speak("A.");
  p.speak("B.");
  await delay(10);
  expect(played).toEqual([65, 66]);
});

test("first tap waits for local voices, Stop cancels readiness", async () => {
  const heard: string[] = [];
  let ready = false;
  const synth = Object.assign(new EventTarget(), {
    getVoices: () =>
      ready
        ? [
            { localService: false, lang: "en-US" },
            { localService: true, lang: "en-GB" },
          ]
        : [],
    speak: (utterance: SpeechSynthesisUtterance) => {
      heard.push(utterance.lang);
      utterance.onend?.(new Event("end") as SpeechSynthesisEvent);
    },
    cancel() {},
  });
  const old = Object.getOwnPropertyDescriptors(globalThis);
  Object.assign(globalThis, {
    window: { speechSynthesis: synth },
    SpeechSynthesisUtterance: class {},
  });
  try {
    const player = createSpeechPlayer({ request: async () => new Response(null, { status: 204 }) });
    player.speak("First.");
    await delay(5);
    ready = true;
    synth.dispatchEvent(new Event("voiceschanged"));
    await delay(5);
    expect(heard).toEqual(["en-GB"]);
    ready = false;
    player.speak("Next.");
    await delay(5);
    player.stop();
    ready = true;
    synth.dispatchEvent(new Event("voiceschanged"));
    await delay(5);
    expect(heard).toEqual(["en-GB"]);
  } finally {
    for (const key of ["window", "SpeechSynthesisUtterance"]) {
      if (old[key]) Object.defineProperty(globalThis, key, old[key]);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});

test("reports the observed gap between adjacent PCM schedules", async () => {
  const gaps: number[] = [];
  const player = createSpeechPlayer({
    request: async () => pcm(new Uint8Array(1920)),
    output: () => ({ play: async () => {}, stop() {} }),
    onGap: (ms) => gaps.push(ms),
  });
  player.speak("First.");
  player.speak("Next.");
  await delay(10);
  expect(gaps).toHaveLength(1);
  expect(gaps[0]).toBeGreaterThanOrEqual(0);
});

test("a silent approved unit continues but authorization denial ends the queue", async () => {
  const asked: string[] = [];
  const player = createSpeechPlayer({
    request: async (sentence) => {
      asked.push(sentence);
      return new Response(null, { status: sentence === "🙂" ? 205 : 403 });
    },
  });
  player.speak("🙂");
  player.speak("Denied.");
  player.speak("Never.");
  await delay(10);
  expect(asked).toEqual(["🙂", "Denied."]);
});
