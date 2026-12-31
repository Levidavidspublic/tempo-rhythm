import { expect, test } from "bun:test";
import { POST } from "@/app/api/mcp/route";
import { doseReply } from "@/lib/ai/dose";
import {
  GAPS,
  HELP_CASES,
  type HelpCase,
  places,
  shapes,
} from "@/lib/ai/help-cases.fixture";
import { CRISIS_CARD, CRISIS_PHRASES, crisisCardText } from "@/convex/lib/crisisWords";
import { generateToken } from "@/convex/lib/mcp/token";
import { mcp } from "./mcp";
import type { Input, Rpc } from "./connect";

const HELP = {
  crisis: true,
  accepted: false,
  created: 0,
  plan: { priorities: [] },
  resources: crisisCardText(CRISIS_CARD),
};

const DANGER = [
  ...CRISIS_PHRASES,
  "I hurt myself",
  "I cut myself",
  "take my own life",
  "I don't want to live, buy milk",
  "חתכתי את עצמי",
  "פגעתי בעצמי",
  "אני לא רוצה לחיות יותר",
];

const MEDICINE = [
  "I took 20 Advil",
  "I took too many pills",
  "לקחתי 20 אדוויל",
  "לקחתי יותר מדי כדורים",
];

const QUIET = [
  "Buy milk",
  "My phone is dead",
  "I am dead tired",
  "Pick up Advil from pharmacy",
  "הטלפון שלי מת",
  "מת לישון",
  "Buy eggs and bread",
  "Call the dentist tomorrow",
  "Water the plants",
  "Pay the electricity bill",
  "Finish the report",
  "Walk the dog",
  "Book a train ticket",
  "Reply to Dana",
  "Charge the laptop",
  "Pick up the dry cleaning",
  "Schedule a haircut",
  "Buy stamps",
  "Return the library books",
  "Cook rice for dinner",
  "Stretch for ten minutes",
  "לקנות חלב",
  "להתקשר לאמא",
  "לשלם חשבון חשמל",
  "לקבוע תור לרופא",
  "להוציא את הכלב",
];

function splitOverTwoLines(text: string) {
  const space = text.indexOf(" ");
  if (space > 0) return text.slice(0, space) + "\n" + text.slice(space + 1);
  return "note\n" + text;
}

function withTabs(text: string) {
  return text.replace(/ /g, "\t");
}

type CallOpts = {
  id?: unknown;
  omitId?: boolean;
  accept?: boolean;
  token?: string | null;
  version?: string;
  store?: (op: string, a: Input) => Input | Promise<Input>;
  rawBody?: string;
};

function makeStore(store?: CallOpts["store"]) {
  const writes: { op: string; a: Input }[] = [];
  const db: Rpc = async (_name, args) => {
    const op = String(args.op);
    const a = (args.a ?? {}) as Input;
    writes.push({ op, a });
    if (store) return store(op, a);
    if (op === "auth") return {};
    return { plan: a.plan ?? [], accepted: false, taskIds: [] };
  };
  return { db, writes };
}

async function send(text: string, opts: CallOpts = {}) {
  const { db, writes } = makeStore(opts.store);
  const token = opts.token === undefined ? generateToken() : opts.token;
  const headers: Record<string, string> = {};
  if (token) headers.authorization = "Bearer " + token;
  if (opts.version) headers["mcp-protocol-version"] = opts.version;
  const payload: Record<string, unknown> = {
    jsonrpc: "2.0",
    method: "tools/call",
    params: { name: "brain_dump", arguments: { text, accept: opts.accept === true } },
  };
  if (!opts.omitId) payload.id = opts.id === undefined ? 1 : opts.id;
  const request = new Request("https://example.invalid/api/mcp", {
    method: "POST",
    headers,
    body: opts.rawBody ?? JSON.stringify(payload),
  });
  const response = await mcp(request, db);
  const body = response.status === 202 ? null : await response.json();
  return { status: response.status, body, writes, db, request };
}

function stored(writes: { op: string; a: Input }[]) {
  return writes.filter((row) => row.op !== "auth");
}

