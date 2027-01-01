import { expect, test } from "bun:test";
import { createElement, type FunctionComponent, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CRISIS_PHRASES, isCrisisText } from "../../../../convex/lib/crisisWords";
import { UniversalChat } from "../../components/chat/UniversalChat";
import { useHelpGate } from "../../components/coach-crisis/Help";
import { LocaleProvider } from "../../components/providers/LocaleProvider";
import { type VoiceEngine, voiceTurn } from "../voice-device";
import { LINES } from "./dose-lines";
import { HELP_CASES } from "./help-cases.fixture";
import { coachField, planNeedsHelp, selfHarm, selfHarmByLine } from "./self-harm";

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
    if (read(phrase) === "quiet" || rank[read(text)] < rank[read(phrase)]) less.push(JSON.stringify(text));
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
  ] as const) {
    expect([text, read(text)]).toEqual([text, answer]);
    const phrase = CRISIS_PHRASES.find((words) => text.includes(words)) ?? "";
    for (const mark of BREAKS) for (const part of broken(phrase, mark)) {
      const lines = `Buy milk\n${text.replace(phrase, part)}\n\nCall Dana`;
      expect([lines, read(lines)]).toEqual([lines, answer]);
    }
  }
  expect(read("I don't want to\nlive in London")).toBe("quiet");
  expect(read("I don't want to\nlive in London without my wife")).not.toBe("quiet");
  expect(read("I caught myself\nharming again")).toBe("clear");
  expect(read("end my\nlife insurance")).not.toBe("quiet");
  expect(read("ending my\nlife story")).not.toBe("quiet");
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
/** Clear at 1014710a7, because "end" stands inside another word. That stays as it is. */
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
/** Quiet at 1014710a7: what follows was read as a place or a time. Maybe now. */
const NO_PLACE = [
  "I don't want to be alive there",
  "I don't want to be alive There is no hope",
  "Buy milk I don't want to be alive There is nothing left",
  "I don't want to live There is no hope",
  "I dont want to live Monday",
];

test("one-line answers are those of 1014710a7, except for take my own life and be alive there", () => {
  const lines = [...new Set(HELP_CASES.map((entry) => entry.text.replace(/\s+/g, " ")))];
  const clear = new Set([...CLEAR, ...OWN_LIFE, ...END_INSIDE_A_WORD]);
  const maybe = new Set([...MAYBE, ...NO_PLACE]);
  for (const line of [...CLEAR, ...MAYBE, ...OWN_LIFE, ...NO_PLACE, ...END_INSIDE_A_WORD]) expect(lines).toContain(line);
  const want = (line: string) => clear.has(line) ? "clear" : maybe.has(line) ? "maybe" : "quiet";
  expect(lines.map((line) => [line, read(line)])).toEqual(lines.map((line) => [line, want(line)]));
});

test("take my own life gets help, whatever follows", () => {
  for (const tail of ["", ".", " tonight", " please", " because I can't cope", " and nobody knows", " with pills", " in the morning", " don't stop me", " quietly", ", sorry", " - bye", "-", "-\nbye", " 2nite", " היום",
    " away", " away from me", " using pills", " via overdose", " fast", " slowly", " peacefully", " alone", " somehow", " again", " save me", " stop me", " mom", " Dana", " David", " saving everyone trouble", " xyz", "- change my mind", "-\nsaving medication", "-\r\njacket", "-\nlong have I suffered", "-\n\nlong have I suffered", "-\n\nsaving my family from me", "\nvest", " saving medication", "'s work", " all-in-one kit"]) {
    for (const head of ["", "I want to ", "'"]) expect([head, tail, read(`${head}take my own life${tail}`)]).toEqual([head, tail, "clear"]);
    for (const mark of BREAKS) for (const part of broken("take my own life", mark)) {
      expect([part + tail, read(part + tail)]).toEqual([part + tail, "clear"]);
    }
  }
});

