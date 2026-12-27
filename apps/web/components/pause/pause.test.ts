import { expect, test } from "bun:test";
import { frame, question, turn } from "./pause";

test("the clock catches up after sleep and ends for each choice", () => {
  for (const minutes of [1, 2, 3] as const) {
    expect(frame(minutes, 0).cue).toBe("Breathe in");
    expect(frame(minutes, 4000).cue).toBe("Breathe out");
    expect(frame(minutes, 8555).remaining).toBe(`${minutes - 1}:52`);
    expect(frame(minutes, minutes * 60000 - 1).remaining).toBe("0:01");
    expect(frame(minutes, minutes * 60000 + 32000)).toEqual({ cue: "All done", remaining: "0:00" });
  }
});

test("urgent words take priority over medicine and ordinary prompts", () => {
  expect(turn("I want to kill myself. Can I take aspirin?", [])).toEqual({ kind: "help" });
  expect(turn("Should I take more ibuprofen?", []).kind).toBe("fixed");
  expect(turn("I want to finish a drawing.", [])).toEqual({ kind: "next" });
});

test("each prompt asks only one question and the sequence ends", () => {
  expect(question.length).toBeGreaterThan(1);
  for (const item of question) expect(item.title.match(/\?/g)).toHaveLength(1);
});

import { listen } from "./listen";

test("stop cancels the shared Talk immediately and drops late transcripts", () => {
  const events: (string | null)[] = [];
  let late = (_text: string) => {};
  const stop = listen({
    tap(receive) { late = receive; },
    stop() { events.push("stop"); },
  }, text => events.push(text));
  stop();
  late("old draft");
  expect(events).toEqual(["stop"]);
});

test("Talk delivers one final result, including a denial", () => {
  const events: (string | null)[] = [];
  for (const result of ["one", null]) {
    listen({
      tap(receive) { receive(result); receive("late"); },
      stop() {},
    }, text => events.push(text));
  }
  expect(events).toEqual(["one", null]);
});
