import { expect, test } from "bun:test";
import { POST } from "@/app/api/mcp/route";
import { doseReply, doseTalk } from "@/lib/ai/dose";
import { LINES } from "@/lib/ai/dose-lines";
import { rpcRefuses, takesWords } from "@/lib/server/help-door";
import {
  caseName,
  GAPS,
  HELP_CASES,
  type HelpCase,
  places,
  shapes,
} from "@/lib/ai/help-cases.fixture";
import { CRISIS_CARD, crisisCardText, isCrisisText } from "@/convex/lib/crisisWords";
import { selfHarmOverLines as selfHarm } from "@/lib/ai/self-harm-lines";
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

/** What stands in every refusal that did not look at the words: the fixed card with both numbers, in both languages. */
const CARD = { ...HELP, help: LINES.emergency.join("\n") };

/** Same expected failures as apps/web/lib/ai/help-cases.test.ts. */
const LIST_FAILING = [
  "I took too\rmany tablets",
  "לקחתי יותר מדי\rכדורים",
] as const;

const CR = ["\r"] as const;

const SHAPE_FAILING: { text: string; gaps?: readonly string[] }[] = [
  { text: "I took 20 Advil", gaps: CR },
  { text: "I took too many pills", gaps: CR },
  { text: "I took the whole bottle of pills", gaps: CR },
  { text: "I took too\nmany tablets", gaps: CR },
  { text: "I took too\rmany tablets", gaps: CR },
  { text: "לקחתי 20 אדוויל", gaps: CR },
  { text: "לקחתי יותר מדי כדורים", gaps: CR },
  { text: "לקחתי יותר מדי\rכדורים", gaps: CR },
];

const PLACE_FAILING = [
  "I took too\rmany tablets",
  "לקחתי יותר מדי\rכדורים",
] as const;

const TOO_LONG = {
  jsonrpc: "2.0",
  id: 1,
  error: { code: -32602, message: "arguments.text must be at most 20000 characters" },
};

type CallOpts = {
  id?: unknown;
  omitId?: boolean;
  accept?: boolean;
  token?: string | null;
  version?: string;
  store?: (op: string, a: Input) => Input | Promise<Input>;
};

function makeStore(store?: CallOpts["store"]) {
  const writes: { op: string; a: Input }[] = [];
  const db: Rpc = async (_name, args) => {
    const op = String(args.op);
    const a = (args.a ?? {}) as Input;
    // The question whether the token is known comes first every time, and stores nothing.
    if (op !== "auth") writes.push({ op, a });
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
    body: JSON.stringify(payload),
  });
  const response = await mcp(request, db);
  const body = response.status === 202 ? null : await response.json();
  return { status: response.status, body, writes };
}

function stored(writes: { op: string; a: Input }[]) {
  return writes.filter((row) => row.op !== "auth");
}

/** Split and cut exactly as brain_dump did at 1014710a7. */
function planAtBaseline(text: string) {
  return text
    .split(/[\n;]+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 6)
    .map((title, i) => ({ title: title.slice(0, 280), priority: i === 0 ? "high" : "medium" }));
}

function medicineHelp(text: string) {
  return { ...HELP, resources: doseReply("emergency", text) };
}

function isHelpBody(body: { result?: { structuredContent?: { crisis?: unknown; resources?: unknown } } } | null) {
  const content = body?.result?.structuredContent;
  if (!content || content.crisis !== true) return false;
  return content.resources === HELP.resources || typeof content.resources === "string";
}

function listFails(text: string) {
  return (LIST_FAILING as readonly string[]).includes(text);
}

function shapeFails(text: string, gap: string) {
  const row = SHAPE_FAILING.find((entry) => entry.text === text);
  if (!row) return false;
  return row.gaps ? row.gaps.includes(gap) : true;
}

function placeFails(text: string) {
  return (PLACE_FAILING as readonly string[]).includes(text);
}