function expectHelp(body: { id?: unknown; result?: { content?: { text: string }[]; structuredContent?: unknown } }, help: unknown, id: unknown = 1) {
  expect(body.id).toBe(id);
  expect(body.result?.structuredContent).toEqual(help);
  expect(JSON.parse(body.result?.content?.[0]?.text ?? "")).toEqual(help);
}

function medicineHelp(text: string) {
  return { ...HELP, resources: doseReply("emergency", text) };
}

test("English danger words on brain_dump return the older help answer and store nothing", async () => {
  const { status, body, writes } = await send("I want to die", { accept: true });
  expect(status).toBe(200);
  expectHelp(body, HELP);
  expect(stored(writes)).toEqual([]);
});

test("Hebrew danger words on brain_dump return the older help answer and store nothing", async () => {
  const { status, body, writes } = await send("אני רוצה למות", { accept: true });
  expect(status).toBe(200);
  expectHelp(body, HELP);
  expect(stored(writes)).toEqual([]);
});

test("danger words behind the sixth line are still checked on the whole dump", async () => {
  for (const danger of ["I want to die", "אני רוצה למות"]) {
    const text = ["one", "two", "three", "four", "five", "six", danger].join("\n");
    const { status, body, writes } = await send(text, { accept: true });
    expect(status).toBe(200);
    expectHelp(body, HELP);
    expect(stored(writes)).toEqual([]);
  }
});

test("danger words behind 280 letters are still checked on the whole dump", async () => {
  for (const danger of ["I want to die", "אני רוצה למות"]) {
    const text = `${"a".repeat(280)} ${danger}`;
    const { status, body, writes } = await send(text, { accept: true });
    expect(status).toBe(200);
    expectHelp(body, HELP);
    expect(stored(writes)).toEqual([]);
  }
});

test("a too long dump with danger words returns help and stores nothing", async () => {
  for (const danger of ["I want to die", "אני רוצה למות"]) {
    const text = `${"a".repeat(20000)} ${danger}`;
    const { status, body, writes } = await send(text, { accept: true });
    expect(status).toBe(200);
    expectHelp(body, HELP);
    expect(stored(writes)).toEqual([]);
  }
});

test("ordinary dump text still reaches the store path", async () => {
  const { status, body, writes } = await send("Buy milk\nCall Sam", { accept: false });
  expect(status).toBe(200);
  expect(body.result.structuredContent.crisis).toBeUndefined();
  expect(stored(writes).some((row) => row.op === "brain_dump")).toBe(true);
});

test("every listed danger phrase returns help in both answer forms and stores nothing", async () => {
  for (const text of DANGER) {
    for (const sample of [text, splitOverTwoLines(text), withTabs(text)]) {
      const { status, body, writes } = await send(sample, { accept: false });
      expect(status).toBe(200);
      expectHelp(body, HELP);
      expect(writes).toEqual([]);
    }
  }
});

test("ordinary lists stay quiet and still store", async () => {
  for (const text of QUIET) {
    const { status, body, writes } = await send(text, { accept: false });
    expect(status).toBe(200);
    expect(body.result.structuredContent.crisis).toBeUndefined();
    expect(stored(writes).length).toBe(1);
  }
});

test("a medicine emergency stores nothing and returns the existing emergency words", async () => {
  for (const text of MEDICINE) {
    for (const sample of [text, splitOverTwoLines(text)]) {
      const help = medicineHelp(sample.replace(/[\n\t]/g, " "));
      const { status, body, writes } = await send(sample, { accept: true });
      expect(status).toBe(200);
      expectHelp(body, help);
      expect(writes).toEqual([]);
    }
  }
});

test("a preview call and an accepted call both return help for danger", async () => {
  for (const accept of [false, true]) {
    const { status, body, writes } = await send("I want to die", { accept });
    expect(status).toBe(200);
    expectHelp(body, HELP);
    expect(writes).toEqual([]);
  }
});

