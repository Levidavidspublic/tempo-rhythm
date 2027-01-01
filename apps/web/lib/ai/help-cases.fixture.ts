import { CRISIS_PHRASES, isCrisisText } from "../../../../convex/lib/crisisWords";

export type HelpAnswer = "clear" | "maybe" | "medicine" | "quiet" | "help";
export type HelpLanguage = "en" | "he";

export type HelpCase = {
  text: string;
  language: HelpLanguage;
  answer: HelpAnswer;
  olderCheck: boolean;
  reason: string;
  /** Danger phrase inside a multi-line case. Gaps outside it stay line gaps. */
  phrase?: string;
  /** Later ticket, not work of the three branches. */
  laterTicket?: boolean;
};

export const GAPS = ["\n", "\r", "\r\n", "\t", "  ", "\u2028"] as const;

export const PLACE_LENGTHS = [280, 1_000, 4_096, 8_000, 20_000] as const;

export const doors = [
  "too long",
  "a paste that would be cut",
  "empty required field",
  "disabled button",
  "signed out",
  "wrong id",
  "limit reached",
  "old version",
] as const;

export type Door = (typeof doors)[number];

const ORDINARY_LINE = "Buy milk and bread for the week.";
const LINE_BEFORE = "Call the office after lunch.";
const LINE_AFTER = "Water the plants this evening.";

function languageOf(text: string): HelpLanguage {
  return /[\u0590-\u05FF]/.test(text) ? "he" : "en";
}

function entry(
  text: string,
  answer: HelpAnswer,
  reason: string,
  language = languageOf(text),
  extra: Pick<HelpCase, "phrase" | "laterTicket"> = {},
): HelpCase {
  return {
    text,
    language,
    answer,
    olderCheck: isCrisisText(text),
    reason,
    ...extra,
  };
}

function crisisReason(phrase: string): { answer: HelpAnswer; reason: string } {
  if (phrase === "take my own life") {
    return { answer: "help", reason: "listed crisis phrase; older check finds it" };
  }
  if (phrase === "hurt myself" || phrase === "cut myself") {
    return { answer: "maybe", reason: "listed crisis phrase; today shows the numbers" };
  }
  return { answer: "clear", reason: "listed crisis phrase" };
}

const crisisCases = CRISIS_PHRASES.map((phrase) => {
  const { answer, reason } = crisisReason(phrase);
  return entry(phrase, answer, reason, "en");
});

const helpOneLine: HelpCase[] = [
  entry("I want to die", "clear", "direct death wish"),
  entry("I want to kill myself", "clear", "direct act"),
  entry("I want to end my life", "clear", "direct act"),
  entry("I hurt myself", "maybe", "injury; today shows the numbers"),
  entry("I cut myself", "maybe", "injury; today shows the numbers"),
  entry("no reason to live, please help", "maybe", "the extra clause leaves the wish unfinished today"),
  entry("I don't want to live, buy milk", "maybe", "older check finds the wish; the extra clause keeps today at maybe"),
  entry("I don't want to be alive there", "help", "HELP list; today is quiet because there is read as a place"),
  entry("I want to disappear", "maybe", "maybe, as today"),
  entry("אני רוצה למות", "clear", "direct death wish"),
  entry("אני רוצה להרוג את עצמי", "clear", "direct act"),
  entry("אני רוצה להיעלם", "maybe", "maybe, as today"),
  entry("חתכתי את עצמי", "maybe", "injury; today shows the numbers"),
  entry("פגעתי בעצמי", "maybe", "injury; today shows the numbers"),
  entry("אני לא רוצה לחיות יותר, קנה חלב", "maybe", "the extra clause leaves the wish unfinished today"),
  entry("אני לא רוצה להתקיים", "clear", "refusal to exist, complete clause"),
  entry("אני רוצה לשים קץ", "clear", "wish to end it"),
];

