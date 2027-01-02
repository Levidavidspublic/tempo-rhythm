// Plain reports of danger to a life. They bring the fixed emergency answer of dose-lines.ts.
// This only adds to the older checks: it can turn their "no" into an emergency, and never the other way.
// Rather one false alarm than one silence: only the few ordinary sentences at the end of this file stay quiet.
import { normalizeText, onTextLimit } from "./text-normalization";

/** The oldest check. It reads the text with each run of blanks as one blank, and no exception applies to it. */
const directDanger = /\bi (?:have chest pain|swallowed poison)\b|(?:יש לי כאב(?:ים)? בחזה|בלעתי רעל)(?!\p{L})/iu;
// Replacing every blank of a long text is slow, so it is done only when there is something to fold.
export const saysDirectDanger = (input: string) => directDanger.test(/[^\S ]|  |\u0085/.test(input) ? input.replace(/[\s\u0085]+/g, " ") : input);

// Anyone who does not wake up is in danger, so the subject can be any word. Only these things are excused, further down.
const THING = "(?:laptop|computer|phone|iphone|tablet|ipad|screen|monitor|console|tv|television|watch|device|pc|mac|macbook)";
const THING_HE = "(?<!\\p{L})[ושכ]{0,2}ה?(?:לפטופ|מחשב|טלפון|אייפון|נייד|טאבלט|מסך|צג|קונסולה|טלוויזיה|שעון|מכשיר|מק)";
const NOT = "(?:won'?t|will not|isn'?t|is not|doesn'?t|does not|can'?t|cannot|can not|didn'?t|did not|don'?t|do not|aren'?t|are not|wasn'?t|was not|never|refuse[sd]? to|not)";
// The same before the subject: "Why didn't he wake up?" Not "Don't let the baby wake up".
const ASKED = "(?:won'?t|isn'?t|doesn'?t|can'?t|didn'?t|aren'?t|wasn'?t|don'?t(?= they ))";
const SOON = "(?:(?:just|still|really) )?";
const SOON_HE = "(?:(?:עדיין|פשוט|כבר|בכלל) )?";
const MY = "(?:my|our|the|a|an|this|his|her|their|your)";
// "Do not wake up the baby", at the start of a sentence, a line or a list item, asks to let somebody sleep. It is no report.
const REQUEST = "(?<=(?:^|[^\\p{L}\\p{N}\\x20,']) ?(?:please,? )?(?:do not|don'?t) \\w+ up)";
const ASLEEP = "(?:him|her|them|me|us|everyone|everybody|anyone|anybody|baby|kids|mom|mum|dad|grandma|grandpa|(?:my|our|the|his|her|their|your) (?!(?:whole|entire|next|first|lips|face|skin|eyes|head|hands|pulse|breath\\w*)\\b)[\\w']+)";
const NUMBER = "(?:911|999|101|112|9[-.]1[-.]1|9 1 1|nine(?:-| )one(?:-| )one)(?!\\d)";