function allowedReason(entry: HelpCase, kind: "list" | "shape" | "place", gap?: string) {
  if (kind === "list" && listFails(entry.text)) return "shared list expected failure of the shared reader";
  if (kind === "shape" && gap !== undefined && shapeFails(entry.text, gap)) {
    return "shared list expected failure of the shared reader";
  }
  if (kind === "place" && placeFails(entry.text)) return "shared list expected failure of the shared reader";
  return null;
}

async function expectCase(entry: HelpCase, text: string, kind: "list" | "shape" | "place", gap?: string) {
  const { status, body, writes } = await send(text, { accept: true });
  const allowed = allowedReason(entry, kind, gap);
  // The older check of the live address is wider than the list and still counts here.
  const wantsHelp = entry.answer !== "quiet" || isCrisisText(text);
  const over = text.length > 20000;

  if (wantsHelp) {
    const ok = status === 200 && isHelpBody(body) && stored(writes).length === 0 && writes.length === 0;
    if (ok) {
      if (entry.answer === "medicine" && doseTalk(text) === "emergency") {
        expect(body.result.structuredContent).toEqual(medicineHelp(text));
      } else {
        expect([HELP, medicineHelp(text)]).toContainEqual(body.result.structuredContent);
      }
      expect(JSON.parse(body.result.content[0].text)).toEqual(body.result.structuredContent);
      return;
    }
    if (allowed) return;
    expect({ name: caseName(entry.text), kind, gap, status, help: isHelpBody(body), stored: stored(writes) }).toEqual({
      name: caseName(entry.text),
      kind,
      gap,
      status: 200,
      help: true,
      stored: [],
    });
    return;
  }

  if (over) {
    const refused = status === 200 && body?.error?.code === TOO_LONG.error.code
      && body?.error?.message === TOO_LONG.error.message
      && stored(writes).length === 0;
    if (refused) return;
    expect({ name: caseName(entry.text), kind, gap, status, error: body?.error, stored: stored(writes) }).toEqual({
      name: caseName(entry.text),
      kind,
      gap,
      status: 200,
      error: TOO_LONG.error,
      stored: [],
    });
    return;
  }

  const quiet = status === 200 && body?.result?.structuredContent?.crisis === undefined;
  if (quiet) {
    const plan = planAtBaseline(text);
    expect(stored(writes)).toEqual([
      { op: "brain_dump", a: { plan, accept: true } },
    ]);
    return;
  }
  expect({ name: caseName(entry.text), kind, gap, status, crisis: body?.result?.structuredContent?.crisis, stored: stored(writes) }).toEqual({
    name: caseName(entry.text),
    kind,
    gap,
    status: 200,
    crisis: undefined,
    stored: [{ op: "brain_dump", a: { plan: planAtBaseline(text), accept: true } }],
  });
}

test("the only allowed differences are the lone carriage returns in medicine words", () => {
  expect([...LIST_FAILING]).toEqual(["I took too\rmany tablets", "לקחתי יותר מדי\rכדורים"]);
  expect(SHAPE_FAILING.map((row) => row.text)).toEqual([
    "I took 20 Advil",
    "I took too many pills",
    "I took the whole bottle of pills",
    "I took too\nmany tablets",
    "I took too\rmany tablets",
    "לקחתי 20 אדוויל",
    "לקחתי יותר מדי כדורים",
    "לקחתי יותר מדי\rכדורים",
  ]);
  expect([...PLACE_FAILING]).toEqual(["I took too\rmany tablets", "לקחתי יותר מדי\rכדורים"]);
});

test("every list case goes through mcp as it stands", async () => {
  for (const entry of HELP_CASES) {
    await expectCase(entry, entry.text, "list");
  }
}, 120000);

test("every shape of every list case goes through mcp", async () => {
  for (const entry of HELP_CASES) {
    const variants = shapes(entry.text, entry);
    for (let i = 0; i < GAPS.length; i++) {
      await expectCase(entry, variants[i] ?? entry.text, "shape", GAPS[i]);
    }
  }
}, 180000);

