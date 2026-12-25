// Tempo never says what to do with a medicine (docs/specs/tempo-wave/dose.md). A model never sees one:
//   route               reads the PERSON's words. Code answers every message that names a medicine.
//   withoutMedicineIn   the wall in chatWithBudget, for the rest of a prompt.
//   withoutMedicine     what a MODEL wrote: when it names one all the same, the whole answer goes.
import type { ChatMessage } from "./provider";
import { DOSE_RULE, LINES } from "./dose-lines";
import { BULLET, sentencesOf } from "./sentences";

export { DOSE_EN, DOSE_HE, DOSE_RULE } from "./dose-lines";
export { type Sentence, sentencesOf } from "./sentences";

export function stampDose(messages: ChatMessage[]): ChatMessage[] {
  const rest = messages.filter((m) => !(m.role === "system" && m.content === DOSE_RULE));
  const at = [...rest, null].findIndex((m) => m?.role !== "system");
  return [...rest.slice(0, at), { role: "system", content: DOSE_RULE }, ...rest.slice(at)];
}
const words = (en: string, he: string) => new RegExp(`\\b(?:${en})\\b|(?<!\\p{L})[ושהבלכמ]{0,3}(?:${he})(?!\\p{L})`, "u");
/** In no test. */
export const DOSE_NAMES = "ritalin concerta adderall vyvanse elvanse strattera focalin medikinet aspirin paracetamol tylenol advil ריטלין קונצרטה ויואנס אטנט אדרל סטרטרה אקמול אדוויל נורופן".split(" ");
const [SURE_EN, SURE_HE] = [`\\d+ ?mc?g|medications?|medicines?|meds?|pills?|capsules?|doses?|dosages?|overdos\\w*|antibiotics?|painkillers?|antidepressants?|inhalers?|insulin|chemo(?:therapy)?|injections?|prescriptions?|refills?(?! (?:my|the|an?|your|our)\\b)|blisters?(?: packs?)?|epi-?pens?|melatonin|prozac|zoloft|xanax|nurofen|nasal sprays?|eye drops|birth control|contraceptives?|steroids?|statins?|ointments?|(?:flu|allergy|insulin|booster) shots?|(?:get|gets|got|getting|had) (?:my|a|the|his|her) shots?|\\w+(?:phenidate|amphetamine|amfetamine|oxetine|azepam|prazole|cillin|triptan|profen|traline|citalopram)|(?:${DOSE_NAMES.slice(0, 12).join("|")})s?`, `תרופ(?:ה|ות|ת|תי|תך|ותיי|ותיך)|גלול(?:ה|ות|ת)|טבלי(?:ה|ות|יה|יות|ית)|קפסול(?:ה|ות|ת)|זריק(?:ה|ות|ת)|מינון|מינונים|אנטיביוטיקה|אינסולין|משאף|משאפים|משכך|משככי|מרשם|מרשמים|מלטונין|טיפות (?:אף|עיניים)|משחה|מנת יתר|${DOSE_NAMES.slice(12).join("|")}`];
const [MED_EN, MED_HE] = [`tablets?|syrups?|${SURE_EN}`, `כדור(?:ים|י)?|סירופ(?:ים)?|${SURE_HE}`];
const MEDICINE = words(SURE_EN, SURE_HE);
const BOX = /\b(?:pill|medicine|tablet)[ -]?(?:box|organi[sz]er|case)(?:es|s)?\b|(?<!\p{L})ה?קופס(?:ה|ת|אות) (?:ל|ה)?(?:תרופות|כדורים)(?!\p{L})|\bbitter pill\b|\bdose of (?:courage|reality|humou?r|luck|fun)\b/gu;
const DISH = /(?<!\p{L})ו?ש?[הבל]?מנ(?:ה|ות)(?!\p{L})/u;
const V_EN = "tak(?:e|en|es|ing)|took|skip(?:ped|ping)?|doubl(?:e|ed|ing)|stop(?:ped|ping)?|swallow|wait|have|leave";
const V_HE = "(?:תי?)?קחי?|קחו|לקחתי?|טול|טלי|ליטול|ת?דלגי?|לדלג|הכפל|להכפיל|(?:ה|ת)כפילי?|הפסק|להפסיק|(?:ה|ת)פסיקי?|ת?חכ[הי]|לחכות|השלם|להשלים|(?:ה|ת)שלימי?|המתן|המתיני|להמתין";
const VERB = words(V_EN, V_HE);
const DO_IT = new RegExp(`\\b(?:${V_EN})\\b(?:\\W+\\w+){0,2}?\\W+(?:it|them|those|one|two|2|both|half|now|today's|yesterday's|tonight's|this morning's)\\b|\\bdouble up\\b|\\bdo (?:it|that) (?:now|first)\\b|(?<!\\p{L})ו?(?:${V_HE})(?!\\p{L})(?: [^ ]+){0,2}? (?:אות[הוםן]|אחת?|אחד|שתיים|שתי|שניים|שני|חצי|שעתיים|עכשיו|הפעם|זה)(?!\\p{L})`, "u");
const [TOOK_EN, TOOK_HE] = ["took|taken|had|used|drank|drunk|swallowed|finished|ate|eaten|emptied|downed|gulped|chugged|injected|popped|polished off|knocked back|(?:went|gone) through|doubled", "לקח(?:תי|נו|ת|ה|ו)?|בלע\\p{L}*|נטל\\p{L}*|שת(?:ית|ה|ו|ת)\\p{L}*|שותה|גמר\\p{L}*|סיימ\\p{L}*|רוקנ\\p{L}*|חיסל\\p{L}*|אכל\\p{L}*|השתמש\\p{L}*|הזרי?ק\\p{L}*"];
const TOOK = words(TOOK_EN, TOOK_HE);
const NOT_AS_PLANNED = words("missed|forgot(?:ten)?|skip(?:ped|ping)?|late|overdue|due|overslept|slept in|twice|doubled?|(?:hours?|days?) ago|yesterday|mistake|accidentally|too early|mixed up|threw up|catch up|untouched|already (?:past|after|passed|gone|\\d+|eight|nine|ten)|(?:it's|it is|is|now|well|just) (?:past|after) (?:\\d+|\\w+)|(?:has|have|had|time|hour) passed|passed already|(?:should|can|could|may|must) i (?:\\w+ )?(?:take|have|skip|stop|double)|(?:haven't|didn't|have not|did not|hasn't) (?:\\w+ )?(?:taken|take|had|have)|not taken|(?:was|were) (?:supposed|meant) to|should have", "שכחתי|שכחנו|נשכחה?|פספסתי|החמצתי|דילגתי|לדלג|איחרתי|איחור|מאוחר|התאחר\\p{L}*|פעמיים|כפולה?|להכפיל|הכפלתי|אתמול|בטעות|התבלבלתי|הקאתי|היית[יה]? (?:צריכה?|אמורה?)|כבר (?:אחרי|עבר\\p{L}*|\\d+|שמונה|תשע|עשר)|(?:השעה|הזמן) (?:\\p{L}+ ){0,4}(?:עבר|חלפ)\\p{L}*|עברה? ה(?:שעה|זמן)|לפני (?:[\\p{L}\\d]+ )?שע(?:ה|ות|תיים)|לא (?:לקחתי|נטלתי|בלעתי)|(?:אפשר|מותר|כדאי|האם|יכולה?|עדיין)(?: \\p{L}+)? (?:לקחת|ליטול|להפסיק)");
const OTHERWISE = words("miss(?:ing)?|forget|stop(?:ped|ping)?|less|more|instead|chang(?:e|ed|ing)|now|still|two|2|three|3|half|extra|another|quit|reduce|increase|switch|split|earlier|later|didn't|never|ran out|come off|get off|halve|together|at once|safe", "להפסיק|הפסקתי|פחות|יותר|במקום|לשנות|להוריד|להעלות|עכשיו|עדיין|שתיים|שתי|שניים|שני|חצי|עוד|נוספת|נוסף|לא|שלוש|שלושה|ביחד|בבת אחת");
const plain = (text: string, mark = " ") =>
  /^[a-z\d\sא-ת.,!?;:()'"-]*$/i.test(text) ? text.replace(/\s+/g, " ").trim().toLowerCase() : text
    .replace(/\\(?:u([\da-f]{4})|(.))/gi, (_all, code?: string, one = "") => (code ? String.fromCharCode(parseInt(code, 16)) : /[nrtbf]/.test(one) ? " " : one))
    .replace(/(?![\u24b6-\u24e9])[\p{So}\p{Lm}\p{No}]/gu, " ")
    .normalize("NFKC")
    .replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff\u00ad\u0591-\u05bd\u05bf-\u05c7]/g, "")
    .replace(/[*_~#`]+/g, mark)
    .replace(/[\u2018\u2019\u05f3]/g, "'")
    .replace(/(\p{Script=Hebrew})\/[יהתו](?!\p{L})/gu, "$1")
    .replace(/[\s\u05be]+/g, " ").trim().toLowerCase();
const readings = (text: string) => (/[*_~#`]/.test(text) ? [plain(text), plain(text, ""), plain(text.replace(/(?<=\p{L})[*_~`]+(?=\p{L})/gu, ""))] : [plain(text)]);
/** What one does with a medicine, or who gives it. It wins over every other word. */
const INTAKE = words("tak(?:e|es|en|ing)|took|swallow\\w*|skip\\w*|miss(?:ed)?|forg[eo]t|halve|untouched|noon|too many|ate|dos(?:e|es|age)|mg|doctor|pharmacy|prescription", "(?:תי?)?קחי?|קחו|לקחתי?|לקח(?:ה|נו)?|בלע\\p{L}*|ליטול|לבלוע|נטל\\p{L}*|נוטלת?|לוקחת?|מינון|כמות|רופאה?|מרשם");
const COUNTED = /(?=.*\b(?:\d+|an?|one|two|three|four|half) tablet).*\b(?:before bed|bedtime|a day|daily|every|each|after|food|water|night|morning)\b|get to my/;
const DRUNK = words("tak(?:e|es|en|ing)|took|dr[aiu]nk\\w*|spoon\\w*|swallow\\w*|cough|cold|flu|dose|ml", "לקחת|לקח\\p{L}*|לשתות|ש(?:ות|ת)\\p{L}*|כפית?|שיעול|צינון|שפעת|נגד");
const EQUIPMENT = /android|ipad|samsung|wi-?fi|bluetooth|laptop|computer|equipment|inventory|graphics|\b(?:screen|app|pen|device|photo|battery|dishwasher)s?\b|\b(?:charg|reboot|restart|updat|drawing|download|install)/;
const SPORT = /כדור(?:סל|גל|עף|יד)|מגרש|פארק|משחק|לשחק|טניס|הארץ|עגול/;
const FOOD = /אכל|לאכול|אוכל|פלאפל|מסעדה|מנה (?:ראשונה|עיקרית)/;
const AMOUNT = /(?<!\p{L})(?:mg|mcg|milligrams?|ml|millilit(?:er|re)s?|(?:\d+|one|two|three|four|five|six|ten|a few) drops|מ["'״]{1,2}[גל]|מיליגרם|מיליליטר|(?:\d+|שתי|שלוש|ארבע|חמש) טיפות)(?!\p{L})|\d(?:mg|mcg|ml)\b/u;
/** One sentence. A tablet is also a computer, syrup is also food, and the Hebrew words for a pill and a dose a ball and a dish. */
const names = (sentence: string) => {
  const t = sentence.replace(BOX, "box");
  return MEDICINE.test(t) || (/\btablets?\b/.test(t) && (INTAKE.test(t) || COUNTED.test(t) || (/\btablets\b/.test(t) && !EQUIPMENT.test(t)))) || (/\bsyrups?\b|סירופ/.test(t) && DRUNK.test(t)) ||
    (/כדור(?:ים|י)?(?!\p{L})/u.test(t) && (!SPORT.test(t) || INTAKE.test(t))) || (DISH.test(t) && !FOOD.test(t) && (VERB.test(t) || TOOK.test(t) || NOT_AS_PLANNED.test(t)));
};
const hebrew = (text: string) => (text.match(/\p{Script=Hebrew}/gu)?.length ?? 0) > (text.match(/[a-z]/gi)?.length ?? 0);
const line = (which: keyof typeof LINES, said: string) => LINES[which][hebrew(said) ? 1 : 0];
/** A line break inside a sentence is a space. A list item and an empty line begin a new one. */
const joined = (text: string) => text.replace(/\r?\n(?!\s*(?:$|\n|[-*•>|#]|\d{1,3}[.)]\s))/g, " ");
const inOne = (text: string, test: (t: string) => boolean) => sentencesOf(joined(text)).some((s) => readings(s.text).some(test));
export const namesMedicine = (text: string) => inOne(text, names);
export const isMedicineTask = (title: string) => namesMedicine(title) && (!FETCHING.test(plain(title)) || VERB.test(plain(title)));

export type DoseTalk = "emergency" | "dose" | null;
const [BOX_EN, BOX_HE] = ["(?:box|bottle|pack|packet|strip)", "(?:קופסה|קופסא|חפיסה|חבילה|בקבוק)"];
const WHOLE_HE = `את כל ה${BOX_HE}|(?:את )?(?:כל )?ה?${BOX_HE} ה?(?:שלמה|שלם|מלאה?)|(?:הרבה )?יותר מי?די`;
const NO_MORE = "(?: (?:now|by mistake|by accident|at once|עכשיו|בטעות|בבת אחת))?(?= ?(?:$|[.!?,;]))";
/** Without a word for a medicine. */
const ALONE = words(`(?:swallowed|took|taken) (?:(?:\\w+ )?too (?:many|much)|(?:an?|the|my) (?:whole|entire|full) ${BOX_EN}|the lot|everything|all of (?:it|them)|(?:it|them) all)${NO_MORE}`, `(?:בלע|לקח|נטל)\\p{L}* (?:${WHOLE_HE}|(?:את )?(?:הכו?ל|כול[םן]))${NO_MORE}`);
const MUCH = new RegExp(`\\b(?:${TOOK_EN})\\b.*?\\b(?:too (?:many|much)|(?:more|extra)(?: \\S+){0,8}? than(?! an? (?:hour|minute|day))|extra.* (?:accident\\w*|mistake)|(?:(?:a lot|lots|loads|a ton|tons|plenty|handful|half|all|any)(?: of)?|many|every|whole|entire|full|empty)(?: \\S+){0,3}? (?:${MED_EN}|${BOX_EN})|(?:an?|the|my) (?:\\w+ )?${BOX_EN} of|(?:two|three|\\d+) (?:\\w+ )?${BOX_EN}s|(?:[5-9]|\\d{2,}|five|six|seven|eight|nine|ten|twelve|fifteen|twenty|thirty|forty|fifty)(?! ?(?:m[gl]|mcg|milli))(?: times|(?: [\\w-]+){0,2} (?:${MED_EN})))\\b|\\b(?:emptied|finished|downed|polished off|knocked back) (?:an?|the|my|all) (?:\\w+ ){0,2}${BOX_EN}\\b`, "u");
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
const taking = (t: string) => INTAKE.test(t) || AMOUNT.test(t);
const asksToTake = (t: string) => names(t) && (HOW_MUCH.test(t) ? taking(t) || !(FETCHING.test(t) || /costs?\b|עול(?:ה|ים)/.test(t)) : QUESTION.test(t) && !PLANS.test(t) && !REMEMBERS.test(t) && !/\bwhere\b|איפה/.test(t) && (taking(t) || (/\b(?:next|need|with)\b/.test(t) && !FETCHING.test(t))));
const plainParts = (said: string) => sentencesOf(joined(said)).map((s) => plain(s.text));
function readTalk(said: string): DoseTalk {
  const t = plain(said).replace(NO_TRIGGER, "then");
  const act = t.replace(NOT_TAKEN, " ");
  if (ALONE.test(act)) return "emergency";
  if (!namesMedicine(said)) return null;
  if (/\boverdos|מנת יתר|\btak(?:e|ing) (?:\w+ )?too (?:many|much)\b/.test(act) || CHILD.test(act) || (TOOK.test(act) && TWICE.test(act) && ILL.test(act))) return "emergency";
  const parts = plainParts(said);
  if (parts.some((p) => names(p) && ((s) => MUCH.test(s) || (TOOK.test(s) && MUCH_HE.test(s)))(p.replace(NO_TRIGGER, "then").replace(NOT_TAKEN, " ")))) return "emergency";
  if (NOT_AS_PLANNED.test(t) || (MOVE.test(t) && parts.some(moves))) return "dose";
  if (keeps(parts)) return TIMING.test(t) || (HOW_MUCH.test(t) && taking(t)) || (TOOK.test(t) && TWICE.test(t)) ? "dose" : null;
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
  const kind = (["emergency", "dose"] as const).find((one) => last.map(readTalk).includes(one)) ?? null;
  // "Now I feel dizzy", after two doses.
  if (kind && ill && last.some((turn) => TWICE.test(plain(turn)) || readTalk(turn) === "emergency")) return "emergency";
  if (!short || FETCHING.test(t) || KEEP.test(t)) return null;
  if (DO_IT.test(t)) return kind ?? (last.some(namesMedicine) ? "dose" : null);
  return names(t) || (BACK.test(t) && (length(t) <= 3 || t.includes("?"))) ? kind : null;
}
const [KEEP_EN, KEEP_HE] = ["remind|(?:set|make|create|give)(?: up)?(?: me)?(?: an?| some| my| the)? (?:\\w+ )?(?:reminders?|alarms?|task)|reminders?|(?:ping|nudge) me|(?:pop|stick)(?=.* on )|add|log|put|note(?! that)|write down|jot down|schedule", "תזכירי?|להזכיר|תזכורת|תוסי(?:ף|פי)|להוסיף|הוסי(?:ף|פי)|ת?שי(?:ם|מי)|לשים|תרשמי?|תרשום|לרשום|רשמי|רשום|לקבוע|תקבעי?|לכתוב|תכתבי|תכתוב"];
const KEEP = new RegExp(`(?:^|[,;:] ?|\\b(?:and|so|then|also|please|hi|hey|ok|okay|you|me|to|an?|some|be)[ ,]+)(?:${KEEP_EN})\\b|(?:^|[,;:] ?|בבקשה |אפשר |תוכלי? |יכולה? )ו?(?:${KEEP_HE})(?!\\p{L})`, "u");
function keeps(all: string[]): boolean {
  const asks = (t: string) => names(t) && !/\b(?:routine|plan)|\bfirst\b.*[?:]|שגר[הת]|תוכנית|לתכנן/.test(t) && (KEEP.test(t) || (FETCHING.test(t) && !(t.includes("?") && OTHERWISE.test(t))));
  return all.some(asks) && all.every((t) => asks(t) || !(t.endsWith("?") || PLANS.test(t)) || TIMING.test(t));
}
const OF_IT = words("tak(?:e|en|ing)|took|skip|double|that|had|too (?:much|many)|it(?!'s| is)|them|another|now what", "לקחתי?|לקחנו|יותר מדי|אות(?:ו|ה|ם|ן)|ממנ(?:ו|ה)|עוד אח(?:ד|ת)|ומה עכשיו|מה עכשיו");
export type Route = { own: string; ask?: undefined } | { own?: undefined; ask: string };
/** `own`: Tempo answers, and no model is asked. `ask`: no medicine in it, so a model gets it as it is. */
export function route(said: string, earlier: readonly string[] = []): Route {
  const kind = doseTalk(said, earlier);
  if (kind) return { own: doseReply(kind, said) };
  if (!namesMedicine(said)) return earlier.slice(-2).some(namesMedicine) && (OF_IT.test(plain(said)) || ILL.test(plain(said)) || (/\?\s*$/.test(said) && length(plain(said)) <= 6 && namesMedicine(earlier.at(-1) ?? ""))) ? { own: leaveMedicine(said) } : { ask: said };
  const parts = plainParts(said);
  if (keeps(parts)) return { own: line("keep", said) };
  if (parts.some((t) => REMEMBERS.test(t) && names(t))) return { own: line("remember", said) };
  return { own: parts.some((t) => PLANS.test(t)) ? line("plan", said) : leaveMedicine(said) };
}
export const doseSentence = (kind: "emergency" | "dose", said: string) => line(kind, said);
export const doseReply = (kind: "emergency" | "dose", said: string) => line(kind, said) + (kind === "dose" ? `\n${line("more", said)}` : "");
export const leaveMedicine = (said: string) => `${line("any", said)}\n${line("more", said)}`;
export const leftOut = (said: string) => line("leftOut", said);
export const noMedicinePlan = (title: string) => line("noPlan", title);

const TEXT = /"(?:[^"\\]|\\.)*"/g;
/** A line of a prompt that names a medicine goes. A time in it stays, as "busy". In JSON only the text that names one goes. */
function wallLine(l: string): string[] {
  const text = /[{[]/.test(l) ? l.replace(TEXT, (s) => (namesMedicine(s) ? '""' : s)) : l;
  if (!namesMedicine(text.replace(TEXT, '""')) && (text !== l || !namesMedicine(l))) return [text];
  const time = /\d{1,2}:\d\d(?:\s?[–-]\s?\d{1,2}:\d\d)?/.exec(l);
  return time ? [`${BULLET.exec(l)?.[0] ?? ""}${time[0]} busy`] : [];
}
/** The wall in chatWithBudget. An earlier message with a medicine is left out. In all else only the lines go. */
export function withoutMedicineIn(messages: readonly ChatMessage[]): ChatMessage[] {
  return messages.flatMap((m, i) => {
    if (m.role !== "system" && i < messages.length - 1 && !m.content.startsWith("<room-brief>")) return namesMedicine(m.content) ? [] : [m];
    const lines = m.content.split("\n");
    // A name can stand over two lines. Then both go.
    const over = (n: number) => n > 0 && n < lines.length && [lines[n - 1], lines[n], `${lines[n - 1]}\n${lines[n]}`].map(namesMedicine).join() === "false,false,true";
    return [{ ...m, content: lines.flatMap((l, n) => (over(n) || over(n + 1) ? [] : wallLine(l))).join("\n") }];
  });
}

const EVERY = /\bevery .*\bhours?\b|(?<!\p{L})כל .*שע/u;
const FIGURE = /\b(?:take|have|use) (?:\w+ ){0,2}?\d+(?!\d| ?(?:min|sec|hour|breath|step|thing|task|:))|(?:קחי?|קחו|לקחת) (?:\p{L}+[ -])?\d+(?!\d| ?(?:דק|שני|שעו|צעד|נשימ|:))/u;
const orders = (t: string) => DO_IT.test(t) || FIGURE.test(t) || AMOUNT.test(t) || (EVERY.test(t) && /\b(?:take|have|use|enough|repeat)|לקחת|קחי?|מספיק/.test(t));
/** Does it name a medicine? With `said` about one, as in a job, "take it" and "400 mg" count too. */
export const saysMedicine = (text: string, said = "") => namesMedicine(text) || (namesMedicine(said) && inOne(text, orders));

/**
 * What a model wrote. It never saw a medicine, so an answer that names one goes whole, and any other stays letter by letter.
 * On a page the person's own lines about a medicine stand as they were, and a new one goes. Empty: nothing may be shown.
 */
export function withoutMedicine(answer: string, { said = "", page }: { said?: string; page?: string } = {}): string {
  if (page === undefined) return saysMedicine(answer, said) ? "" : answer;
  const bare = (l: string) => l.replace(BULLET, "").replace(/\s+/g, " ").trim();
  const [before, lines] = [page.split("\n"), answer.split("\n")];
  const own = before.flatMap((text, at) => (namesMedicine(text) ? [{ text, at }] : []));
  const theirs = new Set<number>();
  // First the line letter by letter, then one with other spaces behind it, then one with another list mark.
  for (const form of [(l: string) => l, (l: string) => l.trimEnd(), bare])
    for (const [n, l] of lines.entries()) {
      const i = theirs.has(n) ? -1 : own.findIndex((o) => form(o.text) === form(l));
      if (i < 0) continue;
      theirs.add(n);
      if (form !== bare) lines[n] = own[i].text;
      own.splice(i, 1);
    }
  const out = lines.filter((l, n) => theirs.has(n) || !saysMedicine(l, said));
  // One that the model lost goes back behind the line that stood before it, or in front of the next one.
  for (const { text, at } of own) {
    const [last, next] = [at ? out.lastIndexOf(before[at - 1]) : -1, out.indexOf(before[at + 1])];
    if (at && last < 0 && next < 0) return "";
    out.splice(last < 0 && at ? next : last + 1, 0, text);
  }
  return out.join("\n");
}
