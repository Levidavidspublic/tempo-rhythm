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