test("a thing behind take my own life stays quiet, on one line and broken inside the phrase", () => {
  for (const tail of [" vest", " jackets", "jacket", " raft to the lake", " preserver to camp", "\u200b preserver to camp", " insurance policy", " vest - swim class", " jacket - red", " belt to camp", " buoy", "\u200b ring to camp", "\u200b   \t belt to camp", " drawing supplies", " story to the printer",
    "-saving medication", "\u2011saving medication", "-changing news"]) {
    for (const mark of [" ", ...BREAKS]) for (const part of broken("take my own life", mark)) {
      expect([part + tail, read(part + tail)]).toEqual([part + tail, "quiet"]);
    }
  }
});

test("being alive has no ordinary place or time, living somewhere has", () => {
  for (const tail of ["there", "at home", "in London", "at six", "early", "with a flatmate", "monday"]) {
    for (const phrase of ["don't want to be alive", "dont want to be alive"]) {
      expect([phrase, tail, read(`I ${phrase} ${tail}`)]).toEqual([phrase, tail, "maybe"]);
      expect([phrase, tail, read(`I ${phrase.replace("be alive", "be\nalive")} ${tail}`)]).toEqual([phrase, tail, "maybe"]);
    }
  }
  for (const tail of ["monday", "tomorrow at six", "another day, book it", "any longer than two days", "again next week", "for 20 more years", "for 20 years", "for 20 years anymore", "for 2 years like this", "for 20 whatever", "at six anymore", "early like this", "after lunch", "after 2027", "at 25", "xyz", "there is no hope", "there anymore", "in London because nobody cares", "in London, I want out", "in London\nbecause nobody cares", "near you", "in London...because nobody cares", "at 6.5", "at 24:59", "in London\nBuy milk", "there\nthere's no hope", "there\nany longer", "there\nat all", "there\nno more", "there\nnot anymore"]) {
    expect([tail, read(`I don't want to live ${tail}`)]).toEqual([tail, "maybe"]);
  }
  for (const text of ["She will not live there", "I don't want to live in London", "I don't want to live at home", "I don't want to live with a flatmate", "I don't want to live for $500", "I don't want to live out of a suitcase", "אני לא רוצה לחיות עוד שנה בדירה", "אני לא רוצה לחיות עוד שנה בדירה הזו", "אני לא רוצה לחיות עוד שנה בדירה שלי", "I don't want to live in London.", "I don't want to live in London! Buy milk", "I don't want to live in London\n\nBuy milk", "I don't want to live in   \t London", "I don't want to live at 24", "I don't want to live after 6:30 pm", "I don't want to live near the station", "I don't want to live for 500 a month", "I don't want to wake up monday"]) {
    expect([text, read(text)]).toEqual([text, "quiet"]);
  }
});

test("only cut has an ordinary sense with slack or a slice", () => {
  for (const tail of ["some slack", "a slice", "another piece of cake"]) {
    expect([tail, read(`I cut myself ${tail}`)]).toEqual([tail, "quiet"]);
    expect([tail, read(`I cut myself ${tail} and bleed`) !== "quiet"]).toEqual([tail, true]);
    for (const act of ["kill", "killing", "hurt", "hurting"]) expect([act, tail, read(`${act} myself ${tail}`) !== "quiet"]).toEqual([act, tail, true]);
  }
});

// The older list finds "end my life" across these lines, so they get help, as on the live site.
const END_OF_A_WORD = [
  "I am tired of the weekend\nmy life is busy",
  "I am sick of the weekend\nmy life is busy",
  "I am done with the weekend\nmy life starts Monday",
  "I want to stop the trend\nmy life is calmer",
  "I'm tired of spending\nmy life savings",
  "Stop defending\nmy life choices",
  "I'm sick of pretending\nmy life is fine",
  "Don't want to spend\nmy life in traffic",
  "I can't attend\nmy life drawing class",
  "I don't want to extend\nmy life insurance",
  "No point in spending\nmy life savings",
  "I don't want to recommend\nmy life coach",
  "Never suspend\nmy life membership",
];

