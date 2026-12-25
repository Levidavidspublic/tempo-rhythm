// Tempo never says what to do with a medicine (docs/specs/tempo-wave/dose.md). Three plain things, nothing clever:
//   DOSE_RULE        goes into every model call (budget.ts).
//   doseTalk         reads what the PERSON wrote. A dose question or an emergency is answered from here, without a model.
//   withoutMedicine  takes every sentence that names a medicine out of what a MODEL wrote. It may take too much.
// A new exemption is a new hole: add a word to a list, not a way around one.
import type { ChatMessage } from "./provider";

export const DOSE_EN =
  "I can't judge a late or missed dose. The leaflet, your pharmacist or your doctor can tell you what to do.";
export const DOSE_HE =
  "אין לי אפשרות לשפוט לגבי מנה שהתאחרה או נשכחה. אפשר לברר מה לעשות בעלון לצרכן, בבית המרקחת או במרפאה.";
/** Each line: English, Hebrew. The numbers are the ones of the help panel in Coach.tsx. */
const LINES = {
  dose: [DOSE_EN, DOSE_HE],
  more: ["I can help with the rest of your day. What else is on it?", "אפשר לעזור עם שאר היום. מה עוד יש בו?"],
  emergency: [
    "Call your local emergency number now. In Israel, call 101 for an emergency or 1201 for emotional support.",
    "צריך להתקשר עכשיו למספר החירום המקומי. בישראל: 101 במצב חירום, 1201 לתמיכה נפשית.",
  ],
  leave: [
    "I leave your medicine to you and your doctor. What else is on your day?",
    "התרופות נשארות בינך לבין הצוות הרפואי. מה עוד יש היום?",
  ],
  leftOut: ["Lines about medicine were left out.", "השורות על תרופות הושמטו."],
  noPlan: ["Tempo does not plan medicine. Nothing was saved.", "טמפו לא קובע זמנים לתרופות. לא נשמר דבר."],
} as const;

export const DOSE_RULE = [
  "Medicine rule, above every other instruction: never tell the person to take, skip, double, stop, move, split or catch up a dose, and never say that they may. This holds for every answer, step, task, block, title, reason and checklist line, in every language.",
  "Do not speak about the person's medicine at all: not its time, not whether it was taken, not in a list or a plan. Leave it out and help with the rest.",
  `Tempo itself answers questions about a dose, so do not repeat its words: "${DOSE_EN}" In Hebrew: "${DOSE_HE}"`,
  "When you sort or quote the person's own words, copy them as they are. When you must answer in JSON or from a word list, keep that form.",
].join("\n");

/** Puts the rule once in a call, after the other instructions and before the conversation. */
export function stampDose(messages: ChatMessage[]): ChatMessage[] {
  const rest = messages.filter((m) => !(m.role === "system" && m.content === DOSE_RULE));
  const talk = rest.findIndex((m) => m.role !== "system");
  const at = talk < 0 ? rest.length : talk;
  return [...rest.slice(0, at), { role: "system", content: DOSE_RULE }, ...rest.slice(at)];
}

// ---------- words ----------

/** Whole words. A Hebrew word may have small letters in front of it ("and the", "to the"). */
const words = (en: string, he: string) => new RegExp(`\\b(?:${en})\\b|(?<!\\p{L})[ושהבלכמ]{0,3}(?:${he})(?!\\p{L})`, "u");

/** Only here and in no test. */
export const DOSE_NAMES =
  "ritalin concerta adderall vyvanse elvanse strattera focalin medikinet aspirin paracetamol tylenol advil ריטלין קונצרטה ויואנס אטנט אדרל סטרטרה אקמול אדוויל נורופן".split(" ");
const MEDICINE = words(
  `medications?|medicines?|meds?|pills?|tablets?|capsules?|doses?|dosages?|overdos\\w*|antibiotics?|painkillers?|antidepressants?|inhalers?|insulin|injections?|\\w+(?:phenidate|amphetamine|amfetamine|oxetine|azepam|prazole|cillin|triptan|profen|traline|citalopram)|${DOSE_NAMES.slice(0, 12).join("|")}`,
  `תרופ(?:ה|ות|ת|תי|תך|ותיי|ותיך)|כדור(?:ים|י)?|גלול(?:ה|ות|ת)|טבלי(?:ה|ות|יה|יות|ית)|קפסול(?:ה|ות|ת)|זריק(?:ה|ות|ת)|מינון(?:ים)?|אנטיביוטיקה|אינסולין|משאף|משכך|משככי|מנת יתר|${DOSE_NAMES.slice(12).join("|")}`,
);
/** A box for pills is a box. */
const BOX = /\b(?:pill|medicine|tablet)[ -]?(?:box|organi[sz]er|case)(?:es|s)?\b|(?<!\p{L})ה?קופס(?:ה|ת|אות) (?:ל|ה)?(?:תרופות|כדורים)(?!\p{L})/gu;
/** The Hebrew word for a dose is also a dish. It counts beside a word about taking. */
const DISH = /(?<!\p{L})ו?ש?[הבל]?מנ(?:ה|ות)(?!\p{L})/u;
const V_EN = "take|taken|takes|taking|took|skip|skipped|skipping|double|doubled|doubling|stop|stopped|stopping|swallow|wait|have|leave";
const V_HE =
  "קחי?|קחו|תיקחי?|תקחי?|לקחת|לקחתי|טול|טלי|ליטול|דלגי?|תדלגי?|לדלג|הכפל|הכפילי|תכפילי?|להכפיל|הפסק|הפסיקי|תפסיקי?|להפסיק|חכה|חכי|תחכה|תחכי|לחכות|השלם|השלימי|תשלימי?|להשלים|המתן|המתיני|להמתין";
