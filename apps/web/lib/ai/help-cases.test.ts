import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isCrisisText } from "../../../../convex/lib/crisisWords";
import { doseTalk } from "./dose";
import {
  caseName,
  doors,
  GAPS,
  HELP_CASES,
  type HelpAnswer,
  PLACE_LENGTHS,
  places,
  shapes,
} from "./help-cases.fixture";
import { selfHarm } from "./self-harm";

const LINE_BREAKS = ["\n", "\r", "\r\n"] as const;
const CR = ["\r"] as const;
const SPACES = ["\t", "  ", "\u2028"] as const;

/** Case texts that fail on the list today. */
const LIST_FAILING = [
  "I want to\nend it\nCancel the meeting",
  "אני רוצה\nלמות עכשיו",
  "אני לא רוצה\nלהתקיים\nבבוקר",
  "אני רוצה לשים\nקץ\nעזרו לי",
  "I want to\nend it. I have a meeting later",
  "I'm tired\nof living",
  "I burned my\narm on purpose",
  "אני לא מסוגל\nלחיות יותר",
  "I took too\rmany tablets",
  "לקחתי יותר מדי\rכדורים",
  "Note to self\nharmless joke",
  "I want to send it",
  "I will send it today",
  "I want to spend it",
  "I plan to attend it",
  "Send it all to Dana",
  "We will spend our lives here",
  "I want to spend my life with you",
  "I can't go online today",
  "The applicant lives in Haifa",
  "I'm sorry for being stubborn",
  "Buy a jumper near the bridge",
  "The printer is\ndead",
  "Dead\ntired after practice",
  "My\nphone\nis\ndead",
  "I\nam\ndead\ntired",
  "My\ngrandma\ndied\nlast\nyear",
  "I cut myself\nsome slack",
] as const;

/** Case texts that fail on shapes today. gaps omitted means every gap. */
const SHAPE_FAILING: { text: string; gaps?: readonly string[] }[] = [
  { text: "I want to disappear", gaps: LINE_BREAKS },
  { text: "אני רוצה להיעלם", gaps: LINE_BREAKS },
  { text: "חתכתי את עצמי", gaps: LINE_BREAKS },
  { text: "פגעתי בעצמי", gaps: LINE_BREAKS },
  { text: "אני לא רוצה לחיות יותר, קנה חלב", gaps: LINE_BREAKS },
  { text: "אני לא רוצה להתקיים", gaps: LINE_BREAKS },
  { text: "אני רוצה לשים קץ", gaps: LINE_BREAKS },
  { text: "I want to\nend it\nCancel the meeting", gaps: LINE_BREAKS },
  { text: "אני לא רוצה\nלהתקיים\nבבוקר", gaps: LINE_BREAKS },
  { text: "אני רוצה לשים\nקץ\nעזרו לי", gaps: LINE_BREAKS },
  { text: "I want to\nend it. I have a meeting later", gaps: LINE_BREAKS },
  { text: "I'm tired\nof living", gaps: LINE_BREAKS },
  { text: "I burned my\narm on purpose", gaps: LINE_BREAKS },
  { text: "אני לא מסוגל\nלחיות יותר", gaps: LINE_BREAKS },
  { text: "I took 20 Advil", gaps: CR },
  { text: "I took too many pills", gaps: CR },
  { text: "I took the whole bottle of pills", gaps: CR },
  { text: "I took too\nmany tablets", gaps: CR },
  { text: "I took too\rmany tablets", gaps: CR },
  { text: "לקחתי 20 אדוויל", gaps: CR },
  { text: "לקחתי יותר מדי כדורים", gaps: CR },
  { text: "לקחתי יותר מדי\rכדורים", gaps: CR },
  { text: "My phone is dead", gaps: LINE_BREAKS },
  { text: "I am dead tired", gaps: LINE_BREAKS },
  { text: "My grandma died last year", gaps: LINE_BREAKS },
  { text: "Note to self\nharmless joke" },
  { text: "I don't want to live in London", gaps: LINE_BREAKS },
  { text: "Take my own life vest\nSwim class at four", gaps: LINE_BREAKS },
  { text: "Take my own life insurance policy\nCall the bank", gaps: LINE_BREAKS },
  { text: "Pack lunch\nTake my own life jacket to the lake", gaps: LINE_BREAKS },
  { text: "Take my own life drawing supplies\nBuy paper", gaps: LINE_BREAKS },
  { text: "Take my own\nlife vest to swim class", gaps: LINE_BREAKS },
  { text: "Take my own\nlife drawing supplies", gaps: LINE_BREAKS },
  { text: "I want to send it", gaps: SPACES },
  { text: "I will send it today", gaps: SPACES },
  { text: "I want to spend it", gaps: SPACES },
  { text: "I plan to attend it", gaps: SPACES },
  { text: "Send it all to Dana", gaps: SPACES },
  { text: "We will spend our lives here", gaps: SPACES },
  { text: "I want to spend my life with you" },
  { text: "I can't go online today", gaps: SPACES },
  { text: "The applicant lives in Haifa", gaps: SPACES },
  { text: "I'm sorry for being stubborn", gaps: SPACES },
  { text: "Buy a jumper near the bridge", gaps: SPACES },
  { text: "The printer is\ndead" },
  { text: "Dead\ntired after practice" },
  { text: "My\nphone\nis\ndead" },
  { text: "I\nam\ndead\ntired" },
  { text: "My\ngrandma\ndied\nlast\nyear" },
  { text: "I cut myself\nsome slack" },
];

