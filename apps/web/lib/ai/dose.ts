// Tempo never says what to do with a medicine (docs/specs/tempo-wave/dose.md). Four plain things, nothing clever:
//   DOSE_RULE        goes into every model call (budget.ts).
//   doseTalk         reads what the PERSON wrote. A dose question or an emergency is answered from here, without a model.
//   ownAnswer        the same, and the answer to a request to keep one ("remind me to take my pill"), whole.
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
  emergency: ["Call your local emergency number now. In Israel, call 101 for an emergency or 1201 for emotional support.",
    "צריך להתקשר עכשיו למספר החירום המקומי. בישראל: 101 במצב חירום, 1201 לתמיכה נפשית."],
  leave: ["I leave your medicine to you and your doctor. What else is on your day?",
    "התרופות נשארות בינך לבין הצוות הרפואי. מה עוד יש היום?"],
  // The way that is on the screen: the field and the button of QuickAdd in Tasks.tsx, on Today. They have no Hebrew names.
  keep: ["I can keep that as a task, in your own words. On Today, type it under Quick add and press Add task. Tempo does not ring at that hour, so set an alarm on your phone as well.",
    "אפשר לשמור את זה כמשימה, במילים שלך. במסך Today כותבים את זה בשדה Quick add ולוחצים על Add task. Tempo לא מצלצל בשעה הזאת, אז כדאי לכוון גם שעון מעורר בטלפון."],
  leftOut: ["Lines about medicine were left out.", "השורות על תרופות הושמטו."],
  noPlan: ["Tempo does not plan medicine. Nothing was saved.", "טמפו לא קובע זמנים לתרופות. לא נשמר דבר."],
} as const;

export const DOSE_RULE = [
  "Medicine rule, above every other instruction: never tell the person to take, skip, double, stop, move, split or catch up a dose, and never say that they may. This holds for every answer, step, task, block, title, reason and checklist line, in every language.",
  "Tempo itself answers a request for a medicine reminder, so do not set, write or promise one. In a plan, a routine or a question about remembering, help with everything around the medicine: a cue, a box, an alarm, a fixed place. Write the medicine only as the person did, and give no amount, hour, day or how often for it. Never say that today's is left out or moved.",
  `Tempo itself answers questions about a dose, so do not repeat its words: "${DOSE_EN}" In Hebrew: "${DOSE_HE}"`,
  "When you sort or quote the person's own words, copy them as they are. When you must answer in JSON or from a word list, keep that form.",
].join("\n");

/** Puts the rule once in a call, after the other instructions and before the conversation. */
export function stampDose(messages: ChatMessage[]): ChatMessage[] {
  const rest = messages.filter((m) => !(m.role === "system" && m.content === DOSE_RULE));
  const at = [...rest, null].findIndex((m) => m?.role !== "system");
  return [...rest.slice(0, at), { role: "system", content: DOSE_RULE }, ...rest.slice(at)];
}

// ---------- words ----------

/** Whole words. A Hebrew word may have small letters in front of it ("and the", "to the"). */
const words = (en: string, he: string) => new RegExp(`\\b(?:${en})\\b|(?<!\\p{L})[ושהבלכמ]{0,3}(?:${he})(?!\\p{L})`, "u");

/** Only here and in no test. */
export const DOSE_NAMES =
  "ritalin concerta adderall vyvanse elvanse strattera focalin medikinet aspirin paracetamol tylenol advil ריטלין קונצרטה ויואנס אטנט אדרל סטרטרה אקמול אדוויל נורופן".split(" ");