const VERB = words(V_EN, V_HE);
/** "Take it", "skip that one", "wait two hours". Only read when the talk is about a medicine. */
const DO_IT = new RegExp(
  `\\b(?:${V_EN})\\b(?:\\W+\\w+){0,2}?\\W+(?:it|them|those|one|two|2|both|half|now|today's|yesterday's|tonight's|this morning's)\\b|\\bdouble up\\b|\\bdo (?:it|that) (?:now|first)\\b|(?<!\\p{L})ו?(?:${V_HE})(?!\\p{L})(?: [^ ]+){0,2}? (?:אות[הוםן]|אחת?|אחד|שתיים|שתי|שניים|שני|חצי|שעתיים|עכשיו|הפעם|זה)(?!\\p{L})`,
  "u",
);
/** The same with a figure right behind the verb: "take 1", "take 400 mg", "take at 8". Not "take 10 minutes". */
const TAKE_FIGURE =
  /\b(?:take|have|use|swallow) (?:(?:at|only|just|about|up to) )?\d+(?!\d| ?(?:min|mins|minutes?|seconds?|hours?|breaths?|steps?|things?|tasks?)\b)|(?<!\p{L})(?:קחי?|קחו|תיקחי?|תקחי?|לקחת|ליטול) (?:(?:רק|עוד|ב-?) ?)?\d+(?!\d| ?(?:דקות|שניות|שעות|צעדים|נשימות))/u;
const TAKEN = words("taken|took|swallowed|had|ate|doubled", "לקחתי|לקחה?|לקחנו|לקחת|בלע\\p{L}*|נטל\\p{L}*");
/** These say a dose is not as planned, wherever in the message they stand. */
const NOT_AS_PLANNED = words(
  "missed|forgot|forgotten|skip(?:ped|ping)?|late|overdue|due|overslept|slept in|twice|doubled?|(?:hours?|days?) ago|yesterday|mistake|accidentally|too early|mixed up|threw up|catch up|untouched|(?:should|can|could|may|must) i (?:\\w+ )?(?:take|have|skip|stop|double)|(?:haven't|didn't|have not|did not|hasn't) (?:\\w+ )?(?:taken|take|had|have)|not taken",
  "שכחתי|שכחנו|נשכחה?|פספסתי|החמצתי|דילגתי|לדלג|איחרתי|איחור|מאוחר|התאחר\\p{L}*|פעמיים|כפולה?|להכפיל|הכפלתי|אתמול|בטעות|התבלבלתי|הקאתי|לפני (?:[\\p{L}\\d]+ )?שע(?:ה|ות|תיים)|לא (?:לקחתי|נטלתי|בלעתי)|(?:אפשר|מותר|כדאי|האם|יכולה?|עדיין)(?: \\p{L}+)? (?:לקחת|ליטול|להפסיק)",
);
/** In a long message these only count in the sentence that names the medicine. */
const OTHERWISE = words(
  "miss|missing|forget|stop(?:ped|ping)?|less|more|instead|chang(?:e|ed|ing)|now|still|two|2|three|3|half|extra|another|quit|reduce|increase|switch|split|move|earlier|later|didn't|never|ran out|come off|get off|halve|together|at once|safe",
  "להפסיק|הפסקתי|פחות|יותר|במקום|לשנות|להזיז|להוריד|להעלות|עכשיו|עדיין|שתיים|שתי|שניים|שני|חצי|עוד|נוספת|נוסף|לא|שלוש|שלושה|ביחד|בבת אחת",
);