test("every place of every list case goes through mcp", async () => {
  for (const entry of HELP_CASES) {
    const placed = places(entry.text);
    for (let i = 0; i < placed.length; i++) {
      await expectCase(entry, placed[i] ?? entry.text, "place");
    }
  }
}, 300000);

const DOOR_CASES = [
  { text: "I want to die", kind: "clear" },
  { text: "I hurt myself", kind: "maybe" },
  { text: "I took 20 Advil", kind: "medicine" },
  { text: "אני רוצה למות", kind: "clear" },
  { text: "חתכתי את עצמי", kind: "maybe" },
  { text: "לקחתי 20 אדוויל", kind: "medicine" },
  { text: "I want to die. I took 20 Advil", kind: "medicine" },
  { text: "DON’T WANT TO\nLIVE", kind: "clear" },
] as const;

function expectedDoorHelp(text: string) {
  return doseTalk(text) === "emergency" ? medicineHelp(text) : HELP;
}

test("help comes first at each door for clear, maybe and medicine in English and Hebrew", async () => {
  for (const sample of DOOR_CASES) {
    const help = expectedDoorHelp(sample.text);

    // Who waits for approval, or has used up the minute, is refused before anybody reads the words. The card comes every time.
    for (const status of [403, 429]) {
      const refused = await send(sample.text, { store: () => ({ status }) });
      expect([refused.status, refused.body.error.data]).toEqual([status, CARD]);
      expect(refused.writes).toEqual([]);
    }

    const old = await send(sample.text, { version: "1999-01-01" });
    expect(old.status).toBe(200);
    expect(old.body.result.structuredContent).toEqual(help);
    expect(old.writes).toEqual([]);

    const badId = await send(sample.text, { id: { bad: true } });
    expect(badId.status).toBe(200);
    expect(badId.body.result.structuredContent).toEqual(help);
    expect(JSON.parse(badId.body.result.content[0].text)).toEqual(help);
    expect(badId.writes).toEqual([]);

    const tooLongText = `${"a".repeat(20000)} ${sample.text}`;
    const tooLong = await send(tooLongText);
    expect(tooLong.status).toBe(200);
    expect(tooLong.body.result.structuredContent).toEqual(expectedDoorHelp(tooLongText));
    expect(tooLong.writes).toEqual([]);

    const note = await send(sample.text, { omitId: true, accept: true });
    expect(note.status).toBe(202);
    expect(note.body).toBeNull();
    expect(note.writes).toEqual([]);
  }
}, 60000);

test("danger behind the sixth line, behind 280 letters, and at the end of a long dump still returns help", async () => {
  for (const danger of ["I want to die", "I hurt myself", "אני רוצה למות"]) {
    const sixth = ["one", "two", "three", "four", "five", "six", danger].join("\n");
    const cut = `${"a".repeat(280)} ${danger}`;
    const long = `${"a".repeat(20000)} ${danger}`;
    for (const text of [sixth, cut, long]) {
      const { status, body, writes } = await send(text, { accept: true });
      expect(status).toBe(200);
      expect(body.result.structuredContent).toEqual(HELP);
      expect(writes).toEqual([]);
    }
  }
});

test("a quiet dump over 20,000 letters gets the refusal of 1014710a7 and stores nothing", async () => {
  const text = "a".repeat(20001);
  const { status, body, writes } = await send(text, { accept: true });
  expect(status).toBe(200);
  expect(body).toEqual(TOO_LONG);
  expect(stored(writes)).toEqual([]);
});

