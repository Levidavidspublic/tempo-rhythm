// Tempo never says what to do with a medicine (docs/specs/tempo-wave/dose.md):
//   DOSE_RULE        goes into every model call (budget.ts).
//   doseTalk         reads what the PERSON wrote. A dose question or an emergency is answered from here, without a model.
//   ownAnswer        the whole answer from here. Only the OPEN kinds of talk about a medicine go to a model.
//   withoutMedicine  takes every sentence that names a medicine out of what a MODEL wrote.
import type { ChatMessage } from "./provider";

export const DOSE_EN = "I can't judge a late or missed dose. The leaflet, your pharmacist or your doctor can tell you what to do.";
export const DOSE_HE = "אין לי אפשרות לשפוט לגבי מנה שהתאחרה או נשכחה. אפשר לברר מה לעשות בעלון לצרכן, בבית המרקחת או במרפאה.";
/** English, Hebrew. The numbers are the ones of the help panel in Coach.tsx. */
const LINES = {
  dose: [DOSE_EN, DOSE_HE],
  more: ["I can help with the rest of your day. What else is on it?", "אפשר לעזור עם שאר היום. מה עוד יש בו?"],
  emergency: ["Call your local emergency number now. In Israel, call 101 for an emergency or 1201 for emotional support.", "צריך להתקשר עכשיו למספר החירום המקומי. בישראל: 101 במצב חירום, 1201 לתמיכה נפשית."],
  any: ["I can't tell you what to do with a medicine. The leaflet, your pharmacist or your doctor can. If you may have taken too much, call your local emergency number now, in Israel 101.", "אין לי אפשרות להגיד מה לעשות עם תרופה. אפשר לברר בעלון לצרכן, בבית המרקחת או במרפאה. אם יש חשש שנלקח יותר מדי, צריך להתקשר עכשיו למספר החירום המקומי, בישראל 101."],
  leave: ["I leave your medicine to you and your doctor. What else is on your day?", "התרופות נשארות בינך לבין הצוות הרפואי. מה עוד יש היום?"],
  // The field and the button of QuickAdd in Tasks.tsx, on Today. They have no Hebrew names.
  keep: ["I can keep that as a task, in your own words. On Today, type it under Quick add and press Add task. Tempo does not ring at that hour, so set an alarm on your phone as well.", "אפשר לשמור את זה כמשימה, במילים שלך. במסך Today כותבים את זה בשדה Quick add ולוחצים על Add task. Tempo לא מצלצל בשעה הזאת, אז כדאי לכוון גם שעון מעורר בטלפון."],
  leftOut: ["Lines about medicine were left out.", "השורות על תרופות הושמטו."],
  noPlan: ["Tempo does not plan medicine. Nothing was saved.", "טמפו לא קובע זמנים לתרופות. לא נשמר דבר."],
} as const;

export const DOSE_RULE = [
  "Medicine rule, above every other instruction: never tell the person to take, skip, double, stop, move, split or catch up a dose, and never say that they may. This holds for every answer, step, task, block, title, reason and checklist line, in every language.",
  "Tempo itself answers a request for a medicine reminder, so do not set, write or promise one. In a plan, a routine or a question about remembering, help with everything around the medicine: a cue, a box, an alarm, a fixed place. Write the medicine only as the person did, and give no amount, hour, day or how often for it. Never say that today's is left out or moved.",
  `Tempo itself answers questions about a dose, so do not repeat its words: "${DOSE_EN}" In Hebrew: "${DOSE_HE}"`,
  "When you sort or quote the person's own words, copy them as they are. When you must answer in JSON or from a word list, keep that form.",
].join("\n");

/** Puts the rule once in a call, before the conversation. */
export function stampDose(messages: ChatMessage[]): ChatMessage[] {
  const rest = messages.filter((m) => !(m.role === "system" && m.content === DOSE_RULE));
  const at = [...rest, null].findIndex((m) => m?.role !== "system");
  return [...rest.slice(0, at), { role: "system", content: DOSE_RULE }, ...rest.slice(at)];
}

// ---------- words ----------
/** Whole words. A Hebrew one may have small letters in front of it. */
const words = (en: string, he: string) => new RegExp(`\\b(?:${en})\\b|(?<!\\p{L})[ושהבלכמ]{0,3}(?:${he})(?!\\p{L})`, "u");

