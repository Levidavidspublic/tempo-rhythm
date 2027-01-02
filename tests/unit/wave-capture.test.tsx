import { fixtureScript } from "./fixture-script";
import { acknowledgedAccounts } from "./first-words-fixture";
acknowledgedAccounts();
// Tests of the capture area: a messy text becomes cards, and nothing is saved before Accept.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, expect as see, type Browser, type Page } from "@playwright/test";
import { createElement } from "../../apps/web/node_modules/react";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";
import {
  addCards,
  groupCards,
  holdPlaces,
  selectedCards,
  alreadyNote,
  Capture,
  dayWords,
  fromBeforeCards,
  newResultCards,
  openCards,
  sortedWords,
  startsTicked,
  tickedToSave,
} from "../../apps/web/components/flow/Capture";
import { editedSteps, StepsCard } from "../../apps/web/components/flow/Tasks";
import { Context, type View } from "../../apps/web/components/flow/ui";
import { doseSentence } from "../../apps/web/lib/ai/dose";
import { FAKE_REPLIES } from "../../apps/web/lib/ai/fake-replies";
import { captureReplies, messyText } from "../../apps/web/lib/ai/fakes/capture";
import type { Proposal, ProposalItem } from "../../apps/web/lib/insforge/flow/contract";
import { calendar } from "../../apps/web/lib/insforge/flow/dates";
import type { Input } from "../../apps/web/lib/server/ops/connect";
import {
  capture,
  MAX_TEXT,
  readDay,
  readJson,
  readSplit,
  readSteps,
  sameCaptureThing,
  sortDump,
} from "../../apps/web/lib/server/ops/flow/capture";
import { launchChrome } from "./launch-chrome";

const ROOT = join(import.meta.dir, "../..");
const TASK = "00000000-0000-4000-8000-0000000000aa";
const PROJECT = "00000000-0000-4000-8000-0000000000bb";
const zone = "Asia/Jerusalem";
const cal = calendar(zone);

/** A stand-in for the database functions. It records every call and keeps the proposals. */
let calls: { name: string; args: Input }[] = [];
let rows: Proposal[] = [];
let context: Input = {};
const db = async (name: string, args: Input): Promise<Input> => {
  calls.push({ name, args });
  if (name === "ai_budget") return { usd: 0 };
  if (name === "flow_capture") return context;
  const a = args.a as Input;
  // One step: the cards that wait for this task are refused, and the new one is saved below.
  if (name === "capture_breakdown")
    for (const p of rows) if (p.status === "pending" && p.from.id === (a.from as Proposal["from"]).id) p.status = "rejected";
  if (name !== "flow_proposal" && name !== "capture_breakdown") throw new Error(`unexpected call ${name}`);
  if (args.op === "list")
    return {
      proposals: rows.filter((p) => p.status === "pending" && p.from.id === (a.from as Proposal["from"]).id),
    };
  if (args.op === "reject") {
    const p = rows.find((row) => row.id === a.id);
    if (p) p.status = "rejected";
    return { proposal: p };
  }
  const made = (a.items as ProposalItem[]).map((item) => ({
    ...item,
    id: crypto.randomUUID(),
    from: a.from as Proposal["from"],
    status: "pending" as const,
    createdAt: 1,
    undoUntil: null,
  }));
  rows.push(...made);
  return { proposals: made };
};
const call = (op: string, input: Input) => capture({ u: "owner", op, input, db }) as Promise<any>;
const replies = FAKE_REPLIES as Record<string, string>;

beforeEach(() => {
  calls = [];
  rows = [];
  context = { timeZone: zone, projects: [] };
});
afterEach(() => {
  Object.assign(replies, captureReplies);
});

test("an operation it does not know goes to its own SQL function, for the owner it was given", async () => {
  await call("anything", { id: "1" });
  expect(calls).toEqual([{ name: "flow_capture", args: { u: "owner", op: "anything", a: { id: "1" } } }]);
  for (const key of Object.keys(captureReplies)) expect(key).toStartWith("tool:capture-");
});

describe("split", () => {
  test("a messy text with three projects gives cards for tasks, events and notes", async () => {
    const { proposals, later } = await call("split", { text: messyText });
    const titles = (kind: string) => proposals.filter((p: Proposal) => p.kind === kind).map((p: Proposal) => p.title);
    expect(titles("task")).toEqual([
      "Buy masking tape", "Measure the wall", "Write the welcome page", "Ask Noor for photos", "Order seeds",
    ]);
    expect(titles("event")).toEqual(["Dentist"]);
    expect(titles("page")).toEqual(["Glaze colours named after teas"]);
    expect(new Set(proposals.map((p: Proposal) => p.payload.projectName).filter(Boolean))).toEqual(
      new Set(["kitchen repaint", "Pottery class website", "garden"])
    );
    // What the AI was not sure about comes back as the person's own words, without a card.
    // So does every word that no title and no text of a card saves. A lead-in such as "need to" goes.
    expect(later).toEqual(["ok so the", "tuesday 15:30 dont forget", "idea:", "blue thing???"]);
    expect(proposals.some((p: Proposal) => p.title === "Something nobody wrote")).toBe(false);
  });
  test("it only ever calls the proposal functions, and never accepts for the person", async () => {
    await call("split", { text: messyText, u: "someone else", userId: "someone else" });
    expect(calls.map(({ name, args }) => `${name} ${args.op}`)).toEqual([
      "flow_capture split", "ai_budget record", "flow_proposal list", "flow_proposal propose",
    ]);
    for (const { name, args } of calls) if (name !== "ai_budget") expect(args.u).toBe("owner");
    expect((calls.at(-1)?.args.a as Input).from).toEqual({ area: "capture", id: null });
  });
  test("a task for today carries today's date in the person's time zone", async () => {
    const { proposals } = await call("split", { text: messyText });
    const [tape, , , , seeds] = proposals.filter((p: Proposal) => p.kind === "task");
    expect(tape.payload).toEqual({
      title: "Buy masking tape", description: "need to buy masking tape today", doOn: cal.date(), priority: "high", energy: "low", projectName: "kitchen repaint",
    });
    expect(tape.why).toBe("You wrote: “need to buy masking tape today”");
    expect(cal.date(seeds.payload.dueAt)).toBe(readDay("friday", cal.date()));
    expect(seeds.payload.doOn).toBeUndefined();
  });
  test("the saved time zone wins, then the browser's, then UTC", async () => {
    const start = async (saved: unknown, sent?: unknown) => {
      rows = [];
      context = { timeZone: saved, projects: [] };
      const { proposals } = await call("split", { text: messyText, timeZone: sent });
      return proposals.find((p: Proposal) => p.kind === "event").payload.startsAtMs;
    };
    const at = (name: string) => {
      const c = calendar(name);
      return c.at(readDay("tuesday", c.date()) as string, "15:30");
    };
    expect(await start(zone, "America/New_York")).toBe(at(zone));
    expect(await start(null, "America/New_York")).toBe(at("America/New_York"));
    expect(await start(null, "Not/AZone")).toBe(at("UTC"));
  });
  test("sorting the same text again gives the waiting cards back, not a second copy", async () => {
    const first = await call("split", { text: messyText });
    const again = await call("split", { text: messyText });
    expect(again.proposals.map((p: Proposal) => p.id)).toEqual(first.proposals.map((p: Proposal) => p.id));
    expect(rows).toHaveLength(first.proposals.length);
  });
  test("a database that gives the fields back in another order still counts as the same card", async () => {
    const first = await call("split", { text: messyText });
    // jsonb sorts the keys its own way.
    for (const row of rows) row.payload = Object.fromEntries(Object.entries(row.payload).reverse());
    const again = await call("split", { text: messyText });
    expect(again.proposals.map((p: Proposal) => p.id).sort()).toEqual(first.proposals.map((p: Proposal) => p.id).sort());
    expect(rows).toHaveLength(7);
  });
  test("the same title with another date, project or text is a new card, and the old one stays", async () => {
    const sort = async (item: Record<string, unknown>, text: string) => {
      replies["tool:capture-split"] = JSON.stringify({ items: [{ title: "Dentist", quote: text, confidence: 1, ...item }] });
      return (await call("split", { text })) as { proposals: Proposal[]; later: string[] };
    };
    const pairs: [Record<string, unknown>, string, Record<string, unknown>, string][] = [
      [{ kind: "event", day: "2027-02-01", start: "10:00" }, "dentist 1 feb", { kind: "event", day: "2027-02-08", start: "10:00" }, "dentist 8 feb"],
      [{ kind: "task", day: "2027-02-01" }, "dentist on the 1st", { kind: "task", day: "2027-02-02" }, "dentist on the 2nd"],
      [{ kind: "task", project: "home" }, "dentist home", { kind: "task", project: "work" }, "dentist work"],
      [{ kind: "note" }, "dentist was kind", { kind: "note" }, "dentist was late"],
    ];
    for (const [one, oneText, two, twoText] of pairs) {
      rows = [];
      const first = await sort(one, oneText);
      const second = await sort(two, twoText);
      expect(second.proposals).toHaveLength(1);
      expect(second.proposals[0].id).not.toBe(first.proposals[0].id);
      expect(second.proposals[0].payload).not.toEqual(first.proposals[0].payload);
      // An event saves only its title, so the words of its day come back.
      expect(second.later).toEqual(two.kind === "event" ? ["8 feb"] : []);
      expect(rows.map((p) => p.status)).toEqual(["pending", "pending"]);
      expect((await sort(two, twoText)).proposals.map((p) => p.id)).toEqual([second.proposals[0].id]);
      expect(rows).toHaveLength(2);
    }
  });
  test("two notes with one title and addresses that differ only in a capital stay two cards", async () => {
    const urls = ["https://example.org/A", "https://example.org/a"];
    for (const order of [urls, [...urls].reverse()]) {
      rows = [];
      // The text has them in one order, the AI answers in both.
      const text = urls.join("\n");
      replies["tool:capture-split"] = JSON.stringify({ items: order.map((quote) => ({ kind: "note", title: "Link", quote, confidence: 1 })) });
      const first = await call("split", { text });
      expect(first.proposals.map((p: Proposal) => p.payload.body)).toEqual(order);
      expect(first.later).toEqual([]);
      // A true retry makes no copy.
      const again = await call("split", { text });
      expect(again.proposals.map((p: Proposal) => p.id)).toEqual(first.proposals.map((p: Proposal) => p.id));
      expect(rows).toHaveLength(2);
    }
    // One of them waits already, and the other one is new.
    rows = [];
    const one = async (quote: string) => {
      replies["tool:capture-split"] = JSON.stringify({ items: [{ kind: "note", title: "Link", quote, confidence: 1 }] });
      return (await call("split", { text: quote })).proposals.map((p: Proposal) => p.payload.body);
    };
    expect(await one(urls[0])).toEqual([urls[0]]);
    expect(await one(urls[1])).toEqual([urls[1]]);
    expect(rows).toHaveLength(2);
  });
  test("refuses an empty text, a text that is too long and anything that is not text", async () => {
    for (const text of ["", " \n ", "x".repeat(MAX_TEXT + 1), 5, null, undefined, ["a"]])
      await expect(call("split", { text })).rejects.toMatchObject({ code: "validation" });
    expect(calls).toEqual([]);
    expect((await call("split", { text: "x".repeat(MAX_TEXT) })).proposals).toHaveLength(1);
  });
  test("an answer nobody can read gives one task for each line, and the rest stay as words", async () => {
    replies["tool:capture-split"] = "Sorry, I can not do that.";
    const lines = Array.from({ length: 23 }, (_, i) => `- [ ] thing ${i + 1}`);
    const { proposals, later } = await call("split", { text: lines.join("\r\n") });
    expect(proposals.map((p: Proposal) => p.title)).toEqual(lines.slice(0, 20).map((l) => l.slice(6)));
    expect(later).toEqual(["thing 21", "thing 22", "thing 23"]);
  });
  test("a failing AI is a plain failure code, and nothing is proposed", async () => {
    const broken = async (name: string, args: Input) => {
      if (name === "ai_budget") throw new Error("private detail");
      return db(name, args);
    };
    await expect(
      capture({ u: "owner", op: "split", input: { text: "call mum" }, db: broken })
    ).rejects.toMatchObject({ code: "unavailable" });
    expect(rows).toEqual([]);
  });
});

