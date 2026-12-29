import { expect, test } from "bun:test";
import { catchUp, clock, exampleNotes, recent } from "../../apps/web/lib/parts/lecture/notes";
import { listen } from "../../apps/web/lib/parts/lecture/listen";

test("two minutes include the boundary, exclude marks and never exceed three lines", () => {
  const lines = [1, 2, 80, 90, 100].map(at => ({ at, text: String(at) }));
  expect(recent(lines, 122)).toEqual(lines.slice(-3));
  expect(recent([...lines, { at: 219, text: "", mark: true }], 220)).toEqual(lines.slice(-1));
});

test("three hours of generated speech keep bounded notes and opt-in tasks", async () => {
  const notes = exampleNotes();
  const file = new File(Array.from({ length: 10800 }, (_, i) =>
    "Read chapter " + i + " about sunlight and photosynthesis.\n"), "lesson.txt");
  const reader = file.stream().pipeThrough(new TextDecoderStream()).getReader();
  let at = 0;
  let rest = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    const rows = (rest + value).split("\n");
    rest = rows.pop() ?? "";
    for (const text of rows) notes.add({ id: at, at: at++, text });
  }
  notes.add({ id: at, at, mark: true, text: "" });
  expect(clock(at)).toBe("03:00:00");
  expect(notes.summary[0].at).toBe(10799);
  expect(notes.summary.length).toBeLessThanOrEqual(3);
  expect(notes.words.length).toBeLessThanOrEqual(8);
  expect(notes.tasks).toHaveLength(30);
  expect(notes.tasks.some(row => row.yes)).toBe(false);
});

test("a recognizer without local mode never starts", async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "window");
  let started = false;
  Object.defineProperty(globalThis, "window", { configurable: true, value: {
    SpeechRecognition: class { start() { started = true; } },
  } });
  try {
    await expect(listen("en-US", false, () => {}, async () => {}, () => {}, new AbortController().signal)).rejects.toThrow("No local speech");
    expect(started).toBe(false);
  } finally {
    if (original) Object.defineProperty(globalThis, "window", original);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("catch-up covers the full window in three chronological groups", () => {
  const lines = Array.from({ length: 14 }, (_, i) => ({ at: i * 10, text: String(i) }));
  const groups = catchUp([...lines, { mark: true, at: 100, text: "" }], 130);
  expect(groups).toHaveLength(3);
  expect(groups.map(g => g.text).join(" ")).toBe(lines.slice(1).map(l => l.text).join(" "));
});
