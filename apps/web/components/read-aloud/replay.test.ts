import { expect, test } from "bun:test";
import { setTimeout as delay } from "node:timers/promises";
import { createReplaySession } from "./replay";
import { createSpeechPlayer } from "./player";

const source = { owner: "A", id: "answer", revision: "1", voice: "one" as const, version: "v1" };
function setup(limit?: number) {
  const session = createReplaySession("A", limit);
  let requests = 0,
    grants = 0,
    heard = 0;
  function play(key = source, allowed = true, failAt = 0) {
    const player = createSpeechPlayer({
      replay: {
        session,
        source: key,
        sentences: ["First.", "Second."],
        authorize: async () => {
          grants++;
          return allowed;
        },
      },
      request: async () => {
        requests++;
        return requests === failAt
          ? new Response(null, { status: 403 })
          : new Response(new Uint8Array(8), { headers: { "content-type": "audio/pcm" } });
      },
      output: () => ({
        play: async () => {
          heard++;
        },
        stop() {},
      }),
    });
    player.speak("First.");
    player.speak("Second.");
    return player;
  }
  return { session, play, stats: () => [requests, grants, heard] };
}
test("whole source replays locally after fresh grants, never after denial", async () => {
  const x = setup();
  x.play();
  await delay(10);
  x.play();
  await delay(10);
  expect(x.stats()).toEqual([2, 2, 4]);
  x.play(source, false);
  await delay(10);
  expect(x.stats()).toEqual([2, 3, 4]);
  x.play();
  await delay(10);
  expect(x.stats()).toEqual([4, 3, 6]);
});
test("all key fields isolate clips and session destruction stops use", async () => {
  for (const patch of [{ id: "note" }, { revision: "2" }, { version: "v2" }, { voice: "two" }]) {
    const x = setup();
    x.play();
    await delay(10);
    x.play({ ...source, ...patch } as typeof source);
    await delay(10);
    expect(x.stats()).toEqual([4, 0, 4]);
  }
  const x = setup();
  x.play();
  await delay(10);
  x.play({ ...source, owner: "B" });
  await delay(10);
  expect(x.stats()).toEqual([2, 0, 2]);
  x.session.dispose();
  x.play();
  await delay(10);
  expect(x.stats()).toEqual([2, 0, 2]);
});
test("partial, cancelled, invalidated and oversized groups never replay", async () => {
  for (const mode of ["partial", "cancel", "forget", "clear", "size"]) {
    const x = setup(mode === "size" ? 12 : undefined);
    const p = x.play(source, true, mode === "partial" ? 2 : 0);
    if (mode === "cancel") p.stop();
    await delay(10);
    if (mode === "forget") x.session.forget(source.id);
    if (mode === "clear") x.session.clear();
    const before = x.stats()[0];
    x.play();
    await delay(10);
    expect(x.stats().slice(0, 2)).toEqual([before + 2, 0]);
  }
});