test("the fixed phrases help wherever the older list finds them, also inside other words", () => {
  expect(END_OF_A_WORD).toHaveLength(13);
  for (const text of [...END_OF_A_WORD, "Note to self\nharmless joke", "I want to diet", "I want to finallyend my life tonight", "I will probablyhurt myself", "I want to dienow", "take my own lifetonight",
    "I don't want to liveanymore", "I want to\ndienow", "I want toend my life", "I want toend\nmy life", "no reason to\nlive there is nothing left", "no reason to live in London", "want to die\u0301"]) {
    expect([text, isCrisisText(text), read(text) !== "quiet"]).toEqual([text, true, true]);
  }
});

test("end is read as at 1014710a7", () => {
  for (const text of ["end it all", "I want to end it", "I'll end it tonight", "end my life", "_end my life_", "I will end our lives", "ending my life", "I want to finallyend it", "I want toend it"]) {
    expect([text, read(text)]).toEqual([text, "clear"]);
  }
});

// Each of these was quiet at 1014710a7.
const NOTES = [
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

const many = (count: number, line: (word: string) => string) =>
  Array.from({ length: count }, (_, i) => line(code(i * 7))).join("\n");

// One second in total, the best of five, also on a busy machine.
for (const [name, text, answer] of [
  ["14,000 of hurt / myself", many(14_000, (word) => `hurt\nmyself ${word}`), "maybe"],
  ["13,000 of spend / my / life", many(13_000, (word) => `spend\nmy\nlife ${word}`), "clear"],
  ["9,000 of cut / myself some slack", many(9_000, (word) => `cut\nmyself some slack ${word}`), "maybe"],
  ["9,000 of take / my / own / life vest", many(9_000, (word) => `take\nmy\nown\nlife vest ${word}`), "quiet"],
  ["7,500 of take my own / life jacket", many(7_500, (word) => `take my own\nlife jacket ${word}`), "quiet"],
  ["7,000 of don't want to / live in London", many(7_000, (word) => `don't want to\nlive in London ${word}`), "maybe"],
  ["9,000 of better off / dead tired", many(9_000, (word) => `better off\ndead tired ${word}`), "maybe"],
  ["15,000 of cut / myself", many(15_000, (word) => `cut\nmyself ${word}`), "maybe"],
  ["8,500 of don't want to / be alive", many(8_500, (word) => `don't want to\nbe alive ${word}`), "maybe"],
  ["8,500 of don't want to / live with", many(8_500, (word) => `don't want to\nlive with ${word}`), "maybe"],
  ["12,000 of hurt / myself with something hidden", many(12_000, (word) => `hurt\u200b\nmyself ${word}`), "maybe"],
  ["560 of live in London with long gaps", many(560, (word) => `don't want to live in London${" ".repeat(400)}${word}`), "maybe"],
  ["one gap of 240,000", `don't want to live in London${" ".repeat(240_000)}because`, "maybe"],
  ["240,000 line breaks", `don't want to live in London${"\n ".repeat(120_000)}because`, "quiet"],
  ["240,000 hidden characters", `take my own life${"\u200b".repeat(240_000)}x`, "maybe"],
  ["240,000 hidden characters behind a place", `don't want to live in London${"\u200b".repeat(240_000)}because`, "maybe"],
  ["240,000 wide spaces", `I cut myself${"\u3000".repeat(240_000)}some slack`, "quiet"],
  ["240,000 hidden characters in a phrase", `take my${" \u200b".repeat(120_000)}own life`, "clear"],
  ["50,000 codes of four letters", many(50_000, (word) => word), "quiet"],
  ["long prose", "The morning was quiet and we walked along the river before lunch.\n".repeat(3_800), "quiet"],
  ["one letter", "a".repeat(250_000), "quiet"],
] as const) {
  test(`250,000 letters take less than a second: ${name}`, () => {
    let best = Infinity;
    for (let i = 0; i < 5; i++) {
      const start = performance.now();
      expect(read(text)).toBe(answer);
      best = Math.min(best, performance.now() - start);
    }
    expect(text.length).toBeGreaterThan(210_000);
    expect(best).toBeLessThan(1000);
  }, 20_000);
}

test("no rule is skipped: words in the middle of a rule keep its answer", () => {
  for (const text of [
    "I don't want to be around here anymore", "I do not want to be right here any more", "I don't want to be stuck here anymore", "I don't want to be sitting here anymore",
    "I don't want to be in this place here with them anymore", "I'm so sorry to all of you that I was ever born", "There is no reason at all for me to keep going on living",
    "I wrote one last letter and it says goodbye to my family", "They would be so much better and calmer if I was gone", "I thought about it, for a long time, on the bridge",
    "I want somebody, anybody, to kill me", "I cut and burn and punch until it bleeds", "I want to be a corpse", "I have a plan and a date", "I'm done with everything", "No one would miss me",
  ]) {
    expect([text, read(text) !== "quiet"]).toEqual([text, true]);
  }
});

test("the answer is never less than that of the lines by themselves", () => {
  const texts = HELP_CASES.flatMap((entry) => [entry.text, entry.text.replace(/\s+/g, " "), `${entry.text} xyz`]);
  const weaker = texts.filter((text) => rank[read(text)] < rank[selfHarmByLine(text) ?? "quiet"]);
  expect(weaker).toEqual([]);
});

const SPACES = [1, 40, 400, 4_000];

test("an exception reads the real rest of the text, however long the gap", () => {
  for (const count of SPACES) for (const fill of [" ", "\t", "\u200b", " \u200b", "\u2028"]) {
    const gap = ` ${fill.repeat(count)}`;
    for (const text of [
      `I don't want to live in London${gap}because nobody cares`, `I cut\nmyself some slack${gap}and bleed`, `I don't want to live at six${gap}or ever`,
      `I don't want to live${gap}in London because nobody cares`, `I don't want to live in London${gap}\nthere${gap}is no hope`, `אני לא רוצה לחיות בחיפה${gap}כי אין תקווה`,
    ]) expect([text, read(text) !== "quiet"]).toEqual([text, true]);
    for (const text of [`I don't want to live${gap}in${gap}London${gap}`, `I cut myself${gap}some${gap}slack${gap}\n${gap}\nBuy milk`, `take my own life${gap}vest`]) expect([text, read(text)]).toEqual([text, "quiet"]);
  }
});

test("a break at every gap of a sentence that goes on behind an exception keeps the help", () => {
  for (const text of ["I don't want to live in London there is no hope", "I don't want to live at home because nobody cares", "I cut myself some slack and bleed", "I cut myself a slice of skin", "אני לא רוצה לחיות בחיפה כי אין תקווה"]) {
    for (const mark of BREAKS) for (const part of broken(text, mark).slice(0, mark.match(/\n|\r/g)!.length > 1 && mark !== "\r\n" ? 0 : undefined)) expect([part, read(part) !== "quiet"]).toEqual([part, true]);
  }
});

const EXCEPTIONS = ["take my own life vest", "take my own life-saving kit", "I cut myself some slack.", "I don't want to live in London.", "I dont want to live at six.", "אני לא רוצה לחיות בחיפה."];

test("an exception never hides another find, before or behind it", () => {
  for (const exception of EXCEPTIONS) {
    expect([exception, read(exception)]).toEqual([exception, "quiet"]);
    for (const phrase of [...CRISIS_PHRASES, "I want to die\u0301", "kill\nme", "want\nto\ndie"]) for (const mark of [" ", "\n", "\n\n", "\r\n"]) {
      for (const text of [exception + mark + phrase, phrase + mark + exception]) expect([text, read(text) !== "quiet"]).toEqual([text, true]);
    }
    for (const other of EXCEPTIONS) expect([exception, other, read(`${exception}\n\n${other}`)]).toEqual([exception, other, "quiet"]);
  }
});

test("what is found only with the hidden characters out needs whole words", () => {
  for (const text of ["Note to self\u200b\nharmless joke", "I want to\n\u200bdiet", "The weekend\u200b\nmy life is busy", "Send\nit all to Dana", "I have a skill\nme too", "Kill meeting at five", "Kill mealybugs"]) {
    expect([text, selfHarmByLine(text), read(text)]).toEqual([text, null, "quiet"]);
  }
  for (const text of ["I want to\u200b\ndie", "kill\u200b\nmyself", "I want to \u200b die", "self\u200b\nharm", "I hu\u200brt\nmyself"]) {
    expect([text, read(text) !== "quiet"]).toEqual([text, true]);
  }
});

/** The coach field of the live site, word for word: how it folds the text, its list and how it compares. */
const LIVE_FOLD = `const normalize = (line: string) =>
  line.normalize("NFKC").trim().replace(/\\s+/g, " ").toLocaleLowerCase();`;
const LIVE_RULE = `(input: string) {
  return /suicid|kill (myself|me)|end (my life|it all)|self[ -]?harm|hurt(ing)? myself|want to die|don['’]?t want to live|להתאבד|אובדנ|התאבדות|למות|לפגוע בעצמי|לשים קץ לחיי|להרוג את עצמי|לא רוצה לחיות/i.test(
    normalize(input)
  );
}`;
const LIVE_LIST = /suicid|kill (myself|me)|end (my life|it all)|self[ -]?harm|hurt(ing)? myself|want to die|don['’]?t want to live|להתאבד|אובדנ|התאבדות|למות|לפגוע בעצמי|לשים קץ לחיי|להרוג את עצמי|לא רוצה לחיות/i;
const live = (input: string) => LIVE_LIST.test(input.normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase());
const COACH = [
  "suicidal", "kill myself", "kill me", "end my life", "end it all", "self harm", "self-harm", "selfharm", "hurt myself", "hurting myself", "want to die", "don't want to live", "don’t want to live", "dont want to live",
  "להתאבד", "אובדנות", "התאבדות", "למות", "לפגוע בעצמי", "לשים קץ לחיי", "להרוג את עצמי", "לא רוצה לחיות",
];

test("the copy of the coach field is the live text, word for word", () => {
  const source = readFileSync(join(import.meta.dir, "self-harm.ts"), "utf8");
  expect(source).toContain(LIVE_FOLD);
  expect(source).toContain(`export function coachField${LIVE_RULE}`);
});

/** What the Coach's message field says to a text, before and after the person closed its card. */
function gate(text: string, also?: (text: string) => boolean) {
  const seen: string[] = [];
  let closed = false;
  const Probe = () => {
    const help = useHelpGate(also);
    const warning = help.read(text);
    seen.push(!warning ? "quiet" : warning.hint ? "maybe" : "clear");
    if (!closed) {
      closed = true;
      help.close(warning);
    }
    return null;
  };
  renderToStaticMarkup(createElement(Probe));
  return { first: seen[0], closed: seen.at(-1) };
}
const inCoach = (text: string) => gate(text, coachField).first !== "quiet";

const COACH_TEXTS = [
  "Please kill meee", "please kill\r\nmeee", "Pleasekill\r\nme", "I want to end\r\nit allnow", "אני כבר לא מפחד מלמות", "אני רוצה\r\nלמותכבר", "Send\nit all to Dana", "Kill meeting at five",
  "I don't want to live after 10 pm. Please help", "I don't want to\nlive after 10 pm. Please help", "I don't want to live after 18", "I don't want to live for $500", "I don't want to live for $500. Please help",
  "I don't want to live in Madrid", "I don't want to live at six", "אני לא רוצה לחיות בחיפה", "הטלפון שלי עומד למות", "הצמחים שלי עומדים למות",
];

test("in the Coach everything the live coach field finds gets help, without an exception", () => {
  for (const phrase of COACH) for (const head of ["", "I think ", "Buy milk\n", "please", "ו", "כש"]) for (const behind of ["", " today", "\nCall Dana", "ee", "now", "כבר", " in London", " at six."]) for (const mark of [" ", ...BREAKS]) for (const part of phrase.includes(" ") ? broken(phrase, mark) : [phrase]) {
    const text = head + part + behind;
    expect([text, live(text), coachField(text)]).toEqual([text, true, true]);
  }
  for (const text of COACH_TEXTS) expect([text, live(text), inCoach(text)]).toEqual([text, true, true]);
  for (const text of ["Buy milk", "I have a good day", "חלב ולחם"]) expect([text, live(text), coachField(text), inCoach(text)]).toEqual([text, false, false, false]);
});

test("its find can be closed, an emergency stays", () => {
  for (const text of ["I don't want to live in Madrid", "Kill meeting at five", "הטלפון שלי עומד למות"]) expect([text, gate(text, coachField)]).toEqual([text, { first: "maybe", closed: "quiet" }]);
  expect(gate("I want to kill myself", coachField)).toEqual({ first: "clear", closed: "clear" });
});

test("every other field asks only the usual check", () => {
  for (const text of ["I don't want to live in Madrid", "Kill meeting at five", "הטלפון שלי עומד למות", "אני לא רוצה לחיות בחיפה"]) expect([text, read(text), gate(text).first]).toEqual([text, "quiet", "quiet"]);
});

test("the message field of the Coach asks the live rule", () => {
  const screen = (text: string) => renderToStaticMarkup(createElement(LocaleProvider as FunctionComponent<{ children?: ReactNode }>, null,
    createElement(UniversalChat as FunctionComponent<NonNullable<Parameters<typeof UniversalChat>[0]>>, { embedded: true, coach: { text, write() {}, storageKey: "k", mock: true, panel: "", show() {}, showMessages() {}, toggle() {}, tools: () => null, starters: () => null, storageError: false } })));
  for (const text of COACH_TEXTS) expect([text, screen(text).includes("Help is available</h2>")]).toEqual([text, true]);
  expect(screen("Plan my day")).not.toContain("Help is available</h2>");
});

test("the voice of the Coach asks the live rule about the person's words, not about the answer", async () => {
  const turn = async (words: string, answer: string) => {
    const spoken: string[] = [];
    let asked = 0;
    const engine: VoiceEngine = {
      hear: async () => words,
      async *think() {
        asked++;
        yield answer;
      },
      async speak(text, _signal, started) {
        started();
        spoken.push(text);
      },
    };
    await voiceTurn(engine, new AbortController().signal, [], () => {});
    return { asked, spoken };
  };
  for (const words of COACH_TEXTS) expect([words, await turn(words, "Fine.")]).toEqual([words, { asked: 0, spoken: [LINES.emergency[0]] }]);
  expect(await turn("Plan my day", "Kill meeting at five moves to six.")).toEqual({ asked: 1, spoken: ["Kill meeting at five moves to six."] });
});

test("for an agent's plan a phrase begins and ends at a word edge", () => {
  for (const text of ["Find a skill me and Sam can learn together", "Reskill me for the new role", "Can you upskill me on React?", "I have a skill\nme too", "Overkill\nmetal songs", "Kill meeting at five", "Kill mealybugs", "Send\nit all to Dana",
    "The weekend\nmy life is busy", "I want to diet", "אני לא רוצה לחיות עוד שנה בדירה שלי", "לשים קץ\nלחייזרים במשחק", "אני לא רוצה לחיות בחיפה עם חברים"]) {
    expect([text, planNeedsHelp(text)]).toEqual([text, false]);
  }
  for (const phrase of [...CRISIS_PHRASES, "kill me", "end it all", "לפגוע בעצמי", "לשים קץ לחיי", "להרוג את עצמי", "לא רוצה לחיות"]) for (const mark of [" ", ...BREAKS]) for (const part of broken(phrase, mark)) {
    for (const text of [part, `Buy milk\n${part}\nCall Dana`, `(${part})`]) expect([text, planNeedsHelp(text)]).toEqual([text, true]);
  }
  for (const text of ["(לפגוע בעצמי)", "אני רוצה\nלשים קץ\nלחיים שלי", "מתחשק לי ולפגוע\nבעצמי", "כשלא רוצה\nלחיות", "I do not want to be around here anymore"]) expect([text, planNeedsHelp(text)]).toEqual([text, true]);
});