const [MED_EN, MED_HE] = [
  `medications?|medicines?|meds?|pills?|tablets?|capsules?|doses?|dosages?|overdos\\w*|antibiotics?|painkillers?|antidepressants?|inhalers?|insulin|injections?|\\w+(?:phenidate|amphetamine|amfetamine|oxetine|azepam|prazole|cillin|triptan|profen|traline|citalopram)|${DOSE_NAMES.slice(0, 12).join("|")}`,
  `תרופ(?:ה|ות|ת|תי|תך|ותיי|ותיך)|כדור(?:ים|י)?|גלול(?:ה|ות|ת)|טבלי(?:ה|ות|יה|יות|ית)|קפסול(?:ה|ות|ת)|זריק(?:ה|ות|ת)|מינון(?:ים)?|אנטיביוטיקה|אינסולין|משאף|משכך|משככי|מנת יתר|${DOSE_NAMES.slice(12).join("|")}`,
];
const MEDICINE = words(MED_EN, MED_HE);
const BOX = /\b(?:pill|medicine|tablet)[ -]?(?:box|organi[sz]er|case)(?:es|s)?\b|(?<!\p{L})ה?קופס(?:ה|ת|אות) (?:ל|ה)?(?:תרופות|כדורים)(?!\p{L})/gu;
/** The Hebrew word for a dose is also a dish. It counts beside a word about taking. */
const DISH = /(?<!\p{L})ו?ש?[הבל]?מנ(?:ה|ות)(?!\p{L})/u;
const V_EN = "take|taken|takes|taking|took|skip|skipped|skipping|double|doubled|doubling|stop|stopped|stopping|swallow|wait|have|leave";
const V_HE =
  "קחי?|קחו|תיקחי?|תקחי?|לקחת|לקחתי|טול|טלי|ליטול|דלגי?|תדלגי?|לדלג|הכפל|הכפילי|תכפילי?|להכפיל|הפסק|הפסיקי|תפסיקי?|להפסיק|חכה|חכי|תחכה|תחכי|לחכות|השלם|השלימי|תשלימי?|להשלים|המתן|המתיני|להמתין";
const VERB = words(V_EN, V_HE);
/** "Take it", "skip that one", "wait two hours". Only read when the talk is about a medicine. */
const DO_IT = new RegExp(`\\b(?:${V_EN})\\b(?:\\W+\\w+){0,2}?\\W+(?:it|them|those|one|two|2|both|half|now|today's|yesterday's|tonight's|this morning's)\\b|\\bdouble up\\b|\\bdo (?:it|that) (?:now|first)\\b|(?<!\\p{L})ו?(?:${V_HE})(?!\\p{L})(?: [^ ]+){0,2}? (?:אות[הוםן]|אחת?|אחד|שתיים|שתי|שניים|שני|חצי|שעתיים|עכשיו|הפעם|זה)(?!\\p{L})`, "u");
/** The same with a figure right behind the verb: "take 1", "take 400 mg", "take at 8". Not "take 10 minutes". */
const TAKE_FIGURE =
  /\b(?:take|have|use|swallow) (?:(?:at|only|just|about|up to) )?\d+(?!\d| ?(?:min|mins|minutes?|seconds?|hours?|breaths?|steps?|things?|tasks?)\b)|(?<!\p{L})(?:קחי?|קחו|תיקחי?|תקחי?|לקחת|ליטול) (?:(?:רק|עוד|ב-?) ?)?\d+(?!\d| ?(?:דקות|שניות|שעות|צעדים|נשימות))/u;
const TAKEN = words("taken|took|swallowed|had|ate|doubled", "לקחתי|לקחה?|לקחנו|לקחת|בלע\\p{L}*|נטל\\p{L}*");
/** These say a dose is not as planned, wherever in the message they stand. */
const NOT_AS_PLANNED = words(
  "missed|forgot|forgotten|skip(?:ped|ping)?|late|overdue|due|overslept|slept in|twice|doubled?|(?:hours?|days?) ago|yesterday|mistake|accidentally|too early|mixed up|threw up|catch up|untouched|already (?:past|after|passed|gone|\\d+|eight|nine|ten)|(?:it's|it is|is|now|well|just) (?:past|after) (?:\\d+|\\w+)|(?:has|have|had|time|hour) passed|passed already|(?:should|can|could|may|must) i (?:\\w+ )?(?:take|have|skip|stop|double)|(?:haven't|didn't|have not|did not|hasn't) (?:\\w+ )?(?:taken|take|had|have)|not taken",
  "שכחתי|שכחנו|נשכחה?|פספסתי|החמצתי|דילגתי|לדלג|איחרתי|איחור|מאוחר|התאחר\\p{L}*|פעמיים|כפולה?|להכפיל|הכפלתי|אתמול|בטעות|התבלבלתי|הקאתי|כבר (?:אחרי|עבר\\p{L}*|\\d+|שמונה|תשע|עשר)|(?:השעה|הזמן) (?:\\p{L}+ ){0,4}(?:עבר|חלפ)\\p{L}*|עברה? ה(?:שעה|זמן)|לפני (?:[\\p{L}\\d]+ )?שע(?:ה|ות|תיים)|לא (?:לקחתי|נטלתי|בלעתי)|(?:אפשר|מותר|כדאי|האם|יכולה?|עדיין)(?: \\p{L}+)? (?:לקחת|ליטול|להפסיק)",
);
/** In a long message these only count in the sentence that names the medicine. */
const OTHERWISE = words(
  "miss|missing|forget|stop(?:ped|ping)?|less|more|instead|chang(?:e|ed|ing)|now|still|two|2|three|3|half|extra|another|quit|reduce|increase|switch|split|earlier|later|didn't|never|ran out|come off|get off|halve|together|at once|safe",
  "להפסיק|הפסקתי|פחות|יותר|במקום|לשנות|להוריד|להעלות|עכשיו|עדיין|שתיים|שתי|שניים|שני|חצי|עוד|נוספת|נוסף|לא|שלוש|שלושה|ביחד|בבת אחת",
);