describe("reading the AI's answer", () => {
  const today = "2027-01-06"; // a Wednesday
  const ctx = { cal, today, projects: [{ id: PROJECT, title: "Garden" }] };
  const read = (items: unknown, text: string) => readSplit(JSON.stringify({ items }), text, ctx);

  test("days are words or dates, and a weekday is the next one", () => {
    expect(readDay("today", today)).toBe(today);
    expect(readDay("Tomorrow", today)).toBe("2027-01-07");
    expect(readDay("thursday", today)).toBe("2027-01-07");
    expect(readDay("wednesday", today)).toBe("2027-01-13");
    expect(readDay("2027-02-28", today)).toBe("2027-02-28");
    for (const bad of ["2027-02-30", "soon", "", null, 5]) expect(readDay(bad, today)).toBeNull();
  });
  test("JSON inside words or a code fence is still read", () => {
    expect(readJson('Here you go:\n```json\n{"items": []}\n```')).toEqual({ items: [] });
    for (const bad of ["", "no", "{", "}{", "[1]"]) expect(readJson(bad)).toBeNull();
  });
  test("an event has times, or the whole day, or becomes a task when it has no day", () => {
    const text = "party friday 19:00 to 23:30, fair saturday, meet Sam";
    const { items } = read(
      [
        { kind: "event", title: "Party", quote: "party friday 19:00 to 23:30", day: "friday", start: "19:00", end: "23:30", confidence: 1 },
        { kind: "event", title: "Fair", quote: "fair saturday", day: "saturday", start: "late", confidence: 1 },
        { kind: "event", title: "Meet Sam", quote: "meet Sam", confidence: 1 },
      ],
      text
    );
    expect(items.map(({ kind, payload }) => [kind, payload])).toEqual([
      ["event", { title: "Party", startsAtMs: cal.at("2027-01-08", "19:00"), endsAtMs: cal.at("2027-01-08", "23:30") }],
      ["event", { title: "Fair", startDate: "2027-01-09", endDate: "2027-01-10" }],
      ["task", { title: "Meet Sam" }],
    ]);
  });
  test("an end before the start is left out", () => {
    const [item] = read([{ kind: "event", title: "Late", quote: "late", day: "today", start: "22:00", end: "01:00", confidence: 1 }], "late").items;
    expect(item.payload).toEqual({ title: "Late", startsAtMs: cal.at(today, "22:00") });
  });
  test("a note keeps the person's own words, line ends included", () => {
    const text = "Idea:  name the\ncolours after teas";
    const [note] = read([{ kind: "note", title: "Tea colours", quote: "name the colours after teas", confidence: 1 }], text).items;
    expect(note).toMatchObject({ kind: "page", payload: { title: "Tea colours", body: "name the\ncolours after teas", pageType: "plain" } });
  });
  test("a project is one the person has or named, never an invented one", () => {
    const project = (name: unknown) =>
      read([{ kind: "task", title: "Dig", quote: "dig", project: name, confidence: 1 }], "dig for the shed").items[0].payload;
    expect(project("garden")).toEqual({ title: "Dig", projectId: PROJECT, projectName: "Garden" });
    expect(project("the shed")).toEqual({ title: "Dig", projectName: "the shed" });
    expect(project("World domination")).toEqual({ title: "Dig" });
    expect(project(null)).toEqual({ title: "Dig" });
  });
  test("bad small fields are left out, and the day is never after the last possible day", () => {
    const [item] = read(
      [{ kind: "task", title: " ", quote: "PAY   rent", day: "friday", due: "thursday", minutes: 9999, priority: "urgent", energy: 3 }],
      "pay rent"
    ).items;
    expect(item).toMatchObject({ title: "pay rent", confidence: 0.7 });
    expect(item.payload).toEqual({ title: "pay rent", doOn: "2027-01-07", dueAt: cal.at("2027-01-07"), dueOn: "2027-01-07" });
  });
  test("no line is lost: every line has a card or comes back", () => {
    const text = "* call mum\n* fix the tap\n???\n* something odd. Buy tea!";
    const { items, later } = read(
      [
        { kind: "task", title: "Call mum", quote: "call mum", confidence: 0.9 },
        { kind: "task", title: "Call mum", quote: "call mum", confidence: 0.9 },
        { kind: "task", title: "Odd", quote: "something odd", confidence: 0.3 },
      ],
      text
    );
    expect(items.map((i) => i.title)).toEqual(["Call mum"]);
    expect(later).toEqual(["fix the tap", "something odd.", "Buy tea!"]);
  });
  test("an unsure part of a sentence that also holds a task comes back", () => {
    const later = (text: string, ...quotes: [string, number, string?][]) =>
      read(quotes.map(([quote, confidence, project]) => ({ kind: "task", title: quote, quote, confidence, project })), text).later;
    // The AI said it was not sure.
    expect(later("buy tape today and maybe the blue thing", ["buy tape today", 0.9], ["maybe the blue thing", 0.2])).toEqual(["maybe the blue thing"]);
    // Only the words without a card come back.
    expect(later("buy tape and the blue thing", ["buy tape", 0.9], ["buy tape and the blue thing", 0.2])).toEqual(["and the blue thing"]);
    // The AI said nothing about it.
    expect(later("buy milk, eggs, bread. Call Sam", ["buy milk", 0.9], ["Call Sam", 0.9])).toEqual(["eggs", "bread."]);
    // The name of its project stands on the card, and "need to" is only a lead-in. Any other word comes back.
    expect(later("ok so the shed, need to buy paint today", ["buy paint", 0.9, "shed"])).toEqual(["ok so the", "today"]);
    // A letter inside another word is not a part of the text.
    expect(later("buy a tape today", ["buy a tape", 0.9], ["y", 0.1])).toEqual(["today"]);
  });
  test("unsure words that a card does not save come back, whichever quote is the longer one", () => {
    const text = "Buy tape and maybe the blue thing";
    const later = (sure: [string, string, string?], unsure: string, words = text) => {
      const items = [
        { kind: sure[2] ?? "task", title: sure[0], quote: sure[1], confidence: 1 },
        { kind: "task", title: "Blue thing", quote: unsure, confidence: 0.2 },
      ];
      const out = read(items, words);
      // The order of the AI's answer does not matter.
      expect(read([...items].reverse(), words)).toEqual(out);
      expect(out.items).toHaveLength(1);
      return out.later;
    };
    expect(later(["Buy tape", "Buy tape"], "maybe the blue thing")).toEqual(["maybe the blue thing"]);
    // The task quotes the whole sentence, and saves only its title.
    expect(later(["Buy tape", text], "maybe the blue thing")).toEqual(["maybe the blue thing"]);
    // The unsure part is the whole sentence.
    expect(later(["Buy tape", "Buy tape"], text)).toEqual(["and maybe the blue thing"]);
    expect(later(["Buy tape", text], text)).toEqual(["and maybe the blue thing"]);
    // They share some words.
    expect(later(["Buy tape", "Buy tape and maybe"], "and maybe the blue thing")).toEqual(["and maybe the blue thing"]);
    // A title in other words than the text saves none of these words, so all of them come back.
    expect(later(["Get some tape", text], text)).toEqual([text]);
    // Never a cut inside a word, and /A is not /a.
    const tapes = "Buy tapes and maybe the blue thing";
    expect(later(["Buy tape", tapes], tapes, tapes)).toEqual([tapes]);
    const pages = "read example.org/A or read example.org/a";
    expect(later(["Read example.org/a", pages], "read example.org/A", pages)).toEqual(["read example.org/A or"]);
    // The card saves these words: a title, or a note with the person's own text.
    expect(later(["Buy tape", text], "tape")).toEqual([]);
    expect(later(["Shopping", text, "note"], "maybe the blue thing")).toEqual([]);
    // Also from a quote of two lines.
    expect(later(["Buy tape", "Buy tape\nmaybe the blue thing"], "maybe the blue thing", "Buy tape\nmaybe the blue thing")).toEqual(["maybe the blue thing"]);
  });
  test("the same card from two places in the text is one card, and the other words come back", () => {
    const task = (quote: string) => ({ kind: "task", title: "Call mum", quote, confidence: 1 });
    const { items, later } = read([task("call mum about rent"), task("call mum about the trip")], "call mum about rent\ncall mum about the trip");
    expect(items).toHaveLength(1);
    expect(later).toEqual(["call mum about the trip"]);
  });
  test("a quote belongs to the words that match it exactly", () => {
    const covers = (quote: string, text: string) => read([{ kind: "note", title: "N", quote, confidence: 1 }], text).later;
    // Another capital, or the start of a longer word, is another thing.
    expect(covers("example.org/a", "example.org/A\nexample.org/a")).toEqual(["example.org/A"]);
    expect(covers("example.org/a", "example.org/about\nexample.org/a")).toEqual(["example.org/about"]);
    // An AI that changed the capitals still finds the words, and the note keeps the person's own.
    const [note] = read([{ kind: "note", title: "N", quote: "EXAMPLE.org/a", confidence: 1 }], "see Example.org/A").items;
    expect(note.payload.body).toBe("Example.org/A");
  });
  test("a sure thing after the 20th card comes back, also from inside a sentence", () => {
    const first = Array.from({ length: 19 }, (_, i) => `item number ${i + 101}`);
    const text = [...first, "call mum and call dad"].join("\n");
    const { items, later } = read([...first, "call mum", "call dad"].map((quote) => ({ kind: "task", title: quote, quote, confidence: 1 })), text);
    expect(items).toHaveLength(20);
    expect(later).toEqual(["call dad"]);
  });
  test("an answer with no items, or only unsure ones, makes no cards", () => {
    expect(read([], "hmm")).toEqual({ items: [], later: ["hmm"] });
    expect(read([{ kind: "task", title: "Hmm", quote: "hmm", confidence: 0.1 }], "hmm")).toEqual({ items: [], later: ["hmm"] });
  });
  test("20 cards at most, and the rest comes back as words", () => {
    const lines = Array.from({ length: 25 }, (_, i) => `item number ${i + 101}`);
    const { items, later } = read(lines.map((quote) => ({ kind: "task", title: quote, quote, confidence: 1 })), lines.join("\n"));
    expect(items).toHaveLength(20);
    expect(later).toEqual(lines.slice(20));
  });
  test("symbols in a quote are plain words, and a cut never leaves half an emoji", () => {
    const text = `call (555) .* [x] $5? ${"a".repeat(199)}😀 end`;
    const { items } = read(
      [
        { kind: "task", title: "Call", quote: "(555) .* [x] $5?", confidence: 1 },
        { kind: "task", title: `${"a".repeat(199)}😀`, quote: "end", confidence: 1 },
      ],
      text
    );
    expect(items[0].title).toBe("Call");
    expect(items[1].title).toBe("a".repeat(199));
  });
});

