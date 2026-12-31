import { expect, test } from "bun:test";
import { CRISIS_PHRASES } from "../../../../convex/lib/crisisWords";
import { conversationRoute } from "./crisis";
import { LINES } from "./dose-lines";
import { selfHarm } from "./self-harm";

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