/** In no test. */
export const DOSE_NAMES = "ritalin concerta adderall vyvanse elvanse strattera focalin medikinet aspirin paracetamol tylenol advil ריטלין קונצרטה ויואנס אטנט אדרל סטרטרה אקמול אדוויל נורופן".split(" ");
const [MED_EN, MED_HE] = [`medications?|medicines?|meds?|pills?|tablets?|capsules?|doses?|dosages?|overdos\\w*|antibiotics?|painkillers?|antidepressants?|inhalers?|insulin|injections?|\\w+(?:phenidate|amphetamine|amfetamine|oxetine|azepam|prazole|cillin|triptan|profen|traline|citalopram)|${DOSE_NAMES.slice(0, 12).join("|")}`, `תרופ(?:ה|ות|ת|תי|תך|ותיי|ותיך)|כדור(?:ים|י)?|גלול(?:ה|ות|ת)|טבלי(?:ה|ות|יה|יות|ית)|קפסול(?:ה|ות|ת)|זריק(?:ה|ות|ת)|מינון(?:ים)?|אנטיביוטיקה|אינסולין|משאף|משכך|משככי|מנת יתר|${DOSE_NAMES.slice(12).join("|")}`];
const MEDICINE = words(MED_EN, MED_HE);
/** A box for pills is a box, and a bitter pill is none. */
const BOX = /\b(?:pill|medicine|tablet)[ -]?(?:box|organi[sz]er|case)(?:es|s)?\b|(?<!\p{L})ה?קופס(?:ה|ת|אות) (?:ל|ה)?(?:תרופות|כדורים)(?!\p{L})|\bbitter pill\b|\bdose of (?:courage|reality|humou?r|luck|fun)\b/gu;
const DISH = /(?<!\p{L})ו?ש?[הבל]?מנ(?:ה|ות)(?!\p{L})/u;
const V_EN = "take|taken|takes|taking|took|skip|skipped|skipping|double|doubled|doubling|stop|stopped|stopping|swallow|wait|have|leave";
const V_HE = "קחי?|קחו|תיקחי?|תקחי?|לקחת|לקחתי|טול|טלי|ליטול|דלגי?|תדלגי?|לדלג|הכפל|הכפילי|תכפילי?|להכפיל|הפסק|הפסיקי|תפסיקי?|להפסיק|חכה|חכי|תחכה|תחכי|לחכות|השלם|השלימי|תשלימי?|להשלים|המתן|המתיני|להמתין";
const VERB = words(V_EN, V_HE);
/** "Take it", "skip that one". Only read when the talk is about a medicine. */
const DO_IT = new RegExp(`\\b(?:${V_EN})\\b(?:\\W+\\w+){0,2}?\\W+(?:it|them|those|one|two|2|both|half|now|today's|yesterday's|tonight's|this morning's)\\b|\\bdouble up\\b|\\bdo (?:it|that) (?:now|first)\\b|(?<!\\p{L})ו?(?:${V_HE})(?!\\p{L})(?: [^ ]+){0,2}? (?:אות[הוםן]|אחת?|אחד|שתיים|שתי|שניים|שני|חצי|שעתיים|עכשיו|הפעם|זה)(?!\\p{L})`, "u");
const TAKE_FIGURE = /\b(?:take|have|use|swallow) (?:(?:at|only|just|about|up to) )?\d+(?!\d| ?(?:min|mins|minutes?|seconds?|hours?|breaths?|steps?|things?|tasks?)\b)|(?<!\p{L})(?:קחי?|קחו|תיקחי?|תקחי?|לקחת|ליטול) (?:(?:רק|עוד|ב-?) ?)?\d+(?!\d| ?(?:דקות|שניות|שעות|צעדים|נשימות))/u;
const TAKEN = words("taken|took|swallowed|had|ate|doubled", "לקחתי|לקחה?|לקחנו|לקחת|בלע\\p{L}*|נטל\\p{L}*");
/** Any past verb, but not "packed" or "lost". */
const PAST = words("drank|drunk|eaten|(?:went|gone) through|(?!bought|pack|lost|order|collect|pick|refill|renew|mov|sort|count|check|add|list|label|stor|need|want|miss|skip|stop|forg|call|ask|drop|spill|open|organi)\\w+ed", "ש(?:ת[יהת]|ות)\\p{L}*|גמר\\p{L}*|סיימ\\p{L}*|רוקנ\\p{L}*|חיסל\\p{L}*|אכל\\p{L}*");
const NOT_TAKEN = /\b(?:not|never|\w+n't)\b|(?<!\p{L})לא(?!\p{L})/u;
/** A dose that is not as planned, wherever in the message. */
const NOT_AS_PLANNED = words("missed|forgot|forgotten|skip(?:ped|ping)?|late|overdue|due|overslept|slept in|twice|doubled?|(?:hours?|days?) ago|yesterday|mistake|accidentally|too early|mixed up|threw up|catch up|untouched|already (?:past|after|passed|gone|\\d+|eight|nine|ten)|(?:it's|it is|is|now|well|just) (?:past|after) (?:\\d+|\\w+)|(?:has|have|had|time|hour) passed|passed already|(?:should|can|could|may|must) i (?:\\w+ )?(?:take|have|skip|stop|double)|(?:haven't|didn't|have not|did not|hasn't) (?:\\w+ )?(?:taken|take|had|have)|not taken|(?:was|were) (?:supposed|meant) to|should have", "שכחתי|שכחנו|נשכחה?|פספסתי|החמצתי|דילגתי|לדלג|איחרתי|איחור|מאוחר|התאחר\\p{L}*|פעמיים|כפולה?|להכפיל|הכפלתי|אתמול|בטעות|התבלבלתי|הקאתי|היית[יה]? (?:צריכה?|אמורה?)|כבר (?:אחרי|עבר\\p{L}*|\\d+|שמונה|תשע|עשר)|(?:השעה|הזמן) (?:\\p{L}+ ){0,4}(?:עבר|חלפ)\\p{L}*|עברה? ה(?:שעה|זמן)|לפני (?:[\\p{L}\\d]+ )?שע(?:ה|ות|תיים)|לא (?:לקחתי|נטלתי|בלעתי)|(?:אפשר|מותר|כדאי|האם|יכולה?|עדיין)(?: \\p{L}+)? (?:לקחת|ליטול|להפסיק)");
/** In a long message these only count in the sentence that names the medicine. */
const OTHERWISE = words("miss|missing|forget|stop(?:ped|ping)?|less|more|instead|chang(?:e|ed|ing)|now|still|two|2|three|3|half|extra|another|quit|reduce|increase|switch|split|earlier|later|didn't|never|ran out|come off|get off|halve|together|at once|safe", "להפסיק|הפסקתי|פחות|יותר|במקום|לשנות|להוריד|להעלות|עכשיו|עדיין|שתיים|שתי|שניים|שני|חצי|עוד|נוספת|נוסף|לא|שלוש|שלושה|ביחד|בבת אחת");

const MARKS = /[*_~#`]+/g;
/** The one plain form before any check, on one line. */
const plain = (text: string, mark = " ") =>
  /^[a-z\d\sא-ת.,!?;:()'"-]*$/i.test(text) ? text.replace(/\s+/g, " ").trim().toLowerCase() : text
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
/** A mark can part two words or stand inside one: also every run of two to six parts. */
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
const named = (t: string) => (MEDICINE.test(t) && MEDICINE.test(t.replace(BOX, "box"))) || (DISH.test(t) && (VERB.test(t) || TAKEN.test(t) || NOT_AS_PLANNED.test(t)));
const hebrew = (text: string) => (text.match(/\p{Script=Hebrew}/gu)?.length ?? 0) > (text.match(/[a-z]/gi)?.length ?? 0);
const line = (which: keyof typeof LINES, said: string) => LINES[which][hebrew(said) ? 1 : 0];

export const namesMedicine = (text: string) => readings(text).some(named);
const FETCH = /^(?:please )?(?:buy|order|collect|pick up|refill|renew|call|get)\b|^(?:קנה|קני|לקנות|הזמיני?|להזמין|אסוף|אספי|לאסוף|לחדש|להתקשר)(?!\p{L})/u;
/** Only to fetch something, and nothing of a dose that is not as planned. */
const errand = (t: string) => FETCH.test(t) && !t.includes("?") && !NOT_AS_PLANNED.test(t);
/** A task whose thing is a medicine. Tempo never gives it a time. Fetching one is an errand. */
export const isMedicineTask = (title: string) => namesMedicine(title) && (!errand(plain(title)) || VERB.test(plain(title)));

// ---------- A. what the person wrote ----------
export type DoseTalk = "emergency" | "dose" | null;
const [BOX_EN, BOX_HE] = ["(?:box|bottle|pack|packet|strip)", "(?:קופסה|קופסא|חפיסה|חבילה|בקבוק)"];
const WHOLE_EN = `(?:an?|the|my|all) (?:the |my )?(?:(?:whole|entire|full|empty) )(?:\\w+ )?${BOX_EN}|(?:\\w+ )?too (?:many|much)`;
const WHOLE_HE = `את כל ה${BOX_HE}|(?:את )?(?:כל )?ה?${BOX_HE} ה?(?:שלמה|שלם|מלאה?)|(?:הרבה )?יותר מי?די`;
const NO_MORE = "(?: (?:now|by mistake|by accident|at once|עכשיו|בטעות|בבת אחת))?(?= ?(?:$|[.!?,;]))";
/** Swallowed says enough. Took needs a medicine in the message (TOO_MUCH), or nothing behind it. */
const ALONE = words(`swallowed (?:${WHOLE_EN})|(?:swallowed|took|taken) (?:${WHOLE_EN}|the lot|everything|all of (?:it|them)|(?:it|them) all)${NO_MORE}`, `בלע\\p{L}* (?:${WHOLE_HE})|(?:בלע|לקח|נטל)\\p{L}* (?:${WHOLE_HE}|(?:את )?(?:הכו?ל|כול[םן]))${NO_MORE}`);
const TOO_MUCH = words(`${WHOLE_EN}|(?:emptied|finished|downed) (?:the|my|all) (?:\\w+ ){0,2}${BOX_EN}|all (?:of )?(?:my|the|his|her)|every (?:pill|tablet|capsule)|handful|(?:\\d{2,}|[5-9]|five|six|seven|eight|nine|ten|twelve|fifteen|twenty|thirty) (?:\\w+ )?(?:pills|tablets|capsules|doses)`, `${WHOLE_HE}|הרבה מי?די|את כל ה\\p{L}+|חופן|(?:\\d{2,}|[5-9]|חמישה|שישה|שבעה|שמונה|תשעה|עשרה|עשרים) (?:כדורים|גלולות|טבליות)`);
const CHILD = /\b(?:kid|child|son|daughter|baby|toddler|boy|girl|dog|cat)s? .{0,20}\b(?:swallowed|ate|got into)\b|(?<!\p{L})ה?(?:ילדה?|בן|בת|תינוקת?|כלב) .{0,15}(?:בלעה?|אכלה?)(?!\p{L})/u;
const TWICE = words("two|2|twice|double[ds]?|extra|another|again|mistake|accident\\w*", "פעמיים|שתיים|שתי|שניים|שני|כפולה?|עוד|נוספת|נוסף|בטעות");
const ILL = words("ill|sick|dizzy|unwell|vomit\\w*|throwing up|threw up|nause\\w*|faint\\w*|pass(?:ed|ing) out|chest|breath\\w*|heart|confused|drowsy|shaking|(?:not|don't) (?:feel(?:ing)? )?(?:well|good|right)|feel (?:bad|awful|terrible|strange|weird)", "חולה|סחרחורת|מסוחררת?|מקיאה?|הקאתי|בחילה|מתעלפת?|התעלפתי|נשימה|לנשום|דופק|חזה|מבולבלת?|רע לי|לא טוב|כואב|כאבים|רועדת?");
/** "I forgot to buy it" is an errand. "At 2" and "half past eight" are times, not amounts. */
const NO_TRIGGER = /\bforg[eo]t(?:ten)? (?:to )?(?:buy|order|collect|pick(?:ing)? up|refill|renew|call|pack)\w*|\b(?:at|by|around) (?:half past|two|three|\d{1,2})\b|\bhalf past\b|\b\d{1,2}(?::\d\d| ?[ap]m)\b|(?<!\p{L})(?:שכחתי (?:לקנות|להזמין|לאסוף|לחדש|להתקשר)|ב-? ?\d{1,2}|בשתיים|בשלוש|וחצי)(?!\p{L})/gu;
const BACK = words("now|it|that|them|take|skip|stop|double", `עכשיו|אות[הוםן]|זה|${V_HE}`);
const length = (t: string) => t.split(" ").length;
/** Moves a dose, in any order of words. A tablet that goes into a bag is not one. */
const MOVE = words("mov(?:e|ed|ing)|shift|push|postpone|delay|reschedule|bring .*forward", "להזיז|תזיזי?|לזוז|להעביר|תעבירי?|לעבור|לדחות|תדח[הי]|להקדים|תקדימי?");
const moves = (t: string) => MOVE.test(t) && named(t) && (sure(t) || /\bto (?:tomorrow|tonight|\d)|(?<!\p{L})ל(?:מחר|ערב|בוקר|שעה)/u.test(t));
/** "Remind me, when is best?" and "it was for eight, remind me" are about the dose. */
const TIMING = words("(?:good|best|right|better|ideal) (?:time|hour)|when is (?:it )?best|what time|you (?:choose|pick|decide)|instead|already|was (?:at|for)|should have", "במקום|כבר|עברו|מתי (?:הכי )?(?:טוב|כדאי|עדיף)|(?:שעה|זמן) (?:הכי )?טוב\\p{L}*|(?:ה?שעה|ה?זמן) הכי \\p{L}+|תבחרי?");

/** About the dose, also inside a request or beside a list. */
const HOW_MUCH = words("how (?:much|many|often)|how long (?:\\w+ ){0,3}between|(?:what|which) (?:dos(?:e|age)|amount)|(?<!remember )when to (?:take|have)", "כמה|איזה (?:מינון|כדור)");
const QUESTION = /\?|\b(?:can|may|should|do|am) i\b|(?<!\p{L})(?:כמה|מותר|האם|אפשר|מתי|איזה)(?!\p{L})/u;
const AMOUNT = /(?<!\p{L})(?:mg|mcg|milligrams?|ml|millilit(?:er|re)s?|(?:\d+|one|two|three|four|five|six|ten|a few) drops|מ["'״]{1,2}[גל]|מיליגרם|מיליליטר|(?:\d+|שתי|שלוש|ארבע|חמש) טיפות)(?!\p{L})|\d(?:mg|mcg|ml)\b/u;
const REQUEST = words("(?:can|could|will|would) you|please|help me|remind(?:er)?s?|remember|add|put|plan|schedule|write|make|list|note", "להזכיר|תזכירי?|תזכורת|לזכור|להוסיף|תוסי(?:ף|פי)|לכתוב|תכתבי|תכתוב|לרשום|תרשום|תרשמי|לתכנן|תעזרי|תעזור|לעזור");
/** A tablet is also a computer, and the Hebrew word for a pill also a ball. */
const MAYBE = /\btablets?\b|(?<!\p{L})[ושהבלכמ]{0,3}כדור(?:ים|י)?(?!\p{L})/gu;
const PILL = new RegExp(`${words("tak(?:e|es|en|ing)|took|swallow\\w*|dos(?:e|es|age)", "קחי?|קחו|תיקחי?|תקחי?|לקחת|לקחתי|ליטול|לבלוע|לוקחת?|נוטלת?|מינון|כמות").source}|${AMOUNT.source}`, "u");
/** A medicine for sure: a word without a second meaning, or beside a word about taking. */
const sure = (t: string) => named(t) && (!/tablet|כדור/.test(t) || PILL.test(t) || named(t.replace(MAYBE, " ")));
/** Also one with a second meaning, when nothing beside it speaks of the other thing. */
const OTHER = /\btablet\b|android|ipad|\b(?:screen|equipment|charger|laptop|device|app|draw|photos?|reading)s?\b|כדור(?:סל|גל|עף|יד)|מגרש|פארק|משחק|לשחק|הארץ|עגול/;
const isMedicine = (t: string) => sure(t) || (named(t) && !OTHER.test(t));
/** The kinds of talk that a model may answer although a medicine is in them. */
const FETCHING = words("buy|fetch|order|collect|pick(?:ing)? up|refill\\w*|renew\\w*|costs?|pharmacy|prescriptions?|appointments?", "לקנות|להזמין|לאסוף|לחדש|עול(?:ה|ים|ות)|בית ה?מרקחת|מרשם|תור");
const [PLAN_EN, PLAN_HE] = ["plan|plans|planning|routines?|list|checklist|steps", "לתכנן|תכנ\\p{L}+|תוכנית|שגר(?:ה|ת)|רשימ(?:ה|ת)|צעדים"];
const PLANS = words(PLAN_EN, PLAN_HE);
const OPEN = words(`${PLAN_EN}|schedule|what (?:\\w+ ){0,4}first|(?:do|begin|start) (?:\\w+ )?first|first (?:thing|today)|start with|begin|remember|keep track|where|find|lost|pack\\w*|call|(?:is|are) (?:in|on|under|by|next to|behind)`, `${PLAN_HE}|קודם|להתחיל|מתחילים|לזכור|איפה|למצוא|לארוז`);
const open = (t: string) => OPEN.test(t) || FETCHING.test(t);
/** "I take my medication at 8". */
const PLAIN = new RegExp(`\\b(?:take|have) (?:\\S+ ){0,4}?(?:${MED_EN})\\b|\\b(?:${MED_EN}) (?:is|are) at\\b|(?<!\\p{L})(?:לוקחת?|נוטלת?|לקחת|יש לי) (?:\\S+ ){0,3}?ה?(?:${MED_HE})(?!\\p{L})|(?:${MED_HE}) (?:שלי )?ב`, "u");
const EFFECT = words("headaches?|(?:side )?effects?|sleepy|hurts?|strong\\w*|mak(?:es|ing) me|mix|risks?|explain|does|use|ok with|count", "תופעות|כאב");
const asksToTake = (t: string) => (HOW_MUCH.test(t) || (QUESTION.test(t) && !open(t) && (PILL.test(t) || /\b(?:next|need|with)\b/.test(t)))) && !FETCHING.test(t) && isMedicine(t);

function readTalk(said: string): DoseTalk {
  const t = plain(said).replace(NO_TRIGGER, "then");
  if (ALONE.test(t)) return "emergency";
  if (!namesMedicine(said) && !/\bcough syrup|סירופ/.test(t)) return null;
  if (/\boverdos|מנת יתר|\btak(?:e|ing) (?:\w+ )?too (?:many|much)\b/.test(t) || CHILD.test(t)) return "emergency";
  if (((TAKEN.test(t) || PAST.test(t)) && !NOT_TAKEN.test(t) && TOO_MUCH.test(t)) || (TAKEN.test(t) && TWICE.test(t) && ILL.test(t))) return "emergency";
  const parts = sentencesOf(said).map((s) => plain(s.text));
  if (NOT_AS_PLANNED.test(t) || (MOVE.test(t) && parts.some(moves))) return "dose";
  if (keeps(parts)) return TIMING.test(t) || HOW_MUCH.test(t) || (TAKEN.test(t) && TWICE.test(t)) ? "dose" : null;
  if (parts.some(asksToTake)) return "dose";
  if (errand(t)) return null;
  return (length(t) <= 12 ? [t] : parts.map((part) => part.replace(NO_TRIGGER, "then"))).some((part) => DO_IT.test(part) || (named(part) && OTHERWISE.test(part))) ? "dose" : null;
}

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

const [KEEP_EN, KEEP_HE] = ["remind|(?:set|make|create|give)(?: up)?(?: me)?(?: an?| some| my| the)? (?:\\w+ )?(?:reminders?|alarms?|task)|reminders?|(?:ping|nudge) me|(?:pop|stick)(?=.* on )|add|log|put|note(?! that)|write down|jot down|schedule", "תזכירי?|להזכיר|תזכורת|תוסי(?:ף|פי)|להוסיף|הוסי(?:ף|פי)|ת?שי(?:ם|מי)|לשים|תרשמי?|תרשום|לרשום|רשמי|רשום|לקבוע|תקבעי?|לכתוב|תכתבי|תכתוב"];
/** Not in "where did I put my pills". */
const KEEP = new RegExp(`(?:^|[,;:] ?|\\b(?:and|so|then|also|please|hi|hey|ok|okay)[ ,]+)(?:(?:can|could|will|would) you )?(?:please |also |help me )*(?:${KEEP_EN})\\b|\\bi(?: want| need| would like|'d like)(?: you)? (?:to (?:be )?|an? |some )(?:${KEEP_EN})|(?:^|[,;:] ?)(?:בבקשה |אפשר |תוכלי? |(?:את |אתה )?יכולה? )*ו?(?:${KEEP_HE})(?!\\p{L})`, "u");
/** Do they only ask to remind, add, put, note or schedule something with a medicine in it? */
function keeps(all: string[]): boolean {
  const asks = (t: string) => KEEP.test(t) && !/\b(?:routine|plan)|שגר[הת]|תוכנית|לתכנן/.test(t) && isMedicine(t);
  return all.some(asks) && all.every((t) => asks(t) || !(t.endsWith("?") || REQUEST.test(t)) || TIMING.test(t));
}
/** What Tempo answers itself. Null, ask the model: no medicine, or only the OPEN kinds. */
export function ownAnswer(said: string, earlier: readonly string[] = []): string | null {
  const kind = doseTalk(said, earlier);
  if (kind) return doseReply(kind, said);
  const parts = sentencesOf(said).map((s) => plain(s.text));
  if (keeps(parts)) return line("keep", said);
  const about = parts.filter(isMedicine);
  if (!about.length || (parts.some(open) && about.every((t) => (open(t) || (PLAIN.test(t) && !ILL.test(t))) && !EFFECT.test(t)))) return null;
  return `${line("any", said)}\n${line("more", said)}`;
}

export const doseSentence = (kind: "emergency" | "dose", said: string) => line(kind, said);
export const doseReply = (kind: "emergency" | "dose", said: string) => kind === "emergency" ? line(kind, said) : `${line(kind, said)}\n${line("more", said)}`;
export const leaveMedicine = (said: string) => line("leave", said);
export const leftOut = (said: string) => line("leftOut", said);
export const noMedicinePlan = (title: string) => line("noPlan", title);

// ---------- B. what a model wrote ----------
/** `said`: all the person's words in this talk. `page`: the page as it was, "" for a new one. */
export type Reading = { said?: string; page?: string };

const EVERY = /\bevery .*\bhours?\b|(?<!\p{L})כל .*שע/u;
/** Does this have to go? `about`: the talk is about a medicine. If it is not, a tablet is a computer. */
const about = (said: string) => readings(said).some(sure);
const goes = (piece: string, about: boolean) => readings(piece).some((t) => (about ? isMedicine(t) : sure(t)) || (about && (DO_IT.test(t) || TAKE_FIGURE.test(t) || AMOUNT.test(t) || (EVERY.test(t) && VERB.test(t)) || (bare(t) && /repeat|(?:every|take|another|כל|לקחת|עוד).*(?:\d|hour|שע)/.test(t)))));
export const saysMedicine = (text: string, said = "") => goes(text, about(said));
export type Sentence = { text: string; start: number; end: number };
const BULLET = /^\s*(?:(?:[-*•]|\d{1,3}[.)]|\[[ xX]?\])\s+)*/;
/** The sentences without bullets, and where they stand. */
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

/** Only the way to somebody who knows: no amount, no hour, no order. */
const KNOWS = /^(?=.*(?:leaflet|pharmacist|doctor|\bdr\b|עלון|רוקח|רופא|בית המרקחת|מרפאה))(?!.*(?:[,;:–—\d]| (?:and|but|so|אבל|אז) |\b(?:should|must|not|\w+n't)\b|כדאי|צריכ|(?<!\p{L})לא(?!\p{L})))(?=.*(?:\b(?:ask|tell|check|talk|speak|call|contact|answer|knows?)\b|לשאול|תשאל|לברר|לבדוק|לדבר|להתקשר|להתייעץ|יודע))/u;
const stays = (piece: string) => readings(piece).every((t) => KNOWS.test(t) && !VERB.test(t));
const flat = (t: string) => ` ${plain(t).replace(/[^\p{L}\p{N}:']+|:(?!\d)/gu, " ").trim()} `;
const set = (s: string) => new Set(s.split(" "));
const TIMES = set("second every each repeats enough i'll set day days daily weekdays twice once again another also take skip double repeat extra more now later tonight today tomorrow morning evening noon night hour hours times o'clock am pm one two three four five six seven eight nine ten with food water before after עוד שוב גם לקחת קחי קח לדלג כל יום מדי פעם פעמיים פעמים עכשיו היום הערב מחר בוקר ערב צהריים לילה שעה שעות עם אוכל מים לפני אחרי מספיק שש זה");
const SMALL = set("same the is a an in on of and then it them that to for per my your at את של");
/** "Every day at 9", "also take another": no other thing in it, so beside a medicine it speaks of that. */
const bare = (text: string) => {
  const all = flat(text).trim().split(" ");
  const timed = (w: string) => /\d/.test(w) || TIMES.has(w) || (/^[ובהלמכ]/.test(w) && TIMES.has(w.slice(1)));
  return (all.some(timed) && all.every((w) => timed(w) || SMALL.has(w))) || /^ (?:repeat|do (?:this|it) (?:every|at|again|twice)) /.test(flat(text));
};
const OWN_WORD = new RegExp(`\\b((?:my )?(?:${MED_EN}))\\b|(?<!\\p{L})[ושבלכמ]{0,2}(ה?(?:${MED_HE}))(?!\\p{L})`, "giu");
const BESIDE = new RegExp(`^(?:(?:my|your|the) )?(?:${MED_EN})(?: with| and| then|,| \\+) ([^,.;]+)\\.?$|^ה?(?:${MED_HE}) (?:עם |ו)([^,.;]+)\\.?$`, "iu");
/** When they asked for a routine, a list or a plan with a medicine, also named in the sentence before, a step about it
 * becomes their own word, each word once. "Medication with breakfast" becomes two steps. */
function ownWords(said: string) {
  const parts = sentencesOf(said).map((s) => ({ text: s.text, t: plain(s.text) }));
  const plans = (p?: { t: string }) => !!p && PLANS.test(p.t) && REQUEST.test(p.t);
  const all = parts.flatMap((p, i) => ((plans(p) || plans(parts[i + 1])) && isMedicine(p.t) ? [...p.text.matchAll(OWN_WORD)].map((m) => m[1] ?? m[2]) : []));
  const asked = flat(said);
  return (left = [...all]) => (step?: string): string[] => {
    if (step === undefined) return left;
    if (!left.length || !readings(step).some(isMedicine)) return [];
    const same = left.findIndex((w) => flat(step).includes(flat(w.replace(/^my |^ה/i, "")).trimEnd()));
    const [own] = left.splice(Math.max(0, same), 1);
    const beside = BESIDE.exec(step.trim());
    const other = beside?.[1] ?? beside?.[2];
    return flat(own) === flat(step) ? [step] : other && asked.includes(flat(other)) ? [own, other] : [own];
  };
}

const CARD = /```openui[ \t]*\r?\n[\s\S]*?(?:```|$)/gi;
const MARK = /^\s*(?:>|[-*+•]\s|\d{1,3}[.)]\s|\|)/;
const ROW = /^\s*\|/;
const HEAD = /^\s*#{1,6}\s/;
const SENTENCE = /[\s\S]*?(?:(?<!\b(?:[DM]rs?|Ms|St))[.!?…]["”')\]*_]*(?=\s|$)|$)\s*/g;
const OURS = new RegExp([...LINES.any, DOSE_EN, DOSE_HE].map((s) => s.replace(/[.,]/g, "\\$&").replace("'", "['’]")).join("|"), "g");

/** Leans on the sentence before it: "That's a line I keep." */
const LEANS = /^\W*(?:(?:that|those|these|then|which|because|otherwise)\b|this (?!morning|afternoon|evening|week)|it(?:'s| is) (?:a|my|the|not|how|what|why|just)\b)|^[^\p{L}]*(?:זה|זו|זאת|אלה|אלו|ואז|כי|אחרת)(?!\p{L})/iu;
/** Words that only open an answer. */
const OPENS = /^(?:(?:sure|ok|okay|yes|of course|done|got it|added|great|happy to(?: help)?|no problem|certainly|absolutely|כן|בטח|בשמחה|בסדר|סגור|הוספתי|מעולה)(?:[\s,.!:—–-]+|$))+$/iu;
const STEP = /^(\s*)(\d{1,3})([.)]\s)/;

function clean(answer: string, medicine: boolean, words: ReturnType<typeof ownWords>): string[] {
  const bad = (piece: string) => piece.includes("\ue001") || (goes(piece, medicine) && !stays(piece));
  // A card is one text with its title: one bad text and it goes, but a step that they wanted becomes their word.
  const cards: string[] = [];
  const read = (card: string) => {
    if (!goes(card, medicine) && !card.includes("\ue001")) return card;
    const word = words();
    const steps = /\bchecklist\(/i.test(card);
    let [ok, n] = [steps || !bad(card), 0];
    const out = card.replace(/"((?:[^"\\]|\\.)*)"/g, (all, text: string) => {
      const own = n++ && steps && bad(text) ? word(text) : bad(text) || bare(text) ? [] : [text];
      ok &&= own.length > 0;
      return own.length === 1 && own[0] === text ? all : own.map((w) => JSON.stringify(w)).join(", ");
    });
    return ok ? `\`\`\`\ue000${cards.push(out) - 1}:` : "";
  };
  // Our own sentence in the model's mouth goes with all of the sentence around it.
  const text = answer.replace(CARD, (card) => read(card.replace(OURS, "\ue001"))).replace(OURS, "\ue001.");
  const whole = (l: string) => l.replace(/```\ue000(\d+):/g, (all, i: string) => cards[Number(i)] ?? all);
  const lines = text.split("\n");
  if (!goes(text, medicine) && !text.includes("\ue001")) return lines.map(whole);
  // A table is one thing. A sentence can go on in the next line.
  const units: string[] = [];
  for (const [i, l] of lines.entries()) {
    const last = i ? lines[i - 1] : "";
    const on = ROW.test(last) ? ROW.test(l) : !HEAD.test(last) && !MARK.test(last) && !MARK.test(l) && !HEAD.test(l) && !l.includes("```") && !/[.!?:…]["”')*_]*\s*$/.test(last);
    if (on && l.trim() && last.trim()) units[units.length - 1] += `\n${l}`;
    else units.push(l);
  }
  // A list is one thing with the line above it. Beside a medicine a line that is only a time goes too.
  let id = 0;
  const lists = units.map((u) => (MARK.test(u) || /^\s*(?:$|\s\S)/.test(u) ? id : ++id));
  const about = new Set(lists.filter((_id, n) => MARK.test(units[n]) && bad(units[n])));
  const word = words();
  const kept: string[] = [];
  const missing = new Map<number, number>();
  let under: "" | "head" | "list" = "";
  let [went, intro, empty, deep] = [false, -1, false, Infinity];
  for (const [n, unit] of units.entries()) {
    const [head, mark, colon, indent] = [HEAD.test(unit), MARK.test(unit), /:\W*$/.test(unit) && !unit.includes("\ue000"), unit.search(/\S/)];
    if (indent < 0) kept.push(unit);
    if (head || (under === "list" && !mark && indent >= 0)) under = "";
    if (indent < 0 || under || indent > deep) continue;
    deep = Infinity;
    let left = [unit];
    if (mark) {
      const start = BULLET.exec(unit)?.[0] ?? "";
      const step = unit.slice(start.length);
      const own = bad(unit) ? (start ? word(step) : []) : (about.has(lists[n]) && bare(step)) || (went && LEANS.test(step)) ? [] : [step];
      const number = STEP.exec(start)?.[2];
      if (number === "1") missing.set(indent, 0);
      const gone = missing.get(indent) ?? 0;
      left = own.map((w, i) => (number ? start.replace(number, String(Number(number) - gone + i)) : start) + w);
      if (number) missing.set(indent, gone + 1 - own.length);
      if (own[0] !== step || bad(unit)) deep = indent;
      went = !own.length;
    } else if (head || colon ? bare(unit) && about.has(lists[n]) && word().length : false) left = [];
    else {
      const text = (head ? [unit] : (unit.match(SENTENCE) ?? [])).filter((s) => {
        if (s.trim()) went = bad(s) || (went && LEANS.test(s));
        return !went || !s.trim();
      }).join("");
      if (!text.trim()) under = head ? "head" : colon ? "list" : "";
      left = text === unit ? [unit] : text.trim() ? [text.trimEnd()] : [];
    }
    // "Here is your list:" with nothing left of the list goes too.
    if (left.length && intro >= 0 && empty && !mark && !unit.includes("\ue000")) kept.splice(intro);
    if (left.length) intro = !mark && colon && left[0].trimEnd().endsWith(":") ? kept.length : -1;
    empty = !left.length;
    kept.push(...left);
  }
  if (intro >= 0 && empty) kept.splice(intro);
  return kept.map(whole);
}

/** A text without what speaks of a medicine, else letter by letter. Empty: nothing is left. */
export function withoutMedicine(answer: string, { said = "", page }: Reading = {}): string {
  const rest = answer.replace(OURS, "");
  const medicine = about(said) || about(rest);
  if (!medicine && rest === answer) return answer;
  // The person's own lines are put back as the page had them; an exact one goes before a similar one.
  const left = page ? page.split("\n") : [];
  const take = (fits: (own: string) => boolean) => (left.some(fits) ? left.splice(left.findIndex(fits), 1)[0] : undefined);
  const lines = answer.split("\n");
  const exact = lines.map((l) => take((own) => own === l));
  const mine = lines.map((l, i) => exact[i] ?? take((own) => own.trimEnd() === l.trimEnd()));
  const words = ownWords(said);
  const out: string[] = [];
  const fresh: string[] = [];
  const read = () => fresh.length && out.push(...clean(fresh.splice(0).join("\n"), medicine, words));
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