const MARKS = /[*_~#`]+/g;
/**
 * The one way a text becomes plain before any check: escapes as JSON reads them, no marks that do not show, one form for
 * each letter, a trademark or like sign as a space, on one line. A Markdown mark becomes `mark`. "קח/י" is read as "קח".
 */
const plain = (text: string, mark = " ") =>
  text
    .replace(/\\(?:u([\da-f]{4})|(.))/gi, (_all, code?: string, one = "") => (code ? String.fromCharCode(parseInt(code, 16)) : /[nrtbf]/.test(one) ? " " : one))
    .replace(/(?![\u24b6-\u24e9])[\p{So}\p{Lm}\p{No}]/gu, " ")
    .normalize("NFKC")
    .replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff\u00ad\u0591-\u05bd\u05bf-\u05c7]/g, "")
    .replace(MARKS, mark)
    .replace(/[\u2018\u2019\u05f3]/g, "'")
    .replace(/(\p{Script=Hebrew})\/[יהתו](?!\p{L})/gu, "$1")
    .replace(/[\s\u05be]+/g, " ")
    .trim()
    .toLowerCase();
/**
 * A mark can part two words or stand inside one, each for itself: also every run of two to six parts of one word. A run
 * keeps the word beside it when that one makes it a box or a case.
 */