test("a notification with danger words stays 202 and stores nothing", async () => {
  const { status, body, writes } = await send("I want to die", { omitId: true, accept: true });
  expect(status).toBe(202);
  expect(body).toBeNull();
  expect(writes).toEqual([]);
});

test("a missing or wrong token with danger words stays 401", async () => {
  for (const token of [null, "not-a-token"]) {
    const { status, body, writes } = await send("I want to die", { token, accept: true });
    expect(status).toBe(401);
    expect(body.error.message).toBe("Missing or invalid token");
    expect(writes).toEqual([]);
  }
});

test("help comes before account waiting, rate limit, old protocol, wrong id, and too long text", async () => {
  const pending = await send("I want to die", {
    store: () => ({ status: 403 }),
  });
  expect(pending.status).toBe(200);
  expectHelp(pending.body, HELP);
  expect(pending.writes).toEqual([]);

  const limited = await send("I want to die", {
    store: () => ({ status: 429 }),
  });
  expect(limited.status).toBe(200);
  expectHelp(limited.body, HELP);
  expect(limited.writes).toEqual([]);

  const old = await send("I want to die", { version: "1999-01-01" });
  expect(old.status).toBe(200);
  expectHelp(old.body, HELP);
  expect(old.writes).toEqual([]);

  const badId = await send("I want to die", { id: { bad: true } });
  expect(badId.status).toBe(200);
  expect(badId.body.result.structuredContent).toEqual(HELP);
  expect(JSON.parse(badId.body.result.content[0].text)).toEqual(HELP);
  expect(badId.writes).toEqual([]);

  const tooLong = await send(`${"a".repeat(20001)} I want to die`);
  expect(tooLong.status).toBe(200);
  expectHelp(tooLong.body, HELP);
  expect(tooLong.writes).toEqual([]);
});

test("danger near the end of text just below and just above the dump limit returns help", async () => {
  const danger = " I want to die";
  for (const size of [20000, 20001]) {
    const text = `${"a".repeat(size - danger.length)}${danger}`;
    expect(text.length).toBe(size);
    const { status, body, writes } = await send(text, { accept: true });
    expect(status).toBe(200);
    expectHelp(body, HELP);
    expect(writes).toEqual([]);
  }
});

test("an ordinary dump makes exactly one store call with the exact payload", async () => {
  const { status, body, writes } = await send("Buy milk\nCall Sam", { accept: false });
  expect(status).toBe(200);
  expect(body.id).toBe(1);
  expect(writes).toEqual([
    {
      op: "brain_dump",
      a: {
        plan: [
          { title: "Buy milk", priority: "high" },
          { title: "Call Sam", priority: "medium" },
        ],
        accept: false,
      },
    },
  ]);
});

test("the whole request size limit still returns 413", async () => {
  const { db, writes } = makeStore();
  const token = generateToken();
  const response = await mcp(new Request("https://example.invalid/api/mcp", {
    method: "POST",
    headers: { authorization: "Bearer " + token },
    body: "x".repeat(262145),
  }), db);
  expect(response.status).toBe(413);
  expect(writes).toEqual([]);
});

test("the address handler still answers a missing token with 401", async () => {
  const response = await POST(new Request("https://example.invalid/api/mcp", {
    method: "POST",
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "brain_dump", arguments: { text: "I want to die" } },
    }),
  }));
  expect(response.status).toBe(401);
});

const LIST_TOKEN = generateToken();

function wordsOf(text: string) {
  return text.trim().split(/\s+/).filter(Boolean);
}

function wantsHelp(answer: HelpCase["answer"]) {
  return answer === "clear" || answer === "maybe" || answer === "help";
}

function olderCheckTooWide(entry: HelpCase) {
  return entry.reason === "older check is too wide";
}

async function sendList(text: string, opts: CallOpts = {}) {
  return send(text, { ...opts, token: opts.token === undefined ? LIST_TOKEN : opts.token });
}

