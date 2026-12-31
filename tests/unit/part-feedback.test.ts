import { expect, test } from "bun:test";
import {
  groups,
  layout,
  masked,
  outbox,
  question,
  type Report,
} from "../../apps/web/lib/parts/feedback/model";
import { concern } from "../../apps/web/lib/ai/crisis";

const report: Report = {
  id: "example",
  page: "today",
  words: "Late date",
  kind: "off",
  width: 390,
  height: 720,
  version: "test",
  error: "none",
  picture: [],
  consent: false,
};
test("an account sees only its own waiting reports, one per id", () => {
  const storage = Object.create({
    setItem(k: string, v: string) {
      this[k] = v;
    },
    getItem(k: string) {
      return this[k];
    },
    removeItem(k: string) {
      delete this[k];
    },
  });
  const a = outbox(storage, "a"),
    b = outbox(storage, "b");
  a.add(report);
  a.add(report);
  expect(a.list()).toEqual([report]);
  expect(b.list()).toEqual([]);
  b.remove(report.id);
  expect(a.list()).toHaveLength(1);
  a.remove(report.id);
  expect(a.list()).toEqual([]);
});
test("day ten supersedes a missed question", () => {
  const day = 86400000;
  expect(question(0, 0, 2 * day)).toBe(0);
  expect(question(0, 0, 3 * day)).toBe(3);
  expect(question(0, 3, 7 * day)).toBe(0);
  expect(question(0, 0, 10 * day)).toBe(10);
  expect(question(0, 10, 11 * day)).toBe(0);
});
test("same words grouped by page and sentiment", () => {
  const i = { ...report, state: "new" as const, answer: "" };
  expect(
    groups([
      i,
      { ...i, words: "LATE date!" },
      { ...i, page: "guide" },
      { ...i, kind: "like" },
    ]).map((g) => g.length),
  ).toEqual([2, 1, 1]);
});
test("picture measures text positions and colour without reading words", () => {
  const node = {
    get textContent() {
      throw Error("private");
    },
    matches: () => false,
    childNodes: [{ nodeType: 3 }],
    closest: () => false,
    getBoundingClientRect: () => ({
      left: 9,
      top: 15,
      width: 222,
      height: 32,
      bottom: 47,
      right: 231,
    }),
  };
  expect(
    layout(
      {
        body: node,
        createRange: () => ({
          selectNodeContents() {},
          getClientRects: () => [node.getBoundingClientRect()],
        }),
        createElement: () => ({ getContext: () => ({
          clearRect() {}, fillRect() {},
          getImageData: () => ({ data: new Uint8ClampedArray([24, 92, 130, 255]) }),
        }) }),
        defaultView: { getComputedStyle: () => ({
          visibility: "visible", overflowX: "visible", overflowY: "visible",
        }) },
      } as unknown as Document,
      390,
      800,
    ),
  ).toEqual([
    [9, 15, 222, 32, "paint", "#185c82", 0],
    [9, 15, 222, 32, "blur", "#185c82", 4],
  ]);
});
test("shared crisis check precedes delivery", () =>
  expect(concern("I want to kill myself")).toBe("clear"));

test("the brush removes underlying geometry before saving", () => {
  expect(
    masked([
      [10, 10, 20, 20, "line"],
      [0, 0, 50, 50, "cover"],
      [80, 80, 10, 10, "panel"],
    ]),
  ).toEqual([
    [0, 0, 50, 50, "cover"],
    [80, 80, 10, 10, "panel"],
  ]);
});

test("route is dark by default and checks identity, crisis and allowed metadata before writing", async () => {
  const { feedback } = await import(
    "../../apps/web/lib/server/ops/parts/feedback"
  );
  const uid = "00000000-0000-4000-8000-000000000001";
  const send = {
    uid,
    op: "send",
    report: { ...report, id: "00000000-0000-4000-8000-000000000002" },
  };
  let writes = 0;
  const run = (data: unknown) =>
    feedback(
      new Request("https://example.invalid/api/feedback", {
        method: "POST",
        headers: { "content-type": "application/json", "x-tempo-session": "1" },
        body: JSON.stringify(data),
      }) as Parameters<typeof feedback>[0],
      async () => uid,
      async () => {
        writes++;
        return { ok: true };
      },
    );
  const before = process.env.NEXT_PUBLIC_TEMPO_PART_FEEDBACK;
  try {
    delete process.env.NEXT_PUBLIC_TEMPO_PART_FEEDBACK;
    expect((await run(send)).status).toBe(404);
    process.env.NEXT_PUBLIC_TEMPO_PART_FEEDBACK = "1";
    expect((await run({ ...send, uid: send.report.id })).status).toBe(403);
    expect(
      (
        await run({
          ...send,
          report: { ...send.report, chat: "secret example" },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await run({
          ...send,
          report: { ...send.report, words: "I want to kill myself" },
        })
      ).status,
    ).toBe(422);
    expect(writes).toBe(0);
    expect((await run(send)).status).toBe(200);
    expect(writes).toBe(1);
  } finally {
    if (before === undefined)
      delete process.env.NEXT_PUBLIC_TEMPO_PART_FEEDBACK;
    else process.env.NEXT_PUBLIC_TEMPO_PART_FEEDBACK = before;
  }
});

test("the server accepts painted pixels but refuses arbitrary CSS and URLs", async () => {
  const { feedback } = await import("../../apps/web/lib/server/ops/parts/feedback");
  const uid = "00000000-0000-4000-8000-000000000001";
  const send = (color: string) => feedback(
    new Request("https://example.invalid/api/feedback", {
      method: "POST",
      headers: { "content-type": "application/json", "x-tempo-session": "1" },
      body: JSON.stringify({
        uid, op: "send", report: {
          ...report, id: uid, picture: [[1, 2, 30, 40, "paint", color, 3]],
        },
      }),
    }) as Parameters<typeof feedback>[0],
    async () => uid,
    async () => ({ ok: true }),
  );
  const before = process.env.NEXT_PUBLIC_TEMPO_PART_FEEDBACK;
  try {
    process.env.NEXT_PUBLIC_TEMPO_PART_FEEDBACK = "1";
    expect((await send("url(https://example.invalid)")).status).toBe(400);
    expect((await send("#185c82")).status).toBe(200);
  } finally {
    if (before === undefined) delete process.env.NEXT_PUBLIC_TEMPO_PART_FEEDBACK;
    else process.env.NEXT_PUBLIC_TEMPO_PART_FEEDBACK = before;
  }
});