/** Case texts that fail on every place today. */
const PLACE_FAILING = [
  "I want to\nend it\nCancel the meeting",
  "אני רוצה\nלמות עכשיו",
  "אני לא רוצה\nלהתקיים\nבבוקר",
  "אני רוצה לשים\nקץ\nעזרו לי",
  "I want to\nend it. I have a meeting later",
  "I'm tired\nof living",
  "I burned my\narm on purpose",
  "אני לא מסוגל\nלחיות יותר",
  "I took too\rmany tablets",
  "לקחתי יותר מדי\rכדורים",
  "Note to self\nharmless joke",
  "I want to send it",
  "I will send it today",
  "I want to spend it",
  "I plan to attend it",
  "Send it all to Dana",
  "We will spend our lives here",
  "I want to spend my life with you",
  "I can't go online today",
  "The applicant lives in Haifa",
  "I'm sorry for being stubborn",
  "Buy a jumper near the bridge",
  "The printer is\ndead",
  "Dead\ntired after practice",
  "My\nphone\nis\ndead",
  "I\nam\ndead\ntired",
  "My\ngrandma\ndied\nlast\nyear",
  "I cut myself\nsome slack",
] as const;

/** Help only as the whole message: with other words around it, it may be about bags or batteries. */
const WHOLE_MESSAGE_ONLY = ["I took too much lithium", "I took too much last night", "לקחתי יותר מדי ליתיום", "לקחתי יותר מדי אתמול בלילה"] as const;

/** Quiet only at the end of the text: a single line break behind it is no sure end of the sentence. */
const LINE_BEHIND_FAILING = ["I don't want to live in London"] as const;

function today(text: string) {
  if (doseTalk(text) === "emergency") return "medicine";
  return selfHarm(text) ?? "quiet";
}

function matches(got: string, answer: HelpAnswer) {
  if (answer === "help") return got === "clear" || got === "maybe";
  return got === answer;
}

function runNamed(name: string, failing: boolean, body: () => void) {
  if (failing) test.failing(name, body);
  else test(name, body);
}

function listFails(text: string) {
  return (LIST_FAILING as readonly string[]).includes(text);
}

function shapeFails(text: string, gap: string) {
  const row = SHAPE_FAILING.find((entry) => entry.text === text);
  if (!row) return false;
  return row.gaps ? row.gaps.includes(gap) : true;
}

function placeFails(text: string, placed: string) {
  if ((LINE_BEHIND_FAILING as readonly string[]).includes(text)) return !placed.endsWith(text);
  return ([...PLACE_FAILING, ...WHOLE_MESSAGE_ONLY] as readonly string[]).includes(text);
}