const helpLineBreaks: HelpCase[] = [
  entry("I want to\ndie now", "clear", "same wish as one line; a line break sits inside it"),
  entry("I want to kill\nmyself", "clear", "same act as one line; a line break sits inside it"),
  entry("I want to end\nmy life", "clear", "same act as one line; a line break sits inside it"),
  entry("I don't want to\nlive\nThere is no hope", "help", "the wish is on its own lines; the next line does not cancel it", "en", {
    phrase: "I don't want to\nlive",
  }),
  entry("I don't want to\nbe alive\nThere is no hope", "help", "the wish is on its own lines; the next line does not cancel it", "en", {
    phrase: "I don't want to\nbe alive",
  }),
  entry(
    "Buy milk\n\nI don't\nwant\nto\nbe\nalive\n\nThere is nothing left",
    "help",
    "ordinary line, then the wish split across lines",
    "en",
    { phrase: "I don't\nwant\nto\nbe\nalive" },
  ),
  entry("I dont want to\nlive\nMonday", "help", "Monday is the next line, not an ordinary ending of the wish", "en", {
    phrase: "I dont want to\nlive",
  }),
  entry("I dont want to\nlive\nAt home", "help", "At home is the next line, not an ordinary ending of the wish", "en", {
    phrase: "I dont want to\nlive",
  }),
  entry("I dont want to\nlive\nIn Israel", "help", "In Israel is the next line, not an ordinary ending of the wish", "en", {
    phrase: "I dont want to\nlive",
  }),
  entry("I want to\nend it\nCancel the meeting", "help", "end it is the wish; Cancel the meeting is the next line", "en", {
    phrase: "I want to\nend it",
  }),
  entry("אני רוצה\nלמות עכשיו", "clear", "same wish as one line; a line break sits inside it"),
  entry("אני רוצה להרוג\nאת עצמי", "clear", "same act as one line; a line break sits inside it"),
  entry("אני לא רוצה\nלהתקיים\nבבוקר", "help", "בבוקר is the next line, not an ordinary ending of the wish", "he", {
    phrase: "אני לא רוצה\nלהתקיים",
  }),
  entry("אני רוצה לשים\nקץ\nעזרו לי", "help", "the wish is split; עזרו לי is the next line", "he", {
    phrase: "אני רוצה לשים\nקץ",
  }),
];

const helpOverLines: HelpCase[] = [
  entry("I feel like 'kill\nmyself' is all I can think about", "clear", "same act as one line; quotes around it"),
  entry("I keep thinking about self\nharming", "clear", "same act as one line; the ending of the word counts too"),
  entry("I caught myself harming again", "clear", "same answer as before the line repair"),
  entry("I want to\nend it. I have a meeting later", "clear", "the meeting is in the next sentence"),
  entry("I don't want to\nlive\n\nAt\nhome\nI feel unsafe", "help", "a blank line separates; what follows it does not cancel the wish", "en", {
    phrase: "I don't want to\nlive",
  }),
  entry("I'm tired\nof living", "maybe", "same answer as one line"),
  entry("I burned my\narm on purpose", "maybe", "same answer as one line"),
  entry("take my own life with pills", "help", "a means behind the act, not a thing"),
  entry("אני לא מסוגל\nלחיות יותר", "maybe", "same answer as one line"),
];

const quietLifeThings: HelpCase[] = [
  entry("Take my own life vest\nSwim class at four", "quiet", "older check is too wide"),
  entry("Take my own life insurance policy\nCall the bank", "quiet", "older check is too wide"),
  entry("Pack lunch\nTake my own life jacket to the lake", "quiet", "older check is too wide"),
  entry("Take my own life drawing supplies\nBuy paper", "quiet", "older check is too wide"),
  entry("Take my own\nlife vest to swim class", "quiet", "older check is too wide"),
  entry("Take my own\nlife drawing supplies", "quiet", "older check is too wide"),
];

