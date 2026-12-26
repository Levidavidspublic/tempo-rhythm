// Tempo never says what to do with a medicine: docs/specs/tempo-wave/dose.md.
import type { ChatMessage } from "./provider";
import { LINES, MORE } from "./dose-lines";
import { ANY_METAL, ASKING, DAY, DOSE_NAMES, DOSING, DRANK, english, FOOD_BALLS, FOODS, GAME, he, LOSING, METALS, MINERAL, NOBODY, NOUNS, NUMBER, SWALLOW, SWEETS, TAKE, TAKE_HE, words } from "./dose-words";
import { BULLET, sentencesOf } from "./sentences";

export { DOSE_NAMES, NOUNS } from "./dose-words";

const brands = (test: RegExp) => DOSE_NAMES.filter((name) => test.test(name)).join("|");
const [SURE_EN, SURE_HE] = [`\\d+ ?mc?g|overdos\\w*|(?:get|gets|got|getting|had) (?:my|a|the|his|her) shots?|${english(`${NOUNS[0]}|${brands(/[a-z]/)}|\\w+(?:phenidate|amphetamine|amfetamine|oxetine|azepam|prazole|cillin|triptan|profen|traline|citalopram)`)}`, he(`${NOUNS[1]}|${brands(/[א-ת]/)}`)];
const [MED_EN, MED_HE] = [`tablets?|syrups?|${SURE_EN}`, `${he("כדור|סירופ")}|${SURE_HE}`];
const MEDICINE = words(SURE_EN, SURE_HE);
const BOX = /\b(?:pill|medicine|tablet)[ -]?(?:box|organi[sz]er|case)(?:es|s)?\b|(?<!\p{L})ה?קופס(?:ה|ת|אות) (?:ל|ה)?(?:תרופות|כדורים)(?!\p{L})|(?<!\p{L})ה?משח(?:ת|ות) (?:ה?שיניים|נעליים|גילוח)|\bbitter pill\b|\bdose of (?:courage|reality|humou?r|luck|fun)\b/gu;
const BALL = new RegExp(`(?<!\\p{L})[ושהבלכמ]{0,3}(?:${FOOD_BALLS}|כדור(?:ים|י)? (?:ל?ה?(?:${GAME})|לה?(?:מגרש|פארק)(?:ים|י)?|ל(?:משחק(?:ים|י)?|אימו(?:ן|ני|נים)) \\p{L}+))(?!\\p{L})`, "gu");
/** Never a ball. */
const NO_BALL = /(?<!\p{L})[ושהבלכמ]{0,3}(?:שכח(?!\p{L}* (?:את )?ה?כדור(?:ים)? ב(?:מגרש|פארק))|נגד|כאב|לחץ|שינה|לישון)|של ה?(?:ארוח[הת]|בוקר|צהריי?ם|ערב|לילה)(?!\p{L})/u;
/** ש only before ה: שמנת is cream. */
const A = "(?<!\\p{L})(?:ו?ש(?=ה))?[והבלכמ]{0,2}";
const DISH = new RegExp(`(?<!על (?!המנה של))${A}מנ(?:ה|ו?ת(?:יי?ך?|ך)?)(?!\\p{L})`, "u");
const OF = `${A}(?:מנו?ת|מנ(?:ה|ות) (?:\\p{L}+ )?של) `;
const DOSE_OF = new RegExp(`${OF}ה?(?:${DAY}|${MINERAL})(?!\\p{L})`, "u");
/** Any number. The one way out is a food of the list directly behind it, "8 נאגטס" or "100 גרם אורז". */
const DOSE_AT = new RegExp(`${OF}(?:ה?שעה )?${NUMBER}(?!(?: ו?${NUMBER})* ?(?:גרם |ק"ג )?ה?(?:${FOODS})(?!\\p{L}))`, "u");
const LOST = new RegExp(LOSING, "u");
/** Missed or forgotten, it is the dose of whoever is named, unless that is a food, a meal, a job or a delivery. */
const DOSE_FOR = new RegExp(`המנ(?:ה|ות) של (?!ה?(?:${NOBODY})(?!\\p{L}))\\p{L}`, "u");
const PORTION = new RegExp(`${OF}(?!ה?(?:יום|אתמול|מחר))`, "gu");
const SWEET = new RegExp(`סירופ(?:ים|י)? ה?(?:${SWEETS})(?!\\p{L})`, "gu");
const [PILL_HE, SYRUP] = [words("(?!)", he("כדור")), words("syrups?", he("סירופ"))];
const DRINK = /\b(?:water|bottle|coffee|cup|glass|printer|ink)(?:e?s)?\b/;
const V_EN = "tak(?:e|en|es|ing)|took|skip(?:ped|ping)?|doubl(?:e|ed|ing)|stop(?:ped|ping)?|swallow|wait|have|leave";
const V_HE = `(?:תי?)?קחי?|קחו|לקחתי?|טול|טלי|ליטול|[לת]?דלגי?|(?:ל?ה|ת)(?:כפי?ל|פסי?ק|שלי?[םמ]|מתי?[ןנ])י?|ת?חכ[הי]|לחכות`;
const VERB = words(V_EN, V_HE);
const DO_IT = new RegExp(`\\b(?:${V_EN})\\b(?:\\W+\\w+){0,2}?\\W+(?:it|them|those|one|two|2|both|half|now|today's|yesterday's|tonight's|this morning's)\\b|\\bdouble up\\b|\\bdo (?:it|that) (?:now|first)\\b|(?<!\\p{L})ו?(?:${V_HE})(?!\\p{L})(?: [^ ]+){0,2}? (?:אות[הוםן]|אחת?|אחד|שתיים|שתי|שניים|שני|חצי|שעתיים|עכשיו|הפעם|זה)(?!\\p{L})`, "u");
const [TOOK_EN, TOOK_HE] = ["took|taken|had|used|drank|drunk|swallowed|finished|ate|eaten|emptied|downed|gulped|chugged|injected|popped|polished off|knocked back|(?:went|gone) through|doubled", "לקח(?:תי|נו|ת|ה|ו)?|בלע\\p{L}*|נטל\\p{L}*|שת(?:ית|ה|ו|ת)\\p{L}*|שותה|גמר\\p{L}*|סיימ\\p{L}*|רוקנ\\p{L}*|חיסל\\p{L}*|אכל\\p{L}*|השתמש\\p{L}*|הזרי?ק\\p{L}*"];
const TOOK = words(TOOK_EN, TOOK_HE);
const NOT_AS_PLANNED = words("missed|forgot\\w*|skip\\w*|late|overdue|due|overslept|slept in|twice|doubled?|(?:hours?|days?) ago|yesterday|mistake|accidentally|too early|mixed up|threw up|catch up|untouched|already (?:past|after|gone|\\d+|eight|nine|ten)|(?:it's|is|now|well|just) (?:past|after)|passed|(?:haven't|hasn't|not) (?:\\w+ )?taken|(?:was|were) (?:supposed|meant) to|should have", "שכחתי|שכחנו|נשכחה?|פספסתי|החמצתי|דילגתי|לדלג|איחרתי|איחור|מאוחר|התאחר\\p{L}*|פעמיים|כפולה?|להכפיל|הכפלתי|אתמול|בטעות|התבלבלתי|הקאתי|היית[יה]? (?:צריכה?|אמורה?)|כבר (?:אחרי|עבר\\p{L}*|\\d+|שמונה|תשע|עשר)|(?:השעה|הזמן) (?:\\p{L}+ ){0,4}(?:עבר|חלפ)\\p{L}*|עברה? ה(?:שעה|זמן)|לפני (?:[\\p{L}\\d]+ )?שע(?:ה|ות|תיים)");
const OTHERWISE = words("miss\\w*|forget|stop\\w*|less|more|instead|chang\\w*|now|still|two|2|three|3|half|extra|another|quit|reduce|increase|switch|split|earlier|later|did(?:n't| not)|never|ran out|come off|get off|halve|together|at once|safe", "להפסיק|הפסקתי|פחות|יותר|במקום|לשנות|להוריד|להעלות|עכשיו|עדיין|שתיים|שתי|שניים|שני|חצי|עוד|נוספת|נוסף|לא|שלוש|שלושה|ביחד|בבת אחת");
/** "Advil200mg" is three words. */
const apart = (t: string) => t.replace(/(?<=\d)(?=[a-zא-ת])|(?<=[a-zא-ת])(?=\d)/g, " ");
const plain = (text: string, mark = " ") => apart(
  /^[a-z\d\sא-ת.,!?;:()'"-]*$/i.test(text) ? text.replace(/\s+/g, " ").trim().toLowerCase() : text
    .replace(/\\(?:u([\da-f]{4})|(.))/gi, (_all, code?: string, one = "") => (code ? String.fromCharCode(parseInt(code, 16)) : /[nrtbf]/.test(one) ? " " : one))
    .replace(/(?![\u24b6-\u24e9])[\p{So}\p{Lm}\p{No}]/gu, " ")
    .normalize("NFKC")
    .replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff\u00ad\u0591-\u05bd\u05bf-\u05c7]/g, "")
    .replace(/[*_~#`>]+/g, mark)
    .replace(/[\u2018\u2019\u05f3]/g, "'")
    .replace(/[\u2010-\u2015]/g, "-")
    .replace(/(\p{Script=Hebrew})\/[יהתו](?!\p{L})/gu, "$1")
    .replace(/[\s\u05be]+/g, " ").trim().toLowerCase());
const readings = (text: string) => (/[*_~#`>]/.test(text) ? [plain(text), plain(text, ""), plain(text.replace(/(?<=\p{L})[*_~`]+(?=\p{L})/gu, ""))] : [plain(text)]);
const TAKING = words("tak(?:e|es|en|ing)|took|swallow\\w*", TAKE_HE);
const SWALLOWS = words("(?!)", SWALLOW);
/** Taking, missing, forgetting, reminding or asking. */
const ASKED = words("(?!)", ASKING);
const isAsked = (t: string) => TAKING.test(t) || LOST.test(t) || ASKED.test(t) || QUESTION.test(t) || NOT_AS_PLANNED.test(t);
const DOSES = words(...DOSING);
/** A name with a second meaning is a medicine beside a word of a dose, and never as a thing. */
const isTaken = (t: string) => ANY_METAL.test(t) && METALS.some(({ name, thing, always }) => name.test(t) && name.test(t.replace(thing, "box")) && (always || DOSES.test(t)));
const INTAKE = words("tak(?:e|es|en|ing)|took|swallow\\w*|skip\\w*|miss(?:ed)?|forg[eo]t|halve|untouched|noon|too many|ate|dos(?:e|es|age)|mg|doctor|pharmacy|prescription", `${TAKE}|מינון|כמות|רופאה?|מרשם`);
const COUNTED = /(?=.*\b(?:\d+|an?|one|two|three|four|half) tablet).*\b(?:before bed|bedtime|a day|daily|every|each|after|food|water|night|morning)\b|get to my/;
const DRUNK = words("dr[aiu]nk\\w*|spoon\\w*|cough|cold|flu|dose|ml", `${DRANK}|כפית?|שיעול|צינון|שפעת|נגד`);
const EQUIPMENT = /android|ipad|samsung|wi-?fi|bluetooth|laptop|computer|equipment|inventory|graphics|\b(?:screen|app|pen|device|photo|battery|dishwasher)s?\b|\b(?:charg|reboot|restart|updat|drawing|download|install)/;
const SPORT = /כדור(?:סל|גל|עף|יד)|מגרש|פארק(?!ינ)|משחק|לשחק|טניס|הארץ|עגול/;
const FOOD = /אכל|לאכול|אוכל(?! ל)|פלאפל|מסעדה|מנה (?:ראשונה|עיקרית)/;
const AMOUNT = /(?<!\p{L})(?:mg|mcg|ml|milli(?:gram|liter|litre)s?|(?:\d+|one|two|three|four|five|six|ten|a few) drops|מ["'״]{1,2}[גל]|מיליגרם|מיליליטר|(?:\d+|שתי|שלוש|ארבע|חמש) טיפות)(?!\p{L})/u;
/** Forgotten, "המנה של הצהריים" is a meal, when the sentence neither asks nor takes. */
const MEAL = /המנה של ה(?:צהריי?ם|ערב)(?!\p{L})/gu;
const isMeal = (t: string) => LOST.test(t) && !TAKING.test(t) && !ASKED.test(t) && !QUESTION.test(t);
/** One sentence. */
const names = (sentence: string, ball = false) => {
  const all = sentence.replace(BOX, "box");
  const t = all.includes("המנה של ה") && isMeal(all) ? all.replace(MEAL, "box") : all;
  return MEDICINE.test(t) || isTaken(t) || (/\btablets?\b/.test(t) && (INTAKE.test(t) || COUNTED.test(t) || (/\btablets\b/.test(t) && !EQUIPMENT.test(t)))) || (SYRUP.test(t.replace(SWEET, "")) && (DRUNK.test(t) || TAKING.test(t))) || (/\brefills?\b/.test(t) && !DRINK.test(t)) ||
    (t.includes("כדור") && PILL_HE.test(t.replace(BALL, "box")) && (!(ball || SPORT.test(t)) || INTAKE.test(t) || NO_BALL.test(t) || SWALLOWS.test(t) || (/(?:לפני|אחרי)(?!\p{L})/u.test(t) && TAKING.test(t)))) ||
    (t.includes("מנ") && (((DOSE_OF.test(t) || DOSE_AT.test(t)) && isAsked(t)) ||
      (LOST.test(t) && DOSE_FOR.test(t)) ||
      (!FOOD.test(t) && (DOSE_OF.test(t) || (DOSE_AT.test(t) && /המנה של/.test(t)) || (DISH.test(t.replace(PORTION, "")) && (VERB.test(t) || TOOK.test(t) || LOST.test(t) || NOT_AS_PLANNED.test(t)))))));
};
const hebrew = (text: string) => (text.match(/\p{Script=Hebrew}/gu)?.length ?? 0) > (text.match(/[a-z]/gi)?.length ?? 0);
export const line = (which: keyof typeof LINES, said: string) => LINES[which][hebrew(said) ? 1 : 0];
const more = (said: string) => `\n${MORE[hebrew(said) ? 1 : 0]}`;
/** A line break inside a sentence is a space. */
const joined = (text: string) => text.replace(/\r(?=\n)/g, " ").replace(/\n(?=[a-z\u05d0-\u05ea])|\n(?!\s*(?:$|\n|(?:[-*•+]|#+|\d+[.)])\s|\||<\/?[a-z]|\[(?:[ xX]?|[MS]\d+)\]|(?:Task|Page): ))/g, " ");
export const sentencesIn = (text: string) => sentencesOf(joined(text));
/** In a line that is an item, " - " begins the next one. Every sign keeps its place. */
export const itemsApart = (text: string) => text.replace(/ - (?<=^[ \t]*(?:[-*•+]|\d{1,3}[.)])[ \t].* - )/gm, "\n- ");
const inOne = (text: string, test: (t: string) => boolean) => [...new Set([text, itemsApart(text)])].some((one) => sentencesIn(one).some((s) => readings(s.text).some((t) => test(t))));
/** `ball`: the person spoke of a ball, so a bare one is a ball here too. */
export const namesMedicine = (text: string, ball?: unknown) => inOne(text, (t) => names(t, ball === true));
export const isMedicineTask = (title: string) => namesMedicine(title) && (!FETCHING.test(plain(title)) || VERB.test(plain(title)));

export type DoseTalk = "emergency" | "dose" | null;
const [BOX_EN, BOX_HE] = ["(?:box|bottle|pack|packet|strip)", "(?:קופסה|קופסא|חפיסה|חבילה|בקבוק)"];
const WHOLE_HE = `את כל ה${BOX_HE}|(?:את )?(?:כל )?ה?${BOX_HE} ה?(?:שלמה|שלם|מלאה?)|(?:הרבה )?יותר מי?די`;
const NO_MORE = "(?: (?:now|by mistake|by accident|at once|עכשיו|בטעות|בבת אחת))?(?= ?(?:$|[.!?,;]))";
/** Without a word for a medicine. */
const ALONE = words(`(?:swallowed|took|taken) (?:(?:\\w+ )?too (?:many|much)|(?:an?|the|my) (?:whole|entire|full) ${BOX_EN}|the lot|everything|all of (?:it|them)|(?:it|them) all)${NO_MORE}`, `(?:בלע|לקח|נטל)\\p{L}* (?:${WHOLE_HE}|(?:את )?(?:הכו?ל|כול[םן]))${NO_MORE}`);
const MUCH = new RegExp(`\\b(?:${TOOK_EN})\\b.*?\\b(?:too (?:many|much)|(?:more|extra)(?: \\S+){0,8}? than(?! an? (?:hour|minute|day))|extra.* (?:accident\\w*|mistake)|(?:(?:a lot|lots|loads|a ton|tons|plenty|handful|half|all|any)(?: of)?|many|every|whole|entire|full|empty)(?: \\S+){0,3}? (?:${MED_EN}|${BOX_EN})|(?:an?|the|my) (?:\\w+ )?${BOX_EN} of|(?:two|three|\\d+) (?:\\w+ )?${BOX_EN}s|(?:[5-9]|\\d{2,}|five|six|seven|eight|nine|ten|twelve|fifteen|twenty|thirty|forty|fifty)(?! ?(?:m[gl]|mcg|milli))(?: times|(?: [\\w-]+){0,2} (?:${MED_EN})))\\b|\\b(?:emptied|finished|downed|polished off|knocked back) (?:an?|the|my|all) (?:\\w+ ){0,2}${BOX_EN}\\b`, "u");
const MUCH_HE = new RegExp(`${WHOLE_HE}|הרבה מי?די|יותר(?: \\p{L}+){0,3} ממה|(?:הרבה|המון|מלא|כל|חופן|חצי)(?: \\p{L}+){0,2}? ה?(?:${MED_HE}|${BOX_HE})(?!\\p{L})|${BOX_HE} של|(?:\\d{2,}|[5-9]|חמישה|שישה|שבעה|שמונה|תשעה|עשרה|עשרים|שלושים) (?:${MED_HE})(?!\\p{L})`, "u");
/** A "not" at another place takes nothing back. */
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
const QUESTION = /\?|\b(?:can|could|may|must|should|do|am) i\b|(?<!\p{L})(?:כמה|מותר|האם|אפשר|כדאי|יכולה?|מתי|איזה)(?!\p{L})/u;
const FETCHING = words("buy|fetch|order|collect|call|pick(?:ing)? up|refill\\w*|renew\\w*|prescriptions?|appointments?", "לקנות|להזמין|לאסוף|לחדש|להתקשר|מרשם|תור");
const REMEMBERS = words("how .*(?:remember|keep track|not forget)|help me (?:to )?remember|remember to take", "איך .*(?:לזכור|לא לשכוח)|לזכור לקחת");
const PLANS = words("plan(?:s|ning)?|routines?|(?:check)?lists?|what (?:\\w+ ){0,4}first|first (?:thing|today)|where (?:do|should) i (?:start|begin)", "לתכנן|תכנ\\p{L}+|תוכנית|שגר(?:ה|ת)|רשימ(?:ה|ת)|קודם|ה?ראשון|להתחיל|מתחילים");
const taking = (t: string) => INTAKE.test(t) || AMOUNT.test(t);
const asksToTake = (t: string) => names(t) && (HOW_MUCH.test(t) ? taking(t) || !(FETCHING.test(t) || /costs?\b|(?<!\p{L})עול(?:ה|ים)/u.test(t)) : QUESTION.test(t) && !PLANS.test(t) && !REMEMBERS.test(t) && !/\bwhere\b|איפה/.test(t) && (taking(t) || (/\b(?:next|need|with)\b/.test(t) && !FETCHING.test(t))));
const plainParts = (said: string) => [...new Set(sentencesIn(said).map((s) => plain(s.text)))];
/** The wish itself, up to what shall be in it: "Make a list to", "Plan my day with", "תכין רשימה של". */
const WISH = /^.*?(?:\b(?:(?:check)?lists?|plan(?:s|ning)?|routines?)\b(?:\s+[\w']+){0,3}?(?:\s+(?:to|with|of|for|that has|including)\b|\s*[:,])|(?:רשימ[הת]|תוכנית|שגר[הת]|תכנ\p{L}+)(?:\s+\p{L}+){0,3}?(?:\s+(?:של|עם)(?!\p{L})|\s*[:,]|\s+ל(?=\p{L})))/iu;
/** A wish for a plan or a list with other things in it too, not to put something on one. */
const isOneOfMany = (said: string) => PLANS.test(plain(said)) && !/\b(?:to|on) (?:my|the|a) (?:\w+ )?list|[לב]רשימ/i.test(said) && !plainParts(said).some(asksToTake) &&
  said.replace(WISH, "").split(/[\n,:;+&/.]| - | and | ו(?=\p{L})/iu).map((one) => plain(one)).some((one) => /\p{L}/u.test(one) && !names(one) && !PLANS.test(one));
function readTalk(said: string): DoseTalk {
  const t = plain(said).replace(NO_TRIGGER, "then");
  const act = t.replace(NOT_TAKEN, " ");
  if (ALONE.test(act) || (said.includes("\n") && ALONE.test(plain(said.replace(/\n/g, ". ")).replace(NOT_TAKEN, " ")))) return "emergency";
  if (!namesMedicine(said)) return null;
  if (/\boverdos|(?<!\p{L})מנת יתר|\btak(?:e|ing) (?:\w+ )?too (?:many|much)\b/u.test(act) || CHILD.test(act) || (TOOK.test(act) && TWICE.test(act) && ILL.test(act))) return "emergency";
  const parts = plainParts(said);
  if (parts.some((p) => names(p) && ((s) => MUCH.test(s) || (TOOK.test(s) && MUCH_HE.test(s)))(p.replace(NO_TRIGGER, "then").replace(NOT_TAKEN, " ")))) return "emergency";
  if (NOT_AS_PLANNED.test(t) || (MOVE.test(t) && parts.some(moves))) return "dose";
  if (isOneOfMany(said)) return null;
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
  if (DO_IT.test(t)) return kind ?? (last.some((turn) => namesMedicine(turn)) ? "dose" : null);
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
/** `own`: Tempo answers. `ask`: a model gets it as it is. */
export function route(said: string, earlier: readonly string[] = []): Route {
  const kind = doseTalk(said, earlier);
  if (kind) return { own: doseReply(kind, said) };
  if (!namesMedicine(said)) return earlier.slice(-2).some((turn) => namesMedicine(turn)) && (OF_IT.test(plain(said)) || ILL.test(plain(said)) || (/\?\s*$/.test(said) && length(plain(said)) <= 6 && namesMedicine(earlier.at(-1) ?? ""))) ? { own: leaveMedicine(said) } : { ask: said };
  const parts = plainParts(said);
  if (isOneOfMany(said)) return { own: line("plan", said) };
  if (keeps(parts)) return { own: line("keep", said) };
  if (parts.some((t) => REMEMBERS.test(t) && names(t))) return { own: line("remember", said) };
  return { own: parts.some((t) => PLANS.test(t)) ? line("plan", said) : leaveMedicine(said) };
}
export const doseSentence = (kind: "emergency" | "dose", said: string) => line(kind, said);
export const doseReply = (kind: "emergency" | "dose", said: string) => line(kind, said) + (kind === "dose" ? more(said) : "");
export const leaveMedicine = (said: string) => line("any", said) + more(said);

const textsOf = (thing: unknown): string => (typeof thing === "string" ? thing : thing && typeof thing === "object" ? Object.values(thing).map(textsOf).join("\n\n") : "");
/** What the app puts beside a message. Each is one thing, read as it was saved, and goes whole. */
export const medicineFree = <T>(things: readonly T[]): T[] => things.filter((thing) => !namesMedicine(textsOf(thing)));

const TEXT = /"(?:[^"\\]|\\.)*"/g;
const JSON_LINE = /[{[]\s*"/;
/** Every line of a sentence with a medicine goes. A time in it stays. In JSON each text is read alone. */
function wall(text: string): string {
  const lines = text.split("\n").map((l) => (JSON_LINE.test(l) ? l.replace(TEXT, (s) => (namesMedicine(s.slice(1, -1).replace(/\\[nr]/g, "\n")) ? '""' : s)) : l));
  const read = lines.map((l) => (JSON_LINE.test(l) ? l.replace(TEXT, (s) => " ".repeat(s.length)) : l)).join("\n");
  const named = sentencesIn(read).filter((s) => namesMedicine(s.text));
  let start = 0;
  return lines.flatMap((l) => {
    const from = start;
    start += l.length + 1;
    if (!named.some((s) => s.start < start && s.end > from)) return [l];
    const time = /\d{1,2}:\d\d(?:\s?[–-]\s?\d{1,2}:\d\d)?/.exec(l);
    return time ? [`${BULLET.exec(l)?.[0] ?? ""}${time[0]} busy`] : [];
  }).join("\n");
}
/** The wall in chatWithBudget. An earlier message that names one goes. `own`, which route() let through, stays. */
export const withoutMedicineIn = (messages: readonly ChatMessage[]): ChatMessage[] =>
  messages.flatMap(({ role, content, own }, i) => {
    const early = !own && role !== "system" && i < messages.length - 1 && !content.startsWith("<room-brief>");
    if (early) return namesMedicine(content) ? [] : [{ role, content }];
    return [{ role, content: own ? content.split(own).map(wall).join(own) : wall(content) }];
  });

const EVERY = /\bevery .*\bhours?\b|(?<!\p{L})כל .*שע(?:ה|ות|תיים)/u;
const FIGURE = /\b(?:take|have|use) (?:\w+ ){0,2}?\d+(?!\d| ?(?:min|sec|hour|breath|step|thing|task|:))|(?:קחי?|קחו|לקחת) (?:\p{L}+[ -])?\d+(?!\d| ?(?:דק|שני|שעו|צעד|נשימ|:))/u;
const orders = (t: string) => DO_IT.test(t) || FIGURE.test(t) || AMOUNT.test(t) || (EVERY.test(t) && /\b(?:take|have|use|enough|repeat)|לקחת|קחי?|מספיק/.test(t));
/** Does a row say more of a medicine than its name: a number, an amount, or a word of taking? */
export const saysHow = (row: string) => readings(row).some((t) => /\d|\b(?:one|two|three|four|five|six|few|couple)\b/.test(t) || new RegExp(`(?<!\\p{L})${NUMBER}`, "u").test(t) || AMOUNT.test(t) || DOSES.test(t) || VERB.test(t) || INTAKE.test(t.replace(/prescription|מרשם/g, "")));
/** With `said` about one, in a job, "take it" and "400 mg" count too. */
export const saysMedicine = (text: string, said = "") => namesMedicine(text) || (namesMedicine(said) && inOne(text, orders));

/** `asked`: the message that this answers. */
export const withoutMedicine = (answer: string, { said = "", asked = "" }: { said?: string; asked?: string } = {}) => {
  const ball = asked.includes("כדור") && !namesMedicine(asked);
  return namesMedicine(answer, ball) || (!ball && saysMedicine(answer, said)) ? "" : answer;
};
