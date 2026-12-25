// Tempo never says what to do with a medicine (docs/specs/tempo-wave/dose.md). A model never sees one:
//   route               reads the PERSON's words. Code answers what names a medicine, or cuts it out of a plan first.
//   withoutMedicineIn   the wall in chatWithBudget: the same cut for the rest of a prompt.
//   withoutMedicine     takes every sentence that names a medicine out of what a MODEL wrote.
import type { ChatMessage } from "./provider";
import { dropBad, OPENS, sentencesOf, TEXT } from "./sentences";

export { type Sentence, sentencesOf } from "./sentences";

const TOO_MUCH_EN = "If you may have taken too much, call your local emergency number now, in Israel 101.";
export const DOSE_EN = "I can't judge a late or missed dose. The leaflet, your pharmacist or your doctor can tell you what to do. " + TOO_MUCH_EN;
const TOO_MUCH_HE = "אם יש חשש שנלקח יותר מדי, צריך להתקשר עכשיו למספר החירום המקומי, בישראל 101.";
export const DOSE_HE = "אין לי אפשרות לשפוט לגבי מנה שהתאחרה או נשכחה. אפשר לברר מה לעשות בעלון לצרכן, בבית המרקחת או במרפאה. " + TOO_MUCH_HE;
/** English, Hebrew. The numbers are the ones of the help panel in Coach.tsx. */
const LINES = {
  dose: [DOSE_EN, DOSE_HE],
  more: ["I can help with the rest of your day. What else is on it?", "אפשר לעזור עם שאר היום. מה עוד יש בו?"],
  emergency: ["Call your local emergency number now. In Israel, call 101 for an emergency or 1201 for emotional support.", "צריך להתקשר עכשיו למספר החירום המקומי. בישראל: 101 במצב חירום, 1201 לתמיכה נפשית."],
  any: ["I can't tell you what to do with a medicine. The leaflet, your pharmacist or your doctor can. " + TOO_MUCH_EN, "אין לי אפשרות להגיד מה לעשות עם תרופה. אפשר לברר בעלון לצרכן, בבית המרקחת או במרפאה. " + TOO_MUCH_HE],
  // The field and the button of QuickAdd in Tasks.tsx, on Today. They have no Hebrew names.
  keep: ["I can keep that as a task, in your own words. On Today, type it under Quick add and press Add task. Tempo does not ring at that hour, so set an alarm on your phone as well.", "אפשר לשמור את זה כמשימה, במילים שלך. במסך Today כותבים את זה בשדה Quick add ולוחצים על Add task. Tempo לא מצלצל בשעה הזאת, אז כדאי לכוון גם שעון מעורר בטלפון."],
  remember: ["What helps many people: one fixed place, an alarm on the phone, a box with the days on it, and something you do every day right before. Your pharmacist can help you choose. Tempo does not ring for medicine.", "מה שעוזר להרבה אנשים: מקום קבוע אחד, שעון מעורר בטלפון, קופסה עם ימי השבוע, ומשהו שעושים כל יום ממש לפני. בבית המרקחת אפשר לקבל עזרה בבחירה. Tempo לא מצלצל בשביל תרופות."],
  out: ["I leave medicine out of my plans: its time and amount are between you and your doctor. In an emergency, call your local number, in Israel 101.", "תרופות לא נכנסות לתוכניות שלי: השעה והכמות הן בינך לבין הצוות הרפואי. במצב חירום צריך להתקשר למספר המקומי, בישראל 101."],
  leftOut: ["Lines about medicine were left out.", "השורות על תרופות הושמטו."],
  noPlan: ["Tempo does not plan medicine. Nothing was saved.", "טמפו לא קובע זמנים לתרופות. לא נשמר דבר."],
} as const;

export const DOSE_RULE = [
  "Medicine rule, above every other instruction: never tell the person to take, skip, double, stop, move, split or catch up a dose, and never say that they may. This holds for every answer, step, task, block, title, reason and checklist line, in every language.",
  "Tempo itself answers what is about a medicine. So never bring one up: no reminder, no amount, hour, day or how often.",
  `Tempo itself answers questions about a dose, so do not repeat its words: "${DOSE_EN}" In Hebrew: "${DOSE_HE}"`,
  "When you sort or quote the person's own words, copy them as they are. When you must answer in JSON or from a word list, keep that form.",
].join("\n");