const english = [
  // A few usual slips are spelled out: ambulence, conciousness, brethe.
  "ambul[ae]n(?:[cs]e|s)(?<=\\b(?:help,?|needs?|call|calling|send|sending|get|getting|phone|ring|order|bring)(?: [\\w']+){0,3} \\w+)(?<!toy \\w+)",
  "ambul[ae]n(?:[cs]e|s) (?:now|please|quick|quickly|asap|urgent|urgently)", "ambul[ae]n(?:[cs]e|s)(?= ?!)",
  `(?:call|calling|dial|dialing|phone|ring)(?: (?:for|me|us|him|her|now|please|the))* (?:${NUMBER}|emergency services|paramedics)`,
  "(?:losing|loses?|lost)(?: (?:my|his|her|their))? cons?ciousness?", "uncons?cious(?! bias)", "(?:not|isn'?t) cons?cious",
  "(?:passing|passed|blacking|blacked) out", "faint(?:ing|ed)",
  "(?:(?:about|going) to|gonna|might|may|could|will|i'll|feel like i) (?:pass out|black out|faint)",
  // Not the writer's own sleep: "I can't wake up early".
  `(?:wake|waking) up(?<=${NOT} \\w+ up)(?<!\\b(?:i|i'm|we|you) ${SOON}${NOT} \\w+ up)(?!${REQUEST} ${ASLEEP}\\b)`,
  `(?:can'?t|cannot|can not|unable to|not able to) (?:wake up (?:him|them|${MY}(?: [\\w']+)?)|wake (?!(?:up|myself|early|late|before|at|for|in|on|from|without)\\b)(?:${MY} )?[\\w']+|get (?!myself )(?:[\\w']+ ){1,5}to wake up)`,
  `${ASKED} (?:(?!(?:i|we|you|to|and|when)\\b)[\\w']+ ){1,4}(?:wake|waking) up`,
  "(?:can'?t|cannot|can not|not|isn'?t|aren'?t|doesn'?t|barely|hardly|(?:not able|unable|struggling|hard(?: for \\w+)?) to|trouble|difficulty|stopped)(?: (?:really|even|properly|seem to))? brea?th(?:e|ing)?",
];
const hebrew = [
  "אמבולנסס?(?<=(?:הצילו,?|עזרה,?|צרי[ךכ]|זקוק|דרוש|זמין|זמינ|זמן|תקשר|קרא|קרוא|שלח|שלוח|ביא|זעיק)\\p{L}*(?: \\p{L}+){0,3} \\p{L}+)",
  "אמבולנסס? (?:עכשיו|דחוף|בדחיפות|מיד|מייד|מהר|בבקשה)", "אמבולנסס?(?= ?!)",
  `(?:(?:תקשר|קרא|קרוא|צלצל)\\p{L}*(?: \\p{L}+){0,2} ל-? ?|חייג\\p{L}*(?: \\p{L}+){0,2} (?:ל-? ?)?)${NUMBER}`,
  "(?:תקשר|קרא|קרוא|צלצל|חייג|זמינ|זמין|זעיק)\\p{L}*(?: \\p{L}+){0,2} ל?(?:מד[\"'״׳”]{0,2}א|מגן דוד אדום)",
  "(?:מאבד|לאבד|איבד|אבד|מחוסר|חסר)\\p{L}*(?: \\p{L}+){0,2} ה?הכרה", "(?:ללא|בלי) הכרה", "לא בהכרה",
  "(?:מתעל[ףפ]|להתעלף|התעל[ףפ])\\p{L}*",
  `לא (?:מתעורר\\p{L}*|התעורר[הו]?|ק(?:ם|מה|מו|מים|מות))(?<!(?<!\\p{L})[ושכ]{0,2}(?:אני|אתה|את|אנחנו) ${SOON_HE}לא \\p{L}+)`,
  `(?:לא (?:מצליח|יכול)\\p{L}*(?: בכלל)?|אי אפשר) להעיר (?:אות\\p{L}+|את \\p{L}+(?: של\\p{L}+)?)`,
  "(?:לנשו?ם|נו?שם|נו?שמ(?:ת|ים)?)(?<=(?:לא|בקושי|קשה|קושי|מתקש\\p{L}*|הפסיק\\p{L}*) (?:(?!לשכוח)\\p{L}+ ){0,3}\\p{L}+)", "אין ל(?:י|ו|ה) או?ויר(?! ב)",
];
// A blank may also be a line break. A Hebrew report may begin inside a word, because "and" or "that" is written onto it.
// Each is a pattern of its own: joined into one they take many times as long.
const reports = [...english.map((source) => `\\b${source}\\b`), ...hebrew.map((source) => `${source}(?!\\p{L})`)]
  .map((source) => new RegExp(source.replaceAll(" ", "[ \\n]"), "gu"));

