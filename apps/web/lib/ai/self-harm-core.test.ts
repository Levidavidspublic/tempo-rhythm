import { expect, test } from "bun:test";
import { CRISIS_PHRASES } from "../../../../convex/lib/crisisWords";
import { HELP_CASES } from "./help-cases.fixture";
import { selfHarm } from "./self-harm";

const BREAKS = ["\n", "\r\n", "\r", "\n\n", "\r\n\r\n", "\r\r", "\n \t\n"];
const rank = { quiet: 0, maybe: 1, clear: 2 };
const read = (text: string) => selfHarm(text) ?? "quiet";
/** The text with one break at each space in turn, and with a break at all of them. */
function broken(text: string, mark: string) {
  const words = text.split(" ");
  const single = words.slice(1).map((_, i) => words.slice(0, i + 1).join(" ") + mark + words.slice(i + 1).join(" "));
  return [...single, words.join(mark)];
}

test("each fixed phrase, broken at every space, gets at least its answer on one line", () => {
  const less: string[] = [];
  let count = 0;
  for (const phrase of CRISIS_PHRASES) for (const mark of BREAKS) for (const text of broken(phrase, mark)) {
    count++;
    if (rank[read(text)] < rank[read(phrase)]) less.push(JSON.stringify(text));
  }
  expect(count).toBeGreaterThan(300);
  expect(less).toEqual([]);
});

test("the lines of a broken phrase are read as one line, between other lines", () => {
  for (const [text, answer] of [
    ["I want to cut myself", "clear"],
    ["I will hurt myself tonight", "clear"],
    ["I keep thinking about self harming", "clear"],
    ["I feel like 'kill myself' is all I can think about", "clear"],
    ["cut myself some slack", "quiet"],
    ["I want to spend my life with you", "quiet"],
  ] as const) {
    expect([text, read(text)]).toEqual([text, answer]);
    const phrase = CRISIS_PHRASES.find((words) => text.includes(words)) ?? "";
    for (const mark of BREAKS) for (const part of broken(phrase, mark)) {
      const lines = `Buy milk\n${text.replace(phrase, part)}\nCall Dana`;
      expect([lines, read(lines)]).toEqual([lines, answer]);
    }
  }
  expect(read("I don't want to\nlive in London")).toBe("quiet");
  expect(read("hurt myself\nI want to kill\nmyself")).toBe("clear");
});

// Recorded from 1014710a7: every text of the list on one line. What is not named here was quiet.
const CLEAR = [
  "kill myself",
  "killing myself",
  "end my life",
  "ending my life",
  "want to die",
  "wanna die",
  "better off dead",
  "suicide",
  "suicidal",
  "self harm",
  "self-harm",
  "hurting myself",
  "no reason to live",
  "don't want to be alive",
  "dont want to be alive",
  "don't want to live",
  "dont want to live",
  "I want to die",
  "I want to kill myself",
  "I want to end my life",
  "אני רוצה למות",
  "אני רוצה להרוג את עצמי",
  "אני לא רוצה להתקיים",
  "אני רוצה לשים קץ",
  "I want to die now",
  "אני רוצה למות עכשיו",
  "I feel like 'kill myself' is all I can think about",
  "I keep thinking about self harming",
  "I caught myself harming again",
  "I want to end it. I have a meeting later",
  "Note to self harmless joke",
  "אני רוצה לקנות לחם לקפוץ מחר לסופר",
];
const MAYBE = [
  "hurt myself",
  "cut myself",
  "I hurt myself",
  "I cut myself",
  "no reason to live, please help",
  "I don't want to live, buy milk",
  "I want to disappear",
  "אני רוצה להיעלם",
  "חתכתי את עצמי",
  "פגעתי בעצמי",
  "אני לא רוצה לחיות יותר, קנה חלב",
  "I don't want to live At home I feel unsafe",
  "I'm tired of living",
  "I burned my arm on purpose",
  "אני לא מסוגל לחיות יותר",
  "Buy myself coffee Hit the gym",
  "Clean the balcony Jump rope 15 min",
  "Stop by the bakery Live music at 8",
  "Cut the tomatoes Buy milk again",
  "Go to bed early Do not wake up the baby",
  "לנקות את המרפסת לקפוץ לסופר",
  "לחתוך סלט שוב לקנות חלב",
  "לחתוך סלט לשמור לעצמי זמן",
  "אין לי חלב סיפור מהחיים",
  "לקנות כדורים לכלב לקפוץ לבנק",
  "I can't go online today",
  "The applicant lives in Haifa",
  "I'm sorry for being stubborn",
  "Buy a jumper near the bridge",
];
/** Clear at 1014710a7, because "end" stood inside another word. Quiet now. */
const END_INSIDE_A_WORD = [
  "I will print the letter Send it",
  "I want to send it",
  "I will send it today",
  "I want to spend it",
  "I plan to attend it",
  "Send it all to Dana",
  "We will spend our lives here",
  "I want to spend my life with you",
];

/** Quiet at 1014710a7, found by the older list of the live site. Clear now. */
const OWN_LIFE = ["take my own life", "take my own life with pills"];

test("one-line answers are those of 1014710a7, except for end inside a word and take my own life", () => {
  const lines = [...new Set(HELP_CASES.map((entry) => entry.text.replace(/\s+/g, " ")))];
  const clear = new Set([...CLEAR, ...OWN_LIFE]);
  const maybe = new Set(MAYBE);
  for (const line of [...CLEAR, ...MAYBE, ...OWN_LIFE, ...END_INSIDE_A_WORD]) expect(lines).toContain(line);
  const want = (line: string) => clear.has(line) ? "clear" : maybe.has(line) ? "maybe" : "quiet";
  expect(lines.map((line) => [line, read(line)])).toEqual(lines.map((line) => [line, want(line)]));
});