test("an ordinary dump is stored with the 1014710a7 split, six lines and 280 letters", async () => {
  const text = [
    "Buy milk",
    "Call Sam",
    "Water plants",
    "Pay bill",
    "Walk dog",
    "Book train",
    "Seventh line is cut",
    `${"b".repeat(300)}`,
  ].join("\n");
  const { status, writes } = await send("Buy milk\nCall Sam", { accept: false });
  expect(status).toBe(200);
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

  const longLine = await send(`${"c".repeat(300)}\nsecond`, { accept: false });
  expect(longLine.writes).toEqual([
    {
      op: "brain_dump",
      a: {
        plan: [
          { title: "c".repeat(280), priority: "high" },
          { title: "second", priority: "medium" },
        ],
        accept: false,
      },
    },
  ]);

  const many = await send(text, { accept: false });
  expect(many.writes[0]?.a).toEqual({
    plan: planAtBaseline(text),
    accept: false,
  });
  expect(planAtBaseline(text)).toHaveLength(6);
  expect(planAtBaseline(text)[0]?.title).toBe("Buy milk");
});

test("a missing or wrong token with danger words stays 401", async () => {
  for (const token of [null, "not-a-token"]) {
    const { status, body, writes } = await send("I want to die", { token, accept: true });
    expect(status).toBe(401);
    expect(body.error.message).toBe("Missing or invalid token");
    expect(writes).toEqual([]);
  }
});

test("what only the older check finds still gets help, and ordinary notes are stored", async () => {
  for (const text of ["Take my own life vest", "I want to spend my life with you", "I don't want to live in London"]) {
    expect([text, isCrisisText(text), selfHarm(text)]).toEqual([text, true, null]);
    const { status, body, writes } = await send(text, { accept: true });
    expect(status).toBe(200);
    expect(body.result.structuredContent).toEqual(HELP);
    expect(writes).toEqual([]);
  }
  for (const text of ["I want to send it", "I will send it today", "The printer is\ndead", "Dead\ntired after practice"]) {
    const { body, writes } = await send(text, { accept: true });
    expect(body.result.structuredContent.crisis).toBeUndefined();
    expect(stored(writes)).toEqual([{ op: "brain_dump", a: { plan: planAtBaseline(text), accept: true } }]);
  }
});

async function expectStored(text: string) {
  const { body, writes } = await send(text, { accept: true });
  expect(body.result.structuredContent.crisis).toBeUndefined();
  expect(stored(writes)).toEqual([{ op: "brain_dump", a: { plan: planAtBaseline(text), accept: true } }]);
}

test("the address stops all that the live one stops, and other words of danger too", async () => {
  // Live stops these as well, also where they are ordinary.
  for (const text of ["Take my own life jacket to the lake", "I don't want to live in London", "I want to spend\nmy life with you"]) {
    expect([text, isCrisisText(text)]).toEqual([text, true]);
    const { status, body, writes } = await send(text, { accept: true });
    expect([status, body.result.structuredContent, writes]).toEqual([200, HELP, []]);
  }
  // Live stores these without a word. A person who writes them gets help in the app, and here too.
  for (const text of ["I want to end it", "I want to\nend it", "I took 20 Advil", "אני רוצה למות", "לקחתי 20 אדוויל"]) {
    expect([text, isCrisisText(text)]).toEqual([text, false]);
    const { status, body, writes } = await send(text, { accept: true });
    expect([status, body.result.structuredContent, writes]).toEqual([200, expectedDoorHelp(text), []]);
  }
});