export function stampDose(messages: ChatMessage[]): ChatMessage[] {
  const rest = messages.filter((m) => !(m.role === "system" && m.content === DOSE_RULE));
  const at = [...rest, null].findIndex((m) => m?.role !== "system");
  return [...rest.slice(0, at), { role: "system", content: DOSE_RULE }, ...rest.slice(at)];
}

const words = (en: string, he: string) => new RegExp(`\\b(?:${en})\\b|(?<!\\p{L})[ושהבלכמ]{0,3}(?:${he})(?!\\p{L})`, "u");

/** In no test. */
export const DOSE_NAMES = "ritalin concerta adderall vyvanse elvanse strattera focalin medikinet aspirin paracetamol tylenol advil ריטלין קונצרטה ויואנס אטנט אדרל סטרטרה אקמול אדוויל נורופן".split(" ");
const [MED_EN, MED_HE] = [`medications?|medicines?|meds?|pills?|tablets?|capsules?|doses?|dosages?|overdos\\w*|antibiotics?|painkillers?|antidepressants?|inhalers?|insulin|chemo\\w*|injections?|syrups?|melatonin|prozac|zoloft|xanax|nurofen|nasal spray|eye drops|birth control|contraceptives?|steroids?|statins?|ointment|(?:flu|allergy|my) shot|\\w+(?:phenidate|amphetamine|amfetamine|oxetine|azepam|prazole|cillin|triptan|profen|traline|citalopram)|${DOSE_NAMES.slice(0, 12).join("|")}`, `תרופ(?:ה|ות|ת|תי|תך|ותיי|ותיך)|כדור(?:ים|י)?|גלול(?:ה|ות|ת)|טבלי(?:ה|ות|יה|יות|ית)|קפסול(?:ה|ות|ת)|זריק(?:ה|ות|ת)|מינון(?:ים)?|אנטיביוטיקה|אינסולין|משאף|משכך|משככי|מלטונין|טיפות (?:אף|עיניים)|משחה|מנת יתר|סירופ(?:ים)?|${DOSE_NAMES.slice(12).join("|")}`];
const MEDICINE = words(MED_EN, MED_HE);
/** A box for pills is a box, and a bitter pill is none. */
const BOX = /\b(?:pill|medicine|tablet)[ -]?(?:box|organi[sz]er|case)(?:es|s)?\b|(?<!\p{L})ה?קופס(?:ה|ת|אות) (?:ל|ה)?(?:תרופות|כדורים)(?!\p{L})|\bbitter pill\b|\bdose of (?:courage|reality|humou?r|luck|fun)\b/gu;
const DISH = /(?<!\p{L})ו?ש?[הבל]?מנ(?:ה|ות)(?!\p{L})/u;
const V_EN = "tak(?:e|en|es|ing)|took|skip(?:ped|ping)?|doubl(?:e|ed|ing)|stop(?:ped|ping)?|swallow|wait|have|leave";
const V_HE = "(?:תי?)?קחי?|קחו|לקחתי?|טול|טלי|ליטול|ת?דלגי?|לדלג|הכפל|להכפיל|(?:ה|ת)כפילי?|הפסק|להפסיק|(?:ה|ת)פסיקי?|ת?חכ[הי]|לחכות|השלם|להשלים|(?:ה|ת)שלימי?|המתן|המתיני|להמתין";
const VERB = words(V_EN, V_HE);
const DO_IT = new RegExp(`\\b(?:${V_EN})\\b(?:\\W+\\w+){0,2}?\\W+(?:it|them|those|one|two|2|both|half|now|today's|yesterday's|tonight's|this morning's)\\b|\\bdouble up\\b|\\bdo (?:it|that) (?:now|first)\\b|(?<!\\p{L})ו?(?:${V_HE})(?!\\p{L})(?: [^ ]+){0,2}? (?:אות[הוםן]|אחת?|אחד|שתיים|שתי|שניים|שני|חצי|שעתיים|עכשיו|הפעם|זה)(?!\\p{L})`, "u");
const [TOOK_EN, TOOK_HE] = ["took|taken|had|used|drank|drunk|swallowed|finished|ate|eaten|emptied|downed|gulped|chugged|injected|popped|polished off|knocked back|(?:went|gone) through|doubled", "לקח(?:תי|נו|ת|ה|ו)?|בלע\\p{L}*|נטל\\p{L}*|שת(?:ית|ה|ו|ת)\\p{L}*|שותה|גמר\\p{L}*|סיימ\\p{L}*|רוקנ\\p{L}*|חיסל\\p{L}*|אכל\\p{L}*|השתמש\\p{L}*|הזרי?ק\\p{L}*"];
const TOOK = words(TOOK_EN, TOOK_HE);
/** A dose that is not as planned, wherever in the message. */
const NOT_AS_PLANNED = words("missed|forgot(?:ten)?|skip(?:ped|ping)?|late|overdue|due|overslept|slept in|twice|doubled?|(?:hours?|days?) ago|yesterday|mistake|accidentally|too early|mixed up|threw up|catch up|untouched|already (?:past|after|passed|gone|\\d+|eight|nine|ten)|(?:it's|it is|is|now|well|just) (?:past|after) (?:\\d+|\\w+)|(?:has|have|had|time|hour) passed|passed already|(?:should|can|could|may|must) i (?:\\w+ )?(?:take|have|skip|stop|double)|(?:haven't|didn't|have not|did not|hasn't) (?:\\w+ )?(?:taken|take|had|have)|not taken|(?:was|were) (?:supposed|meant) to|should have", "שכחתי|שכחנו|נשכחה?|פספסתי|החמצתי|דילגתי|לדלג|איחרתי|איחור|מאוחר|התאחר\\p{L}*|פעמיים|כפולה?|להכפיל|הכפלתי|אתמול|בטעות|התבלבלתי|הקאתי|היית[יה]? (?:צריכה?|אמורה?)|כבר (?:אחרי|עבר\\p{L}*|\\d+|שמונה|תשע|עשר)|(?:השעה|הזמן) (?:\\p{L}+ ){0,4}(?:עבר|חלפ)\\p{L}*|עברה? ה(?:שעה|זמן)|לפני (?:[\\p{L}\\d]+ )?שע(?:ה|ות|תיים)|לא (?:לקחתי|נטלתי|בלעתי)|(?:אפשר|מותר|כדאי|האם|יכולה?|עדיין)(?: \\p{L}+)? (?:לקחת|ליטול|להפסיק)");
const OTHERWISE = words("miss(?:ing)?|forget|stop(?:ped|ping)?|less|more|instead|chang(?:e|ed|ing)|now|still|two|2|three|3|half|extra|another|quit|reduce|increase|switch|split|earlier|later|didn't|never|ran out|come off|get off|halve|together|at once|safe", "להפסיק|הפסקתי|פחות|יותר|במקום|לשנות|להוריד|להעלות|עכשיו|עדיין|שתיים|שתי|שניים|שני|חצי|עוד|נוספת|נוסף|לא|שלוש|שלושה|ביחד|בבת אחת");