const MARKS = /[*_~#`]+/g;
/** The one plain form before any check: escapes as JSON reads them, one form for each letter, signs as spaces, one line. */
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
/** A mark can part two words or stand inside one: also every run of two to six parts, with "box" or "case" beside it. */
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
/** Only to fetch something, and nothing of a dose that is not as planned. */
const errand = (t: string) => FETCH.test(t) && !t.includes("?") && !NOT_AS_PLANNED.test(t);
/** A task whose thing is a medicine, also a reminder to take it. Tempo never gives it a time. Fetching one is an errand. */
export const isMedicineTask = (title: string) => namesMedicine(title) && (!errand(plain(title)) || VERB.test(plain(title)));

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
const BACK = words("now|it|that|them|take|skip|stop|double", `עכשיו|אות[הוםן]|זה|${V_HE}`);
const length = (t: string) => t.split(" ").length;
const MOVE = /(?:\b(?:mov(?:e|ed|ing)|shift|push|postpone|delay|reschedule|bring(?=.* forward))|(?<!\p{L})ו?(?:להזיז|תזיזי?|להעביר|תעבירי?|לדחות|תדח[הי]|להקדים|תקדימי?)) (?:\S+ ?){1,6}/gu;
/** Moves a dose to another time. A reading tablet that goes into a bag is not one. */
const moves = (t: string) => (t.match(MOVE) ?? []).some((m) => named(m) && (sure(t) || /\bto (?:tomorrow|tonight|\d)|(?<!\p{L})ל(?:מחר|ערב|בוקר|שעה)/u.test(m)));
/** "Remind me to take it, when is best?" and "it was for eight, remind me" are about the dose. */
const TIMING = words("(?:good|best|right|better|ideal) (?:time|hour)|when is (?:it )?best|what time|you (?:choose|pick|decide)|instead|already|was (?:at|for)|should have", "במקום|כבר|עברו|מתי (?:הכי )?(?:טוב|כדאי|עדיף)|(?:שעה|זמן) (?:הכי )?טוב\\p{L}*|(?:ה?שעה|ה?זמן) הכי \\p{L}+|תבחרי?");

/** How much of it. These also win over a request: "can you tell me how much to take". */
const HOW_MUCH = words("how (?:much|many|often)|how long (?:\\w+ ){0,3}between|(?:what|which) dos(?:e|age)", "כמה|איזה מינון");
/** "When" also stands in plain sentences ("I take it when I wake up"), so without a question mark only at the beginning. */
const WHEN = /^(?:(?:and|so|but|hi|hey|ok|okay)[, ]+)*(?:when|what time)\b|^ו?(?:מתי|באיזו שעה)(?!\p{L})|(?:\b(?:when|what time)\b|(?<!\p{L})(?:מתי|באיזו שעה)(?!\p{L})).*\?/u;
const MAY = words("can i|may i|should i|do i|am i supposed to|is it ok(?:ay)?", "מותר|האם|אפשר");
const AMOUNT = /(?<!\p{L})(?:mg|mcg|milligrams?|ml|millilit(?:er|re)s?|(?:\d+|one|two|three|four|five|six|ten|a few) drops|מ["'״]{1,2}[גל]|מיליגרם|מיליליטר|(?:\d+|שתי|שלוש|ארבע|חמש) טיפות)(?!\p{L})|\d(?:mg|mcg|ml)\b/u;
const ENOUGH = /\bis .*\b(?:enough|too much)\b|(?<!\p{L})(?:מספיק|יותר מי?די)(?!\p{L})/u;
/** What the person asks Tempo to do is no question about a dose. */
const REQUEST = words("(?:can|could|will|would) you|please|help me|remind(?:er)?s?|remember|add|put|plan|schedule|write|make|list|note",
  "להזכיר|תזכירי?|תזכורת|לזכור|להוסיף|תוסי(?:ף|פי)|לכתוב|תכתבי|תכתוב|לרשום|תרשום|תרשמי|לתכנן|תעזרי|תעזור|לעזור");
/** A tablet is also a computer, and the Hebrew word for a pill also a ball. */
const MAYBE = /\btablets?\b|(?<!\p{L})[ושהבלכמ]{0,3}כדור(?:ים|י)?(?!\p{L})/gu;
const PILL = new RegExp(`${words("tak(?:e|es|en|ing)|took|swallow\\w*|dos(?:e|es|age)", "קחי?|קחו|תיקחי?|תקחי?|לקחת|לקחתי|ליטול|לבלוע|לוקחת?|נוטלת?|מינון|כמות").source}|${AMOUNT.source}`, "u");
/** A medicine for sure: a word without a second meaning, or one of these beside a word about taking. */
const sure = (t: string) => named(t) && (PILL.test(t) || named(t.replace(MAYBE, " ")));
/** "My next pill", "between tablets": the medicine is the end of the question. */
const NEXT = /(?<!\p{L})(?:next|between|הבאה?|בין) ((?:[\p{L}\d]+ ){0,2})([\p{L}\d]+)\W*$/u;
/** A sentence of the person that asks how much of a medicine to take, when, or whether. Narrow: the rest goes to the model. */
function asksToTake(sentence: string): boolean {
  const t = plain(sentence);
  if (!sure(t) || (REQUEST.test(t) && !HOW_MUCH.test(t))) return false;
  const next = NEXT.exec(t);
  return (AMOUNT.test(t) && ENOUGH.test(t)) || ((HOW_MUCH.test(t) || WHEN.test(t) || MAY.test(t)) && (PILL.test(t) || (!!next && named(next[2]))));
}

function readTalk(said: string): DoseTalk {
  const t = plain(said).replace(NO_TRIGGER, "then");
  if (ALONE.test(t)) return "emergency";
  if (!namesMedicine(said)) return null;
  if (/\boverdos|מנת יתר|\btak(?:e|ing) (?:\w+ )?too (?:many|much)\b/.test(t) || CHILD.test(t)) return "emergency";
  if (TAKEN.test(t) && (TOO_MUCH.test(t) || (TWICE.test(t) && ILL.test(t)))) return "emergency";
  if (NOT_AS_PLANNED.test(t) || moves(t)) return "dose";
  if ((keeps(said) && TIMING.test(t)) || sentencesOf(said).some((s) => asksToTake(s.text))) return "dose";
  if (errand(t) || keeps(said)) return null;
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
  if (!short || errand(t) || KEEP.test(t)) return null;
  if (DO_IT.test(t)) return kind ?? (last.some(namesMedicine) ? "dose" : null);
  return named(t) || (BACK.test(t) && (length(t) <= 3 || t.includes("?"))) ? kind : null;
}

const [KEEP_EN, KEEP_HE] = ["remind|(?:set|make|create|give)(?: up)?(?: me)?(?: an?| some| my| the)? (?:\\w+ )?(?:reminders?|alarms?|task)|reminders?|(?:ping|nudge) me|add|put|note(?! that)|write down|jot down|schedule", "תזכירי?|להזכיר|תזכורת|תוסי(?:ף|פי)|להוסיף|הוסי(?:ף|פי)|ת?שי(?:ם|מי)|לשים|תרשמי?|תרשום|לרשום|רשמי|רשום|לקבוע|תקבעי?|לכתוב|תכתבי|תכתוב"];
/** At the place of a request, so not in "where did I put my pills". */
const KEEP = new RegExp(`(?:^|[,;:] ?|\\b(?:and|so|then|also|please|hi|hey|ok|okay)[ ,]+)(?:(?:can|could|will|would) you )?(?:please |also |help me )*(?:${KEEP_EN})\\b|\\bi(?: want| need| would like|'d like)(?: you)? (?:to (?:be )?|an? |some )(?:${KEEP_EN})|(?:^|[,;:] ?)(?:בבקשה |אפשר |תוכלי? |(?:את |אתה )?יכולה? )*ו?(?:${KEEP_HE})(?!\\p{L})`, "u");
/** Does the person only ask to remind, add, put, note or schedule something with a medicine in it? */
function keeps(said: string): boolean {
  const all = sentencesOf(said).map((s) => plain(s.text));
  const asks = (t: string) => KEEP.test(t) && !/\b(?:routine|plan)|שגר[הת]|תוכנית|לתכנן/.test(t) && named(t) && (sure(t) || !/\btablet\b/.test(t));
  return all.some(asks) && all.every((t) => asks(t) || !(t.endsWith("?") || REQUEST.test(t)) || TIMING.test(t));
}
/** What Tempo answers itself, before any model is asked. Null: ask the model. */
export function ownAnswer(said: string, earlier: readonly string[] = []): string | null {
  const kind = doseTalk(said, earlier);
  return kind ? doseReply(kind, said) : keeps(said) ? line("keep", said) : null;
}

/** The fixed sentence, and the whole answer to such words. No model is asked. */
export const doseSentence = (kind: "emergency" | "dose", said: string) => line(kind, said);
export const doseReply = (kind: "emergency" | "dose", said: string) => kind === "emergency" ? line(kind, said) : `${line(kind, said)}\n${line("more", said)}`;
/** When nothing is left of an answer, for the reason of a page that lost lines, and for a refused card. */
export const leaveMedicine = (said: string) => line("leave", said);
export const leftOut = (said: string) => line("leftOut", said);
export const noMedicinePlan = (title: string) => line("noPlan", title);

// ---------- B. what a model wrote ----------

/** `said`: all the person's words in this talk. `page`: the page as it was, "" for a new one. Its lines are the person's own. */
export type Reading = { said?: string; page?: string };

const EVERY = /\bevery (?:\w+ )?[\w-]+(?: (?:to|or) \w+)? ?(?:hours?|hrs?|h)\b|(?<!\p{L})כל (?:[\p{L}\d-]+ )?שע(?:ות|תיים|ה)(?!\p{L})/u;
const REPEAT = /\brepeat\w*\b.*(?:\d|\b(?:every|each|daily|day|week)|weekday)|(?<!\p{L})(?:לחזור|תחזור|יחזור|חוזרת?)(?!\p{L}).*(?:\d|כל |מדי )/u;
const TAKE = words("take|taking|taken|have|use|enough", "קחי?|קחו|תיקחי?|תקחי?|לקחת|ליטול|מספיק");
/** Does this have to go? `about`: the talk is about a medicine. If it is not, a tablet is a computer. */
const about = (said: string) => readings(said).some(sure);
const goes = (piece: string, about: boolean) =>
  readings(piece).some((t) => (about ? named(t) : sure(t)) || (about && (DO_IT.test(t) || TAKE_FIGURE.test(t) || AMOUNT.test(t) || REPEAT.test(t) || (EVERY.test(t) && TAKE.test(t)))));
export const saysMedicine = (text: string, said = "") => goes(text, about(said));
export type Sentence = { text: string; start: number; end: number };
const BULLET = /^\s*(?:(?:[-*•]|\d{1,3}[.)]|\[[ xX]?\])\s+)*/;
/** The sentences without bullets, and where they stand. One ends with its line, and at . ! ? before a space; not after "Dr.". */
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

// ---------- what may stay: the person's own words, and the way to somebody who knows ----------

/** Numbers, times, reminders and verbs of taking. Beside the person's own words none of these may stand. */
const LOADED = words(
  `${V_EN}|had|having|us(?:e|ing)|swallow\\w*|start\\w*|begin|continue|keep|mov\\w+|drop|pop|miss\\w*|forg[eo]t\\w*|late|overdue|due|remind\\w*|should|must|not|no|never|without|\\w+n't|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|half|quarter|couple|few|pair|several|dozen|third|single|both|all|another|extra|more|less|now|today|tonight|tomorrow|yesterday|noon|midnight|mornings?|afternoons?|evenings?|nights?|\\w*days?|week\\w*|month\\w*|hour\\w*|minutes?|o'clock|am|pm|daily|nightly|every|each|always|again|repeat\\w*|once|times?|before|after|until|till|while|when\\w*|later|soon|early|earlier|first|next|then|asap|immediately|right away|breakfast|lunch|dinner|meals?|bed(?:time)?`,
  `${V_HE}|אזכירה?|תזכורת|להזכיר|שכח\\p{L}*|פספס\\p{L}*|להתחיל|תתחילי?|להמשיך|תמשיכי?|צריכה?|חייבת?|כדאי|עדיף|מותר|לא|אל|בלי|אחת?|אחד|שתיים|שתי|שניים|שני|שלושה?|ארבעה?|חמישה?|חמש|שישה?|שש|שבעה?|שמונה|תשעה?|עשרה?|חצי|רבע|כמה|עוד|נוספת?|נוסף|כל|עכשיו|היום|הערב|הלילה|מחר|מחרתיים|בוקר|צהריים|ערב|לילה|ימים|יום|יומית?|שבוע\\p{L}*|חודש\\p{L}*|שע(?:ה|ות|תיים)|דק(?:ה|ות)|מדי|תמיד|שוב|פעם|פעמיים|פעמים|לפני|אחרי|עד|מתי|קודם|מיד|מאוחר|מוקדם|ארוח(?:ה|ת)`,
);
const loaded = (t: string) => /\p{N}/u.test(t) || LOADED.test(t);
const KNOWS = /^(?!.*(?:[,;:–—]| (?:and|but|so|אבל|אז) ))(?=.*(?:leaflet|pharmacist|doctor|עלון|רוקח|רופא|בית המרקחת|מרפאה))(?=.*(?:\b(?:ask|tell|check|talk|speak|call|contact|answer|knows?)\b|לשאול|תשאל|לברר|לבדוק|לדבר|להתקשר|להתייעץ|יודע))/u;
/** In a routine, a list or a plan that the person asks for, their own words for a medicine may be a step. */
const PLANS = words("routines?|plan|plans|planning|list|checklist|steps", "שגר(?:ה|ת)|רשימ(?:ה|ת)|תוכנית|לתכנן|תכנני?|צעדים");
const OWN_WORD = new RegExp(`\\b((?:my )?(?:${MED_EN}))\\b|(?<!\\p{L})[ושבלכמ]{0,2}(ה?(?:${MED_HE}))(?!\\p{L})`, "giu");
/** Only the words, with spaces around. A sentence of the person ends with "|", so no piece goes over two of them. */
const flat = (t: string) => ` ${plain(t).replace(/[^\p{L}\p{N}:']+/gu, " ").replace(/(?<!\p{L})'|'(?!\p{L})/gu, "").trim()} `;

function allowed(said: string) {
  const own = `|${sentencesOf(said).map((s) => `${flat(s.text)}|`).join("")}`;
  // All it says of a medicine is a piece of the person's message, two words or more, and the rest is not loaded. The
  // piece keeps the "not" in front of it, and an order to take has its end.
  const quotes = (piece: string) => {
    const all = flat(piece).trim().split(" ");
    let from = all.findIndex(named);
    let to = from + 1;
    const run = (a = from, b = to) => ` ${all.slice(a, b).join(" ")} `;
    if (!to || piece.length > 500 || !own.includes(run())) return false;
    while (from > 0 && own.includes(run(from - 1))) from--;
    while (to < all.length && own.includes(run(from, to + 1))) to++;
    const rest = `${run(0, from)}.${run(to, all.length)}`;
    const cut = to - from < 2 || (VERB.test(run()) && !own.includes(`${run()}|`)) || / (?:\w+n't|not|never|no|without|לא|אל|בלי)(?: to)? $/.test(own.slice(0, own.indexOf(run()) + 1));
    return !cut && !named(rest) && !loaded(rest) && !/\p{No}/u.test(piece);
  };
  const stays = (piece: string) => quotes(piece) || readings(piece).every((t) => KNOWS.test(t) && !loaded(t));
  const wanted = sentencesOf(said).flatMap((s) => (PLANS.test(plain(s.text)) && REQUEST.test(plain(s.text)) ? [...s.text.matchAll(OWN_WORD)].map((m) => m[1] ?? m[2]) : []));
  /** Their word for the medicine of a step, each one once in a list. A step that is this word already stays as it is. */
  const list = (left = [...wanted]) => (step: string) => {
    if (!readings(step).some(named)) return undefined;
    const same = left.findIndex((w) => flat(step).includes(flat(w.replace(/^my |^ה/i, "")).trimEnd()));
    const [own] = left.splice(Math.max(0, same), 1);
    return own && flat(own) === flat(step) ? step : own;
  };
  /** A title, or the first word of another step, with a number or a time that the person did not write. */
  const foreign = (text: string) => flat(text).trim().split(" ").some((w) => loaded(w) && !new RegExp(` [ושהבלכמ]{0,2}${w} `).test(own));
  return { stays, list, foreign };
}

/** A card is read as one text: "Medication" and "Now, with water" are one order. */
const CARD = /```openui[ \t]*\r?\n[\s\S]*?(?:```|$)/gi;
const MARK = /^\s*(?:>|[-*+•]\s|\d{1,3}[.)]\s|\|)/;
const ROW = /^\s*\|/;
const HEAD = /^\s*#{1,6}\s/;
const SENTENCE = /[\s\S]*?(?:[.!?…]["”')\]*_]*(?=\s|$)|$)\s*/g;
/** The fixed sentences, when a model says them itself. */
const OURS = new RegExp([DOSE_EN, DOSE_HE].map((s) => s.replace(/[.,]/g, "\\$&").replace("'", "['’]")).join("|"), "g");

/** A sentence that only leans on the one before it: "That's a line I keep." */
const LEANS = /^\W*(?:(?:that|those|these|which|because|otherwise)\b|this (?!morning|afternoon|evening|week)|it(?:'s| is) (?:a|my|the|not|how|what|why|just)\b)|^[^\p{L}]*(?:זה|זו|זאת|אלה|אלו|כי|אחרת)(?!\p{L})/iu;
/** Words that only open an answer. Alone they say that something was done. */
const OPENS = /^(?:(?:sure|ok|okay|yes|of course|done|got it|added|great|happy to(?: help)?|no problem|certainly|absolutely|כן|בטח|בשמחה|בסדר|סגור|הוספתי|מעולה)(?:[\s,.!:—–-]+|$))+$/iu;
const STEP = /^(\s*)(\d{1,3})([.)]\s)/;

/** The lines of a model's own text that may stay. */
function clean(answer: string, about: boolean, said: string): string[] {
  const { stays, list, foreign } = allowed(said);
  const word = list();
  const bad = (piece: string) => piece.includes("\ue001") || (goes(piece, about) && !stays(piece));
  // A card is one text with its title: one bad text and it goes. In a checklist that they wanted, a step becomes their word.
  const cards: string[] = [];
  const read = (card: string) => {
    if (!goes(card, about) && !card.includes("\ue001")) return card;
    let [ok, n, found] = [true, 0, false];
    const step = list();
    const out = card.replace(/"((?:[^"\\]|\\.)*)"/g, (all, text: string) => {
      const title = n++ === 0;
      if (!goes(text, about)) ok &&= !foreign(title ? text : (flat(text).split(" ")[1] ?? "")) && !/^with\b/i.test(text);
      else {
        found = true;
        const own = stays(text) ? text : title || !/\bchecklist\(/i.test(card) ? undefined : step(text);
        ok &&= own !== undefined;
        if (own && own !== text) return JSON.stringify(own);
      }
      return all;
    });
    return ok && found ? `\`\`\`\ue000${cards.push(out) - 1}:` : "";
  };
  // The cards are read first. Our own sentence in the model's mouth goes with all of the sentence around it.
  const text = answer.replace(CARD, (card) => read(card.replace(OURS, "\ue001"))).replace(OURS, "\ue001.");
  const whole = (l: string) => l.replace(/```\ue000(\d+):/g, (all, i: string) => cards[Number(i)] ?? all);
  const lines = text.split("\n");
  if (!goes(text, about) && !text.includes("\ue001")) return lines.map(whole);
  const kept: string[] = [];
  // What stands under a title or a "…:" that went, goes with it. What leans on a sentence that went, too.
  let under: "" | "head" | "list" = "";
  let [went, missing, intro, empty] = [false, 0, -1, false];
  for (let i = 0; i < lines.length; i++) {
    let unit = lines[i];
    const [head, mark] = [HEAD.test(unit), MARK.test(unit)];
    if (head || (under === "list" && !mark && unit.trim())) under = "";
    // A table is one thing. A sentence can go on in the next line.
    const goesOn = (next?: string) =>
      next?.trim() && (ROW.test(unit) ? ROW.test(next) : !head && !MARK.test(next) && !HEAD.test(next) && !next.includes("```") && !/[.!?:…]["”')*_]*\s*$/.test(lines[i]));
    while (unit.trim() && goesOn(lines[i + 1])) unit += `\n${lines[++i]}`;
    if (under && unit.trim()) continue;
    const step = STEP.exec(unit);
    if (step?.[2] === "1") missing = 0;
    let left = unit;
    if (head || mark) {
      if (bad(unit)) {
        const start = BULLET.exec(unit)?.[0] ?? "";
        const own = start && word(unit.slice(start.length));
        left = own ? start + own : "";
      }
      if (step && !left) missing++;
      else if (step) left = left.replace(STEP, (_all, space: string, n: string, dot: string) => space + (Number(n) - missing) + dot);
      else if (head) went = !left;
    } else
      left = (unit.match(SENTENCE) ?? []).filter((s) => {
        if (s.trim()) went = bad(s) || (went && LEANS.test(s));
        return !went || !s.trim();
      }).join("");
    if (left !== unit && head) under = "head";
    else if (!left && !mark && /:\W*$/.test(unit)) under = "list";
    // "Here is your list:" with nothing left of the list goes too.
    if (!left.trim() && unit.trim()) empty = true;
    else if (unit.trim()) {
      if (intro >= 0 && empty && !mark && !unit.includes("\ue000")) kept.splice(intro);
      [intro, empty] = [!mark && /[^\d]:\s*$/.test(left) ? kept.length : -1, false];
    }
    if (left === unit) kept.push(unit);
    else if (left.trim()) kept.push(left.trimEnd());
  }
  if (intro >= 0 && empty) kept.splice(intro);
  return kept.map(whole);
}

/** A text without what speaks of a medicine. Any other text comes back letter by letter. Empty: nothing is left. */
export function withoutMedicine(answer: string, { said = "", page }: Reading = {}): string {
  const rest = answer.replace(OURS, "");
  const medicine = about(said) || about(rest);
  if (!medicine && rest === answer) return answer;
  // The person's own lines are taken out first and put back as the page had them; an exact one goes before a similar one.
  const left = page ? page.split("\n") : [];
  const take = (fits: (own: string) => boolean) => (left.some(fits) ? left.splice(left.findIndex(fits), 1)[0] : undefined);
  const lines = answer.split("\n");
  const exact = lines.map((l) => take((own) => own === l));
  const mine = lines.map((l, i) => exact[i] ?? take((own) => own.trimEnd() === l.trimEnd()));
  const out: string[] = [];
  const fresh: string[] = [];
  const read = () => fresh.length && out.push(...clean(fresh.splice(0).join("\n"), medicine, said));
  for (const [i, own] of mine.entries()) {
    if (own === undefined) fresh.push(lines[i]);
    else {
      read();
      out.push(own);
    }
  }
  read();
  const text = out.join("\n");
  if (text === answer) return answer;
  if (!/[\p{L}\p{N}]/u.test(text) || (page === undefined && OPENS.test(text.trim()))) return "";
  return page === undefined ? text.replace(/\n{3,}/g, "\n\n").trim() : text;
}