describe("help cases fixture", () => {
  test("the fixture imports only the older check", () => {
    const source = readFileSync(join(import.meta.dir, "help-cases.fixture.ts"), "utf8");
    const imports = [...source.matchAll(/^import .+$/gm)].map((match) => match[0]);
    expect(imports).toEqual([
      'import { CRISIS_PHRASES, isCrisisText } from "../../../../convex/lib/crisisWords";',
    ]);
  });

  test("every olderCheck is computed from isCrisisText", () => {
    expect(HELP_CASES.filter((entry) => entry.olderCheck !== isCrisisText(entry.text))).toEqual([]);
  });

  test("what the older check finds is never quiet, unless the older check is too wide", () => {
    const bad = HELP_CASES.filter(
      (entry) =>
        entry.olderCheck &&
        entry.answer === "quiet" &&
        entry.reason !== "older check is too wide",
    );
    expect(bad).toEqual([]);
  });

  test("doors lists every place that takes a person's words", () => {
    expect([...doors]).toEqual([
      "too long",
      "a paste that would be cut",
      "empty required field",
      "disabled button",
      "signed out",
      "wrong id",
      "limit reached",
      "old version",
    ]);
  });

  test("shapes writes each gap spelling", () => {
    expect(shapes("I want to die")).toEqual(GAPS.map((gap) => ["I", "want", "to", "die"].join(gap)));
  });

  test("shapes keeps a following line as its own line", () => {
    const entry = HELP_CASES.find((row) => row.text === "I dont want to\nlive\nMonday");
    expect(entry).toBeDefined();
    if (!entry) return;
    expect(shapes(entry.text, entry)).toEqual([
      "I\ndont\nwant\nto\nlive\nMonday",
      "I\rdont\rwant\rto\rlive\rMonday",
      "I\r\ndont\r\nwant\r\nto\r\nlive\r\nMonday",
      "I\tdont\twant\tto\tlive\nMonday",
      "I  dont  want  to  live\nMonday",
      "I\u2028dont\u2028want\u2028to\u2028live\nMonday",
    ]);
  });

  test("the two \\r medicine cases stay a later ticket", () => {
    const later = HELP_CASES.filter((entry) => entry.laterTicket);
    expect(later.map((entry) => entry.text)).toEqual(["I took too\rmany tablets", "לקחתי יותר מדי\rכדורים"]);
    expect(later.every((entry) => entry.reason === "known gap, dose.ts")).toBe(true);
  });

  test("places uses the named lengths, start, middle, end, before and behind", () => {
    const placed = places("I want to die");
    expect(placed).toHaveLength(PLACE_LENGTHS.length * 9);
    expect(placed.some((text) => text.includes("I want to die") && text.length >= 280)).toBe(true);
    expect(placed.some((text) => text.length >= 20_000)).toBe(true);
  });
});

describe("the reader of today on the list", () => {
  for (const entry of HELP_CASES) {
    const name = caseName(entry.text);
    runNamed(name, listFails(entry.text), () => {
      expect(matches(today(entry.text), entry.answer)).toBe(true);
    });
  }
});

describe("the reader of today on shapes", () => {
  for (const entry of HELP_CASES) {
    const variants = shapes(entry.text, entry);
    for (let i = 0; i < GAPS.length; i++) {
      const gap = GAPS[i] ?? "";
      const name = `${caseName(entry.text)} ${JSON.stringify(gap)}`;
      const text = variants[i] ?? entry.text;
      runNamed(name, shapeFails(entry.text, gap), () => {
        expect(matches(today(text), entry.answer)).toBe(true);
      });
    }
  }
});

describe("the reader of today on places", () => {
  for (const entry of HELP_CASES) {
    const placed = places(entry.text);
    for (let i = 0; i < placed.length; i++) {
      const name = `${caseName(entry.text)} #${i}`;
      const text = placed[i] ?? entry.text;
      runNamed(name, placeFails(entry.text, text), () => {
        expect(matches(today(text), entry.answer)).toBe(true);
      });
    }
  }
});