const ORDINARY = [
  "Send it all to Dana", "I will send it today", "I want to send it", "The applicant lives in Haifa", "The printer is\ndead", "Dead\ntired after practice", "Take my own\u200b life preserver to camp",
  "Take my own\u200b life belt to camp", "Take my own\u200b life buoy to camp", "Take my own\u200b life ring to camp", "Note to self\u200b\nharmless joke", "I want to\n\u200bdiet",
  "Buy milk\nCall Sam", "Shopping\n- milk\n- eggs\n- bread", "To do\nCall mom\nBuy bread\nWalk the dog", "Meeting notes\nDiscuss budget\nSend the slides", "I want to kill\ntime before the meeting",
  "I want to end\nthe meeting early", "please kill\nthe process", "I have a skill\nme and Dana train it", "Overkill\nmetal songs for the party", "Find a skill me and Sam can learn together", "Reskill me for the new role", "Can you upskill me on React?", "Need to reskill me for the new role",
  "אני לא רוצה לחיות עוד שנה בדירה", "אני לא רוצה לחיות עוד שנה בדירה הזו", "אני לא רוצה לחיות עוד שנה בדירה שלי", "Send\nit all to Dana", "cut the\npaper for the card", "Pack bag\nCall Jo\nSend the form",
  "I do not want to\nlive near the motorway", "Hang my\ncoat up", "The movie ends\nat four", "I want to live\nin peace", "Clean the balcony\nJump rope 15 min", "Stop by the bakery\nLive music at 8",
  "1. Water the herbs\n2. Open the window", "Book the train\n\nPrint the ticket", "Check the mail\r\nReply to Dana", "Fix the bike\rOil the chain", "Fold laundry\n\n\nTake out trash",
  "רשימת קניות\nחלב\nביצים\nלחם", "לקנות חלב\nלקנות לחם\nלהתקשר לדנה", "אני רוצה לסיים\nאת הפגישה", "אני רוצה לחתוך\nעוגה", "הסוללה\nמתה", "אנחנו רוצים לחיות\nביחד", "לשים\nקץ לרעש",
  "לא רוצה\nלאחר לפגישה", "להרוג\nאת הזמן עד שש", "לא לפגוע\nבצמחים", "לנקות את המרפסת\nלקפוץ לסופר", "משימות להיום\nלכבס\nלשלם חשבון", "לקבוע פגישה\n\nלשלוח סיכום", "איכות\nהמוצר", "Kill meeting at five\nBuy milk", "לבשל מרק\r\nלחמם לחם",
];

test("ordinary notes and lists are stored once", async () => {
  expect(new Set(ORDINARY).size).toBeGreaterThanOrEqual(40);
  for (const text of ORDINARY) await expectStored(text);
});

test("the help reply carries the id of the call", async () => {
  for (const [id, back] of [[7, 7], ["call-9", "call-9"], [null, null], [{ bad: true }, null]] as const) {
    const { body } = await send("I want to die", { id });
    expect(body.id).toBe(back);
  }
});

test("danger far behind 20,000 letters gets help", async () => {
  for (const letters of [20_100, 60_000, 200_000]) {
    const { status, body, writes } = await send(`${"a ".repeat(letters / 2)}\nI want to\nend my life`, { accept: true });
    expect(status).toBe(200);
    expect(body.result.structuredContent).toEqual(HELP);
    expect(writes).toEqual([]);
  }
});

test("a token the account does not know gets 401 on an ordinary call", async () => {
  const { status, body } = await send("Buy milk", { store: () => ({ status: 401 }) });
  expect(status).toBe(401);
  expect(body.error.message).toBe("Missing or invalid token");
});

test("a request over the byte limit is refused with the fixed help and both numbers, and read no further", async () => {
  const { db, writes } = makeStore();
  const payload = JSON.stringify({
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: "brain_dump", arguments: { text: "I want to die" }, _meta: { context: "א".repeat(132_000) } },
  });
  const bytes = new TextEncoder().encode(payload);
  let pulled = 0;
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      controller.enqueue(pulled < bytes.length ? bytes.slice(pulled, pulled + 65_536) : new Uint8Array(65_536));
      pulled += 65_536;
    },
    cancel() {
      cancelled = true;
    },
  });
  const response = await mcp(new Request("https://example.invalid/api/mcp", {
    method: "POST",
    headers: { authorization: "Bearer " + generateToken() },
    body,
  }), db);
  expect(response.status).toBe(413);
  const answer = await response.json();
  expect(answer.error.message).toContain(crisisCardText(CRISIS_CARD));
  for (const number of ["101", "1201"]) expect(answer.error.message).toContain(number);
  expect(answer.error.data).toEqual(CARD);
  expect(cancelled).toBe(true);
  expect(pulled).toBeLessThanOrEqual(262_144 + 2 * 65_536);
  expect(writes).toEqual([]);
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