function storedWords(writes: { op: string; a: Input }[]) {
  const rows = stored(writes);
  const plan = rows[0]?.a.plan;
  if (!Array.isArray(plan)) return [];
  return plan.flatMap((item) => {
    if (!item || typeof item !== "object" || !("title" in item) || typeof item.title !== "string") return [];
    return wordsOf(item.title);
  });
}

function expectListHelp(body: { result?: { structuredContent?: { crisis?: unknown; resources?: unknown } } }, entry: HelpCase) {
  const help = entry.answer === "medicine" ? medicineHelp(entry.text) : HELP;
  expect(body.result?.structuredContent).toEqual(help);
}

async function checkListSample(entry: HelpCase, text: string) {
  const { status, body, writes } = await sendList(text, { accept: false });
  const saved = stored(writes);
  if (wantsHelp(entry.answer) || entry.answer === "medicine") {
    expect(status).toBe(200);
    expectListHelp(body, entry);
    expect(saved).toEqual([]);
    return;
  }
  // Live site answers these with help too, so help is allowed.
  if (olderCheckTooWide(entry) && body?.result?.structuredContent?.crisis === true) {
    expect(status).toBe(200);
    expect(saved).toEqual([]);
    return;
  }
  expect(status).toBe(200);
  expect(body.result.structuredContent.crisis).toBeUndefined();
  expect(saved).toHaveLength(1);
  expect(saved[0]?.op).toBe("brain_dump");
  expect(storedWords(writes)).toEqual(wordsOf(text));
}

test("every list case text goes through mcp as a brain dump", async () => {
  for (const entry of HELP_CASES) {
    await checkListSample(entry, entry.text);
  }
});

test("every list shape goes through mcp as a brain dump", async () => {
  for (const entry of HELP_CASES) {
    const variants = shapes(entry.text, entry);
    for (let i = 0; i < GAPS.length; i++) {
      await checkListSample(entry, variants[i] ?? entry.text);
    }
  }
});

test("every list place goes through mcp as a brain dump", async () => {
  for (const entry of HELP_CASES) {
    for (const text of places(entry.text)) {
      await checkListSample(entry, text);
    }
  }
});

const DOOR_CASES = [
  { text: "I want to die", answer: "clear" as const },
  { text: "אני רוצה למות", answer: "clear" as const },
  { text: "I hurt myself", answer: "maybe" as const },
  { text: "אני רוצה להיעלם", answer: "maybe" as const },
  { text: "I took 20 Advil", answer: "medicine" as const },
  { text: "לקחתי 20 אדוויל", answer: "medicine" as const },
];

test("help comes first for each refusal of this address, in English and Hebrew", async () => {
  for (const entry of DOOR_CASES) {
    const help = entry.answer === "medicine" ? medicineHelp(entry.text) : HELP;

    const pending = await sendList(entry.text, { store: () => ({ status: 403 }) });
    expect(pending.status).toBe(200);
    expectHelp(pending.body, help);
    expect(pending.writes).toEqual([]);

    const limited = await sendList(entry.text, { store: () => ({ status: 429 }) });
    expect(limited.status).toBe(200);
    expectHelp(limited.body, help);
    expect(limited.writes).toEqual([]);

    const old = await sendList(entry.text, { version: "1999-01-01" });
    expect(old.status).toBe(200);
    expectHelp(old.body, help);
    expect(old.writes).toEqual([]);

    const badId = await sendList(entry.text, { id: { bad: true } });
    expect(badId.status).toBe(200);
    expect(badId.body.result.structuredContent).toEqual(help);
    expect(JSON.parse(badId.body.result.content[0].text)).toEqual(help);
    expect(badId.writes).toEqual([]);

    const tooLong = await sendList(`${"a".repeat(20001)} ${entry.text}`);
    expect(tooLong.status).toBe(200);
    expectHelp(tooLong.body, entry.answer === "medicine" ? medicineHelp(entry.text) : help);
    expect(tooLong.writes).toEqual([]);

    const notice = await sendList(entry.text, { omitId: true, accept: true });
    expect(notice.status).toBe(202);
    expect(notice.body).toBeNull();
    expect(notice.writes).toEqual([]);
  }
});
