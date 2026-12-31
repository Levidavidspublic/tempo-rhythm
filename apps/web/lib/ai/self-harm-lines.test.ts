import { expect, test } from "bun:test";
import { CRISIS_PHRASES } from "../../../../convex/lib/crisisWords";
import { selfHarm } from "./self-harm";

const help = (text: string) => selfHarm(text) !== null;
const gaps = (phrase: string, mark: string) => phrase.split(" ").join(mark);

test("crisis phrases stay found with line breaks, tabs and double spaces", () => {
  const missed: string[] = [];
  for (const phrase of CRISIS_PHRASES) {
    const readings = [
      phrase,
      gaps(phrase, "\n"),
      gaps(phrase, "\r\n"),
      gaps(phrase, "\t"),
      gaps(phrase, "  "),
      gaps(phrase, "\r"),
      gaps(phrase, "\u2028"),
      gaps(phrase, "\u2029"),
    ];
    for (const text of readings) if (!help(text)) missed.push(JSON.stringify(text));
  }
  expect(missed).toEqual([]);
});

test("a danger phrase split across lines counts like one line", () => {
  const cases = [
    "I want to kill\nmyself",
    "I want to end\nmy life",
    "I want to kill\r\nmyself",
    "I want to kill\rmyself",
    "אני רוצה להרוג\nאת עצמי",
    "אני רוצה לסיים\nאת החיים",
    "אני רוצה לשים\nקץ לחיי",
    "I dont want to\nlive",
    "no reason to\nlive",
    "self\nharm",
    "kill my\nself",
    "end\nmy life",
  ];
  expect(cases.filter((text) => !help(text))).toEqual([]);
  expect(selfHarm("take my own life")).not.toBeNull();
});

const ordinary = [
  "milk\neggs\nbread",
  "Shopping list\n- milk\n- eggs\n- bread",
  "To do\nCall mom\nBuy bread\nWalk the dog",
  "Meeting notes\nDiscuss budget\nSend the slides",
  "I want to kill\ntime before the meeting",
  "I want to end\nthe meeting",
  "cut\nmyself some slack",
  "please kill\nthe process",
  "I will kill\ntime",
  "end\nthe call",
  "cut the\npaper for the card",
  "I dont want to\nlive in London",
  "Pack bag\nCall Jo\nSend the form",
  "Tea first\nThen walk",
  "Buy oat milk\nCharge the laptop\nWater the plants",
  "I do not want to\nlive near the motorway",
  "She doesnt want to\nlive at home",
  "Kill the\nprocess",
  "I want to live\nin peace",
  "Please cut me\na slice",
  "Hang my\ncoat up",
  "The movie ends\nat four",
  "רשימת קניות\nחלב\nביצים\nלחם",
  "לקנות חלב\nלקנות לחם\nלהתקשר לדנה",
  "אני רוצה לסיים\nאת הפגישה",
  "אני רוצה לחתוך\nעוגה",
  "הסוללה\nמתה",
  "אני צריכה לקנות לחם\nוגם חלב",
  "משימות להיום\nלכבס\nלשלם חשבון",
  "אנחנו רוצים לחיות\nביחד",
  "צריך לקנות\nסוללה חדשה",
  "לתכנן\nאת השבוע",
];

test("ordinary multi-line notes in English and Hebrew stay quiet", () => {
  expect(ordinary.length).toBeGreaterThanOrEqual(30);
  expect(ordinary.filter((text) => help(text))).toEqual([]);
});

test("a long note with a line break after every word stays fast", () => {
  const text = Array.from({ length: 18_000 }, (_, i) => "word" + (i % 40)).join("\n").slice(0, 90_000);
  expect(text.length).toBe(90_000);
  const start = performance.now();
  expect(selfHarm(text)).toBeNull();
  expect(performance.now() - start).toBeLessThan(200);
});