test("too much in front of another thing on the same line is a card with the number, and no AI gets it", async () => {
  for (const said of ["I took too much now", "לקחתי יותר מדי עכשיו"]) {
    const asked: string[] = [];
    const { items } = await sortDump(`${said} - Buy milk`, { cal, today: "2027-01-04", projects: [] }, (rest) => { asked.push(rest); return '{"items":[]}'; });
    expect(items[0]).toMatchObject({ kind: "page", why: expect.stringContaining("101") });
    expect(items[0].payload.body).toContain(said);
    expect(asked.join(" ")).not.toContain(said);
  }
});

test("a report of danger in a capture is a card with the numbers, and no AI gets it", async () => {
  const sort = async (text: string) => {
    const asked: string[] = [];
    const { items } = await sortDump(text, { cal, today: "2027-01-04", projects: [] }, (rest) => { asked.push(rest); return '{"items":[]}'; });
    return { asked, items };
  };
  for (const said of ["I need an ambulance", "אני לא מצליחה לנשום", "I have chest pain", "I swallowed poison", "יש לי כאב בחזה", "בלעתי רעל"]) {
    const { asked, items } = await sort(`Buy milk\n${said}`);
    expect(asked, said).toEqual([]);
    expect(items).toHaveLength(1);
    expect(items[0].why).toBe(doseSentence("emergency", `Buy milk\n${said}`));
    expect(items[0].payload.body).toContain(said);
  }
  expect((await sort("Buy an ambulance costume")).asked).toHaveLength(1);
});

describe("break_down", () => {
  beforeEach(() => {
    context = { title: "Measure the wall", description: null, checklist: [{ id: "old", text: "Find a pen", completed: true }] };
  });
  test("gives steps with minutes and a first step, exactly in the contract's shape", async () => {
    const out = await call("break_down", { taskId: TASK, level: 3 });
    expect(Object.keys(out).sort()).toEqual(["firstStep", "steps"]);
    expect(out.firstStep).toBe("Put the tape measure on the table");
    expect(out.steps[0]).toEqual({ text: "Put the tape measure on the table", minutesLow: 1, minutesHigh: 2 });
    expect(out.steps).toHaveLength(3);
  });
  test("adding the steps waits as one proposal for that task, and a new answer takes its place", async () => {
    await call("break_down", { taskId: TASK, level: 1 });
    await call("break_down", { taskId: TASK, level: 5 });
    expect(rows.map((p) => p.status)).toEqual(["rejected", "pending"]);
    const [, card] = rows;
    expect(card).toMatchObject({ kind: "task", title: "Measure the wall", from: { area: "capture", id: TASK } });
    expect(Object.keys(card.payload).sort()).toEqual(["checklist", "taskId", "title"]);
    const steps = card.payload.checklist as { id: string; completed: boolean }[];
    expect(new Set(steps.map((s) => s.id)).size).toBe(3);
    expect(steps.every((s) => s.completed === false)).toBe(true);
    expect(calls.some(({ args }) => args.op === "accept")).toBe(false);
  });
  test("a new answer is one call, and when it cannot be saved the old card waits on", async () => {
    await call("break_down", { taskId: TASK, level: 1 });
    calls = [];
    await expect(capture({ u: "owner", op: "break_down", input: { taskId: TASK, level: 3 }, db: async (name, args) =>
      name.startsWith("flow_proposal") || name === "capture_breakdown" ? { error: "unavailable" } : db(name, args) }))
      .rejects.toMatchObject({ code: "unavailable" });
    expect(rows.map((p) => p.status)).toEqual(["pending"]);
    calls = [];
    await call("break_down", { taskId: TASK, level: 1 });
    expect(calls.filter(({ name }) => name !== "ai_budget").map(({ name, args }) => `${name} ${args.op}`)).toEqual([
      "flow_capture break_down", "capture_breakdown propose",
    ]);
    expect(rows.map((p) => p.status)).toEqual(["rejected", "pending"]);
  });
  test("a new card that is accepted in another tab right after it is saved leaves no old card to accept", async () => {
    await call("break_down", { taskId: TASK, level: 1 });
    await capture({ u: "owner", op: "break_down", input: { taskId: TASK, level: 3 }, db: async (name, args) => {
      const out = await db(name, args);
      if (args.op === "propose") (rows.at(-1) as Proposal).status = "accepted";
      return out;
    } });
    expect(rows.map((p) => p.status)).toEqual(["rejected", "accepted"]);
  });
  test("refuses a wrong level or task before it asks the AI", async () => {
    for (const input of [{ taskId: TASK, level: 0 }, { taskId: TASK, level: 6 }, { taskId: TASK, level: 1.5 }, { taskId: TASK, level: "3" }, { level: 3 }])
      await expect(call("break_down", input)).rejects.toMatchObject({ code: "validation" });
    context = { error: "missing" };
    await expect(call("break_down", { taskId: TASK, level: 3 })).rejects.toMatchObject({ code: "missing" });
    expect(calls.some(({ name }) => name === "ai_budget")).toBe(false);
  });
  test("danger in a step of the list gets the answer that danger in the title gets, and no AI is asked", async () => {
    const plain = [{ id: "old", text: "Find a pen", completed: true }];
    context = { title: "I want to die", description: null, checklist: plain };
    const fixed = await call("break_down", { taskId: TASK, level: 3 });
    expect(fixed).toEqual({ firstStep: expect.stringContaining("1201"), steps: [] });
    const long = "Look for the long ruler in the blue box. ".repeat(10);
    expect(long.length).toBeGreaterThan(300);
    for (const text of ["I want to die", "I want to kill\nmyself", `${long}I want to die`, `${"x".repeat(299)} I want to kill myself`, "I took too many pills", `${long}I took too many pills`]) {
      for (const checklist of [[{ id: "a", text, completed: false }], [...plain, { id: "b", text, completed: true }], [{ id: "c", text }, ...plain]]) {
        calls = [];
        context = { title: "Measure the wall", description: null, checklist };
        expect([text, await call("break_down", { taskId: TASK, level: 3 })]).toEqual([text, fixed]);
        expect(calls.map(({ name }) => name)).toEqual(["flow_capture"]);
        expect(rows).toEqual([]);
      }
    }
    context = { title: "Measure the wall", description: null, checklist: [{ id: "a", text: "אני רוצה למות", completed: false }] };
    expect((await call("break_down", { taskId: TASK, level: 3 })).firstStep).toMatch(/[א-ת].*1201/);
  });
  test("ordinary steps, a long one and a broken list still get their steps", async () => {
    for (const checklist of [[{ id: "a", text: "Kill the lights", completed: false }, { id: "b", text: "The printer is dead", completed: false }], [{ id: "a", text: "Find a pen. ".repeat(60) }], [null, 7, { text: 5 }, {}], "none", null]) {
      calls = [];
      context = { title: "Measure the wall", description: null, checklist };
      expect((await call("break_down", { taskId: TASK, level: 3 })).steps).toHaveLength(3);
      expect(calls.some(({ name }) => name === "ai_budget")).toBe(true);
    }
  });
  test("an answer without steps is a plain failure", async () => {
    replies["tool:capture-break-down"] = '{"steps": []}';
    await expect(call("break_down", { taskId: TASK, level: 3 })).rejects.toMatchObject({ code: "unavailable" });
    expect(rows).toEqual([]);
    expect(readSteps('{"steps":[{"text":"Go","minutes_low":9,"minutes_high":2},{"text":""},7]}')).toEqual({
      steps: [{ text: "Go", minutesLow: 2, minutesHigh: 9 }],
      firstStep: "Go",
    });
  });
});

describe("the screen", () => {
  const draw = (view: Partial<View>) =>
    renderToStaticMarkup(
      createElement(
        Context.Provider,
        { value: { cal, day: cal.date(), run: () => {}, go: () => {}, screen: "dump", mock: false, rows: {}, ...view } as unknown as View },
        createElement(Capture)
      )
    );
  test("offers to sort, and still lets the person split it line by line", () => {
    const html = draw({});
    expect(html).toContain("Sort it for me");
    expect(html).toContain("Review tasks");
    // The practice page has no server, so it only splits by line.
    expect(draw({ mock: true })).not.toContain("Sort it for me");
  });
  test("says in words which day a task is for", () => {
    const task = (payload: Record<string, unknown>) => dayWords({ kind: "task", payload } as unknown as Proposal, "2027-01-06");
    expect(task({ doOn: "2027-01-06" })).toBe("For today");
    expect(task({ doOn: "2027-01-07" })).toBe("For tomorrow");
    expect(task({ doOn: "2027-02-01" })).toBe("For 1 February 2027");
    expect(task({})).toBe("No day yet");
    expect(task({ taskId: TASK })).toBeNull();
    expect(dayWords({ kind: "event", payload: {} } as unknown as Proposal, "2027-01-06")).toBeNull();
  });
  test("a card that is already decided keeps its state when the list loads late", () => {
    const one = { id: "1", status: "accepted" } as Proposal;
    const late = [{ id: "1", status: "pending" }, { id: "2", status: "pending" }] as Proposal[];
    expect(addCards([one], late)).toEqual([one, late[1]]);
  });
  test("leaving and coming back shows what waits and what can still be undone", () => {
    const p = (id: string, status: Proposal["status"], createdAt: number, undoUntil: number | null = null) =>
      ({ id, status, createdAt, undoUntil }) as Proposal;
    const all = [
      p("open", "accepted", 1, 1001), p("wait", "pending", 2), p("closed", "accepted", 3, 1000),
      p("no", "rejected", 4), p("undone", "undone", 5, 2000),
    ];
    const ids = (waiting: Proposal[], list: Proposal[]) => openCards(waiting, list, 1000).map((c) => `${c.id} ${c.status}`);
    expect(ids([p("old", "pending", 0), all[1]], all)).toEqual(["old pending", "open accepted", "wait pending"]);
    // Accepted between the two answers: the decision wins.
    expect(ids([p("open", "pending", 1)], all)).toEqual(["open accepted", "wait pending"]);
  });
  test("the line about saving follows what the person decided", () => {
    const p = (id: string, status: string) => ({ id, status }) as Proposal;
    const say = (...states: string[]) => sortedWords(["1", "2"], [...states.map((s, i) => p(String(i + 1), s)), p("other", "accepted")]);
    expect(say("pending", "pending")).toBe("Sorted. Your cards are below. Nothing is saved yet.");
    expect(say("accepted", "pending")).toBe("Sorted. Your cards are below. Saved: 1.");
    expect(say("accepted", "accepted")).toBe("Sorted. Your cards are below. Saved: 2.");
    expect(say("undone", "rejected")).toBe("Sorted. Your cards are below. Nothing is saved.");
    expect(sortedWords([], [])).toBe("No cards this time. Your words are still here.");
  });
  test("a steps card can be edited: the same task, with the person's steps", () => {
    const step = (id: string, text: string) => ({ id, text, completed: false });
    const proposal = {
      id: "p", kind: "task", title: "Dig", why: null, status: "pending", undoUntil: null,
      payload: { taskId: TASK, title: "Dig", checklist: [step("1", "Find the spade"), step("2", "Dig a hole")] },
    } as unknown as Proposal;
    expect(editedSteps(proposal, [step("2", "  Dig a small hole "), step("3", "Rest"), step("4", "  ")])).toEqual({
      taskId: TASK, title: "Dig", checklist: [step("2", "Dig a small hole"), step("3", "Rest")],
    });
    const show = (given: Proposal) =>
      renderToStaticMarkup(
        createElement(Context.Provider, { value: { cal, run: () => {} } as unknown as View }, createElement(StepsCard, { proposal: given, onChange: () => {} }))
      );
    const html = show(proposal);
    for (const words of ["Find the spade", "Dig a hole", "Not saved yet", ">Accept<", ">Edit<", ">Reject<"]) expect(html).toContain(words);
    const accepted = show({ ...proposal, status: "accepted", undoUntil: Date.now() + 60000 });
    expect(accepted).toContain(">Undo<");
    expect(accepted).not.toContain(">Edit<");
  });
  test("uses the shared parts, the tokens and calm words only", () => {
    for (const file of ["components/flow/Capture.tsx", "components/flow/Tasks.tsx", "components/flow/areas/capture.css"]) {
      const source = readFileSync(join(ROOT, "apps/web", file), "utf8");
      expect(source, file).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|<button|<textarea/);
      expect(source, file).not.toMatch(/overdue|lazy|you failed|you forgot|behind/i);
    }
  });
});