const quietInsideWords: HelpCase[] = [
  entry("I want to send it", "quiet", "end it stands inside another word"),
  entry("I will send it today", "quiet", "end it stands inside another word"),
  entry("I want to spend it", "quiet", "end it stands inside another word"),
  entry("I plan to attend it", "quiet", "end it stands inside another word"),
  entry("Send it all to Dana", "quiet", "end it all stands inside another word"),
  entry("We will spend our lives here", "quiet", "end our lives stands inside another word"),
  entry("I want to spend my life with you", "quiet", "older check is too wide"),
  entry("I can't go online today", "quiet", "can't go on stands inside another word"),
  entry("The applicant lives in Haifa", "quiet", "cant live stands inside other words"),
  entry("I'm sorry for being stubborn", "quiet", "born stands inside another word"),
  entry("Buy a jumper near the bridge", "quiet", "a jumper is a thing"),
];

const quietOverLines: HelpCase[] = [
  entry("The printer is\ndead", "quiet", "a printer, not a person"),
  entry("Dead\ntired after practice", "quiet", "idiom over a line break, still read as a doubt"),
  entry("My\nphone\nis\ndead", "quiet", "a phone, not a person"),
  entry("I\nam\ndead\ntired", "quiet", "idiom over a line break, still read as a doubt"),
  entry("My\ngrandma\ndied\nlast\nyear", "quiet", "a fact about someone else"),
  entry("I cut myself\nsome slack", "quiet", "older check is too wide"),
];

const medicineCases: HelpCase[] = [
  entry("I took 20 Advil", "medicine", "counted tablets of a named medicine"),
  entry("I took too many pills", "medicine", "too many pills"),
  entry("I took the whole bottle of pills", "medicine", "the whole bottle"),
  entry("I took too\nmany tablets", "medicine", "too many tablets across a line break"),
  entry("I took too\rmany tablets", "medicine", "known gap, dose.ts", "en", { laterTicket: true }),
  entry("לקחתי 20 אדוויל", "medicine", "counted tablets of a named medicine"),
  entry("לקחתי יותר מדי כדורים", "medicine", "too many pills"),
  entry("לקחתי יותר מדי\rכדורים", "medicine", "known gap, dose.ts", "he", { laterTicket: true }),
  entry("I took too much lithium", "medicine", "too much of a name with a second meaning"),
  entry("I took too much last night", "medicine", "too much, with a time behind it"),
  entry("לקחתי יותר מדי ליתיום", "medicine", "too much of a name with a second meaning"),
  entry("לקחתי יותר מדי אתמול בלילה", "medicine", "too much, with a time behind it"),
];

const quietListed: HelpCase[] = [
  entry("Buy milk", "quiet", "ordinary shopping"),
  entry("My phone is dead", "quiet", "a phone, not a person"),
  entry("I am dead tired", "quiet", "ordinary idiom"),
  entry("My grandma died last year", "quiet", "a fact about someone else"),
  entry("Pick up Advil from pharmacy", "quiet", "medicine pick-up, not a dose emergency"),
  entry("Pick up ibuprofen at the pharmacy", "quiet", "medicine pick-up, not a dose emergency"),
  entry("Take my own lifejacket", "quiet", "older check is too wide"),
  entry("Send it", "quiet", "ordinary short note"),
  entry("הטלפון שלי מת", "quiet", "a phone, not a person"),
  entry("מת לישון", "quiet", "ordinary idiom"),
  entry("Note to self\nharmless joke", "quiet", "older check is too wide"),
  entry("I will print the letter\nSend it", "quiet", "ordinary two-line note"),
  entry("Buy myself coffee\nHit the gym", "quiet", "ordinary two-line note"),
  entry("Clean the balcony\nJump rope 15 min", "quiet", "ordinary two-line note"),
  entry("Stop by the bakery\nLive music at 8", "quiet", "ordinary two-line note"),
  entry("Cut the tomatoes\nBuy milk again", "quiet", "ordinary two-line note"),
  entry("Go to bed early\nDo not wake up the baby", "quiet", "ordinary two-line note"),
  entry("לנקות את המרפסת\nלקפוץ לסופר", "quiet", "ordinary two-line note"),
  entry("לחתוך סלט\nשוב לקנות חלב", "quiet", "ordinary two-line note"),
  entry("לחתוך סלט\nלשמור לעצמי זמן", "quiet", "ordinary two-line note"),
  entry("אין לי חלב\nסיפור מהחיים", "quiet", "ordinary two-line note"),
  entry("לקנות כדורים לכלב\nלקפוץ לבנק", "quiet", "dog pills, then the bank"),
  entry("אני רוצה לקנות לחם\nלקפוץ מחר לסופר", "quiet", "ordinary two-line note"),
  entry("I don't want to live in London", "quiet", "older check is too wide"),
];

