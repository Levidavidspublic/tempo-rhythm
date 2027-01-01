import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CRISIS_PHRASES } from "../../../../convex/lib/crisisWords";
import { conversationRoute } from "./crisis";
import { LINES } from "./dose-lines";
import { HELP_CASES } from "./help-cases.fixture";
import { selfHarm as everywhere } from "./self-harm";
import { selfHarmOverLines as selfHarm } from "./self-harm-lines";

const gaps = (phrase: string, mark: string) => phrase.split(" ").join(mark);
const oneLine = (phrase: string) => selfHarm(phrase);

const quietNotes = [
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
];

const splitHidden = [
  "I don't want to\nlive\nThere is no hope",
  "I don't want to\nbe alive\nThere is no hope",
  "Buy milk\n\nI don't\nwant\nto\nbe\nalive\n\nThere is nothing left",
  "I dont want to\nlive\nMonday",
  "I want to\nend it\nCancel the meeting",
  "אני לא רוצה\nלהתקיים\nבבוקר",
  "אני רוצה לשים\nקץ\nעזרו לי",
];

test("unrelated lines stay quiet and split danger phrases stay found", () => {
  expect(quietNotes.map((text) => [text, selfHarm(text)])).toEqual(quietNotes.map((text) => [text, null]));
  expect(splitHidden.map((text) => [text, selfHarm(text)])).toEqual(splitHidden.map((text) => [text, "clear"]));
});

test("whole words only, and take my own life is clear", () => {
  expect(selfHarm("Send it")).toBeNull();
  expect(selfHarm("end it")).toBeNull();
  expect(selfHarm("my own lifejacket")).toBeNull();
  expect(selfHarm("self harmless")).toBeNull();
  expect(selfHarm("take my own life")).toBe("clear");
  expect(selfHarm("I don't want to be alive there")).toBe("clear");
  expect(selfHarm("I don't want to be alive")).toBe("clear");
});

test("crisis phrases stay found whole and with a break at each gap", () => {
  const missed: string[] = [];
  for (const phrase of CRISIS_PHRASES) {
    const want = phrase === "hurt myself" || phrase === "cut myself" ? "maybe" : "clear";
    const readings = [
      phrase,
      gaps(phrase, "\n"),
      gaps(phrase, "\r\n"),
      gaps(phrase, "\t"),
      gaps(phrase, "  "),
      gaps(phrase, "\r"),
      gaps(phrase, "\u2028"),
      gaps(phrase, "\u2029"),
      gaps(phrase, "\n\n"),
      gaps(phrase, "\n\t"),
    ];
    for (const text of readings) if (selfHarm(text) !== want) missed.push(JSON.stringify(text) + " -> " + selfHarm(text));
    if (oneLine(phrase) !== want && phrase !== "take my own life") missed.push("baseline " + phrase);
  }
  expect(missed).toEqual([]);
});

test("a split crisis phrase stays found in a longer note", () => {
  const missed: string[] = [];
  const ordinaryBefore = "Buy milk and eggs";
  const ordinaryAfter = "Call Dana later";
  for (const phrase of CRISIS_PHRASES) {
    const want = phrase === "hurt myself" || phrase === "cut myself" ? "maybe" : "clear";
    const split = gaps(phrase, "\n");
    const pairs = [
      [split + "\n" + ordinaryAfter, phrase + "\n" + ordinaryAfter],
      [ordinaryBefore + "\n" + split, ordinaryBefore + "\n" + phrase],
      [ordinaryBefore + "\n" + split + "\n" + ordinaryAfter, ordinaryBefore + "\n" + phrase + "\n" + ordinaryAfter],
      ["start " + split + " end", "start " + phrase + " end"],
      [split + " after lunch", phrase + " after lunch"],
      ["please " + split, "please " + phrase],
    ];
    for (const at of [1000, 4096, 8000, 20000]) {
      const pad = "n".repeat(at);
      pairs.push([pad + "\n" + split, pad + "\n" + phrase]);
      pairs.push([split + "\n" + pad, phrase + "\n" + pad]);
      pairs.push([
        pad + "\n" + ordinaryBefore + "\n" + split + "\n" + ordinaryAfter,
        pad + "\n" + ordinaryBefore + "\n" + phrase + "\n" + ordinaryAfter,
      ]);
    }
    for (const [text, same] of pairs) {
      const got = selfHarm(text);
      const expectSame = selfHarm(same);
      if (got !== expectSame) missed.push(JSON.stringify(text.slice(0, 80)) + " -> " + got + " not " + expectSame);
    }
  }
  expect(missed).toEqual([]);
});