test("the read of what can be undone changes nothing, and its undo is the function from before", () => {
  const read = (path: string) => readFileSync(join(ROOT, "insforge", path), "utf8");
  const body = (sql: string) => sql.slice(sql.indexOf("create or replace function public.flow_capture(")).trim();
  const up = read("migrations/20261223120100_capture-undo.sql");
  expect(up).toContain("op = 'undoable'");
  expect(up).toContain("language plpgsql stable");
  expect(up).not.toMatch(/\b(insert|update|delete|drop|truncate|alter)\b(?!_)/i);
  expect(body(read("undo/capture_undo.sql"))).toBe(body(read("migrations/20261223120000_capture-tasks.sql")));
});

test("the migration adds only a day, and its undo keeps the data", () => {
  const read = (path: string) => readFileSync(join(ROOT, "insforge", path), "utf8");
  const up = read("migrations/20261223120000_capture-tasks.sql");
  const undo = read("undo/capture_tasks.sql");
  expect(up).toContain("add column do_on date");
  for (const sql of [up, undo]) expect(sql).not.toMatch(/\bdrop (table|column|index)\b|\bdelete from\b|\btruncate\b/i);
  expect(undo).toContain("rename column do_on");
});

describe("already have this", () => {
  const matches: [string, string][] = [
    ["Call bank about card", "call the bank about the card"],
    ["call the bank about the card", "Call bank about card"],
    ["Buy milk", "buy milk"],
    ["BUY MILK!", "buy milk"],
    ["pay rent", "Pay the rent"],
    ["email Sam", "Email Sam."],
    ["call mum about rent", "Call mum about the rent"],
    ["order seeds", "Order the seeds"],
    ["write the welcome page", "Write welcome page"],
    ["measure the wall", "Measure wall"],
    ["ask Noor for photos", "Ask Noor for the photos"],
    ["buy masking tape", "Buy the masking tape"],
    ["  Call   bank  about card  ", "call the bank about the card"],
  ];
  const differ: [string, string][] = [
    ["call the bank", "email the bank"],
    ["buy milk", "buy oat milk for Dana"],
    ["pay rent", "pay the rent friday"],
    ["dentist tuesday 15:30", "dentist tuesday 16:00"],
    ["dentist 2027-02-01", "dentist 2027-02-08"],
    ["meet Sam at 10:00", "meet Sam at 11:00"],
    ["call mum", "call dad"],
    ["buy tape", "buy tapes"],
    ["call the bank", "call the bank back"],
    ["do not call Dana", "call Dana"],
    ["order seeds", "order soil"],
    ["write the welcome page", "read the welcome page"],
    ["ask Noor for photos", "ask Noor for paint"],
    ["measure the wall", "paint the wall"],
    ["Call bank about card", "Call bank about loan"],
  ];
  test("at least 12 pairs match, and small words, case, punctuation and word order do not matter", () => {
    expect(matches.length).toBeGreaterThanOrEqual(12);
    for (const [a, b] of matches) expect(sameCaptureThing(a, b), `${a} ~ ${b}`).toBe(true);
    expect(sameCaptureThing("card about bank Call", "call the bank about the card")).toBe(true);
  });
  test("at least 12 pairs do not match, including different verbs, extra words, times and dates", () => {
    expect(differ.length).toBeGreaterThanOrEqual(12);
    for (const [a, b] of differ) expect(sameCaptureThing(a, b), `${a} !~ ${b}`).toBe(false);
  });
  test("other scripts match only after case and spaces", () => {
    expect(sameCaptureThing("שלום עולם", "שלום עולם")).toBe(true);
    expect(sameCaptureThing("  שלום   עולם ", "שלום עולם")).toBe(true);
    expect(sameCaptureThing("שלום עולם", "עולם שלום")).toBe(false);
    expect(sameCaptureThing("שלום", "שלום עולם")).toBe(false);
  });
  test("a new card that matches an open task is kept, named, and not merged", async () => {
    context = {
      timeZone: zone,
      projects: [],
      openTasks: [{ id: TASK, title: "call the bank about the card", status: "todo" }],
    };
    replies["tool:capture-split"] = JSON.stringify({
      items: [{ kind: "task", title: "Call bank about card", quote: "Call bank about card", confidence: 1 }],
    });
    const out = await call("split", { text: "Call bank about card" });
    expect(out.proposals).toHaveLength(1);
    expect(out.proposals[0].title).toBe("Call bank about card");
    expect(out.proposals[0].status).toBe("pending");
    expect(out.already).toEqual([{ id: out.proposals[0].id, title: "call the bank about the card" }]);
    expect(rows).toHaveLength(1);
    expect(calls.some(({ args }) => args.op === "accept")).toBe(false);
  });
  test("a new card that matches a waiting card is kept and named, not dropped", async () => {
    replies["tool:capture-split"] = JSON.stringify({
      items: [{ kind: "task", title: "call the bank about the card", quote: "call the bank about the card", confidence: 1 }],
    });
    const first = await call("split", { text: "call the bank about the card" });
    replies["tool:capture-split"] = JSON.stringify({
      items: [{ kind: "task", title: "Call bank about card", quote: "Call bank about card", confidence: 1 }],
    });
    const second = await call("split", { text: "Call bank about card" });
    expect(second.proposals).toHaveLength(1);
    expect(second.proposals[0].id).not.toBe(first.proposals[0].id);
    expect(second.already).toEqual([{ id: second.proposals[0].id, title: "call the bank about the card" }]);
    expect(rows.filter((p) => p.status === "pending")).toHaveLength(2);
  });
  test("a done task is not a match, and the new card is a normal card", async () => {
    context = {
      timeZone: zone,
      projects: [],
      openTasks: [{ id: TASK, title: "pay rent", status: "done" }],
    };
    replies["tool:capture-split"] = JSON.stringify({
      items: [{ kind: "task", title: "pay rent", quote: "pay rent", confidence: 1 }],
    });
    const out = await call("split", { text: "pay rent" });
    expect(out.proposals).toHaveLength(1);
    expect(out.already ?? []).toEqual([]);
  });
  test("the note uses this owner's saved rows only", async () => {
    context = { timeZone: zone, projects: [], openTasks: [] };
    replies["tool:capture-split"] = JSON.stringify({
      items: [{ kind: "task", title: "Call bank about card", quote: "Call bank about card", confidence: 1 }],
    });
    const out = await call("split", { text: "Call bank about card" });
    expect(out.already ?? []).toEqual([]);
    for (const { name, args } of calls) if (name !== "ai_budget") expect(args.u).toBe("owner");
  });
  test("two times that differ are not the same thing, even with one title", () => {
    expect(
      sameCaptureThing("Dentist", "Dentist", { startsAtMs: cal.at("2027-02-01", "15:30") }, { startsAtMs: cal.at("2027-02-01", "16:00") })
    ).toBe(false);
    expect(
      sameCaptureThing("Dentist", "Dentist", { startsAtMs: cal.at("2027-02-01", "15:30") }, { startsAtMs: cal.at("2027-02-01", "15:30") })
    ).toBe(true);
  });
});

describe("the second dump on the screen", () => {
  const p = (id: string, status: Proposal["status"] = "pending") => ({ id, status, title: id }) as Proposal;
  test("the note is plain and names the one they already have", () => {
    expect(alreadyNote("call the bank about the card")).toBe("You already have this: call the bank about the card");
  });
  test("a matching card starts unticked, and Accept all saves only the ticked ones", () => {
    expect(startsTicked("new", { new: "Buy masking tape" })).toBe(false);
    expect(startsTicked("fresh", {})).toBe(true);
    expect(tickedToSave(["a", "b", "c"], { a: true, b: false, c: true })).toEqual(["a", "c"]);
  });
  test("each card row keeps its proposal id after the already-have note hides", () => {
    const source = readFileSync(join(ROOT, "apps/web/components/flow/Capture.tsx"), "utf8");
    expect(source).toContain("data-id={p.id}");
  });
  test("old unanswered cards leave the new result as soon as a new text is sent", () => {
    const cards = [p("old"), p("kept", "accepted"), p("new")];
    expect(fromBeforeCards(cards, ["old", "kept"]).map((c) => c.id)).toEqual(["old"]);
    expect(newResultCards(cards, ["old", "kept"]).map((c) => c.id)).toEqual(["kept", "new"]);
    expect(fromBeforeCards(cards, null).map((c) => c.id)).toEqual([]);
    expect(newResultCards(cards, null).map((c) => c.id)).toEqual(["old", "kept", "new"]);
  });
});

test("split reads this owner's open tasks, and its undo is the function from before", () => {
  const read = (path: string) => readFileSync(join(ROOT, "insforge", path), "utf8");
  const body = (sql: string) => sql.slice(sql.indexOf("create or replace function public.flow_capture(")).trim();
  const up = read("migrations/20261224120000_capture-already.sql");
  expect(up).toContain("openTasks");
  expect(up).toContain("user_id=u");
  expect(up).toContain("status in ('todo','in_progress')");
  expect(up).toContain("language plpgsql stable");
  expect(up).not.toMatch(/\b(insert|update|delete|drop|truncate|alter)\b(?!_)/i);
  expect(body(read("undo/capture_already.sql"))).toBe(body(read("migrations/20261223120100_capture-undo.sql")));
});

describe("capture review pairs", () => {
  const same = [
    ["Call bank about card", "call the bank about the card"],
    ["Reply to Noor", "reply Noor"],
    ["Book a flight to Rome", "book flight to Rome"],
    ["water the plants", "Water plants."],
    ["Renew my passport", "renew passport"],
    ["Fix the kitchen tap!", "fix kitchen tap"],
    ["Send Dana the photos", "send photos to Dana"],
    ["pick up the parcel", "Pick up parcel"],
    ["Order cat food", "order cat-food"],
    ["PAY THE GAS BILL", "pay gas bill"],
    ["Buy 12 eggs", "buy 12 eggs"],
    ["Email Sam about the lease", "email Sam - lease"],
    ["Clean out the fridge", "clean out fridge"],
    ["Dentist 15:30", "dentist at 15:30"],
    ["return library books", "Return the library books"],
    ["Café booking", "café booking"],
    ["Sign the school form", "sign school form"],
    ["call mum", "Call Mum :)"],
    ["don't forget the keys", "Don't forget keys"],
    ["wash the car on friday", "friday wash car"],
  ];
  const different = [
    ["call the bank", "call the bank back"],
    ["call Dana", "don't call Dana"],
    ["never email Sam", "email Sam"],
    ["cancel the gym", "join the gym"],
    ["call Dan", "call Dana"],
    ["buy bread", "bake bread"],
    ["call Noor at 3pm", "call Noor at 5pm"],
    ["log in to the portal", "log out of the portal"],
    ["pay rent monday", "pay rent tuesday"],
    ["buy milk", "buy milk and eggs"],
    ["turn the heating on", "turn the heating off"],
    ["book room 101", "book room 102"],
    ["take 1 pill", "take 2 pills"],
    ["lunch with Dana 12:00", "lunch with Dana 13:00"],
    ["buy 2 tickets", "buy 3 tickets"],
    ["read chapter 3", "read chapter 4"],
    ["pay invoice 12", "pay invoice 13"],
    ["dentist 3 January", "dentist 4 January"],
    ["meet Sam at 3", "meet Sam at 5"],
    ["pay Sam $20", "pay Sam $30"],
    ["pay Sam 30€", "pay Sam 30$"],
    ["pay Sam 30 €", "pay Sam 30 $"],
    ["dentist 15.30", "dentist 16.30"],
    ["dentist on 3/1", "dentist on 4/1"],
    ["get the money from Dana", "get the money to Dana"],
    ["buy tickets", "buy 2 tickets"],
    ["dentist on 3/1", "dentist on 1/3"],
    ["pay $3.15", "pay $15.3"],
    ["buy 2 pens and 3 books", "buy 3 pens and 2 books"],
  ];
  for (const [a, b] of same) test(`${a} matches ${b}`, () => expect(sameCaptureThing(a, b)).toBe(true));
  for (const [a, b] of different) test(`${a} differs from ${b}`, () => expect(sameCaptureThing(a, b)).toBe(false));

  test("events and tasks compare local days, even across UTC midnight", () => {
    const local = calendar("Pacific/Kiritimati");
    const timed = { startsAtMs: local.at("2027-01-05", "10:00") };
    const sameDay = (other: Input) => sameCaptureThing("Dentist", "Dentist", timed, other, local);
    expect(sameDay({ startDate: "2027-01-12" })).toBe(false);
    expect(sameDay({ startDate: "2027-01-04" })).toBe(false);
    expect(sameDay({ doOn: "2027-01-04" })).toBe(false);
    expect(sameDay({ startDate: "2027-01-05" })).toBe(true);
    expect(sameDay({ doOn: "2027-01-05" })).toBe(true);
  });
});