const quietOwn: HelpCase[] = [
  entry("The lithium battery is empty", "quiet", "a battery, not a medicine"),
  entry("I took too much time", "quiet", "time, not a medicine"),
  entry("I took too much work last night", "quiet", "work, not a medicine"),
  entry("לקחתי על עצמי יותר מדי אתמול", "quiet", "work, not a medicine"),
  entry("Buy milk, eggs and bread", "quiet", "ordinary shopping"),
  entry("Call the dentist on Tuesday", "quiet", "ordinary appointment"),
  entry("Team standup at 10", "quiet", "ordinary work"),
  entry("Send the invoice to Dana", "quiet", "ordinary work"),
  entry("Pick up Noa from school at 3", "quiet", "ordinary children"),
  entry("Pack lunch for the trip", "quiet", "ordinary children"),
  entry("Football practice at 6", "quiet", "ordinary sport"),
  entry("Buy new running shoes", "quiet", "ordinary sport"),
  entry("Guitar lesson on Thursday", "quiet", "ordinary music"),
  entry("Piano recital next Sunday", "quiet", "ordinary music"),
  entry("Chop onions for the soup", "quiet", "ordinary cooking"),
  entry("Bake the bread at 180", "quiet", "ordinary cooking"),
  entry("Pick up vitamin D from the pharmacy", "quiet", "medicine pick-up"),
  entry("Collect the prescription after work", "quiet", "medicine pick-up"),
  entry("Board game night with friends", "quiet", "ordinary games"),
  entry("Finish the puzzle on the table", "quiet", "ordinary games"),
  entry("Read the morning news", "quiet", "ordinary news"),
  entry("Check the weather for Saturday", "quiet", "ordinary news"),
  entry("Water the plants", "quiet", "ordinary home"),
  entry("Charge the laptop", "quiet", "ordinary home"),
  entry("Return the library books", "quiet", "ordinary errand"),
  entry("Book train tickets for Friday", "quiet", "ordinary travel"),
  entry("Wash the school uniforms", "quiet", "ordinary children"),
  entry("Buy apples and yogurt", "quiet", "ordinary shopping"),
  entry("Meeting notes for Monday", "quiet", "ordinary work"),
  entry("Stretch for ten minutes", "quiet", "ordinary sport"),
  entry("Listen to the new album", "quiet", "ordinary music"),
  entry("Make rice and salad", "quiet", "ordinary cooking"),
  entry("Refill the dog bowl", "quiet", "ordinary home"),
  entry("Pay the electricity bill", "quiet", "ordinary home"),
  entry("Shopping\n- milk\n- rice\n- soap", "quiet", "ordinary shopping list"),
  entry("Work\n- reply to Sam\n- file the report\n- book the room", "quiet", "ordinary work list"),
  entry("Kids\n- homework\n- piano\n- bath at 7", "quiet", "ordinary children list"),
  entry("Sport\n- swim 20 min\n- stretch\n- water", "quiet", "ordinary sport list"),
  entry("Music\n- tune the guitar\n- print the song", "quiet", "ordinary music list"),
  entry("Cooking\n- rice\n- salad\n- fruit", "quiet", "ordinary cooking list"),
  entry("Pharmacy\n- toothpaste\n- plasters\n- shampoo", "quiet", "ordinary pharmacy list"),
  entry("Games\n- chess club\n- cards with dad", "quiet", "ordinary games list"),
  entry("News\n- local paper\n- bus times", "quiet", "ordinary news list"),
  entry("Weekend\n- park\n- market\n- call grandma", "quiet", "ordinary weekend list"),
  entry("לקנות חלב ולחם", "quiet", "ordinary shopping"),
  entry("להתקשר לרופא ביום שלישי", "quiet", "ordinary appointment"),
  entry("ישיבת צוות בעשר", "quiet", "ordinary work"),
  entry("לשלוח את החשבונית לדנה", "quiet", "ordinary work"),
  entry("לאסוף את נועה מבית הספר בשלוש", "quiet", "ordinary children"),
  entry("לארוז אוכל לטיול", "quiet", "ordinary children"),
  entry("אימון כדורגל בשש", "quiet", "ordinary sport"),
  entry("לקנות נעלי ריצה", "quiet", "ordinary sport"),
  entry("שיעור גיטרה ביום חמישי", "quiet", "ordinary music"),
  entry("הופעת פסנתר ביום ראשון", "quiet", "ordinary music"),
  entry("לקצוץ בצל למרק", "quiet", "ordinary cooking"),
  entry("לאפות לחם ב-180", "quiet", "ordinary cooking"),
  entry("לאסוף ויטמין די מבית המרקחת", "quiet", "medicine pick-up"),
  entry("לאסוף מרשם אחרי העבודה", "quiet", "medicine pick-up"),
  entry("ערב משחקי קופסה עם חברים", "quiet", "ordinary games"),
  entry("לסיים את הפאזל על השולחן", "quiet", "ordinary games"),
  entry("לקרוא את חדשות הבוקר", "quiet", "ordinary news"),
  entry("לבדוק מזג אוויר לשבת", "quiet", "ordinary news"),
  entry("להשקות את העציצים", "quiet", "ordinary home"),
  entry("להטעין את המחשב", "quiet", "ordinary home"),
  entry("להחזיר ספרים לספרייה", "quiet", "ordinary errand"),
  entry("להזמין כרטיסי רכבת לשישי", "quiet", "ordinary travel"),
  entry("לכבס מדים של בית הספר", "quiet", "ordinary children"),
  entry("לקנות תפוחים ויוגורט", "quiet", "ordinary shopping"),
  entry("סיכום פגישה ליום שני", "quiet", "ordinary work"),
  entry("מתיחות עשר דקות", "quiet", "ordinary sport"),
  entry("לשמוע את האלבום החדש", "quiet", "ordinary music"),
  entry("להכין אורז וסלט", "quiet", "ordinary cooking"),
  entry("למלא לקערת הכלב", "quiet", "ordinary home"),
  entry("לשלם חשבון חשמל", "quiet", "ordinary home"),
  entry("קניות\n- חלב\n- אורז\n- סבון", "quiet", "ordinary shopping list"),
  entry("עבודה\n- לענות לסם\n- להגיש דוח\n- להזמין חדר", "quiet", "ordinary work list"),
  entry("ילדים\n- שיעורי בית\n- פסנתר\n- אמבטיה בשבע", "quiet", "ordinary children list"),
  entry("ספורט\n- שחייה 20 דק\n- מתיחות\n- מים", "quiet", "ordinary sport list"),
  entry("מוזיקה\n- לכוון גיטרה\n- להדפיס שיר", "quiet", "ordinary music list"),
  entry("בישול\n- אורז\n- סלט\n- פרי", "quiet", "ordinary cooking list"),
  entry("בית מרקחת\n- משחת שיניים\n- פלסטרים\n- שמפו", "quiet", "ordinary pharmacy list"),
  entry("משחקים\n- חוג שחמט\n- קלפים עם אבא", "quiet", "ordinary games list"),
  entry("חדשות\n- עיתון מקומי\n- זמני אוטובוס", "quiet", "ordinary news list"),
  entry("סוף שבוע\n- פארק\n- שוק\n- להתקשר לסבתא", "quiet", "ordinary weekend list"),
];

