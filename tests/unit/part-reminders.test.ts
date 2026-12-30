import { expect, test } from "bun:test";
import { letter, previewMail } from "../../apps/web/lib/parts/reminders/mail";
import { reminders, reminderTick } from "../../apps/web/lib/server/ops/parts/reminders";
import type { Rpc } from "../../apps/web/lib/server/ops/connect";

const id = "11111111-1111-4111-8111-111111111111";
const origin = "https://example.invalid";
const to = "tester@example.invalid";
test("subject is generic and both formats have the same one-press stop link", async () => {
  const message = letter(to, origin, id);
  expect(message.subject).toBe("A reminder from Tempo");
  for (const body of [message.text, message.html]) expect(body).toContain(origin + "/api/flow/reminders?stop=" + id);
  expect(await previewMail.send(message)).toBe("preview");
  expect(() => letter(to, "http://example.invalid", id)).toThrow();
});
test("private operations and crisis or medicine drafts cannot reach storage", async () => {
  let calls = 0;
  const db: Rpc = async () => { calls++; return {}; };
  const draft = (step: string) => reminders({ u: id, db, op: "add", input: { step, dismissed: true } });
  expect(await draft("I want to kill myself")).toEqual({ help: true });
  expect(await draft("Take my medication")).toEqual({ medicine: true });
  for (const op of ["stop", "receipt", "tick"]) {
    await expect(reminders({ u: id, db, op, input: {} })).rejects.toBeDefined();
  }
  expect(calls).toBe(0);
});
test("one bundle hands off once, records provider acceptance separately from email preview", async () => {
  let claimed = false;
  let sent = 0;
  const receipts: unknown[] = [];
  const db: Rpc = async (_, { op, a }) => {
    if (op === "receipt") receipts.push(a);
    if (claimed) return { work: [] };
    claimed = true;
    return { work: [{ id, targets: [{ id }], phone: true, mail: true, to, token: id }] };
  };
  for (let i = 0; i < 2; i++) await reminderTick(123, db, previewMail, async () => { sent++; return "sent"; }, origin);
  expect(sent).toBe(1);
  expect(receipts).toEqual([{ id, phone: "accepted", mail: "preview" }]);
});

test("the switch defaults to a closed route for reads and writes", async () => {
  const prior = process.env.NEXT_PUBLIC_TEMPO_PART_REMINDERS;
  delete process.env.NEXT_PUBLIC_TEMPO_PART_REMINDERS;
  try {
    const { GET, POST } = await import("../../apps/web/app/api/flow/reminders/route");
    const request = new Request(origin) as Parameters<typeof GET>[0];
    expect((await GET(request)).status).toBe(404);
    expect((await POST(request)).status).toBe(404);
  } finally {
    if (prior !== undefined) process.env.NEXT_PUBLIC_TEMPO_PART_REMINDERS = prior;
  }
});

test("a draft cannot change its owner and a missing provider never claims arrival", async () => {
  const calls: Record<string, unknown>[] = [];
  const db: Rpc = async (_, args) => {
    calls.push(args);
    return args.op === "tick" ? { work: [{ id, targets: [], phone: true, mail: true, to: null, token: null }] } : {};
  };
  await reminders({ db, u: id, op: "add", input: {
    u: "someone-else", step: "Open the notebook", channel: "app", follow: "once", due: Date.now() + 60000,
  } });
  expect(calls[0].u).toBe(id);
  await reminderTick(123, db);
  expect(calls.at(-1)?.a).toEqual({ id, phone: "failed", mail: "unavailable" });
});