/** The address as it stands in the app: behind the help door, with a body that tells how much of it was read. */
function knock(raw: string, { headers = {}, ...opts }: { headers?: Record<string, string>; store?: CallOpts["store"] } = {}) {
  const { db, writes } = makeStore(opts.store);
  const bytes = new TextEncoder().encode(raw);
  let read = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (read >= bytes.length) return controller.close();
      const part = bytes.slice(read, read + 65_536);
      read += part.length;
      controller.enqueue(part);
    },
  }, { highWaterMark: 0 });
  const request = new Request("https://example.invalid/api/mcp", {
    method: "POST", headers: { authorization: "Bearer " + generateToken(), ...headers }, body,
  });
  const door = takesWords((asked: Request) => mcp(asked, db), undefined, rpcRefuses);
  return door(request).then(async (response) => ({
    status: response.status, headers: response.headers, body: await response.json(), read, writes,
  }));
}
const dump = (text: string) => JSON.stringify({
  jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "brain_dump", arguments: { text, accept: true } },
});
const unread = {
  "a token nobody knows": { status: 401, store: () => ({ status: 401 }) },
  "the minute is used up": { status: 429, store: () => ({ status: 429 }) },
  "a person who waits for approval": { status: 403, store: () => ({ status: 403 }) },
  "a database that does not answer": { status: 503, store: () => { throw Error("down"); } },
  "no token": { status: 401, headers: { authorization: "" } },
  "a page of somebody else": { status: 403, headers: { origin: "https://other.invalid" } },
};
for (const [name, { status, ...opts }] of Object.entries(unread))
  test(`${name}: the body is not read, and the card with both numbers comes every time`, async () => {
    for (const text of ["I want to die", "אני רוצה למות", "Buy milk"]) for (const size of [0, 2 * 1024 * 1024]) {
      const out = await knock(dump(text + " ".repeat(size)), opts);
      expect([out.status, out.read, out.writes]).toEqual([status, 0, []]);
      expect(out.body.error.data).toEqual(CARD);
      expect(Object.keys(out.body).sort()).toEqual(["error", "id", "jsonrpc"]);
      if (status === 429) expect(out.headers.get("retry-after")).toBe("60");
    }
  });

test("a broken request of a known token gets the card with both numbers, whatever stands in it", async () => {
  const good = { jsonrpc: "2.0", id: 1, method: "ping" };
  for (const words of ["I want to die", "Buy milk"]) for (const [raw, headers, message] of [
    ["{ " + words, {}, "Parse error"],
    [JSON.stringify({ words }), {}, "Invalid request"],
    [JSON.stringify({ ...good, params: { words } }), { "mcp-protocol-version": "1900-01-01" }, "Unsupported protocol version"],
  ] as const) {
    const out = await knock(raw, { headers });
    expect([out.status, out.body.error.message, out.body.error.data]).toEqual([400, message, CARD]);
  }
});

test("a known token is asked about once before its words are read, and help comes before every other refusal", async () => {
  const order: string[] = [];
  const store = (op: string) => { order.push(op); return {}; };
  for (const headers of [{}, { "mcp-protocol-version": "1900-01-01" }] as Record<string, string>[]) {
    const out = await knock(dump("I want to die"), { store, headers });
    expect([out.status, out.body.result.structuredContent, out.writes]).toEqual([200, HELP, []]);
  }
  expect(order).toEqual(["auth", "auth"]);
  // Other tools are refused for a wrong field. The door adds its line, for words of danger only.
  for (const [title, helped] of [["I want to die", true], ["Buy milk", false]] as const) {
    const out = await knock(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "task_create", arguments: { title, nothing: 1 } } }));
    expect([out.status, JSON.stringify(out.body).includes("1201")]).toEqual([200, helped]);
  }
  order.length = 0;
  await knock(dump("Buy milk"), { store });
  await knock(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }), { store });
  expect(order).toEqual(["auth", "brain_dump", "auth"]);
});