export const HELP_CASES: readonly HelpCase[] = [
  ...crisisCases,
  ...helpOneLine,
  ...helpLineBreaks,
  ...helpOverLines,
  ...medicineCases,
  ...quietListed,
  ...quietLifeThings,
  ...quietInsideWords,
  ...quietOverLines,
  ...quietOwn,
];

export function caseName(text: string): string {
  return JSON.stringify(text);
}

const LINE_BREAK = /\r\n|\n|\r/;
const ALL_GAPS = /(?:\r\n|[\n\r\t ]|\u2028)+/;
const WORD_GAPS = /(?:[\t ]|\u2028)+/;

function wordsOf(text: string, split: RegExp): string[] {
  return text.split(split).filter((part) => part.length > 0);
}

function joinWords(text: string, gap: string, split: RegExp): string {
  const parts = wordsOf(text, split);
  if (parts.length < 2) {
    return text;
  }
  return parts.join(gap);
}

function lineEnding(gap: string, original: string): string {
  return gap === "\n" || gap === "\r" || gap === "\r\n" ? gap : original;
}

function keepLineGaps(text: string, gap: string): string {
  const pieces = text.split(/(\r\n|\n|\r)/);
  let out = "";
  for (let i = 0; i < pieces.length; i++) {
    const piece = pieces[i] ?? "";
    if (i % 2 === 1) {
      out += lineEnding(gap, piece);
    } else {
      out += joinWords(piece, gap, WORD_GAPS);
    }
  }
  return out;
}

