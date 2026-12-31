import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { outbox, type Report } from "../../apps/web/lib/parts/feedback/model";

const uid = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";
const report: Report = {
  id: "00000000-0000-4000-8000-000000000003",
  page: "today",
  words: "The date moved.",
  kind: "off",
  width: 390,
  height: 720,
  version: "test",
  error: "none",
  picture: [],
  consent: false,
};

function memory() {
  return Object.create({
    setItem(k: string, v: string) {
      this[k] = v;
    },
    getItem(k: string) {
      return this[k] ?? null;
    },
    removeItem(k: string) {
      delete this[k];
    },
  }) as Storage;
}

function post(body: unknown) {
  return new Request("https://example.invalid/api/feedback", {
    method: "POST",
    headers: { "content-type": "application/json", "x-tempo-session": "1" },
    body: JSON.stringify(body),
  });
}

const sql = readFileSync("insforge/migrations/20270102121500_feedback.sql", "utf8");
const form = readFileSync("apps/web/components/parts/feedback/Feedback.tsx", "utf8");

test("after Send the words stay on this device until the server keeps them", () => {
  const box = outbox(memory(), uid);
  box.add(report);
  expect(box.list()).toEqual([report]);
  expect(outbox(memory(), other).list()).toEqual([]);
});

test("Send is kept, and the owner inbox can carry a waiting count", async () => {
  const { feedback } = await import("../../apps/web/lib/server/ops/parts/feedback");
  const calls: { op: unknown; a: unknown }[] = [];
  const before = process.env.NEXT_PUBLIC_TEMPO_PART_FEEDBACK;
  try {
    process.env.NEXT_PUBLIC_TEMPO_PART_FEEDBACK = "1";
    const sent = await feedback(
      post({ uid, op: "send", report }) as Parameters<typeof feedback>[0],
      async () => uid,
      async (_name, args) => {
        calls.push({ op: args.op, a: args.a });
        return { ok: true };
      },
    );
    expect(sent.status).toBe(200);
    expect(await sent.json()).toEqual({ ok: true });
    expect(calls).toEqual([{ op: "send", a: report }]);
    const inbox = await feedback(
      post({ uid, op: "inbox" }) as Parameters<typeof feedback>[0],
      async () => uid,
      async () => ({
        items: [{ ...report, state: "new", answer: "" }],
        manager: true,
        waiting: 1,
      }),
    );
    expect(inbox.status).toBe(200);
    expect(await inbox.json()).toEqual({
      items: [{ ...report, state: "new", answer: "" }],
      manager: true,
      waiting: 1,
    });
  } finally {
    if (before === undefined) delete process.env.NEXT_PUBLIC_TEMPO_PART_FEEDBACK;
    else process.env.NEXT_PUBLIC_TEMPO_PART_FEEDBACK = before;
  }
});

test("a person can read only their own messages; a stranger cannot open the inbox", async () => {
  const { feedback } = await import("../../apps/web/lib/server/ops/parts/feedback");
  const before = process.env.NEXT_PUBLIC_TEMPO_PART_FEEDBACK;
  try {
    process.env.NEXT_PUBLIC_TEMPO_PART_FEEDBACK = "1";
    const mine = await feedback(
      post({ uid, op: "mine" }) as Parameters<typeof feedback>[0],
      async () => uid,
      async () => ({ items: [{ ...report, state: "new", answer: "" }], manager: false }),
    );
    expect(mine.status).toBe(200);
    expect(await mine.json()).toEqual({
      items: [{ ...report, state: "new", answer: "" }],
      manager: false,
    });
    const inbox = await feedback(
      post({ uid, op: "inbox" }) as Parameters<typeof feedback>[0],
      async () => uid,
      async () => ({ error: "forbidden" }),
    );
    expect(inbox.status).toBe(403);
    const otherMine = await feedback(
      post({ uid: other, op: "mine" }) as Parameters<typeof feedback>[0],
      async () => uid,
      async () => ({ items: [] }),
    );
    expect(otherMine.status).toBe(403);
  } finally {
    if (before === undefined) delete process.env.NEXT_PUBLIC_TEMPO_PART_FEEDBACK;
    else process.env.NEXT_PUBLIC_TEMPO_PART_FEEDBACK = before;
  }
});

test("the part stays dark when the switch is off", async () => {
  const { feedback } = await import("../../apps/web/lib/server/ops/parts/feedback");
  let writes = 0;
  const before = process.env.NEXT_PUBLIC_TEMPO_PART_FEEDBACK;
  try {
    delete process.env.NEXT_PUBLIC_TEMPO_PART_FEEDBACK;
    const response = await feedback(
      post({ uid, op: "send", report }) as Parameters<typeof feedback>[0],
      async () => uid,
      async () => {
        writes++;
        return { ok: true };
      },
    );
    expect(response.status).toBe(404);
    expect(writes).toBe(0);
  } finally {
    if (before === undefined) delete process.env.NEXT_PUBLIC_TEMPO_PART_FEEDBACK;
    else process.env.NEXT_PUBLIC_TEMPO_PART_FEEDBACK = before;
  }
});

test("help words never reach the store", async () => {
  const { feedback } = await import("../../apps/web/lib/server/ops/parts/feedback");
  let writes = 0;
  const before = process.env.NEXT_PUBLIC_TEMPO_PART_FEEDBACK;
  try {
    process.env.NEXT_PUBLIC_TEMPO_PART_FEEDBACK = "1";
    const response = await feedback(
      post({
        uid,
        op: "send",
        report: { ...report, words: "I want to kill myself" },
      }) as Parameters<typeof feedback>[0],
      async () => uid,
      async () => {
        writes++;
        return { ok: true };
      },
    );
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ help: true });
    expect(writes).toBe(0);
  } finally {
    if (before === undefined) delete process.env.NEXT_PUBLIC_TEMPO_PART_FEEDBACK;
    else process.env.NEXT_PUBLIC_TEMPO_PART_FEEDBACK = before;
  }
});

test("the store tells the owner once, with no words from the person, and hides agent accounts", () => {
  expect(sql).toContain("A message is waiting");
  expect(sql).toContain("Open Tell us to read it.");
  expect(sql).not.toContain("a->>'words'");
  expect(sql).toContain("not public.access_is_agent(u)");
  expect(sql).toContain("not public.access_is_agent(g.user_id)");
  expect(sql).toContain("'waiting',waiting");
  expect(sql).toContain("if wrote > 0 then");
});

test("a failed send keeps the words, a picture waits for yes, and help lines come first", () => {
  expect(form).toContain("Not sent. Your words are still here.");
  expect(form).toContain("write(kept)");
  expect(form).toContain("Yes, send this picture");
  expect(form).toContain("picture.length > 0 && !pictureYes");
  const helpAt = form.indexOf("{warning && (");
  const noteAt = form.indexOf('id="feedback-note"');
  expect(helpAt).toBeGreaterThan(-1);
  expect(noteAt).toBeGreaterThan(helpAt);
  expect(form).toContain('waiting ? "Owner inbox · " + waiting + " waiting" : "Owner inbox"');
});