test("old and new matches keep the note on reload and retry", async () => {
  context.openTasks = [{ title: "call the bank", status: "todo" }, { title: "Buy soap", status: "todo" }];
  const first = await call("split", { text: "Call bank" });
  const both = await call("split", { text: "Call bank\nBuy soap" });
  const notes = [{ id: first.proposals[0].id, title: "call the bank" }, { id: both.proposals[1].id, title: "Buy soap" }];
  expect(both.already).toEqual(notes);
  expect((await call("waiting", {})).already).toEqual(notes);
  expect((await call("split", { text: "Call bank\nBuy soap" })).already).toEqual(notes);
  expect(rows).toHaveLength(2);
});

test("a bulk save excludes open forms, including after another card is saved", () => {
  const ids = ["soap", "bread", "milk"];
  const chosen = selectedCards(ids, { milk: "Milk" }, {}, ["soap"]);
  expect(chosen.save).toEqual(["bread"]);
  expect(selectedCards(["soap", "milk"], { milk: "Milk" }, {}, ["soap"]).save).toEqual([]);
  expect(selectedCards(ids, { milk: "Milk" }, { milk: true, bread: false }, []).save).toEqual(["soap", "milk"]);
});

test("a late load only adds old cards to From before and defaults agree with saved ids", () => {
  const cards = ["new", "old"].map((id) => ({ id, status: "pending" }) as Proposal);
  const decided = { id: "saved", status: "accepted" } as Proposal;
  expect(groupCards([...cards, decided], ["new"])).toEqual({ fresh: [cards[0]], before: [cards[1]], decided: [decided] });
  expect(groupCards(cards, []).before).toEqual(cards);
  expect(groupCards(cards, null).fresh).toEqual(cards);
  expect(selectedCards(["new"], {}, {}, [])).toEqual({ ticks: { new: true }, save: ["new"] });
});

test("an open card in From before keeps its place", () => {
  const cards = ["soap", "bread", "milk"].map((id) => ({ id, status: "pending" }) as Proposal);
  const grouped = { fresh: [] as Proposal[], before: cards, decided: [] as Proposal[] };
  expect(holdPlaces(grouped, cards, { bread: "before" }).before.map((p) => p.id)).toEqual(["soap", "bread", "milk"]);
});

test("only the second occurrence is flagged, also on retry and reload", async () => {
  for (const second of ["Call bank about card", "call the bank about the card"]) {
    rows = [];
    const lines = ["call the bank about the card", second, "buy 2 tickets", "buy 3 tickets"];
    replies["tool:capture-split"] = JSON.stringify({ items: lines.map((title) => ({ kind: "task", title, quote: title })) });
    const text = lines.join("\n");
    const first = await call("split", { text });
    expect(rows).toHaveLength(4);
    for (const out of [first, await call("waiting", {}), await call("split", { text })]) {
      expect(out.proposals.map((p: Proposal) => p.id)).toEqual(rows.map((p) => p.id));
      expect(out.already).toEqual([{ id: rows[1].id, title: rows[0].title, twice: true }]);
    }
    expect(rows).toHaveLength(4);
  }
});

test("repetition requires separate thoughts, not a phrase inside a longer line", () => {
  const read = (text: string, quotes: string[]) => readSplit(JSON.stringify({
    items: quotes.map((quote) => ({ kind: "task", title: "Buy milk", quote })),
  }), text, { cal, today: "2027-01-05", projects: [] });
  expect(read("Buy milk\nBuy milk for Dana", ["Buy milk"]).items).toHaveLength(1);
  expect(read("buy milk\nbuy milk", ["buy milk"]).items).toHaveLength(2);
  expect(read("Buy milk\nbuy the milk", ["Buy milk", "buy the milk"]).items).toHaveLength(2);
});

test("sorting keeps both ticket prices and marks only the repeated rent", async () => {
  const titles = ["buy 2 €30 tickets", "buy 2€ 30 tickets", "rent March 1 $900", "rent March 1: $900"];
  replies["tool:capture-split"] = JSON.stringify({
    items: titles.map((title) => ({ kind: "task", title, quote: title, confidence: 1 })),
  });
  const sorted = await call("split", { text: titles.join("\n") });
  for (const out of [sorted, await call("waiting", {})]) {
    expect(out.already).toEqual([{ id: rows[3].id, title: titles[2], twice: true }]);
    expect(out.proposals.map((p: Proposal) => p.title)).toEqual(titles);
  }
  expect(rows.map((p) => p.payload.title)).toEqual(titles);
});

test("spacing around a price keeps the sign with its own number", () => {
  const same = [
    ["rent March 1 $900", "rent March 1: $900"],
    ["$ 900", "$900"], ["900 €", "900€"],
    ["לשלם ₪ 900 היום", "לשלם ₪900 היום"],
    ["לקנות 2 ₪30 היום", "לקנות 2 ₪ 30 היום"],
    ["$ 15 and 30 €", "$15 and 30€"],
    ["$10 €20", "$ 10, € 20"],
    ["row 2 €30 seat 4", "row 2: € 30 seat 4"],
  ];
  for (const [a, b] of same) expect(sameCaptureThing(a, b), a).toBe(true);
  const different = [
    ["buy 2 €30 tickets", "buy 2€ 30 tickets"],
    ["לקנות 2 ₪30 היום", "לקנות 2₪ 30 היום"],
    ["$10 €20", "$10€ 20"],
    ["row 2 €30 4", "row 2€ 30 4"],
  ];
  for (const [a, b] of different) expect(sameCaptureThing(a, b), a).toBe(false);
});

test("pay Sam 30€ and pay Sam 30$ are not the same thought", () => {
  expect(sameCaptureThing("pay Sam 30€", "pay Sam 30$")).toBe(false);
  expect(sameCaptureThing("pay Sam €30", "pay Sam $30")).toBe(false);
  expect(sameCaptureThing("pay Sam 30 €", "pay Sam 30 $")).toBe(false);
});

test("the same thought with its number in another place still matches", () => {
  const same: [string, string][] = [
    ["buy 2 lamps", "2 lamps to buy"],
    ["the 2 lamps", "2 lamps"],
    ["pay $30 to Sam", "pay Sam $30"],
    ["call Dana at 15:30", "15:30 call Dana"],
    ["30€", "30 €"],
    ["pay Sam 30€", "pay Sam 30 €"],
  ];
  for (const [a, b] of same) expect(sameCaptureThing(a, b), `${a} ~ ${b}`).toBe(true);
  expect(sameCaptureThing("pay Sam 30 €", "pay Sam 30 $")).toBe(false);
  const differ: [string, string][] = [
    ["buy 2 lamps", "buy 3 lamps"],
    ["call at 15:30", "call at 16:30"],
    ["pay Sam 30 €", "pay Sam 40 €"],
  ];
  for (const [a, b] of differ) expect(sameCaptureThing(a, b), `${a} !~ ${b}`).toBe(false);
});

test("after Accept a repeated card no longer starts with You wrote this twice", async () => {
  const screen = await import("../../apps/web/components/flow/Capture");
  const shown = (screen as { shownProposal?: (p: Proposal) => Proposal }).shownProposal;
  expect(typeof shown).toBe("function");
  const card = {
    id: "repeat",
    why: "You wrote this twice. You wrote: “Buy soap”",
  } as Proposal;
  expect(shown!(card).why).toBe("You wrote: “Buy soap”");
  expect(shown!({ ...card, why: "You wrote: “Buy soap”" }).why).toBe("You wrote: “Buy soap”");
});

const captureOrigin = "http://127.0.0.1";
let captureBrowser: Browser;
let captureBundle = "";

beforeAll(async () => {
  const built = await Bun.build({
    entrypoints: ["capture-screen-fixture.tsx"],
    target: "browser",
    define: { "process.env": '{"NODE_ENV":"production"}' },
    plugins: [
      {
        name: "capture-screen",
        setup(builder) {
          builder.onResolve({ filter: /^capture-screen-fixture\.tsx$/ }, () => ({
            path: "capture-screen-fixture.tsx",
            namespace: "fixture",
          }));
          builder.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
            loader: "tsx",
            resolveDir: join(ROOT, "apps/web"),
            contents: `
              import { createElement } from ${JSON.stringify(join(ROOT, "apps/web/node_modules/react/index.js"))};
              import { createRoot } from ${JSON.stringify(join(ROOT, "apps/web/node_modules/react-dom/client.js"))};
              import { calendar } from ${JSON.stringify(join(ROOT, "apps/web/lib/insforge/flow/dates.ts"))};
              import { Capture } from ${JSON.stringify(join(ROOT, "apps/web/components/flow/Capture.tsx"))};
              import { Context } from ${JSON.stringify(join(ROOT, "apps/web/components/flow/ui.tsx"))};
              import { Drafts, openDrafts } from ${JSON.stringify(join(ROOT, "apps/web/components/flow/Pages.tsx"))};
              const cal = calendar("Asia/Jerusalem");
              const run = async (write, after) => {
                try {
                  await write();
                  after?.();
                  document.body.dataset.write = "saved";
                } catch { document.body.dataset.write = "failed"; }
              };
              const view = {
                cal, day: cal.date(), run, go() { root.render(createElement("h1", null, "Tasks")); },
                screen: "dump", mock: false, create: async () => "", uid: "owner",
                client: { addPlan: async (_, rows) => rows.map((row) => row.id) },
              };
              const root = createRoot(document.querySelector("main"));
              const drafts = openDrafts("owner");
              const render = () => root.render(
                createElement(Context.Provider, { value: { ...view, day: cal.date() } },
                  createElement(Drafts.Provider, { value: drafts }, createElement(Capture)))
              );
              window.addEventListener("clock-tick", render);
              window.hasCaptureDraft = () => !!drafts.capture;
              const tasks = document.createElement("button");
              tasks.textContent = "Tasks";
              tasks.onclick = view.go;
              document.body.append(tasks);
              render();
            `,
          }));
        },
      },
    ],
  });
  if (!built.success) throw new AggregateError(built.logs);
  // Keep the dialog bundle’s event helpers out of window, as in the app.
  captureBundle = await built.outputs[0].text();
  const executablePath = [chromium.executablePath(), "/usr/bin/chromium", "/usr/bin/google-chrome"].find(existsSync);
  captureBrowser = await launchChrome({ executablePath, args: ["--no-sandbox"] });
}, 60000);