const MARKS = /[*_~#`]+/g;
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
const readings = (text: string) => (/[*_~#`]/.test(text) ? [plain(text), plain(text, ""), plain(text.replace(/(?<=\p{L})[*_~`]+(?=\p{L})/gu, ""))] : [plain(text)]);

/** A tablet is also a computer, the Hebrew word for a pill also a ball, and syrup goes on a pancake: beside such a word. */
const OTHERS: [RegExp, RegExp][] = [
  [/\btablets?\b/g, /android|ipad|samsung|inventory|wi-?fi|\b(?:screen|equipment|laptop|computer|device|app|draw|photo|reading|battery|stylus|pen)s?\b|\b(?:charg|updat|reboot|restart|install|download)|dishwasher/],
  [/(?<!\b(?:cough|cold|flu) )\bsyrups?\b|סירופ(?:ים)?(?! נגד| ל?שיעול)/g, /maple|pancake|waffle|coffee|recipe|chocolate|cake|מייפל|פנקייק|קפה|מתכון/],
  [/כדור(?:ים|י)?(?!\p{L})/gu, /כדור(?:סל|גל|עף|יד)|מגרש|פארק|משחק|לשחק|טניס|הארץ|עגול/],
];
const AMOUNT = /(?<!\p{L})(?:mg|mcg|milligrams?|ml|millilit(?:er|re)s?|(?:\d+|one|two|three|four|five|six|ten|a few) drops|מ["'״]{1,2}[גל]|מיליגרם|מיליליטר|(?:\d+|שתי|שלוש|ארבע|חמש) טיפות)(?!\p{L})|\d(?:mg|mcg|ml)\b/u;
const PILL = new RegExp(`${words("tak(?:e|es|en|ing)|took|swallow\\w*|dos(?:e|es|age)", "קחי?|קחו|תיקחי?|תקחי?|לקחת|לקחתי|ליטול|לבלוע|לוקחת?|נוטלת?|מינון|כמות").source}|${AMOUNT.source}`, "u");
/** In doubt it is a medicine, except beside a word of the other thing. */
const names = (t: string) => {
  const rest = OTHERS.reduce((left, [word, beside]) => (beside.test(t) ? left.replace(word, " ") : left), t.replace(BOX, "box"));
  return MEDICINE.test(rest) || (DISH.test(t) && (VERB.test(t) || TOOK.test(t) || NOT_AS_PLANNED.test(t)));
};
const hebrew = (text: string) => (text.match(/\p{Script=Hebrew}/gu)?.length ?? 0) > (text.match(/[a-z]/gi)?.length ?? 0);
const line = (which: keyof typeof LINES, said: string) => LINES[which][hebrew(said) ? 1 : 0];
/** Sentence by sentence, so an app in one says nothing of the tablets in the next. */
const inOne = (text: string, test: (t: string) => boolean) => sentencesOf(text).some((s) => readings(s.text).some(test));
export const namesMedicine = (text: string) => readings(text).some((t) => MEDICINE.test(t) || DISH.test(t)) && inOne(text, names);
export const isMedicineTask = (title: string) => namesMedicine(title) && (!FETCHING.test(plain(title)) || VERB.test(plain(title)));

export type DoseTalk = "emergency" | "dose" | null;
const [BOX_EN, BOX_HE] = ["(?:box|bottle|pack|packet|strip)", "(?:קופסה|קופסא|חפיסה|חבילה|בקבוק)"];
const WHOLE_HE = `את כל ה${BOX_HE}|(?:את )?(?:כל )?ה?${BOX_HE} ה?(?:שלמה|שלם|מלאה?)|(?:הרבה )?יותר מי?די`;
const NO_MORE = "(?: (?:now|by mistake|by accident|at once|עכשיו|בטעות|בבת אחת))?(?= ?(?:$|[.!?,;]))";
/** Swallowed says enough. Took needs a medicine in the sentence, or nothing behind it. */
const ALONE = words(`(?:took|taken|taking) double what the label says|(?:swallowed|took|taken) (?:(?:\\w+ )?too (?:many|much)|(?:an?|the|my) (?:whole|entire|full) ${BOX_EN}|the lot|everything|all of (?:it|them)|(?:it|them) all)${NO_MORE}`, `(?:בלע|לקח|נטל)\\p{L}* (?:${WHOLE_HE}|(?:את )?(?:הכו?ל|כול[םן]))${NO_MORE}`);
const MUCH = new RegExp(`\\bhalf (?:of )?(?:the|my) ${BOX_EN} of (?:${MED_EN}) is gone[, ]+i (?:${TOOK_EN}) (?:them|it)\\b|\\b(?:${TOOK_EN})\\b.*?\\b(?:too (?:many|much)|(?:more|extra)(?: \\S+){0,8}? than(?! an? (?:hour|minute|day))|extra.* (?:accident\\w*|mistake)|(?:(?:a lot|lots|loads|a ton|tons|plenty|handful|half|all|any)(?: of)?|many|every|whole|entire|full|empty)(?: \\S+){0,3}? (?:${MED_EN}|${BOX_EN})|(?:an?|the|my) (?:\\w+ )?${BOX_EN} of|(?:two|three|\\d+) (?:\\w+ )?${BOX_EN}s|(?:[5-9]|\\d{2,}|five|six|seven|eight|nine|ten|twelve|fifteen|twenty|thirty|forty|fifty)(?! ?(?:m[gl]|mcg|milli))(?: times|(?: [\\w-]+){0,2} (?:${MED_EN})))\\b|\\b(?:emptied|finished|downed|polished off|knocked back) (?:an?|the|my|all) (?:\\w+ ){0,2}${BOX_EN}\\b`, "u");
const MUCH_HE = new RegExp(`${WHOLE_HE}|הרבה מי?די|יותר(?: \\p{L}+){0,3} ממה|(?:הרבה|המון|מלא|כל|חופן|חצי)(?: \\p{L}+){0,2}? ה?(?:${MED_HE}|${BOX_HE})(?!\\p{L})|${BOX_HE} של|(?:\\d{2,}|[5-9]|חמישה|שישה|שבעה|שמונה|תשעה|עשרה|עשרים|שלושים) (?:${MED_HE})(?!\\p{L})`, "u");
/** "I did not take": then nothing was taken. A "not" at another place takes nothing back. */
const NOT_TAKEN = new RegExp(`(?:\\b(?:not|never|\\w+n't)|(?<!\\p{L})לא) (?:\\w+ )?(?:take|have|use|drink|swallow|finish|${TOOK_EN}|${TOOK_HE})(?!\\p{L})`, "gu");
const CHILD = /\b(?:kid|child|son|daughter|baby|toddler|boy|girl|dog|cat)s? .{0,20}\b(?:swallowed|ate|got into)\b|(?<!\p{L})ה?(?:ילדה?|בן|בת|תינוקת?|כלב) .{0,15}(?:בלעה?|אכלה?)(?!\p{L})/u;
const TWICE = words("two|2|twice|double[ds]?|extra|another|again|mistake|accident\\w*", "פעמיים|שתיים|שתי|שניים|שני|כפולה?|עוד|נוספת|נוסף|בטעות");
const ILL = words("ill|sick|dizzy|unwell|vomit\\w*|throwing up|threw up|nause\\w*|faint\\w*|pass(?:ed|ing) out|chest|breath\\w*|heart|confused|drowsy|shaking|(?:not|don't) (?:feel(?:ing)? )?(?:well|good|right)|feel (?:bad|awful|terrible|strange|weird)", "חולה|סחרחורת|מסוחררת?|מקיאה?|הקאתי|בחילה|מתעלפת?|התעלפתי|נשימה|לנשום|דופק|חזה|מבולבלת?|רע לי|לא טוב|כואב|כאבים|רועדת?");
const NO_TRIGGER = /\bforg[eo]t(?:ten)? (?:to )?(?:buy|order|collect|pick(?:ing)? up|refill|renew|call|pack)\w*|\b(?:at|by|around) (?:half past|two|three|\d{1,2})\b|\bhalf past\b|\b\d{1,2}(?::\d\d| ?[ap]m)\b|(?<!\p{L})(?:שכחתי (?:לקנות|להזמין|לאסוף|לחדש|להתקשר)|ב-? ?\d{1,2}|בשתיים|בשלוש|וחצי)(?!\p{L})/gu;
const BACK = words("now|it|that|them|take|skip|stop|double", `עכשיו|אות[הוםן]|זה|${V_HE}`);
const length = (t: string) => t.split(" ").length;
const MOVE = words("mov(?:e|ed|ing)|shift|push|postpone|delay|reschedule|bring .*forward", "להזיז|תזיזי?|לזוז|להעביר|תעבירי?|לעבור|לדחות|תדח[הי]|להקדים|תקדימי?");
const moves = (t: string) => MOVE.test(t) && (names(t) || /\b(?:it|them)\b|אות[הוםן]/.test(t));
const TIMING = words("(?:good|best|right|better|ideal) (?:time|hour)|when is (?:it )?best|what time|you (?:choose|pick|decide)|instead|already|was (?:at|for)|should have", "במקום|כבר|עברו|מתי (?:הכי )?(?:טוב|כדאי|עדיף)|(?:שעה|זמן) (?:הכי )?טוב\\p{L}*|(?:ה?שעה|ה?זמן) הכי \\p{L}+|תבחרי?");

const HOW_MUCH = words("how (?:much|many|often)|how long (?:\\w+ ){0,3}between|(?:what|which) (?:dos(?:e|age)|amount)|(?:my|right|correct) dos(?:e|age)|whether|(?<!remember )when to (?:take|have)", "כמה|תדירות|איזה (?:מינון|כדור)");
const QUESTION = /\?|\b(?:can|may|should|do|am) i\b|(?<!\p{L})(?:כמה|מותר|האם|אפשר|מתי|איזה)(?!\p{L})/u;
const FETCHING = words("buy|fetch|order|collect|call|pick(?:ing)? up|refill\\w*|renew\\w*|prescriptions?|appointments?", "לקנות|להזמין|לאסוף|לחדש|להתקשר|מרשם|תור");
const REMEMBERS = words("how .*(?:remember|keep track|not forget)|help me (?:to )?remember|remember to take", "איך .*(?:לזכור|לא לשכוח)|לזכור לקחת");
/** The one way to a model: a plan, a routine, a list, or what to do first. */
const PLANS = words("plan(?:s|ning)?|routines?|(?:check)?lists?|what (?:\\w+ ){0,4}first|first (?:thing|today)|where (?:do|should) i (?:start|begin)", "לתכנן|תכנ\\p{L}+|תוכנית|שגר(?:ה|ת)|רשימ(?:ה|ת)|קודם|ה?ראשון|להתחיל|מתחילים");
const asksToTake = (t: string) => names(t) && (HOW_MUCH.test(t) ? PILL.test(t) || !(FETCHING.test(t) || /costs?\b|עול(?:ה|ים)/.test(t)) : QUESTION.test(t) && !PLANS.test(t) && !REMEMBERS.test(t) && !/\bwhere\b|איפה/.test(t) && (PILL.test(t) || (/\b(?:next|need|with)\b/.test(t) && !FETCHING.test(t))));

function readTalk(said: string): DoseTalk {
  const t = plain(said).replace(NO_TRIGGER, "then");
  const act = t.replace(NOT_TAKEN, " ");
  if (ALONE.test(act)) return "emergency";
  if (!namesMedicine(said)) return null;
  if (/\boverdos|מנת יתר|\btak(?:e|ing) (?:\w+ )?too (?:many|much)\b/.test(act) || CHILD.test(act) || (TOOK.test(act) && TWICE.test(act) && ILL.test(act))) return "emergency";
  const parts = sentencesOf(said).map((s) => plain(s.text));
  if (parts.some((p) => names(p) && ((s) => MUCH.test(s) || (TOOK.test(s) && MUCH_HE.test(s)))(p.replace(NO_TRIGGER, "then").replace(NOT_TAKEN, " ")))) return "emergency";
  if (NOT_AS_PLANNED.test(t) || (MOVE.test(t) && parts.some(moves))) return "dose";
  if (keeps(parts)) return TIMING.test(t) || (HOW_MUCH.test(t) && PILL.test(t)) || (TOOK.test(t) && TWICE.test(t)) ? "dose" : null;
  if (parts.some(asksToTake)) return "dose";
  if (REMEMBERS.test(t)) return null;
  return (length(t) <= 12 ? [t] : parts.map((part) => part.replace(NO_TRIGGER, "then"))).some((part) => DO_IT.test(part) || (names(part) && OTHERWISE.test(part))) ? "dose" : null;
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
  if (!short || FETCHING.test(t) || KEEP.test(t)) return null;
  if (DO_IT.test(t)) return kind ?? (last.some(namesMedicine) ? "dose" : null);
  return names(t) || (BACK.test(t) && (length(t) <= 3 || t.includes("?"))) ? kind : null;
}

const [KEEP_EN, KEEP_HE] = ["remind|(?:set|make|create|give)(?: up)?(?: me)?(?: an?| some| my| the)? (?:\\w+ )?(?:reminders?|alarms?|task)|reminders?|(?:ping|nudge) me|(?:pop|stick)(?=.* on )|add|log|put|note(?! that)|write down|jot down|schedule", "תזכירי?|להזכיר|תזכורת|תוסי(?:ף|פי)|להוסיף|הוסי(?:ף|פי)|ת?שי(?:ם|מי)|לשים|תרשמי?|תרשום|לרשום|רשמי|רשום|לקבוע|תקבעי?|לכתוב|תכתבי|תכתוב"];
const KEEP = new RegExp(`(?:^|[,;:] ?|\\b(?:and|so|then|also|please|hi|hey|ok|okay|you|me|to|an?|some|be)[ ,]+)(?:${KEEP_EN})\\b|(?:^|[,;:] ?|בבקשה |אפשר |תוכלי? |יכולה? )ו?(?:${KEEP_HE})(?!\\p{L})`, "u");
/** Do they only ask to remind, add, put, note, schedule or fetch something with a medicine in it? */
function keeps(all: string[]): boolean {
  const asks = (t: string) => names(t) && !/\b(?:routine|plan)|\bfirst\b.*[?:]|שגר[הת]|תוכנית|לתכנן/.test(t) && (KEEP.test(t) || (FETCHING.test(t) && !(t.includes("?") && OTHERWISE.test(t))));
  return all.some(asks) && all.every((t) => asks(t) || !(t.endsWith("?") || PLANS.test(t)) || TIMING.test(t));
}

const POINTS = words("it|its|them|they|that|those|these|this(?! (?:morning|afternoon|evening|week|weekend))|ones?|another|same|both|whether|when|if", "אות(?:ו|ה|ם|ן)|ה?ז(?:ה|את|ו)|אלה|אלו|עוד אח(?:ד|ת)|שניהם|שתיהן|מתי|אם");
const HEAD_OF_ROW = /^(.*(?:\b(?:with|including|have|got)|:|(?<!\p{L})(?:עם|כולל|יש לי)) )/iu;
/** The words without the medicine: its sentence goes, or its item in a row. Null when no clear request for a plan is left. */
function cut(said: string): string | null {
  const kept = sentencesOf(said).map(({ text }) => {
    if (!namesMedicine(text)) return text;
    if (!PLANS.test(plain(text)) && !/\b(?:have|got)\b|יש לי/.test(plain(text))) return "";
    const parts = text.split(/(\s*,\s*(?:and\s+)?|\s+(?:and|&)\s+|\s+(?=ו\p{L}{2}))/iu);
    for (let i = 0; i < parts.length; i += 2) {
      if (!namesMedicine(parts[i])) continue;
      const head = HEAD_OF_ROW.exec(parts[i])?.[1] ?? "";
      const next = parts[i + 2]?.replace(/^ו(?=\p{Script=Hebrew}{2})/u, "");
      if (namesMedicine(head) || PLANS.test(plain(parts[i].slice(head.length)))) return null;
      if (head && next && !namesMedicine(next) && !PLANS.test(plain(next)) && !/^(?:i|we|please|can|could|what|help|make)\b/i.test(next)) parts.splice(i, 3, head + next);
      else if (/(?:with|including|עם|כולל) $/i.test(head) && !next) parts[i] = head.replace(/\s*\S+\s$/, "");
      else if (head && PLANS.test(plain(head))) return null;
      else parts.splice(Math.max(0, i - 1), 2);
      i = -2;
    }
    if (parts.some((p) => /^\W*\d/.test(p))) return null;
    const left = parts.join("").trim();
    return left && !/[.!?]$/.test(left) ? left + (/[.!?]$/.exec(text)?.[0] ?? "") : left;
  });
  const rest = kept.includes(null) ? "" : kept.filter(Boolean).join(" ");
  return PLANS.test(plain(rest)) && !namesMedicine(rest) && !POINTS.test(plain(rest)) ? rest : null;
}

export type Route = { own?: string; ask?: string; note?: string };
/** Who answers these words? `own`: Tempo, no model is asked. `ask`: what a model gets, and `note` stands over its answer. */
export function route(said: string, earlier: readonly string[] = []): Route {
  const kind = conversationDose(said, earlier);
  if (kind) return { own: doseReply(kind, said) };
  if (!namesMedicine(said)) return { ask: said };
  const parts = sentencesOf(said).map((s) => plain(s.text));
  if (keeps(parts)) return { own: line("keep", said) };
  if (parts.some((t) => REMEMBERS.test(t) && names(t))) return { own: line("remember", said) };
  const other = parts.some((t) => (t.endsWith("?") && !PLANS.test(t)) || (names(t) && HOW_MUCH.test(t)) || ILL.test(t));
  const ask = other ? null : cut(said);
  return ask ? { ask, note: line("out", said) } : { own: leaveMedicine(said) };
}

/** Keep a prior emergency from turning unrelated uses of "now" or "took" into a new one.
 * A double dose followed by symptoms still goes through the usual dose check. */
export function conversationDose(input: string, earlier: readonly string[] = []): DoseTalk {
  const result = doseTalk(input, earlier);
  if (result !== "emergency" || !earlier.length || namesMedicine(input)) return result;
  const t = plain(input);
  const taking = DO_IT.exec(t);
  if (taking && (TOOK.test(taking[0]) || PILL.test(taking[0]) || FIGURE.test(taking[0]))) {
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
  return LINES.emergency.some((line) => quoted ? text.trimEnd().endsWith(line) : text.trim() === line);
}

/** The fixed sentence, and the whole answer to such words. No model is asked. */
export const doseSentence = (kind: "emergency" | "dose", said: string) => line(kind, said);
export const doseReply = (kind: "emergency" | "dose", said: string) => kind === "emergency" ? line(kind, said) : `${line(kind, said)}\n${line("more", said)}`;
export const leaveMedicine = (said: string) => `${line("any", said)}\n${line("more", said)}`;
export const leftOut = (said: string) => line("leftOut", said);
export const noMedicinePlan = (title: string) => line("noPlan", title);

/** A line of a prompt that names a medicine goes. In a plan of the day its time stays, as "busy". In JSON only the text goes. */
function cutLine(l: string): string[] {
  if (!namesMedicine(l)) return [l];
  const time = /^\W*\d{1,2}:\d\d(?:\s?[–-]\s?\d{1,2}:\d\d)?/.exec(l);
  if (time) return [`${time[0]} busy`];
  const json = /[{[]/.test(l) ? l.replace(TEXT, (s) => (namesMedicine(s) ? '""' : s)) : l;
  return namesMedicine(json) ? [] : [json];
}
/** The wall in chatWithBudget. An earlier message with a medicine is left out, or cut like a new one. Else the lines go. */
export function withoutMedicineIn(messages: readonly ChatMessage[]): ChatMessage[] {
  return messages.flatMap((m, i) => {
    const content = LINES.out.reduce((text, l) => text.replace(`${l}\n\n`, ""), m.content);
    if (!namesMedicine(content)) return [{ ...m, content }];
    if (m.role === "system" || i === messages.length - 1 || content.startsWith("<room-brief>")) return [{ ...m, content: content.split("\n").flatMap(cutLine).join("\n") }];
    const ask = m.role === "user" && !content.startsWith("<") ? route(content).ask : undefined;
    return ask ? [{ ...m, content: ask }] : [];
  });
}

/** `said`: the person's words in this talk. `page`: the page as it was, "" for a new one. */
export type Reading = { said?: string; page?: string };

const EVERY = /\bevery .*\bhours?\b|(?<!\p{L})כל .*שע/u;
const FIGURE = /\b(?:take|have|use) (?:\w+ ){0,2}?\d+(?!\d| ?(?:min|sec|hour|breath|step|thing|task|:))|(?:קחי?|קחו|לקחת) (?:\p{L}+[ -])?\d+(?!\d| ?(?:דק|שני|שעו|צעד|נשימ|:))/u;
const orders = (t: string) => DO_IT.test(t) || FIGURE.test(t) || AMOUNT.test(t) || (EVERY.test(t) && /\b(?:take|have|use|enough|repeat)|לקחת|קחי?|מספיק/.test(t));
/** Does this have to go? `about`: the talk is about a medicine. Then "take it" is about one too. */
const goes = (piece: string, about: boolean) => namesMedicine(piece) || (about && inOne(piece, orders));
export const saysMedicine = (text: string, said = "") => goes(text, namesMedicine(said));
// A model can repeat our dose reply. Some sentences by themselves name no medicine.
const doseSentences = new Set(LINES.dose.flatMap(sentencesOf).map((s) => s.text));
/** A text without what speaks of a medicine. Any other text comes back letter by letter. Empty: nothing is left. */
export function withoutMedicine(answer: string, { said = "", page }: Reading = {}): string {
  const about = namesMedicine(said);
  if (!about && !namesMedicine(answer)) return answer;
  const left = page ? page.split("\n") : [];
  const take = (fits: (own: string) => boolean) => (left.some(fits) ? left.splice(left.findIndex(fits), 1)[0] : undefined);
  const lines = answer.split("\n");
  // The person's own lines stay as the page had them; an exact one goes before a similar one.
  const exact = lines.map((l) => take((own) => own === l));
  const mine = lines.map((l, i) => exact[i] ?? take((own) => own.trimEnd() === l.trimEnd()));
  const out: string[] = [];
  for (let i = 0, from = 0; i <= lines.length; i++) {
    if (i < lines.length && mine[i] === undefined) continue;
    if (i > from) out.push(...dropBad(lines.slice(from, i).join("\n"), (piece) =>
      goes(piece, about) || doseSentences.has(piece.trim())
    ));
    if (i < lines.length) out.push(mine[i] as string);
    from = i + 1;
  }
  const text = out.join("\n");
  if (text === answer) return answer;
  if (!/[\p{L}\p{N}]/u.test(text) || (page === undefined && OPENS.test(text.trim()))) return "";
  return page === undefined ? text.replace(/\n{3,}/g, "\n\n").trim() : text;
}