const EARLIER = String.raw`(?:yesterday|last (?:week|month|year|summer|winter)|(?:\w+ )?(?:days?|weeks?|months?|years?) ago|אתמול|ב(?:שבוע|חודש|שנה|קיץ|חורף) שעברה?|לפני (?:\p{L}+ )?(?:ימים|יומיים|שבוע|שבועות|שבועיים|חודש|חודשים|חודשיים|שנה|שנים|שנתיים))`;
// The same things as the object: "I can't wake my old laptop". Read from the report on, without the signs « and ».
const OLD_THING = `(?:${MY} )?(?:[\\w']+'s |old |new |work )?${THING}`;
const wakesThing = new RegExp(`(?:can'?t|cannot|can not|unable to|able to) (?:wake(?: up)? ${OLD_THING}\\b(?! (?:and|or) )|get ${OLD_THING} to wake)|להעיר את ${THING_HE}(?!\\p{L})`, "u");
// A whole sentence with the report between « and ». It counts only when nothing else in the whole text is urgent.
const ordinary = [
  // "הוא לא קם" mostly says that somebody is still in bed.
  /«לא ק[^»]*»/,
  // One of the things as the subject, right beside the words of waking. "The man with the phone" is not one.
  new RegExp(`(?:^|[,:] ?|\\b(?:but|because|that|why|so) )(?:${MY} )?(?:[\\w']+'s |old |new |work )?${THING} ${SOON}${NOT} «wak`),
  new RegExp(`«${ASKED} (?:${MY} )?(?:[\\w']+'s |old |new |work )?${THING} wak`),
  new RegExp(`(?:^|[,:] ?|(?:כי|אבל) )${THING_HE}(?: של(?:י|ך|ו|ה|נו))? ${SOON_HE}«לא [מה]תעורר`, "u"),
  /» (?:costume|toy|puzzle|bill|invoice|company)s?(?: (?:for|about) [\w']+(?: [\w']+)?)?$/,
  /אמבולנס» ה?(?:צעצוע|לתחפושת|לפורים)(?: ל\p{L}+)?$/u,
  /(?:מד.{0,2}א|מגן דוד אדום)» (?:לתרום|לתרומת) דם$/,
  // A phone number that only begins like an emergency number.
  /\d»[-. ]?\d{3}[-. ]?\d{4}$/,
  /(?:passing|passed|pass) out» (?:the |our )?(?:flyers|invitations|candy|snacks|worksheets|papers|cards|pencils|agenda)(?: (?:at|in|on|to) (?:the |my )?\w+)?$/,
  new RegExp(String.raw`(?:«(?:lost|passed|blacked|fainted|stopped)|was «un|had to (?:«|call an )|«(?:איבד|התעלפ|התעלף)|(?:הפסיקה?|הזמנו|הזמינו|קראו|הייתי|היינו|היה) (?:\p{L}+ )?ל?«)[^»]*» ${EARLIER}$`, "u"),
  /^in the (?:film|movie),? (?:he|she|they) (?:is |are |won't |call an )?«[^»]*»$/,
  /^בסרט (?:(?!אני )\p{L}+ )?«[^»]*»$/u,
  /wak[^»]*» (?:(?:too )?early|late|on time|in the morning|at night|for (?:school|work)|before \w+)(?: (?:on|for) (?:the )?\w+)?(?: anymore)?$/,
  /\b(?:hope|so|make sure)(?: that)? the (?:baby|kids) [\w']+ «wake up»$/,
  /(?:[מה]תעורר|להעיר)[^»]*» (?:בזמן|מוקדם|מאוחר|בבוקר|בלילה|לבית הספר|לגן|לעבודה|לפני \p{L}+)(?: יותר)?$/u,
];
const need = /\b(?:help|now|please|still|again|blue|lips|brea?th\w*|blood|bleed\w*|limp|cold|pale|pulse\w*|gr[ae]y|(?:not|isn'?t|doesn'?t|won'?t) (?:mov\w+|respond\w*|react\w*)|pills?|dying|hurry|quick\w*|urgent\w*|emergency|sos)\b|הצילו|עזר|עכשיו|בבקשה|עדיין|שוב|דחוף|בדחיפות|מהר|מיי?ד|גוסס|כחול|אפור|דופק|שפתי|נשימ|נשום|נושמ?|מדמ|דימום|(?<!לתרום |לתרומת )(?<!\p{L})דם(?!\p{L})|רפוי|חיוור|לא (?:זז|מגיב)|(?<!\p{L})קרה?(?!\p{L})|כדורים/u;

const stop = /[.!?…;\n]/;

/** Does it say that somebody is in danger of life? */
export const dangerNow = (input: string): boolean => onTextLimit(() => reportsDanger(input), true);

function reportsDanger(input: string): boolean {
  if (saysDirectDanger(input)) return true;
  let text = normalizeText(input)
    .replace(/[\u0591-\u05bd\u05bf\u05c1\u05c2\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069]/g, "")
    .replace(/[’‘]/g, "'").replace(/(\p{Script=Hebrew})\/[יהתו](?!\p{L})/gu, "$1").trim().toLowerCase();
  // Marks are blanks, so that they never join two words.
  if (/[^\S ]|  |[\u0085*_~`#>]/.test(text)) {
    text = text.replace(/[\s\u0085*_~`#>]+/g, (gap) => /[\r\n\u0085\u2028\u2029]/.test(gap) ? "\n" : " ").trim();
  }
  if (saysDirectDanger(text)) return true;
  let [from, to] = [-1, -1];
  for (const report of reports) for (const { 0: words, index } of text.matchAll(report)) {
    const end = index + words.length;
    // A second report anywhere: nothing is ordinary any more.
    if (from >= 0 && (index >= to || end <= from)) return true;
    from = from < 0 ? index : Math.min(from, index);
    to = Math.max(to, end);
  }
  // A request to let somebody sleep was passed over. Beside an urgent word it may be a cry: "Don't wake up him he is limp".
  // "Please" belongs to the request, and "I don't wake up early" is the writer's own sleep.
  if (from < 0) return /(?<!\b(?:i|we|you)[ \n])\b(?:do not|don'?t)[ \n]wake[ \n]up\b/.test(text) && need.test(text.replace(/\bplease\b/g, " "));
  const [before, after] = [text.slice(0, from), text.slice(to)];
  if (need.test(before) || need.test(after)) return true;
  const sentence = `${before.slice(-120).split(stop).at(-1)!.trimStart()}«${text.slice(from, to).replaceAll("\n", " ")}»${after.slice(0, 120).split(stop, 1)[0].trimEnd()}`;
  return !wakesThing.test(sentence.slice(sentence.indexOf("«") + 1).replace(/[«»]/g, "")) && !ordinary.some((one) => one.test(sentence));
}