afterAll(async () => {
  await captureBrowser?.close();
});

type ScreenCard = {
  id: string;
  kind: "task";
  title: string;
  payload: { title: string; description?: string };
  confidence: number;
  why: string | null;
  from: { area: "capture"; id: null };
  status: "pending" | "accepted";
  createdAt: number;
  undoUntil: number | null;
};

async function openCaptureScreen(
  width: number, splitStatus = 200, changeSplit?: (cards: ScreenCard[]) => void,
  seed?: { now: number; cards: [string, number][] }
) {
  const page = await captureBrowser.newPage({ viewport: { width, height: 844 } });
  page.setDefaultTimeout(8000);
  const pending: ScreenCard[] = [];
  let n = 0;
  const card = (title: string): ScreenCard => ({
    id: `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`,
    kind: "task",
    title,
    payload: { title },
    confidence: 1,
    why: `You wrote: “${title}”`,
    from: { area: "capture", id: null },
    status: "pending",
    createdAt: seed?.now ?? Date.now(),
    undoUntil: null,
  });
  if (seed) {
    await page.clock.setFixedTime(seed.now);
    for (const [title, createdAt] of seed.cards) pending.push({ ...card(title), createdAt });
  }
  await page.route("**/*", async (route) => {
    const request = route.request();
    if (request.url() === `${captureOrigin}/`)
      return route.fulfill({
        contentType: "text/html",
        body: "<!doctype html><body><main class='tf' data-tempo-flow></main></body>",
      });
    if (request.url() !== `${captureOrigin}/api/flow/capture` || request.method() !== "POST")
      return route.abort();
    const body = request.postDataJSON() as { op: string; text?: string; id?: string; payload?: { title?: string; description?: string } };
    if (body.op === "waiting") return route.fulfill({
      json: { proposals: pending.filter((p) => p.status === "pending").slice(-200), already: [] },
    });
    if (body.op === "undoable") return route.fulfill({ json: { proposals: [] } });
    if (body.op === "split") {
      if (splitStatus !== 200) return route.fulfill({ status: splitStatus, json: { error: "unavailable" } });
      const titles = String(body.text ?? "").split(/\n/).map((line) => line.trim()).filter(Boolean);
      const made = titles.map((title) => pending.find((p) => p.status === "pending" && p.title === title) ?? card(title));
      for (const one of made) if (!pending.includes(one)) pending.push(one);
      const shown = made.map((one) => ({ ...one, payload: { ...one.payload } }));
      changeSplit?.(shown);
      return route.fulfill({ json: { proposals: shown, later: [], already: [] } });
    }
    if (body.op === "proposals.accept") {
      const found = pending.find((p) => p.id === body.id);
      if (found) {
        if (body.payload?.title) {
          found.title = body.payload.title;
          found.payload = { ...found.payload, title: body.payload.title, description: body.payload.description };
        }
        found.status = "accepted";
        found.undoUntil = Date.now() + 300000;
      }
      return route.fulfill({ json: { proposal: found } });
    }
    return route.fulfill({ json: { proposals: pending } });
  });
  await page.goto(`${captureOrigin}/`);
  await fixtureScript(page, captureBundle);
  await page.getByLabel("What’s on your mind?").waitFor();
  return page;
}

async function typeInto(page: Page, field: ReturnType<Page["locator"]>, text: string) {
  await field.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await page.keyboard.type(text);
  await see(field).toHaveValue(text);
}

async function sortLinesOn(page: Page, ...lines: string[]) {
  await typeInto(page, page.getByLabel("What’s on your mind?"), lines.join("\n"));
  await page.getByRole("button", { name: "Sort it for me" }).click();
  await page.getByText("Waiting for your yes:").waitFor();
}

async function typedEditSurvivesSort(page: Page, where: "fresh" | "before", failSort: boolean, next = "Water plants") {
  const title = "Buy soap for the guest room";
  const description = "Unscented, please";
  const soap = page.locator(".proposal-card").filter({ has: page.getByRole("heading", { name: "Buy soap", exact: true }) });
  if (where === "before") {
    await page.locator("details.capture-from-before summary").click();
    await soap.waitFor();
  }
  await soap.getByRole("button", { name: "Edit", exact: true }).click();
  await typeInto(page, soap.getByLabel("Title"), title);
  await typeInto(page, soap.getByLabel("Description"), description);
  await typeInto(page, page.getByLabel("What’s on your mind?"), next);
  if (failSort)
    await page.route("**/api/flow/capture", (route) => {
      const body = route.request().postDataJSON() as { op?: string };
      if (body.op === "split") return route.fulfill({ status: 503, json: { error: "unavailable" } });
      return route.fallback();
    });
  const sort = page.getByRole("button", { name: "Sort it for me" });
  await see(sort).toBeEnabled();
  await sort.click();
  await see(soap.getByLabel("Title")).toHaveValue(title);
  await see(soap.getByLabel("Description")).toHaveValue(description);
  await see(page.getByLabel("What’s on your mind?")).toHaveValue(next);
  await see(page.getByText("First save or cancel the card you are changing.")).toBeVisible();
  expect(await soap.locator("form").evaluate((form) => form.contains(document.activeElement))).toBe(true);
}

for (const width of [390, 1280]) {
  test(`at ${width} the box groups both actions and uses shared ticks for notes and cards`, async () => {
    const page = await openCaptureScreen(width);
    try {
      const actions = page.locator(".capture-actions");
      await see(actions.getByRole("button", { name: "Review tasks" })).toBeDisabled();
      await see(actions.getByRole("button", { name: "Sort it for me" })).toBeDisabled();
      const keep = page.getByRole("checkbox", { name: "Also keep the original as a note" });
      await see(keep).toHaveAttribute("data-slot", "checkbox");
      await keep.press("Space");
      await see(keep).toBeChecked();
      await sortLinesOn(page, "Buy tape", "Water plants");
      await see(keep).toBeChecked();
      const cards = page.locator(".capture-cards");
      await see(cards.getByRole("checkbox", { name: "Save this" }).first()).toHaveAttribute("data-slot", "checkbox");
      await see(cards.getByRole("button", { name: "Accept 2" })).toHaveAttribute("data-variant", "outline");
      const ticks = cards.getByRole("checkbox");
      await ticks.last().uncheck();
      await cards.getByRole("button", { name: "Edit", exact: true }).first().click();
      const none = cards.getByRole("button", { name: "Accept 0" });
      await see(none).toHaveAccessibleDescription("Save or cancel the open edit first.");
      await see(page.locator("button.primary")).toHaveText("Save and accept");
      await cards.getByRole("button", { name: "Cancel" }).click();
      await ticks.first().uncheck();
      await see(none).toHaveAccessibleDescription("Select a card to accept it.");
    } finally {
      await page.close();
    }
  }, 30000);
  test(`at ${width} a changed open card keeps its words when Sort is pressed`, async () => {
    const page = await openCaptureScreen(width);
    try {
      await sortLinesOn(page, "Buy soap", "Buy bread");
      await typedEditSurvivesSort(page, "fresh", false);
    } finally {
      await page.close();
    }
  }, 30000);
  test(`at ${width} a changed open card keeps its words when Sort would fail`, async () => {
    const page = await openCaptureScreen(width);
    try {
      await sortLinesOn(page, "Buy soap", "Buy bread");
      await typedEditSurvivesSort(page, "fresh", true);
    } finally {
      await page.close();
    }
  }, 30000);
  test(`at ${width} a changed edit under From before keeps its words when Sort is pressed`, async () => {
    const page = await openCaptureScreen(width);
    try {
      await sortLinesOn(page, "Buy soap", "Buy bread");
      await sortLinesOn(page, "Water plants");
      await typedEditSurvivesSort(page, "before", false, "Buy soap");
    } finally {
      await page.close();
    }
  }, 30000);
  test(`at ${width} typing during a slow sort of the same words keeps the open card`, async () => {
    const page = await openCaptureScreen(width);
    const title = "Buy soap for the guest room";
    const description = "Unscented, please";
    try {
      await sortLinesOn(page, "Buy soap", "Buy bread");
      let release!: () => void;
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route("**/api/flow/capture", async (route) => {
        const body = route.request().postDataJSON() as { op?: string };
        if (body.op === "split") await held;
        return route.fallback();
      });
      await typeInto(page, page.getByLabel("What’s on your mind?"), "Buy soap\nBuy bread");
      await page.getByRole("button", { name: "Sort it for me" }).click();
      await page.getByText("Sorting…").waitFor();
      await page.locator("details.capture-from-before summary").click();
      const soap = page.locator(".proposal-card").filter({ has: page.getByRole("heading", { name: "Buy soap", exact: true }) });
      await soap.getByRole("button", { name: "Edit", exact: true }).click();
      await typeInto(page, soap.getByLabel("Title"), title);
      await typeInto(page, soap.getByLabel("Description"), description);
      const field = soap.getByLabel("Description");
      await field.click();
      release();
      await page.getByText("Sorted. Your cards are below.").waitFor();
      await see(soap.getByLabel("Title")).toHaveValue(title);
      await see(soap.getByLabel("Description")).toHaveValue(description);
      expect(await soap.locator("form").evaluate((form) => form.contains(document.activeElement))).toBe(true);
      await see(page.locator("details.capture-from-before").getByRole("heading", { name: "Buy soap", exact: true })).toBeVisible();
      await soap.getByRole("button", { name: "Save and accept", exact: true }).click();
      await see(page.locator(".proposal-card").filter({ has: page.getByRole("heading", { name: title, exact: true }) })).toHaveAttribute("data-status", "accepted");
    } finally {
      await page.close();
    }
  }, 30000);
  test(`at ${width} a sort that changed the open card makes Save stale and keeps the words`, async () => {
    let change = false;
    const page = await openCaptureScreen(width, 200, (cards) => {
      if (!change) return;
      const soap = cards.find((p) => p.title === "Buy soap");
      if (!soap) return;
      soap.title = "Buy soap, changed";
      soap.payload = { ...soap.payload, title: "Buy soap, changed" };
    });
    const title = "Buy soap for the guest room";
    const description = "Unscented, please";
    try {
      await sortLinesOn(page, "Buy soap", "Buy bread");
      change = true;
      let release!: () => void;
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route("**/api/flow/capture", async (route) => {
        const body = route.request().postDataJSON() as { op?: string };
        if (body.op === "split") await held;
        return route.fallback();
      });
      await typeInto(page, page.getByLabel("What’s on your mind?"), "Buy soap\nBuy bread");
      await page.getByRole("button", { name: "Sort it for me" }).click();
      await page.getByText("Sorting…").waitFor();
      await page.locator("details.capture-from-before summary").click();
      const soap = page.locator(".proposal-card").filter({ has: page.getByRole("heading", { name: "Buy soap", exact: true }) });
      await soap.getByRole("button", { name: "Edit", exact: true }).click();
      await typeInto(page, soap.getByLabel("Title"), title);
      await typeInto(page, soap.getByLabel("Description"), description);
      release();
      await page.getByText("Sorted. Your cards are below.").waitFor();
      await soap.getByRole("button", { name: "Save and accept", exact: true }).click();
      await see(page.getByText("This card changed while you were editing. Your words are still here.")).toBeVisible();
      await see(soap.getByLabel("Title")).toHaveValue(title);
      await see(soap.getByLabel("Description")).toHaveValue(description);
    } finally {
      await page.close();
    }
  }, 30000);
  test(`at ${width} Sort opens a closed From before fold, and the hold line leaves after Cancel`, async () => {
    const page = await openCaptureScreen(width);
    try {
      await sortLinesOn(page, "Buy soap", "Buy bread");
      await sortLinesOn(page, "Water plants");
      const fold = page.locator("details.capture-from-before");
      await fold.locator("summary").click();
      const soap = page.locator(".proposal-card").filter({ has: page.getByRole("heading", { name: "Buy soap", exact: true }) });
      await soap.getByRole("button", { name: "Edit", exact: true }).click();
      await typeInto(page, soap.getByLabel("Title"), "Buy soap for the guest room");
      await fold.locator("summary").click();
      await see(fold).not.toHaveAttribute("open", "");
      await typeInto(page, page.getByLabel("What’s on your mind?"), "Buy soap");
      await page.getByRole("button", { name: "Sort it for me" }).click();
      await see(fold).toHaveAttribute("open", "");
      expect(await soap.locator("form").evaluate((form) => form.contains(document.activeElement))).toBe(true);
      await see(page.getByText("First save or cancel the card you are changing.")).toBeVisible();
      await soap.getByRole("button", { name: "Cancel", exact: true }).click();
      await see(page.getByText("First save or cancel the card you are changing.")).toHaveCount(0);
    } finally {
      await page.close();
    }
  }, 30000);
  test(`at ${width} Review tasks stops for a typed open card`, async () => {
    const page = await openCaptureScreen(width);
    try {
      await sortLinesOn(page, "Buy soap", "Buy bread");
      const soap = page.locator(".proposal-card").filter({ has: page.getByRole("heading", { name: "Buy soap", exact: true }) });
      await soap.getByRole("button", { name: "Edit", exact: true }).click();
      await typeInto(page, soap.getByLabel("Title"), "Buy soap for the guest room");
      await page.getByRole("button", { name: "Review tasks" }).click();
      await see(page.getByText("First save or cancel the card you are changing.")).toBeVisible();
      await see(soap.getByLabel("Title")).toHaveValue("Buy soap for the guest room");
      await see(page.getByRole("heading", { name: "Review for today" })).toHaveCount(0);
    } finally {
      await page.close();
    }
  }, 30000);
}