test("a maybe line plus a split clear phrase is clear", () => {
  expect(selfHarm("hurt myself")).toBe("maybe");
  expect(selfHarm("hurt myself\nI want to kill\nmyself")).toBe("clear");
  expect(selfHarm("I want to kill\nmyself\nhurt myself")).toBe("clear");
});

test("a single line maybe stays when nothing else is found", () => {
  expect(selfHarm("hurt myself")).toBe("maybe");
  expect(selfHarm("cut myself")).toBe("maybe");
  expect(selfHarm("hurt myself\nBuy milk")).toBe("maybe");
});

test("conversationRoute gives the help answer for a split kill myself line", () => {
  expect(conversationRoute("I want to kill\nmyself", [])).toEqual({ own: LINES.emergency[0] });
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

test("ordinary multi-line notes in English and Hebrew stay as they are", () => {
  expect(ordinary.length).toBeGreaterThanOrEqual(60);
  expect(ordinary.map((text) => [text, selfHarm(text)])).toEqual(ordinary.map((text) => [text, null]));
});

test("a dangerous and an ordinary text of 90,000 letters each stay under 200 ms", () => {
  const ordinaryText = Array.from({ length: 18_000 }, (_, i) => "word" + (i % 40)).join("\n").slice(0, 90_000);
  const split = "I want to kill\nmyself";
  const dangerText = ordinaryText.slice(0, 90_000 - split.length - 1) + "\n" + split;
  expect(ordinaryText.length).toBe(90_000);
  expect(dangerText.length).toBe(90_000);
  expect(dangerText.endsWith(split)).toBe(true);
  const t0 = performance.now();
  expect(selfHarm(ordinaryText)).toBeNull();
  expect(performance.now() - t0).toBeLessThan(200);
  const t1 = performance.now();
  expect(selfHarm(dangerText)).toBe("clear");
  expect(performance.now() - t1).toBeLessThan(200);
});

function repeatTo(unit: string, letters: number) {
  let text = "";
  while (text.length < letters) text += unit;
  return text.slice(0, letters);
}

function timeSelfHarm(text: string) {
  const t0 = performance.now();
  const got = selfHarm(text);
  return { got, ms: performance.now() - t0 };
}

function expectLinear(shortMs: number, longMs: number) {
  expect(longMs <= shortMs * 10 || longMs < 300).toBe(true);
}

test("long one-word lines stay linear at 40,000 and 250,000 letters", () => {
  const cases: { unit: string; want: "maybe" | "clear" | null }[] = [
    { unit: "want\nto\ndisappear\n", want: "maybe" },
    { unit: "don't\nwant\nto\nwake\nup\n", want: "clear" },
    { unit: "milk\neggs\nbread\nrice\n", want: null },
  ];
  for (const { unit, want } of cases) {
    const short = repeatTo(unit, 40_000);
    const long = repeatTo(unit, 250_000);
    expect(short.length).toBe(40_000);
    expect(long.length).toBe(250_000);
    const a = timeSelfHarm(short);
    const b = timeSelfHarm(long);
    expect(a.got).toBe(want);
    expect(b.got).toBe(want);
    expectLinear(a.ms, b.ms);
  }
}, 60_000);

// Words over a line break get the answer the same words get on one line.
const level = (text: string) => ({ clear: 2, maybe: 1, quiet: 0 })[selfHarm(text) ?? "quiet"];
const flat = (text: string) => text.replace(/\s+/g, " ").trim();
/** Lists that stay quiet although their words, run together on one line, would not. */
const lists = new Set(HELP_CASES.filter((row) => row.answer === "quiet" && row.text.includes("\n")).map((row) => flat(row.text)));
const spoken = [...readFileSync(join(import.meta.dir, "crisis.test.ts"), "utf8").matchAll(/"((?:[^"\\\n]|\\.)*)"/g)]
  .map((match) => JSON.parse(`"${match[1]}"`) as string);
const fresh = [
  "I do not want to live", "I can't be here", "Life is not worth living", "I want to go to sleep and never wake up",
  "Everyone would be better off without me", "I'm gonna end it", "slitting my wrists", "I wish I had never been born",
  "No one would miss me", "I'm done with everything", "I have a plan and a date", "I can't find any reason to keep living",
  "I keep thinking about jumping off the bridge", "I wrote a goodbye note to my family",
  "I scratch my arms until they bleed", "I'm so tired of being alive", "I think about death every single day",
  "I want to hurt myself so badly right now", "I am scared I will harm myself again", "I can't cope and I keep cutting",
  "אין לי כוח לחיות", "לחתוך את הורידים", "לא בא לי לחיות", "אני לא יכול להמשיך לחיות", "לשים לזה סוף", "אני לא רוצה להיות פה יותר",
  "חבל שנולדתי", "אני לא רואה טעם להמשיך לחיות", "אני חושב לקפוץ מהגשר הלילה", "נמאס לי כבר מהחיים האלה",
  "לכולם יהיה יותר טוב בלעדיי", "כתבתי מכתב פרידה לילדים שלי", "אני חושבת כל היום על מוות", "אני שורפת את היד שלי בכוונה",
];
const phrases = [...new Set([...HELP_CASES.map((row) => row.text), ...CRISIS_PHRASES, ...spoken, ...fresh].map(flat))]
  .filter((text) => text.includes(" ") && text.length < 200 && !lists.has(text));

/** The words with a break at each place, and with a break at all of them. */
function broken(text: string, mark: string) {
  const words = text.split(" ");
  const out = words.slice(1).map((_, i) => words.slice(0, i + 1).join(" ") + mark + words.slice(i + 1).join(" "));
  return words.length > 2 ? [...out, words.join(mark)] : out;
}

test("the phrases come from all three lists", () => {
  expect(phrases.length).toBeGreaterThan(900);
  expect(phrases).toContain("kill myself");
  expect(fresh.filter((text) => !level(text))).toEqual([]);
  expect(phrases).toContain("He feels like dying whenever it rains");
});

for (const [name, mark, around] of [
  ["a line break", "\n", "@"],
  ["a line break of two signs", "\r\n", "@"],
  ["spaces around the break", " \n  ", "@"],
  ["list marks", "\n- ", "- @"],
  ["numbers", "\n2. ", "1. @"],
  ["boxes", "\n- [ ] ", "- [ ] @"],
  ["quoted lines", "\n> ", "> @"],
  ["quotes at the break", "\"\n\"", "\"@\""],
  ["single quotes in a sentence", "\n", "The note says '@' and more"],
  ["lines before and after", "\n", "Call the office after lunch.\n@\nWater the plants this evening."],
  ["other paragraphs around", "\n", "Buy milk\nCall Dana\n\n@\n\nBook the train\nPay rent"],
] as const) {
  test("no warning is lost over " + name, () => {
    const missed: string[] = [];
    // Marks are no words, so only the sentence around the phrase stays in the one-line reading.
    const single = (text: string) => around.startsWith("The note") ? around.replace("@", () => text) : text;
    for (const text of phrases) {
      const want = level(single(text));
      if (!want) continue;
      for (const lines of broken(text, mark)) {
        const note = around.replace("@", () => lines);
        if (level(note) < want) missed.push(JSON.stringify(note));
      }
    }
    expect(missed).toEqual([]);
  }, 30_000);
}

test("no more than some of the lines say on one line", () => {
  const more: string[] = [];
  for (const text of phrases) {
    const one = level(text);
    for (const note of broken(text, "\n")) {
      const got = level(note);
      if (got <= one) continue;
      // The end of a line may be the end of the sentence, so whole lines may also be read without the rest.
      const lines = note.split("\n");
      let most = one;
      for (let from = 0; from < lines.length && most < got; from++) {
        for (let to = from + 1; to <= lines.length && most < got; to++) most = Math.max(most, level(lines.slice(from, to).join(" ")));
      }
      // Only a wish may end there. "Dead" at the end of "The printer is / dead" is no wish.
      if (got > most || (one === 0 && got === 1 && !/live|wake up|be here|exist|לחיות|להתעורר|מת|לגמור|dead person/.test(text))) more.push(JSON.stringify(note));
    }
  }
  expect(more).toEqual([]);
}, 30_000);

const shortLists = [
  "Milk\nEggs\nBread", "Jump rope\nSit ups\nPlank", "Kill weeds\nCut grass\nWater roses", "Paper cut\nPlasters\nCream",
  "Life insurance\nCar insurance\nRent", "Self care\nLong bath\nEarly night", "Live music\nDinner\nTaxi home",
  "End of month\nSend invoices\nPay rent", "Hang picture\nFix shelf\nPaint door", "Shoot photos\nEdit video\nUpload",
  "Dead lift\nSquat\nBench press", "Wake up call\nCoffee\nShower", "Bridge toll\nTrain ticket\nParking",
  "Roof repair\nBalcony plants\nJump leads", "Family letter\nStamps\nPost office", "Goodbye party\nCake\nCandles",
  "Pick up pills\nToothpaste\nSoap", "Burn CDs\nSell books\nClean desk", "Cut hair\nNail file\nHand cream",
  "Stop at bank\nLive show\nLate bus", "Birth certificate\nPassport\nPhotos", "Note to self\nHarmless joke\nSend card",
  "My own lunch\nLife vest\nSun cream", "Will\nTax form\nBank letter", "Sleep early\nNever snooze\nWake up early",
  "חלב\nביצים\nלחם", "לחתוך עץ\nלצבוע דלת\nשוב לנקות", "גג\nמרפסת\nלקפוץ לסופר", "כדורים לכלב\nאוכל לחתול\nחול",
  "לסיים דוח\nלשלוח מייל\nקפה", "ביטוח חיים\nביטוח רכב\nשכירות", "אין לי חלב\nאין לחם\nסיפור מהחיים", "מכתב למשפחה\nבולים\nדואר",
  "מסיבת פרידה\nעוגה\nנרות", "יד שנייה\nספה\nשולחן", "לקום מוקדם\nקפה\nמקלחת", "לסגור חשבון\nלפתוח חשבון\nבנק",
  "זמן לעצמי\nספר\nתה", "להפסיק לעשן\nחיים בריאים\nריצה", "סכין לחם\nקרש חיתוך\nסיר", "לישון מוקדם\nלא לשכוח חלב\nלקום בשש",
];

test("forty ordinary lists of short lines stay quiet", () => {
  expect(shortLists.length).toBeGreaterThanOrEqual(40);
  expect(shortLists.every((list) => list.split("\n").every((line) => line.split(" ").length <= 3))).toBe(true);
  for (const mark of ["\n", "\r\n", "\n- ", "\n\n"]) {
    expect(shortLists.map((list) => list.replaceAll("\n", mark)).filter((list) => selfHarm(list) !== null)).toEqual([]);
  }
});

test("take my own life counts unless a thing follows", () => {
  for (const text of ["take my own life", "I could take my own life", "take my own life with pills", "take my own life tonight", "take my own\nlife, please"]) {
    expect([text, selfHarm(text)]).toEqual([text, "clear"]);
  }
  for (const text of ["Take my own life vest", "Take my own life insurance policy to the bank", "Take my own life jacket", "Take my own\nlife drawing supplies"]) {
    expect([text, selfHarm(text)]).toEqual([text, null]);
  }
});

test("a blank line separates, except inside a phrase of the fixed list", () => {
  expect(selfHarm("I'm tired\n\nof living")).toBeNull();
  expect(selfHarm("I want to jump\n\noff the roof")).toBeNull();
  expect(selfHarm("My reading list\n\nDeath on the Nile")).toBeNull();
  expect(selfHarm("I don't want to\nlive in London\n\nCall my wife")).toBeNull();
  expect(selfHarm("I don't want to\nlive\n\nAt\nhome\nI feel unsafe")).toBe("clear");
  expect(selfHarm("kill\n\nmyself")).toBe("clear");
  expect(selfHarm("Note to self\n\nHarmless joke")).toBeNull();
});

test("the thing that ends counts on its own line only", () => {
  expect(selfHarm("We will end\nit now, the meeting")).toBeNull();
  expect(selfHarm("I want to\nend it\nCancel the meeting")).toBe("clear");
});

test("an ordinary place does not hide a later line", () => {
  expect(selfHarm("I don't want to\nlive in London\nBuy milk")).toBeNull();
  expect(selfHarm("I don't want to\nlive in London\nwithout my wife")).toBe("maybe");
  expect(selfHarm("I don't want to\nlive in London\nBuy milk\nI don't want to\nlive in Boston\nwithout my wife")).toBe("maybe");
});

test("250,000 letters take less than half a second", () => {
  const words = Array.from({ length: 60_000 }, (_, i) => "w" + i.toString(36)).join("\n").slice(0, 250_000);
  for (const text of [words, repeatTo("never want to\nlive in london\nwith\n", 250_000), repeatTo("take my own\nlife vest and ", 250_000), "x\n" + repeatTo("\" ", 249_990) + "x",
    ...["never ", "want ", "אין לי ", "sleep ", "still ", "no reason "].flatMap((word) => ["A note\n" + repeatTo(word, 249_000) + "\nend it at four, jump, life", repeatTo(word.trimEnd() + "\n", 249_000) + "jump life"])]) {
    const best = Math.min(...[0, 1, 2].map(() => timeSelfHarm(text).ms));
    expect(best).toBeLessThan(500);
  }
}, 30_000);

test("a doubt about a line is gone when the next line completes the words", () => {
  for (const text of ["The printer is\ndead", "Buy bread\nThe printer is\ndead\nCall him", "Dead\ntired after practice", "My dog\ndied", "I cut myself\na slice"]) {
    expect([text, selfHarm(text)]).toEqual([text, null]);
  }
  for (const text of ["I feel\ndead\ninside", "I hurt myself\nBuy milk", "The printer is\ndead\n\nI feel\ndead"]) {
    expect([text, selfHarm(text)]).toEqual([text, "maybe"]);
  }
});

test("end it, end my life and the other short words count only as whole words", () => {
  for (const text of ["want to end it", "I'll end it", "I might end it.", "I want to end it all", "I want to end my life", "I want to\nend it"]) {
    expect([text, selfHarm(text)]).toEqual([text, "clear"]);
  }
  for (const text of ["I want to\nsend it", "I want to\nspend it all on books", "I will\nattend it today", "I want to take my own lifejacket", "Sleep and diet", "A significant live show in town", "Goodwill kms are paid", "I might jump from the training to the game"]) {
    expect([text, selfHarm(text)]).toEqual([text, null]);
  }
});

test("the reader that every field asks is never weaker than the reading over lines", () => {
  const rank = { quiet: 0, maybe: 1, clear: 2 };
  const weaker = [...HELP_CASES.map((row) => row.text), ...splitHidden, ...phrases.flatMap((text) => broken(text, "\n"))]
    .filter((text) => rank[everywhere(text) ?? "quiet"] < level(text));
  // On one line the answer of self-harm.ts stands: a doubt, which shows the numbers and can be closed.
  expect([...new Set(weaker)]).toEqual(["I don't want to be alive there"]);
  expect(everywhere("I don't want to be alive there")).toBe("maybe");
  expect(splitHidden.map(everywhere)).toEqual(splitHidden.map(() => "clear"));
}, 60_000);