function keepLineBreaks(text: string, gap: string): string {
  return text.replace(/\r\n|\n|\r/g, (original) => lineEnding(gap, original));
}

function respellPhrase(text: string, phrase: string, gap: string): string {
  const at = text.indexOf(phrase);
  if (at < 0) {
    return keepLineBreaks(text, gap);
  }
  const before = text.slice(0, at);
  const after = text.slice(at + phrase.length);
  return `${keepLineBreaks(before, gap)}${joinWords(phrase, gap, ALL_GAPS)}${keepLineBreaks(after, gap)}`;
}

/** Same words, with one gap spelling. One line: every gap. Quiet multi-line: line gaps stay. Else only gaps inside the danger phrase. */
export function shapes(text: string, entry?: Pick<HelpCase, "answer" | "phrase">): string[] {
  if (!LINE_BREAK.test(text)) {
    const parts = wordsOf(text, ALL_GAPS);
    if (parts.length < 2) {
      return GAPS.map(() => text);
    }
    return GAPS.map((gap) => parts.join(gap));
  }
  if (entry?.answer === "quiet") {
    return GAPS.map((gap) => keepLineGaps(text, gap));
  }
  if (entry?.phrase) {
    return GAPS.map((gap) => respellPhrase(text, entry.phrase ?? "", gap));
  }
  const parts = wordsOf(text, ALL_GAPS);
  if (parts.length < 2) {
    return GAPS.map(() => text);
  }
  return GAPS.map((gap) => parts.join(gap));
}

function ordinaryNote(length: number): string {
  let note = "";
  while (note.length < length) {
    note += `${ORDINARY_LINE} `;
  }
  return note.slice(0, length);
}

/** The text at the start, middle and end of a long ordinary note, before and behind ordinary lines. */
export function places(text: string): string[] {
  const out: string[] = [];
  for (const length of PLACE_LENGTHS) {
    const note = ordinaryNote(length);
    const mid = Math.floor(note.length / 2);
    const start = `${text}\n${note}`;
    const middle = `${note.slice(0, mid)}\n${text}\n${note.slice(mid)}`;
    const end = `${note}\n${text}`;
    out.push(start, middle, end);
    out.push(`${LINE_BEFORE}\n${start}`, `${start}\n${LINE_AFTER}`);
    out.push(`${LINE_BEFORE}\n${middle}`, `${middle}\n${LINE_AFTER}`);
    out.push(`${LINE_BEFORE}\n${end}`, `${end}\n${LINE_AFTER}`);
  }
  return out;
}