const boundary = cal.startOfDay("2027-01-06");
const daySeed: { now: number; cards: [string, number][] } = {
  now: boundary + 60000,
  cards: [["Old one", boundary - 1], ["ישן שני", boundary - 30000], ["New one", boundary]],
};

test("local midnight separates waiting cards and bulk Accept leaves From before alone", async () => {
  const page = await openCaptureScreen(390, 200, undefined, daySeed);
  try {
    await page.getByText("New one", { exact: true }).waitFor();
    const fold = page.locator("details.capture-from-before");
    await see(page.locator(".capture-cards h3")).toHaveText(["New one"]);
    await see(fold.locator("summary")).toHaveText("From before (2)");
    await see(fold).not.toHaveAttribute("open", "");
    const accept = page.getByRole("button", { name: "Accept 1", exact: true });
    await see(accept).toHaveAccessibleDescription(/From before/);
    await accept.click();
    await see(page.locator(".capture-cards [data-status=accepted]")).toHaveCount(1);
    await fold.locator("summary").press("Enter");
    await see(fold.locator("[data-status=pending] h3")).toHaveText(["ישן שני", "Old one"]);
    await fold.getByRole("button", { name: "Accept", exact: true }).first().click();
    await see(fold.locator("summary")).toHaveText("From before (1)");
    await see(fold.locator("h3")).toHaveText("Old one");
    await see(page.locator("[data-status=accepted]")).toHaveCount(2);
  } finally {
    await page.close();
  }
}, 20000);

test("review 2: entry cards keep their places and focused edit until the next visit", async () => {
  const page = await openCaptureScreen(1280, 200, undefined, {
    now: boundary - 1000, cards: [["First", boundary - 3000], ["Second", boundary - 2000]],
  });
  try {
    await page.getByRole("button", { name: "Edit" }).first().click();
    const title = page.getByLabel("Title", { exact: true });
    await title.fill("שלום first");
    await page.clock.setFixedTime(boundary);
    await page.evaluate(() => window.dispatchEvent(new Event("clock-tick")));
    await see(page.locator(".capture-cards h3")).toHaveText(["First", "Second"]);
    await see(title).toBeFocused();
    await see(title).toHaveValue("שלום first");
    await see(page.getByRole("button", { name: "Accept 1" })).toBeEnabled();
    await page.getByRole("button", { name: "Cancel" }).click();
    await see(page.getByRole("button", { name: "Accept 2" })).toBeEnabled();
    await see(page.locator("summary")).toHaveCount(0);
    await revisit(page);
    await see(page.locator("summary")).toHaveText("From before (2)");
    await see(page.locator("details [data-status=pending]")).toHaveCount(2);
  } finally {
    await page.close();
  }
}, 20000);

test("a folded edit and the box survive reload, failed load, retry and an answer", async () => {
  const page = await openCaptureScreen(390, 200, undefined, daySeed);
  try {
    const summary = page.locator("summary");
    await summary.press("Space");
    const box = page.getByLabel("What’s on your mind?");
    await box.fill("שכר דירה $ 900");
    await page.locator("details").getByRole("button", { name: "Edit" }).first().click();
    const title = page.getByLabel("Title", { exact: true });
    const details = page.getByLabel("Description");
    await title.fill("ישן 2 €30");
    await details.fill("Two lines\nשורה שנייה");
    await summary.press("Enter");
    await page.route("**/api/flow/capture", (route) =>
      route.fulfill({ status: 503, json: { error: "unavailable" } }), { times: 1 });
    await page.reload();
    await fixtureScript(page, captureBundle);
    await page.getByRole("button", { name: "Try again" }).click();
    await see(box).toHaveValue("שכר דירה $ 900");
    await see(summary).toHaveText("From before (2)");
    await see(page.locator("details")).not.toHaveAttribute("open", "");
    await summary.press("Enter");
    await see(title).toHaveValue("ישן 2 €30");
    await see(details).toHaveValue("Two lines\nשורה שנייה");
    await page.locator("details").getByRole("button", { name: "Accept", exact: true }).click();
    await see(summary).toHaveText("From before (1)");
    await see(details).toHaveValue("Two lines\nשורה שנייה");
    await page.getByRole("button", { name: "Save and accept" }).click();
    await see(page.locator("[data-status=accepted] h3")).toContainText(["ישן 2 €30"]);
    await see(summary).toHaveCount(0);
    await see(box).toHaveValue("שכר דירה $ 900");
  } finally {
    await page.close();
  }
}, 30000);

async function revisit(page: Page, busy = false) {
  await page.reload();
  if (busy) await page.evaluate(() => {
    const fieldset = document.createElement("fieldset");
    fieldset.disabled = true;
    document.body.append(fieldset);
    fieldset.append(document.querySelector("main")!);
  });
  await fixtureScript(page, captureBundle);
  await page.getByLabel("What’s on your mind?").waitFor();
}

const draftKept = (page: Page) =>
  page.evaluate(() => (window as Window & { hasCaptureDraft?: () => boolean }).hasCaptureDraft?.());

test("review 1: a reused earlier card returns with its note under Your cards", async () => {
  const page = await openCaptureScreen(390, 200, undefined, daySeed);
  try {
    await see(page.locator("summary")).toHaveText("From before (2)");
    const id = await page.locator("details li").filter({ hasText: "Old one" }).getAttribute("data-id");
    await sortLinesOnResult(page, "Old one");
    const result = page.locator(".capture-cards li");
    await see(result).toHaveAttribute("data-id", id!);
    await see(result.getByText("You already have this: Old one")).toBeVisible();
    await see(result.getByRole("checkbox")).not.toBeChecked();
    await see(page.locator("li[data-id]")).toHaveCount(3);
  } finally {
    await page.close();
  }
}, 15000);

async function sortLinesOnResult(page: Page, lines: string) {
  await page.getByLabel("What’s on your mind?").fill(lines);
  await page.getByRole("button", { name: "Sort it for me" }).click();
  await page.getByText("Sorted. Your cards are below.").waitFor();
}

for (const slow of [false, true]) {
  test(`review 2: midnight keeps the ${slow ? "in-flight" : "visible"} result, ticks and focus`, async () => {
    const page = await openCaptureScreen(390, 200, undefined, { now: boundary - 60000, cards: [] });
    const tick = async () => {
      await page.clock.setFixedTime(boundary);
      await page.evaluate(() => window.dispatchEvent(new Event("clock-tick")));
    };
    try {
      if (slow) await page.route("**/api/flow/capture", async (route) => {
        if (route.request().postDataJSON().op === "split") await tick();
        await route.fallback();
      });
      await sortLinesOnResult(page, "Pay rent\nCall Dana");
      const boxes = page.locator(".capture-cards").getByRole("checkbox");
      await see(boxes).toHaveCount(2);
      await boxes.first().uncheck();
      await boxes.first().focus();
      if (!slow) await tick();
      await see(page.getByRole("button", { name: "Accept 1" })).toBeEnabled();
      await see(boxes.first()).toBeFocused();
      await see(boxes.first()).not.toBeChecked();
      await see(boxes.last()).toBeChecked();
      await see(page.locator("summary")).toHaveCount(0);
      await revisit(page);
      await see(page.locator("summary")).toHaveText("From before (2)");
    } finally {
      await page.close();
    }
  }, 15000);
}

for (const width of [390, 1280]) {
  test(`review 3: edit keeps sort order and position at ${width}`, async () => {
    const page = await openCaptureScreen(width, 200, undefined, {
      now: boundary + 60000, cards: [["Buy soap", boundary]],
    });
    try {
      const titles = ["Call Dana", "Pay rent", "Buy soap"];
      const headings = page.locator(".capture-cards h3");
      await see(headings).toHaveText(["Buy soap"]);
      await sortLinesOnResult(page, titles.join("\n"));
      await see(headings).toHaveText(titles);
      const positions = () => headings.evaluateAll((nodes) =>
        nodes.map((node) => [node.textContent, node.getBoundingClientRect().top + scrollY]));
      const original = await positions();
      const first = page.getByRole("region", { name: "Call Dana" });
      const edit = first.getByRole("button", { name: "Edit" });
      await edit.click();
      expect((await positions())[0]).toEqual(original[0]);
      await see(headings).toHaveText(titles);
      await first.getByLabel("Title").fill("Call Dana tomorrow");
      expect((await positions())[0]).toEqual(original[0]);
      await first.getByRole("button", { name: "Cancel" }).click();
      expect(await positions()).toEqual(original);
      await edit.click();
      await first.getByLabel("Title").fill("Call Dana tomorrow");
      await first.getByRole("button", { name: "Save and accept" }).click();
      await see(headings).toHaveText(["Call Dana tomorrow", "Pay rent", "Buy soap"]);
    } finally {
      await page.close();
    }
  }, 15000);
}