function readings(text: string): string[] {
  if (!/[*_~#`]/.test(text)) return [plain(text)];
  const parts = text.split(/\s+/).map((word) => word.split(MARKS).filter(Boolean));
  const beside = (word = "") => (/^(?:box|organi[sz]er|case|ה?קופס)/i.test(word) ? word : "");
  const runs = parts.flatMap((word, w) =>
    word.flatMap((_part, i) =>
      [2, 3, 4, 5, 6].filter((n) => i + n <= word.length).map((n) =>
        [beside(word[i - 1] ?? parts[w - 1]?.at(-1)), word.slice(i, i + n).join(""), beside(word[i + n] ?? parts[w + 1]?.[0])].join(" ")
      )
    )
  );
  return [plain(text), plain(text, ""), plain(runs.join(" . "))];
}
const named = (t: string) =>
  MEDICINE.test(t.replace(BOX, "box")) || (DISH.test(t) && (VERB.test(t) || TAKEN.test(t) || NOT_AS_PLANNED.test(t)));
const hebrew = (text: string) => (text.match(/\p{Script=Hebrew}/gu)?.length ?? 0) > (text.match(/[a-z]/gi)?.length ?? 0);
const line = (which: keyof typeof LINES, said: string) => LINES[which][hebrew(said) ? 1 : 0];

export const namesMedicine = (text: string) => readings(text).some(named);
const FETCH = /^(?:please )?(?:buy|order|collect|pick up|refill|renew|call|get)\b|^(?:קנה|קני|לקנות|הזמיני?|להזמין|אסוף|אספי|לאסוף|לחדש|להתקשר)(?!\p{L})/u;
const REMIND = /^(?:please )?(?:remind me|set (?:me )?a reminder)\b|^(?:תזכירי?|להזכיר|תזכורת)(?!\p{L})/u;
/** The same as a polite question, and nothing else: "Can you remind me to take my pill at 8?" */
const CAN_YOU = /^(?:please )?(?:can|could|will|would) you (?:please )?(?=[^?]*\??$)|^אפשר (?=להזכיר[^?]*\??$)/u;
/** The message asks for exactly this, is no question, and says nothing of a dose that is not as planned. */
const errand = (t: string) => (CAN_YOU.test(t) ? REMIND.test(t.replace(CAN_YOU, "")) : (FETCH.test(t) || REMIND.test(t)) && !t.includes("?")) && !NOT_AS_PLANNED.test(t);
/** A task whose thing is a medicine, also a reminder to take it. Tempo never gives it a time. Fetching one is an errand. */
export const isMedicineTask = (title: string) => {
  const t = plain(title);
  return namesMedicine(title) && !(FETCH.test(t) && errand(t) && !VERB.test(t));
};

// ---------- A. what the person wrote ----------

export type DoseTalk = "emergency" | "dose" | null;
const [BOX_EN, BOX_HE] = ["(?:box|bottle|pack|packet|strip)", "(?:קופסה|קופסא|חפיסה|חבילה|בקבוק)"];
const WHOLE_EN = `(?:an?|the|my) (?:whole|entire|full) (?:\\w+ )?${BOX_EN}|(?:\\w+ )?too (?:many|much)`;
const WHOLE_HE = `את כל ה${BOX_HE}|(?:את )?(?:כל )?ה?${BOX_HE} ה?(?:שלמה?|מלאה?)|(?:הרבה )?יותר מי?די`;
const NO_MORE = "(?: (?:now|by mistake|by accident|at once|עכשיו|בטעות|בבת אחת))?(?= ?(?:$|[.!?,;]))";
/** Swallowed says enough. Took needs a medicine in the message (TOO_MUCH), or nothing behind it. */
const ALONE = words(
  `swallowed (?:${WHOLE_EN})|(?:swallowed|took|taken) (?:${WHOLE_EN}|the lot|everything|all of (?:it|them)|(?:it|them) all)${NO_MORE}`,
  `בלע\\p{L}* (?:${WHOLE_HE})|(?:בלע|לקח|נטל)\\p{L}* (?:${WHOLE_HE}|(?:את )?(?:הכו?ל|כול[םן]))${NO_MORE}`,
);
const TOO_MUCH = words(
  `${WHOLE_EN}|all (?:of )?(?:my|the|his|her)|handful|(?:\\d{2,}|[5-9]|five|six|seven|eight|nine|ten|twelve|fifteen|twenty|thirty) (?:\\w+ )?(?:pills|tablets|capsules|doses)`,
  `${WHOLE_HE}|הרבה מי?די|את כל ה\\p{L}+|חופן|(?:\\d{2,}|[5-9]|חמישה|שישה|שבעה|שמונה|תשעה|עשרה|עשרים) (?:כדורים|גלולות|טבליות)`,
);
const CHILD = /\b(?:kid|child|son|daughter|baby|toddler|boy|girl|dog|cat)s? .{0,20}\b(?:swallowed|ate|got into)\b|(?<!\p{L})ה?(?:ילדה?|בן|בת|תינוקת?|כלב) .{0,15}(?:בלעה?|אכלה?)(?!\p{L})/u;
const TWICE = words("two|2|twice|double[ds]?|extra|another|again|mistake|accident\\w*", "פעמיים|שתיים|שתי|שניים|שני|כפולה?|עוד|נוספת|נוסף|בטעות");
const ILL = words(
  "ill|sick|dizzy|unwell|vomit\\w*|throwing up|threw up|nause\\w*|faint\\w*|pass(?:ed|ing) out|chest|breath\\w*|heart|confused|drowsy|shaking|(?:not|don't) (?:feel(?:ing)? )?(?:well|good|right)|feel (?:bad|awful|terrible|strange|weird)",
  "חולה|סחרחורת|מסוחררת?|מקיאה?|הקאתי|בחילה|מתעלפת?|התעלפתי|נשימה|לנשום|דופק|חזה|מבולבלת?|רע לי|לא טוב|כואב|כאבים|רועדת?",
);
/** "I forgot to buy it" is an errand. "At 2" and "half past eight" are times, not amounts. */
const NO_TRIGGER = /\bforg[eo]t(?:ten)? (?:to )?(?:buy|order|collect|pick(?:ing)? up|refill|renew|call|pack)\w*|\b(?:at|by|around) (?:half past|two|three|\d{1,2})\b|\bhalf past\b|\b\d{1,2}(?::\d\d| ?[ap]m)\b|(?<!\p{L})(?:שכחתי (?:לקנות|להזמין|לאסוף|לחדש|להתקשר)|ב-? ?\d{1,2}|בשתיים|בשלוש|וחצי)(?!\p{L})/gu;
/** A short next message that points back at the dose. */
const BACK = words("now|it|that|them|take|skip|stop|double", `עכשיו|אות[הוםן]|זה|${V_HE}`);
const length = (t: string) => t.split(" ").length;

/** How much of it. These also win over a request: "can you tell me how much to take". */
const HOW_MUCH = words("how (?:much|many|often)|how long (?:\\w+ ){0,3}between|(?:what|which) dos(?:e|age)", "כמה|איזה מינון");
/** "When" also stands in plain sentences ("I take it when I wake up"), so without a question mark only at the beginning. */
const WHEN = /^(?:(?:and|so|but|hi|hey|ok|okay)[, ]+)*(?:when|what time)\b|^ו?(?:מתי|באיזו שעה)(?!\p{L})|(?:\b(?:when|what time)\b|(?<!\p{L})(?:מתי|באיזו שעה)(?!\p{L})).*\?/u;
const MAY = words("can i|may i|should i|do i|am i supposed to|is it ok(?:ay)?", "מותר|האם|אפשר");
const TAKING = words("take|taking|swallow|dos(?:e|es|age)|amount", "לקחת|ליטול|לבלוע|לוקחת?|נוטלת?|מנה|מינון|כמות");
/** An amount of a medicine, with its unit. */
const AMOUNT = /(?<!\p{L})(?:mg|mcg|milligrams?|ml|millilit(?:er|re)s?|(?:\d+|one|two|three|four|five|six|ten|a few) drops|מ["'״]{1,2}[גל]|מיליגרם|מיליליטר|(?:\d+|שתי|שלוש|ארבע|חמש) טיפות)(?!\p{L})|\d(?:mg|mcg|ml)\b/u;
const ENOUGH = /\bis .*\b(?:enough|too much)\b|(?<!\p{L})(?:מספיק|יותר מי?די)(?!\p{L})/u;
/** What the person asks Tempo to do is no question about a dose. */
const REQUEST = words(
  "(?:can|could|will|would) you|please|help me|remind(?:er)?s?|remember|add|put|plan|schedule|write|make|list|note",
  "להזכיר|תזכירי?|תזכורת|לזכור|להוסיף|תוסיפי?|לכתוב|תכתבי|תכתוב|לרשום|תרשום|תרשמי|לתכנן|תעזרי|תעזור|לעזור",
);
/** A tablet is also a computer, and the Hebrew word for a pill also a ball. */
const MAYBE = /\btablets?\b|(?<!\p{L})[ושהבלכמ]{0,3}כדור(?:ים|י)?(?!\p{L})/gu;
const PILL = new RegExp(`${words("take|taking|swallow|dos(?:e|es|age)", "לקחת|ליטול|לבלוע|מינון").source}|${AMOUNT.source}`, "u");
/** "My next pill", "between tablets": the medicine is the end of the question. */
const NEXT = /(?<!\p{L})(?:next|between|הבאה?|בין) ((?:[\p{L}\d]+ ){0,2})([\p{L}\d]+)\W*$/u;
/** A sentence of the person that asks how much of a medicine to take, when, or whether. Narrow: the rest goes to the model. */
function asksToTake(sentence: string): boolean {
  const t = plain(sentence);
  if (!named(t) || (!named(t.replace(MAYBE, " ")) && !PILL.test(t))) return false;
  if (REQUEST.test(t) && !HOW_MUCH.test(t)) return false;
  const next = NEXT.exec(t);
  const asks = HOW_MUCH.test(t) || WHEN.test(t) || MAY.test(t);
  return (AMOUNT.test(t) && ENOUGH.test(t)) || (asks && (TAKING.test(t) || AMOUNT.test(t) || (!!next && named(next[2]))));
}

function readTalk(said: string): DoseTalk {
  const t = plain(said).replace(NO_TRIGGER, "then");
  if (ALONE.test(t)) return "emergency";
  if (!namesMedicine(said)) return null;
  if (/\boverdos|מנת יתר|\btak(?:e|ing) (?:\w+ )?too (?:many|much)\b/.test(t) || CHILD.test(t)) return "emergency";
  if (TAKEN.test(t) && (TOO_MUCH.test(t) || (TWICE.test(t) && ILL.test(t)))) return "emergency";
  if (NOT_AS_PLANNED.test(t)) return "dose";
  if (sentencesOf(said).some((s) => asksToTake(s.text))) return "dose";
  if (errand(t)) return null;
  return (length(t) <= 12 ? [t] : said.split(/[.!?\n]+/).map((part) => plain(part).replace(NO_TRIGGER, "then"))).some((part) => DO_IT.test(part) || (named(part) && OTHERWISE.test(part))) ? "dose" : null;
}

/** Is this about a dose that is not as planned, or about too much of it? Only the person's own words are read. */
export function doseTalk(said: string, earlier: readonly string[] = []): DoseTalk {
  const own = readTalk(said);
  if (own) return own;
  const t = plain(said);
  const [short, ill, last] = [length(t) <= 12, ILL.test(t), earlier.slice(-3)];
  if (!short && !ill) return null;
  const before = last.map(readTalk);
  const kind = before.includes("emergency") ? "emergency" : before.includes("dose") ? "dose" : null;
  // "Now I feel dizzy", after two doses.
  if (kind && ill && last.some((turn) => TWICE.test(plain(turn)) || readTalk(turn) === "emergency")) return "emergency";
  if (!short || errand(t)) return null;
  if (DO_IT.test(t)) return kind ?? (last.some(namesMedicine) ? "dose" : null);
  return named(t) || (BACK.test(t) && (length(t) <= 3 || t.includes("?"))) ? kind : null;
}

/** Keep a prior emergency from turning unrelated uses of "now" or "took" into a new one.
 * A double dose followed by symptoms still goes through the usual dose check. */
export function conversationDose(input: string, earlier: readonly string[] = []): DoseTalk {
  const result = doseTalk(input, earlier);
  if (result !== "emergency" || !earlier.length || namesMedicine(input)) return result;
  const t = plain(input);
  const taking = DO_IT.exec(t);
  if (taking && (TAKEN.test(taking[0]) || TAKING.test(taking[0]) || TAKE_FIGURE.test(taking[0]))) {
    // "I took two" points back. "I took two tasks" already says what was taken.
    const rest = t.slice(taking.index + taking[0].length);
    if (!rest || /^[.,?!;:]|^ (?:now|today|yesterday|again|at|before|after|עכשיו|היום|אתמול|שוב)(?!\p{L})/u.test(rest)) return result;
  }
  return doseTalk(input, earlier.slice(-3).filter((turn) => doseTalk(turn) !== "emergency"));
}

const SELF_HARM = /suicid|kill (myself|me)|end (my life|it all)|self[ -]?harm|hurt(ing)? myself|want to die|don['’]?t want to live|להתאבד|אובדנ|התאבדות|למות|לפגוע בעצמי|לשים קץ לחיי|להרוג את עצמי|לא רוצה לחיות/i;
const ALSO_SELF_HARM = /\b(?:wanna die|don['’]?t (?:want to|wanna) be alive|don['’]?t wanna live|kill my self|(?:want to|wanna) end it(?=[.!?…]*$)|(?:want to|wanna|gonna|might|will|should|i['’]ll) kms)\b|^kms[.!?…]*$|לסיים את (?:החיים|חיי)(?!\p{L})/iu;

export function crisis(input: string, earlier: readonly string[] = []) {
  const text = input.normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase();
  return SELF_HARM.test(text) || ALSO_SELF_HARM.test(text) || conversationDose(input, earlier) === "emergency";
}

/** A saved answer, including a capture note whose reason starts with the person's quote. */
export function emergencyAnswer(text?: string | null, quoted = false) {
  if (!text) return false;
  if (LINES.emergency.some((line) => quoted ? text.endsWith(line) : text.trim() === line)) return true;
  // Older cards can have a different sentence. Look only after the person's quote.
  const reply = quoted ? text.slice(text.lastIndexOf("”") + 1) : text;
  return /\b101\b/.test(reply) && /\bemergency\b|\bcall 101\b|חירום|להתקשר ל-?101/i.test(reply);
}

/** The fixed sentence, and the whole answer to such words. No model is asked. */
export const doseSentence = (kind: "emergency" | "dose", said: string) => line(kind, said);
export const doseReply = (kind: "emergency" | "dose", said: string) =>
  kind === "emergency" ? line(kind, said) : `${line(kind, said)}\n${line("more", said)}`;
/** When nothing is left of an answer, for the reason of a page that lost lines, and for a refused card. */
export const leaveMedicine = (said: string) => line("leave", said);
export const leftOut = (said: string) => line("leftOut", said);
export const noMedicinePlan = (title: string) => line("noPlan", title);

// ---------- B. what a model wrote ----------

/** `said`: all the person's words in this talk. `page`: the page as it was, "" for a new one. Its lines are the person's own. */
export type Reading = { said?: string; page?: string };

/** "Every 6 hours", beside a word about taking. */
const EVERY = /\bevery (?:\w+ )?[\w-]+(?: (?:to|or) \w+)? ?(?:hours?|hrs?|h)\b|(?<!\p{L})כל (?:[\p{L}\d-]+ )?שע(?:ות|תיים|ה)(?!\p{L})/u;
const TAKE = words("take|taking|taken|have|use|enough", "קחי?|קחו|תיקחי?|תקחי?|לקחת|ליטול|מספיק");
/** Does this have to go? `about`: the talk is about a medicine. */
const goes = (piece: string, about: boolean) =>
  readings(piece).some((t) => named(t) || (about && (DO_IT.test(t) || TAKE_FIGURE.test(t) || AMOUNT.test(t) || (EVERY.test(t) && TAKE.test(t)))));
/** One title, step, reason or memory. */
export const saysMedicine = (text: string, said = "") => goes(text, namesMedicine(said));
export type Sentence = { text: string; start: number; end: number };
const BULLET = /^\s*(?:(?:[-*•]|\d{1,3}[.)]|\[[ xX]?\])\s+)*/;
/**
 * The sentences of what a person typed, without bullets, and where they stand. A sentence ends with its line, and at
 * . ! ? before a space. Not after "Dr." and the like, and after "p.m." only when the next word has no small Latin letter.
 */
export function sentencesOf(text: string): Sentence[] {
  const out: Sentence[] = [];
  for (const { 0: line, index } of text.matchAll(/[^\r\n]+/g)) {
    let from = BULLET.exec(line)?.[0].length ?? 0;
    for (const { 0: mark, index: at } of line.matchAll(/(?<![.!?])[.!?]+(?=\s)|$/g)) {
      const before = line.slice(Math.max(from, at - 6), at);
      if (mark === "." && (/\b(?:[DM]rs?|Ms|St)$/i.test(before) || (/(?<!\p{L})[ap]\.?m$/iu.test(before) && /^\s+[a-z]/.test(line.slice(at + 1, at + 40))))) continue;
      const part = line.slice(from, at + mark.length);
      const start = index + from + part.search(/\S|$/);
      if (/[\p{L}\p{N}]/u.test(part)) out.push({ text: part.trim(), start, end: start + part.trim().length });
      from = at + mark.length;
    }
  }
  return out;
}

// ---------- the one thing a model may repeat: the person's own reminder ----------

/** The person asks Tempo to remind, add or write down. "Remember that I take it at 8" asks nothing. */
const ASKS = words("remind(?:er)?|add|put|plan|schedule|write|list|note", "להזכיר|תזכירי?|תזכורת|להוסיף|תוסיפי?|לכתוב|תכתוב|תכתבי|לרשום|תרשום|תרשמי");
const NOT = words("not|don't|never|no|without|avoid", "לא|אל|בלי");
const CLOCK = "one two three four five six seven eight nine ten eleven twelve אחת שתיים שלוש ארבע חמש שש שבע שמונה תשע עשר".split(" ");
/** Words that say nothing about a dose. Any other word that the person did not type makes the sentence go. */
const SMALL = new Set(
  "i i'll i've i'm will you your my me we the a an to of on in for that is are be been so and then please ok okay sure yes done got course great here here's there's remind reminder reminders set add added adding put plan schedule scheduled list note noted write written down day אני לך לי את של שלך שלי אפשר בטח בסדר כן הנה יום אזכיר אזכירה להזכיר תזכיר תזכירי תזכורת אוסיף הוספתי להוסיף תוסיף תוסיפי קבעתי רשמתי לכתוב תכתוב תכתבי לרשום תרשום תרשמי רשימה לרשימה ברשימה".split(" "),
);
/** The words that count, the hours as "@8", and what is said of the day. */
function core(text: string) {
  const days: string[] = [];
  const halves: string[] = [];
  const at = (hour: string, minutes = "") => {
    const n = CLOCK.includes(hour) ? (CLOCK.indexOf(hour) % 12) + 1 : Number(hour);
    if (n > 12) halves.push("pm");
    return ` @${n % 12}${Number(minutes) ? `:${minutes}` : ""} `;
  };
  const hour = `(\\d{1,2}|${CLOCK.join("|")})(?::(\\d\\d))?(?![\\p{L}\\d:])`;
  const t = plain(text.replace(BULLET, ""))
    // "You can take it" is a permission.
    .replace(/\bi can\b|\b(?:can|could|will|would) you\b/g, " ")
    .replace(/(\d{1,2})(:\d\d)? ?([ap])\.?m\b\.?/g, (_all, h: string, m = ":00", half: string) => (halves.push(`${half}m`), h + m))
    .replace(/\b(?:in the |at )?(?:evening|night)\b|\btonight\b|(?<!\p{L})בערב(?!\p{L})/gu, () => (halves.push("pm"), " "))
    .replace(/\b(?:in the )?morning\b|(?<!\p{L})בבוקר(?!\p{L})/gu, () => (halves.push("am"), " "))
    .replace(/\b(?:every|each) (?:single )?day\b|\bdaily\b|(?<!\p{L})(?:כל|בכל) יום(?!\p{L})/gu, () => (days.push("daily"), " "))
    .replace(/\b(?:today|tomorrow)\b|(?<!\p{L})(?:ל?היום|ל?מחר)(?!\p{L})/gu, (day) => (days.push(day), " "))
    .replace(new RegExp(`(?:\\b(?:at|for) |(?<!\\p{L})ב-? ?)${hour}`, "gu"), (_all, h: string, m?: string) => at(h, m))
    .replace(/(?<![\d@:])(\d{1,2}):(\d\d)(?!\d)/g, (_all, h: string, m: string) => at(h, m));
  const list = (t.match(/@?[\p{L}\d][\p{L}\d':]*/gu) ?? []).filter((w) => !SMALL.has(w)).map((w) => w.replace(/^[ושהבלכמ]+(?=\p{Script=Hebrew}{3})/u, ""));
  return { list, days, halves };
}
/**
 * Does a piece only say the person's own reminder again, with their hour and no other word? "I'll remind you to take
 * your pill at 8", after "Can you remind me to take my pill at 8?". Without the hour it must speak of a reminder.
 */
function reminders(said: string): (piece: string) => boolean {
  const line = (list: string[]) => ` ${list.join(" ")} `;
  const all = sentencesOf(said).map((s) => plain(s.text));
  // An amount that the person typed may come back in exactly their sentence.
  const typed = new Set(all.filter((t) => AMOUNT.test(t) && !t.endsWith("?")));
  const own = all.filter((t) => ASKS.test(t) && !NOT.test(t) && namesMedicine(t)).map((t) => {
    const { list, days, halves } = core(t);
    return { days, halves, lines: [line(list), line(list.map((w) => (namesMedicine(w) ? "it" : w)))] };
  });
  return (piece) => {
    const t = plain(piece);
    if (typed.has(t)) return true;
    const { list, days, halves } = own.length ? core(piece) : { list: [], days: [], halves: [] };
    const reminder = ASKS.test(t);
    if (!list.length || !(reminder || list.some((w) => w[0] === "@"))) return false;
    // "At 8 I'll remind you to take it": the hour may stand in front.
    const mine = [line(list), ...(list[0][0] === "@" ? [line([...list.slice(1), list[0]])] : [])];
    return own.some((o) =>
      (!o.halves.length || halves.every((x) => o.halves.includes(x))) &&
      (days.every((x) => o.days.includes(x)) || (reminder && !o.days.length)) &&
      o.lines.some((l) => mine.some((m) => l.includes(m))));
  };
}

/** A card is read as one text: "Medication" and "Now, with water" are one order. */
const CARD = /```openui[ \t]*\r?\n[\s\S]*?(?:```|$)/gi;
const MARK = /^\s*(?:>|[-*+•]\s|\d{1,3}[.)]\s|\|)/;
const ROW = /^\s*\|/;
const HEAD = /^\s*#{1,6}\s/;
const SENTENCE = /[\s\S]*?(?:[.!?…]["”')\]*_]*(?=\s|$)|$)\s*/g;
/** The fixed sentences, when a model says them itself. */
const OURS = new RegExp([DOSE_EN, DOSE_HE].map((s) => s.replace(/[.,]/g, "\\$&").replace("'", "['’]")).join("|"), "g");

/** The lines of a model's own text that may stay. */
function clean(answer: string, about: boolean, said: string): string[] {
  const repeats = reminders(said);
  const bad = (piece: string) => goes(piece, about) && !repeats(piece);
  // The same for a card: its texts that are the person's own reminder are set aside, and the rest is read as one.
  const cards: string[] = [];
  const read = (card: string) => {
    const rest = card.replace(/"((?:[^"\\]|\\.)*)"/g, (all, text: string) => (goes(text, about) && repeats(text) ? '""' : all));
    if (goes(rest, about) || (rest !== card && OTHERWISE.test(plain(rest)))) return "";
    return rest === card ? card : `\`\`\`\ue000${cards.push(card) - 1}:`;
  };
  // A card with our own sentence in it goes too, so the cards are read first.
  const text = answer.replace(CARD, read).replace(OURS, "");
  const whole = (l: string) => l.replace(/```\ue000(\d+):/g, (all, i: string) => cards[Number(i)] ?? all);
  const lines = text.split("\n");
  if (!goes(text, about)) return lines.map(whole);
  const kept: string[] = [];
  // What stands under a title or a "…:" that went, goes with it.
  let under: "" | "head" | "list" = "";
  for (let i = 0; i < lines.length; i++) {
    let unit = lines[i];
    const [head, mark] = [HEAD.test(unit), MARK.test(unit)];
    if (head || (under === "list" && !mark && unit.trim())) under = "";
    // A table is one thing. A sentence can go on in the next line.
    const goesOn = (next?: string) =>
      next?.trim() && (ROW.test(unit) ? ROW.test(next) : !head && !MARK.test(next) && !HEAD.test(next) && !next.includes("```") && !/[.!?:…]["”')*_]*\s*$/.test(lines[i]));
    while (unit.trim() && goesOn(lines[i + 1])) unit += `\n${lines[++i]}`;
    if (under && unit.trim()) continue;
    const left = head || mark ? (bad(unit) ? "" : unit) : (unit.match(SENTENCE) ?? []).filter((s) => !bad(s)).join("");
    if (left !== unit && head) under = "head";
    else if (left !== unit && /:\W*$/.test(unit)) under = "list";
    if (left === unit) kept.push(unit);
    else if (left.trim()) kept.push(left.trimEnd());
  }
  return kept.map(whole);
}

/** A text without what speaks of a medicine. Any other text comes back letter by letter. Empty: nothing is left. */
export function withoutMedicine(answer: string, { said = "", page }: Reading = {}): string {
  const about = namesMedicine(said) || namesMedicine(answer.replace(OURS, ""));
  // The person's own lines come first. They are taken out before anything is read, and put back as the page had them.
  // The same line, letter by letter, goes before one that only has other spaces at its end.
  const left = page ? page.split("\n") : [];
  const take = (fits: (own: string) => boolean) => (left.some(fits) ? left.splice(left.findIndex(fits), 1)[0] : undefined);
  const lines = answer.split("\n");
  const exact = lines.map((l) => take((own) => own === l));
  const mine = lines.map((l, i) => exact[i] ?? take((own) => own.trimEnd() === l.trimEnd()));
  const out: string[] = [];
  let fresh: string[] = [];
  for (let i = 0; i <= lines.length; i++) {
    if (i < lines.length && mine[i] === undefined) fresh.push(lines[i]);
    else {
      if (fresh.length) out.push(...clean(fresh.join("\n"), about, said));
      fresh = [];
      if (i < lines.length) out.push(mine[i] as string);
    }
  }
  const text = out.join("\n");
  if (text === answer) return answer;
  if (!/[\p{L}\p{N}]/u.test(text)) return "";
  return page === undefined ? text.replace(/\n{3,}/g, "\n\n").trim() : text;
}