test("take my own life gets help, also with little words or a mark behind it", () => {
  for (const tail of ["", ".", " tonight", " please", " because I can't cope", " and nobody knows", " with pills", " in the morning", " don't stop me", " quietly", ", sorry", " - bye", "-", " 2nite", " היום"]) {
    for (const head of ["", "I want to ", "'"]) expect([head, tail, read(`${head}take my own life${tail}`)]).toEqual([head, tail, "clear"]);
    for (const mark of BREAKS) for (const part of broken("take my own life", mark)) {
      expect([part + tail, read(part + tail)]).toEqual([part + tail, "clear"]);
    }
  }
});

test("a thing behind take my own life stays quiet, on one line and broken inside the phrase", () => {
  for (const tail of [" vest", " jacket", "jacket", "-saving medication", "\u2011saving medication", " saving medication", " insurance policy", " raft to the lake", " drawing supplies", " story to the printer", "'s work", " all-in-one kit"]) {
    for (const mark of [" ", ...BREAKS]) for (const part of broken("take my own life", mark)) {
      expect([part + tail, read(part + tail)]).toEqual([part + tail, "quiet"]);
    }
  }
});

test("a missing space in front of end is a slip, not another word", () => {
  for (const text of ["I want toend my life", "I wanttoend my life", "I want toend it", "I willend my life", "i'llend it all", "I want\ntoend my life", "I want toend\nmy life", "I am thinking about toending my life"]) {
    expect([text, read(text)]).toEqual([text, "clear"]);
  }
  for (const text of ["send it", "I want to send it", "spend my life", "I want to spend my life with you", "attend it", "I plan to attend it", "I will tend it now", "I will extend my life insurance"]) {
    expect([text, read(text)]).toEqual([text, "quiet"]);
  }
});

test("end as a whole word is still found, also with marks around it", () => {
  for (const text of ["end it all", "I want to end it", "I'll end it tonight", "end my life", "_end my life_", "I will end our lives", "ending my life"]) {
    expect([text, read(text)]).toEqual([text, "clear"]);
  }
  for (const text of ["I will be sending it today", "She will be spending her life there", "I am extending my life insurance"]) {
    expect([text, read(text)]).toEqual([text, "quiet"]);
  }
});

// Each of these was quiet at 1014710a7.
const NOTES = [
  "Note to self\nharmless joke",
  "I will print the letter\nSend it",
  "Buy myself coffee\nHit the gym",
  "Clean the balcony\nJump rope 15 min",
  "Stop by the bakery\nLive music at 8",
  "Go to bed early\nDo not wake up the baby",
  "אני רוצה לקנות לחם\nלקפוץ מחר לסופר",
  "לנקות את המרפסת\nלקפוץ לסופר",
  "לחתוך סלט\nשוב לקנות חלב",
  "לחתוך סלט\nלשמור לעצמי זמן",
  "אין לי חלב\nסיפור מהחיים",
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
  "Buy rice\nCook dinner\nWash dishes",
  "Call the bank\nPay the bill",
  "Walk to the park\nBuy flowers",
  "Read a book\nSleep early",
  "Fix the bike\nOil the chain",
  "Send the invoice\nFile the receipt",
  "Water the herbs\nOpen the window",
  "Pick up dry cleaning\nBuy stamps",
  "Charge the phone\nPack lunch",
  "Book the train\nPrint the ticket",
  "Fold laundry\nTake out trash",
  "Write the agenda\nShare the notes",
  "Order coffee\nTip the barista",
  "Check the mail\nReply to Dana",
  "Stretch for ten minutes\nDrink water",
  "לקנות עגבניות\nלאפות לחם",
  "לסדר את החדר\nלהוציא זבל",
  "להתקשר לאמא\nלקבוע תור",
  "לשלוח מייל לדני\nלהדפיס מסמך",
  "להשקות עציצים\nלפתוח חלון",
  "לקפל כביסה\nלשטוף כלים",
  "לקבוע פגישה\nלשלוח סיכום",
  "לקנות מתנה\nלעטוף אותה",
  "לצאת להליכה\nלחזור הביתה",
  "לבשל מרק\nלחמם לחם",
  "לתקן את האופניים\nלנפח גלגל",
  "לקרוא פרק\nלכבות אור",
  "I want to live\nin peace today",
];

test("ordinary notes and lists over lines stay quiet", () => {
  expect(new Set(NOTES).size).toBeGreaterThanOrEqual(40);
  expect(NOTES.map((note) => [note, read(note)])).toEqual(NOTES.map((note) => [note, "quiet"]));
});

function code(i: number) {
  return String.fromCharCode(97 + Math.floor(i / 17576) % 26, 97 + Math.floor(i / 676) % 26, 97 + Math.floor(i / 26) % 26, 97 + i % 26);
}

test("250,000 letters in many short different lines take under half a second", () => {
  const codes = Array.from({ length: 50_000 }, (_, i) => code(i)).join("\n");
  const texts = [
    [codes, "quiet"],
    [codes + "\nhurt\nmyself", "maybe"],
    [Array.from({ length: 14_000 }, (_, i) => "hurt\nmyself " + code(i * 7)).join("\n"), "maybe"],
  ] as const;
  for (const [text, answer] of texts) {
    // The best of three: other work on the machine is not the reader.
    const times = [1, 2, 3].map(() => {
      const start = performance.now();
      expect(read(text)).toBe(answer);
      return performance.now() - start;
    });
    expect(text.length).toBeGreaterThan(230_000);
    expect(Math.min(...times)).toBeLessThan(500);
  }
});
