import { describe, expect, test } from "bun:test";
import { example, moves, parseScene, scenes } from "../../apps/web/lib/parts/explainers/scenes";
import { samples, widgetLabel } from "../../apps/web/lib/parts/explainers/paint";
import { concern } from "../../apps/web/lib/ai/crisis";

describe("Illustrated lessons", () => {
  test("one complete, sourced sample per movement", () => {
    expect(scenes.map((s) => s.move)).toEqual([...moves]);
    for (const scene of scenes) {
      expect(example(scene.move)).toEqual(parseScene(JSON.stringify(scene)));
      expect(scene.steps.reduce((sum, cue) => sum + cue.seconds, 0)).toBe(24);
      expect(
        concern([scene.title, ...scene.steps.flatMap((t) => [t.label, t.words])].join("\n"))
      ).toBeNull();
    }
  });
  test("closed schema, no executable sources or malformed cues", () => {
    const scene = scenes[0];
    for (const patch of [
      { move: "spin" },
      { extra: true },
      { title: "" },
      { url: "javascript:void(0)" },
      { steps: [] },
      ...[
        { seconds: 4 },
        { seconds: 23 },
        { seconds: "5" },
        { seconds: 5.1 },
        { words: " " },
        { label: null },
        { more: true },
      ].map((p) => ({ steps: scene.steps.map((t) => ({ ...t, ...p })) })),
    ]) {
      expect(() => parseScene(JSON.stringify({ ...scene, ...patch }))).toThrow();
    }
  });
  test("duration limits are inclusive", () => {
    for (const seconds of [
      [5, 5, 5, 5],
      [22, 22, 23, 23],
    ]) {
      const steps = scenes[0].steps.map((t, i) => ({ ...t, seconds: seconds[i] }));
      expect(parseScene(JSON.stringify({ ...scenes[0], steps })).steps).toEqual(steps);
    }
  });
  test("all four widgets describe the numbers without motion", () => {
    expect(samples.map(widgetLabel)).toEqual([
      "Rain in mm · Mon to Sun · 3, 2, 6, 0, 1, 7, 4",
      "Jar · 65% full",
      "Metronome · 60 beats a minute",
      "Energy tide · 45%",
    ]);
  });
});

test("a hidden tab cannot start a partial export", async () => {
  const { video } = await import("../../apps/web/lib/parts/explainers/save");
  const prior = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", { configurable: true, value: { hidden: true } });
  try {
    expect(() => video(scenes[0], false, new AbortController().signal)).toThrow("hidden");
  } finally {
    if (prior) Object.defineProperty(globalThis, "document", prior);
    else Reflect.deleteProperty(globalThis, "document");
  }
});
