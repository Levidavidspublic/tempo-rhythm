import { expect, test } from "bun:test";
import { createCalmSound } from "./sound";

test("unsupported playback stays off and clears choices on disposal", () => {
  let opened = 0;
  const sound = createCalmSound(() => {
    opened++;
    throw new Error("No sound");
  });
  const defaults = sound.getSnapshot();
  sound.setVolume(99);
  sound.choose("rain");
  sound.setMinutes(0);
  expect(opened).toBe(0);
  sound.play();
  expect(opened).toBe(1);
  expect(sound.getSnapshot()).toMatchObject({ playing: false, unavailable: true });
  sound.dispose();
  sound.play();
  sound.setVolume(80);
  expect(opened).toBe(1);
  expect(sound.getSnapshot()).toEqual(defaults);
});