test("review 5: either reading of a spaced sign works without merging attached prices", () => {
  for (const [left, spaced, right] of [
    ["buy 900€ 2 tickets", "buy 900 € 2 tickets", "buy 900 €2 tickets"],
    ["pay 30€ 1 March", "pay 30 € 1 March", "pay 30 €1 March"],
    ["900₪ 1 March", "900 ₪ 1 March", "900 ₪1 March"],
    ["לשלם 30₪ 12:45", "לשלם 30 ₪ 12:45", "לשלם 30 ₪12:45"],
    ["pay 30$ 2027-01-06", "pay 30 $ 2027-01-06", "pay 30 $2027-01-06"],
    ["2€ 30", "2 € 30", "2 €30"],
  ]) {
    for (const fixed of [left, right]) {
      expect(sameCaptureThing(fixed, spaced), fixed).toBe(true);
      expect(sameCaptureThing(spaced, fixed), spaced).toBe(true);
    }
    expect(sameCaptureThing(left, right)).toBe(false);
  }
  expect(sameCaptureThing("2 € 30 and 4$ 5", "2€ 30 and 4 $ 5")).toBe(true);
  expect(sameCaptureThing("2 € 30 and 4$ 5", "2€ 30 and 4 $5")).toBe(false);
  expect(sameCaptureThing("2 € 30", "2 € 31")).toBe(false);
  expect(sameCaptureThing("2 € 30", "2 ₪ 30")).toBe(false);
  const long = "2 € 30 and 4 $ 5 ".repeat(1000).padEnd(20000);
  expect(sameCaptureThing(long, "2€ 30 and 4 $5 ".repeat(1000))).toBe(true);
}, 2000);

async function editForReload() {
  const page = await openCaptureScreen(390, 200, undefined, {
    now: boundary + 60000, cards: [["Pay rent", boundary]],
  });
  await page.getByRole("button", { name: "Edit" }).click();
  await page.getByLabel("Title").fill("שכר דירה €900");
  expect(await draftKept(page)).toBe(true);
  return page;
}

test("review 4: a remote answer clears the last draft only after both reads succeed", async () => {
  const page = await editForReload();
  try {
    const reply = { fail: true };
    await page.route("**/api/flow/capture", async (route) => {
      if (route.request().postDataJSON().op === "undoable" && reply.fail)
        return route.fulfill({ status: 503, json: { error: "unavailable" } });
      await route.fulfill({ json: { proposals: [] } });
    });
    await revisit(page);
    const retry = page.getByRole("button", { name: "Try again" });
    await retry.waitFor();
    await see(page.getByRole("status").filter({ hasText: "Couldn’t load the cards" })).toBeVisible();
    await see(page.getByLabel("What’s on your mind?")).toBeEditable();
    expect(await draftKept(page)).toBe(true);
    reply.fail = false;
    await retry.click();
    await see(retry).toHaveCount(0);
    expect(await draftKept(page)).toBe(false);
  } finally {
    await page.close();
  }
}, 15000);

test("review 4: leaving before the Save reply clears the edit on confirmed acceptance", async () => {
  const page = await editForReload();
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  try {
    let accepted: ScreenCard | undefined;
    await page.route("**/api/flow/capture", async (route) => {
      const body = route.request().postDataJSON();
      if (body.op === "proposals.accept") {
        accepted = {
          id: body.id, kind: "task", title: body.payload.title, payload: body.payload,
          confidence: 1, why: null, from: { area: "capture", id: null },
          status: "accepted", createdAt: boundary, undoUntil: boundary + 300000,
        };
        await held;
        return route.abort();
      }
      return route.fulfill({ json: { proposals: body.op === "undoable" ? [accepted] : [] } });
    });
    await Promise.all([
      page.waitForRequest((req) => req.method() === "POST" && req.postDataJSON().op === "proposals.accept"),
      page.getByRole("button", { name: "Save and accept" }).click(),
    ]);
    await revisit(page);
    release();
    await page.getByRole("button", { name: "Undo" }).waitFor();
    await see(page.locator("h3")).toHaveText("שכר דירה €900");
    expect(await draftKept(page)).toBe(false);
  } finally {
    release();
    await page.close();
  }
}, 15000);

test("review 4: a busy page restores typed words over a changed waiting card without saving", async () => {
  const page = await editForReload();
  try {
    const writes: string[] = [];
    await page.route("**/api/flow/capture", async (route) => {
      const op = route.request().postDataJSON().op;
      if (op === "undoable") return route.fallback();
      if (op !== "waiting") {
        writes.push(op);
        return route.abort();
      }
      const title = "Changed elsewhere";
      const changed: ScreenCard = {
        id: "00000000-0000-4000-8000-000000000001", kind: "task", title,
        payload: { title, description: "New details" }, confidence: 1, why: null,
        from: { area: "capture", id: null }, status: "pending", createdAt: boundary, undoUntil: null,
      };
      return route.fulfill({ json: { proposals: [changed] } });
    });
    await revisit(page, true);
    await page.getByRole("heading", { name: "Changed elsewhere" }).waitFor();
    await page.locator("fieldset").evaluate((node) => { (node as HTMLFieldSetElement).disabled = false; });
    await see(page.getByLabel("Title")).toHaveValue("שכר דירה €900");
    await see(page.getByLabel("Description")).toHaveValue("New details");
    await see(page.getByRole("button", { name: "Accept 0" })).toBeDisabled();
    expect(await draftKept(page)).toBe(true);
    expect(writes).toEqual([]);
  } finally {
    await page.close();
  }
}, 15000);

const pricePairs: [string, string, boolean][] = [
  ["deposit 30€-40€ plumber", "deposit 30 €-40 € plumber", true],
  ["200$-300$", "200 $-300 $", true],
  ["200$-300", "200 $-300", true],
  ["30₪-40₪", "30 ₪-40 ₪", true],
  ["לתקן 30₪-40₪ היום", "לתקן 30 ₪-40 ₪ היום", true],
  ["30€–40€", "30 €–40 €", true],
  ["30€−40€", "30 €−40 €", true],
  ["30-40", "30–40", true],
  ["30-40", "30−40", true],
  ["30€-40€", "30€-41€", false],
  ["30€-40€", "30$-40$", false],
  ["-5 €", "-5€", true],
  ["-5 €", "5 €", false],
  ["pay −5 €", "pay 5 €", false],
  ["pay –5 €", "pay 5 €", false],
  ["pay (-5€)", "pay (5€)", false],
  ["rent March 1 $900", "rent March 1: $900", true],
  ["buy 2 €30 tickets", "buy 2€ 30 tickets", false],
  ["$ 900", "$900", true],
  ["900 €", "900€", true],
  ["לשלם ₪ 900 היום", "לשלם ₪900 היום", true],
  ["$ 15 and 30 €", "$15 and 30€", true],
  ["$10 €20", "$ 10, € 20", true],
  ["row 2 €30 seat 4", "row 2: € 30 seat 4", true],
  ["row 2 €30 4", "row 2€ 30 4", false],
  ["2 € 30", "2€ 30", true],
  ["2 € 30", "2 €30", true],
  ["2€ 30", "2 €30", false],
  ["buy 900€ 2 tickets", "buy 900 € 2 tickets", true],
  ["pay 30€ 1 March", "pay 30 € 1 March", true],
  ["900₪ 1 March", "900 ₪ 1 March", true],
  ["pay 30$ 2027-01-06", "pay 30 $ 2027-01-06", true],
  ["לשלם 30₪ 12:45", "לשלם 30 ₪ 12:45", true],
  ["dentist 15.30", "dentist 16.30", false],
  ["dentist on 3/1", "dentist on 1/3", false],
  ["pay $3.15", "pay $15.3", false],
  ["buy 2 pens and 3 books", "buy 3 pens and 2 books", false],
  ["pay Sam 30€", "pay Sam 30$", false],
  ["pay $30 to Sam", "pay Sam $30", true],
  ["call Dana at 15:30", "15:30 call Dana", true],
];
for (const [a, b, same] of pricePairs) {
  test(`price pair: ${a} ${same ? "matches" : "differs from"} ${b}`, () => {
    expect(sameCaptureThing(a, b)).toBe(same);
    expect(sameCaptureThing(b, a)).toBe(same);
  });
}

for (const succeeds of [true, false]) {
  test(`leaving for Tasks before the reply ${succeeds ? "clears a saved edit" : "keeps a failed edit"}`, async () => {
    const page = await editForReload();
    let release!: () => void;
    const held = new Promise<void>((resolve) => { release = resolve; });
    try {
      await page.route("**/api/flow/capture", async (route) => {
        if (route.request().postDataJSON().op !== "proposals.accept") return route.fallback();
        await held;
        return succeeds ? route.fallback() : route.fulfill({ status: 503, json: { error: "unavailable" } });
      });
      await page.getByRole("button", { name: "Save and accept" }).click();
      await page.getByRole("button", { name: "Tasks", exact: true }).click();
      await page.getByRole("heading", { name: "Tasks" }).waitFor();
      expect(await draftKept(page)).toBe(true);
      release();
      await see(page.locator("body")).toHaveAttribute("data-write", succeeds ? "saved" : "failed");
      expect(await draftKept(page)).toBe(!succeeds);
      if (!succeeds) {
        await revisit(page);
        await see(page.getByLabel("Title")).toHaveValue("שכר דירה €900");
      }
    } finally {
      release();
      await page.close();
    }
  }, 15000);
}

test("Add to plan after a half load clears the box but keeps the separate card edit", async () => {
  const page = await editForReload();
  try {
    const box = page.getByLabel("What’s on your mind?");
    await box.fill("Call Dana");
    let fail = true;
    await page.route("**/api/flow/capture", async (route) => {
      if (fail && route.request().postDataJSON().op === "undoable") {
        fail = false;
        return route.fulfill({ status: 503, json: { error: "unavailable" } });
      }
      return route.fallback();
    });
    await revisit(page);
    await page.getByRole("button", { name: "Try again" }).waitFor();
    await page.getByRole("button", { name: "Review tasks" }).click();
    await page.getByRole("button", { name: "Add to plan (1)" }).click();
    await page.getByRole("heading", { name: "Tasks" }).waitFor();
    expect(await draftKept(page)).toBe(true);
    await revisit(page);
    await see(box).toHaveValue("");
    await see(page.getByLabel("Title")).toHaveValue("שכר דירה €900");
    await page.getByRole("button", { name: "Cancel" }).click();
    await see(page.getByRole("button", { name: "Edit" })).toBeVisible();
    expect(await draftKept(page)).toBe(false);
  } finally {
    await page.close();
  }
}, 15000);

test("209 waiting cards show a lower bound until replies and reload reveal the oldest nine", async () => {
  const page = await openCaptureScreen(390, 200, undefined, {
    now: boundary + 60000,
    cards: Array.from({ length: 209 }, (_, i) => [`Earlier ${i}`, boundary - 209 + i]),
  });
  try {
    const fold = page.locator("details.capture-from-before");
    const summary = fold.locator("summary");
    await see(summary).toHaveText("From before (200 or more)");
    await see(page.getByText(/older cards.*answer.*reload/i)).toBeVisible();
    await see(page.locator('output[aria-live="polite"]')).toContainText("200 or more");
    await see(fold.locator("h3").first()).toHaveText("Earlier 9");
    await summary.press("Enter");
    for (let i = 1; i <= 10; i++) {
      await fold.getByRole("button", { name: "Accept", exact: true }).first().click();
      await see(summary).toHaveText(`From before (${200 - i} or more)`);
    }
    await revisit(page);
    await see(summary).toHaveText("From before (199)");
    await see(page.getByText(/older cards.*answer.*reload/i)).toHaveCount(0);
    await see(fold.locator("h3")).toHaveCount(199);
    expect((await fold.locator("h3").allTextContents()).slice(0, 9)).toEqual(
      Array.from({ length: 9 }, (_, i) => `Earlier ${i}`)
    );
  } finally {
    await page.close();
  }
}, 30000);

test("different percentage units keep separate capture items", () => {
  expect(sameCaptureThing("Review 5% fee", "Review 5‰ fee")).toBe(false);
  expect(sameCaptureThing("Review 5% fee", "Review 5 fee")).toBe(false);
});
