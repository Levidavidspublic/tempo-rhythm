import { expect, test } from "bun:test";
import { createReader, type Approved } from "./index";
import { LINES } from "../../../ai/dose-lines";

const source: Approved = {
  owner: "A",
  revision: "1",
  lang: "en",
  kind: "answer",
  checked: true,
  sentences: ["Walk now."],
};
const query = { id: "turn", revision: "1", index: 0, sentence: "Walk now.", voice: "one" };
function setup(doc = source, consent = true, budget = true) {
  const spent: number[] = [];
  const words: string[] = [];
  const read = createReader({
    resolve: async () => doc,
    consent: async () => consent,
    reserve: async () =>
      budget
        ? (ms) => {
            spent.push(ms);
          }
        : null,
    open: async ({ text }) => {
      words.push(text);
      return new ReadableStream({
        start(c) {
          c.enqueue(new Uint8Array(480));
          c.close();
        },
      });
    },
  });
  return { read, spent, words };
}
const signal = new AbortController().signal;
test("trusted owner, English, checked exact revision and approved words only", async () => {
  const { read, words } = setup();
  for (const patch of [
    { owner: "A" },
    { sentence: "Other." },
    { revision: "2" },
    { index: 1 },
    { voice: "clone" },
  ])
    expect((await read("A", { ...query, ...patch }, signal)).status).toBe(403);
  expect((await read("B", query, signal)).status).toBe(403);
  for (const instance of [
    setup({ ...source, checked: false }),
    setup({ ...source, lang: "fr" }),
    setup(source, false),
    setup(source, true, false),
  ])
    expect((await instance.read("A", query, signal)).status).toBe(403);
  expect(words).toEqual([]);
});
test("notes and typed fixed help remain verbatim and usage settles once", async () => {
  for (const kind of ["emergency", "dose", "note"] as const) {
    const sentence = kind === "note" ? query.sentence : LINES[kind][0];
    const { read, words, spent } = setup({ ...source, kind });
    const response = await read("A", { ...query, sentence }, signal);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect((await response.arrayBuffer()).byteLength).toBe(480);
    expect(words).toEqual([sentence]);
    expect(spent).toEqual([10]);
  }
});
test("one active per owner and a bounded rolling allowance including fallback", async () => {
  const { read } = setup();
  const first = await read("A", query, signal);
  expect((await read("A", query, signal)).status).toBe(429);
  await first.body!.cancel();
  for (let n = 1; n < 30; n++) await (await read("A", query, signal)).arrayBuffer();
  expect((await read("A", query, signal)).status).toBe(429);
});
test("browser only with affirmative consent and a funded request", async () => {
  const { read } = setup();
  expect((await read("A", { ...query, sentence: "Wrong." }, signal)).status).toBe(403);
  const spent: number[] = [];
  const fallback = createReader({
    resolve: async () => source,
    consent: async () => true,
    reserve: async () => (ms) => {
      spent.push(ms);
    },
    open: async () => null,
  });
  expect((await fallback("A", query, signal)).status).toBe(204);
  expect(spent).toEqual([30000]);
});

test("two owners have independent audio and stops, unused time is released", async () => {
  const spent: string[] = [];
  const read = createReader({
    resolve: async (owner) => ({ ...source, owner, sentences: [owner + "."] }),
    consent: async () => true,
    reserve: async (owner) => (ms) => {
      spent.push(owner + ms);
    },
    open: async ({ text }) =>
      new ReadableStream({
        start(c) {
          c.enqueue(new Uint8Array(48).fill(text.charCodeAt(0)));
          c.close();
        },
      }),
  });
  const a = new AbortController();
  const first = await read("A", { ...query, sentence: "A." }, a.signal);
  const second = await read("B", { ...query, sentence: "B." }, signal);
  a.abort();
  await expect((async () => first.arrayBuffer())()).rejects.toThrow("Stopped");
  expect(new Uint8Array(await second.arrayBuffer())[0]).toBe(66);
  expect(spent.sort()).toEqual(["A0", "B1"]);
});

test("ordinary checked sentences and every fixed help line retain their exact source", async () => {
  const sentences = [
    "Pick one task and/or one break.",
    "Help is open 24/7.",
    "It costs €20.",
    "Set the oven to 180°.",
    "Task #3 is next.",
    "Use Node.js for this.",
    "Read the file: page two.",
    "Good work 🙂.",
    "One\nstep.",
  ];
  const { read, words } = setup({ ...source, sentences });
  for (const [index, sentence] of sentences.entries()) {
    const response = await read("A", { ...query, index, sentence }, signal);
    expect(response.status).toBe(200);
    await response.arrayBuffer();
  }
  expect(words).toHaveLength(sentences.length);
  for (const kind of Object.keys(LINES) as (keyof typeof LINES)[]) {
    const fixed = setup({ ...source, kind });
    const sentence = LINES[kind][0];
    await (await fixed.read("A", { ...query, sentence }, signal)).arrayBuffer();
    expect(fixed.words).toEqual([sentence]);
  }
});
test("device consent alone never sends text to the worker", async () => {
  let sent = false;
  const read = createReader({
    resolve: async () => source,
    consent: async (_, mode) => mode === "browser",
    reserve: async () => () => {},
    open: async () => {
      sent = true;
      return null;
    },
  });
  expect((await read("A", query, signal)).status).toBe(204);
  expect(sent).toBe(false);
});
test("missing socket authorizes only funded browser fallback", async () => {
  const { connectPrivate } = await import("./connect");
  const read = createReader({
    resolve: async () => source,
    consent: async () => true,
    reserve: async () => () => {},
    open: connectPrivate("/tmp/missing-" + crypto.randomUUID()),
  });
  expect((await read("A", query, signal)).status).toBe(204);
});

test("checked notation becomes speech without opening files or links", async () => {
  const sentences = [
    "It costs £20.",
    "It costs ₪20.",
    "Two + two = four.",
    "2 × 3 is six.",
    "Add ½ cup of water.",
    "Use Next.js for this.",
    "Open report.pdf first.",
    "Book it on Booking.com.",
    "Check the data: it is ready.",
    "Do it Mon / Tue.",
    "Tea w/ milk.",
    "🇮🇱 Trip to Israel.",
    "• Buy milk",
    "Start → finish.",
    "non‑breaking space",
    "10:30.",
    "42",
    "€20",
    "20°C",
    "C#",
    "🙂",
  ];
  const { read, words } = setup({ ...source, sentences });
  for (const [index, sentence] of sentences.entries()) {
    const response = await read("A", { ...query, index, sentence }, signal);
    expect(response.status).toBe(sentence === "🙂" ? 205 : 200);
    await response.arrayBuffer();
  }
  expect(words).toContain("Open report dot pdf first.");
  expect(words.slice(-3)).toEqual(["20 euros", "20 degrees C", "C sharp"]);
  expect((await read("A", { ...query, sentence: "🙂" }, signal)).status).toBe(403);
});

test("replay uses the same approval, private consent and ledger without synthesis", async () => {
  for (const instance of [
    setup(source, false),
    setup(source, true, false),
    setup({ ...source, checked: false }),
  ])
    expect((await instance.read("A", query, signal, "replay")).status).toBe(403);
  const { read, spent, words } = setup();
  expect((await read("B", query, signal, "replay")).status).toBe(403);
  expect((await read("A", query, signal, "replay")).status).toBe(204);
  expect(spent).toEqual([30000]);
  expect(words).toEqual([]);
});
