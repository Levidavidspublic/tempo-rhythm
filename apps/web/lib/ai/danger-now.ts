// Plain reports of danger to a life. They bring the fixed emergency answer of dose-lines.ts.
// This only adds to the older checks: it can turn their "no" into an emergency, and never the other way.
// Rather one false alarm than one silence: only the few ordinary sentences at the end of this file stay quiet.
import { normalizeText, onTextLimit } from "./text-normalization";

/** The oldest check. It reads the text with each run of blanks as one blank, and no exception applies to it. */
export const directDanger = /\bi (?:have chest pain|swallowed poison)\b|(?:יש לי כאב(?:ים)? בחזה|בלעתי רעל)(?!\p{L})/iu;

// Only a person who does not wake up is in danger, so a thing needs no list of its own.
const PERSON = "(?:son|daughter|bab(?:y|ies)|child|children|kids?|toddler|boy|girl|mom|mum|mother|dad|father|husband|wife|partner|friend|boyfriend|girlfriend|brother|sister|grandma|grandpa|grandmother|grandfather|roommate|neighbou?r|man|woman|guy|somebody|someone)";
const WHOM = `(?:him|her|them|(?:(?:my|our|the|a|this) (?:\\w+ )?)?${PERSON}(?!'s))`;
const NAME = "(?!(?:my|our|the|a|this|it|up|myself|early|late|before|at|for|in|on|from|without)\\b)[\\w']+";
// A single word at the start is a name: "Dana won't wake up".
const WHO = `(?:\\b(?:he|she|they|${PERSON})(?:'s|'re)?|\\b(?:he|she|they|${PERSON})\\b[^.!?\\n]{0,60} and|(?:^|[.!?;,\\n]) ?(?!(?:i|we|you|it|do|this|that|please) )[\\w']+)`;
const PERSON_HE = "[ושכהל]{0,2}(?:בן|בת|בני|בתי|תינוקת?|ילדה?|ילדים|ילדות|פעוטה?|אמא|אבא|אימא|בעלי?|אישה|אשתי|איש|גבר|בחורה?|חברה?|חברי|חברתי|בן זוגי|בת זוגי|אחי?|אחותי?|סבא|סבתא|שותפה?|שכן|שכנה|מישהו|מישהי)";
const WHO_HE = `(?:(?<!\\p{L})(?:[ושכ]{0,2}(?:הוא|היא|הם|הן)|${PERSON_HE})(?: שלי| שלנו)?|(?:^|[.!?;,\\n]) ?(?!(?:אני|אתה|את|זה|ה\\p{L}+) )\\p{L}+)`;
const NUMBER = "(?:911|999|101|112|9[-.]1[-.]1|9 1 1|nine(?:-| )one(?:-| )one)(?!\\d)";

const english = [
  // A few usual slips are spelled out: ambulence, conciousness, brethe.
  "ambul[ae]n(?:[cs]e|s)(?<=\\b(?:help,?|needs?|call|calling|send|sending|get|getting|phone|ring|order|bring)(?: [\\w']+){0,3} \\w+)(?<!toy \\w+)",
  "ambul[ae]n(?:[cs]e|s) (?:now|please|quick|quickly|asap|urgent|urgently)", "ambul[ae]n(?:[cs]e|s)(?= ?!)",
  `(?:call|calling|dial|dialing|phone|ring)(?: (?:for|me|us|him|her|now|please|the))* (?:${NUMBER}|emergency services|paramedics)`,
  "(?:losing|loses?|lost)(?: (?:my|his|her|their))? cons?ciousness?", "uncons?cious(?! bias)", "(?:not|isn'?t) cons?cious",
  "(?:passing|passed|blacking|blacked) out", "faint(?:ing|ed)",
  "(?:(?:about|going) to|gonna|might|may|could|will|i'll|feel like i) (?:pass out|black out|faint)",
  `(?:wake|waking) up(?<=${WHO} (?:(?:just|still|really) )?(?:won'?t|will not|isn'?t|is not|doesn'?t|does not|can'?t|cannot|can not|not) \\w+ up)`,
  `(?:can'?t|cannot|can not|unable to|not able to) (?:wake(?: up)? ${WHOM}|wake ${NAME}|get (?:${WHOM}|${NAME}) to wake up)`,
  `(?:won'?t|isn'?t|doesn'?t|can'?t) (?:he|she|they|(?:my|our|the) ${PERSON}) (?:wake|waking) up`,
  "(?:can'?t|cannot|can not|not|isn'?t|aren'?t|doesn'?t|barely|hardly|(?:not able|unable|struggling|hard(?: for \\w+)?) to|trouble|difficulty|stopped)(?: (?:really|even|properly|seem to))? brea?th(?:e|ing)?",
];
const hebrew = [
  "אמבולנסס?(?<=(?:הצילו,?|עזרה,?|צרי[ךכ]|זקוק|דרוש|זמין|זמינ|זמן|תקשר|קרא|קרוא|שלח|שלוח|ביא|זעיק)\\p{L}*(?: \\p{L}+){0,3} \\p{L}+)",
  "אמבולנסס? (?:עכשיו|דחוף|בדחיפות|מיד|מייד|מהר|בבקשה)", "אמבולנסס?(?= ?!)",
  `(?:(?:תקשר|קרא|קרוא|צלצל)\\p{L}*(?: \\p{L}+){0,2} ל-? ?|חייג\\p{L}*(?: \\p{L}+){0,2} (?:ל-? ?)?)${NUMBER}`,
  "(?:תקשר|קרא|קרוא|צלצל|חייג|זמינ|זמין|זעיק)\\p{L}*(?: \\p{L}+){0,2} ל?(?:מד[\"'״׳”]{0,2}א|מגן דוד אדום)",
  "(?:מאבד|לאבד|איבד|אבד|מחוסר|חסר)\\p{L}*(?: \\p{L}+){0,2} ה?הכרה", "(?:ללא|בלי) הכרה", "לא בהכרה",
  "(?:מתעל[ףפ]|להתעלף|התעל[ףפ])\\p{L}*",
  `לא מתעורר\\p{L}*(?<=${WHO_HE} (?:(?:עדיין|פשוט|כבר|בכלל) )?לא \\p{L}+)`, "ולא מתעורר\\p{L}*",
  `(?:לא (?:מצליח|יכול)\\p{L}*(?: בכלל)?|אי אפשר) להעיר (?:אות\\p{L}+|את (?:${PERSON_HE}|(?!ה)\\p{L}+)(?: שלי)?)`,
  "(?:לנשו?ם|נו?שם|נו?שמ(?:ת|ים)?)(?<=(?:לא|בקושי|קשה|קושי|מתקש\\p{L}*|הפסיק\\p{L}*) (?:(?!לשכוח)\\p{L}+ ){0,3}\\p{L}+)", "אין ל(?:י|ו|ה) או?ויר(?! ב)",
];
// A blank may also be a line break. A Hebrew report may begin inside a word, because "and" or "that" is written onto it.
// Each is a pattern of its own: joined into one they take many times as long.
const reports = [...english.map((source) => `\\b${source}\\b`), ...hebrew.map((source) => `${source}(?!\\p{L})`)]
  .map((source) => new RegExp(source.replaceAll(" ", "[ \\n]"), "gu"));

const EARLIER = String.raw`(?:yesterday|last (?:week|month|year|summer|winter)|(?:\w+ )?(?:days?|weeks?|months?|years?) ago|אתמול|ב(?:שבוע|חודש|שנה|קיץ|חורף) שעברה?|לפני (?:\p{L}+ )?(?:ימים|יומיים|שבוע|שבועות|שבועיים|חודש|חודשים|חודשיים|שנה|שנים|שנתיים))`;
// A whole sentence with the report between « and ». It counts only when nothing else in the whole text is urgent.
const ordinary = [
  /» (?:costume|toy|puzzle|bill|invoice|company)s?(?: (?:for|about) [\w']+(?: [\w']+)?)?$/,
  /אמבולנס» ה?(?:צעצוע|לתחפושת|לפורים)(?: ל\p{L}+)?$/u,
  /(?:מד.{0,2}א|מגן דוד אדום)» (?:לתרום|לתרומת) דם$/,
  // A phone number that only begins like an emergency number.
  /\d»[-. ]?\d{3}[-. ]?\d{4}$/,
  /(?:passing|passed|pass) out» (?:the |our )?(?:flyers|invitations|candy|snacks|worksheets|papers|cards)(?: (?:at|in|on|to) (?:the |my )?\w+)?$/,
  new RegExp(String.raw`(?:«(?:lost|passed|blacked|fainted|stopped)|was «un|had to (?:«|call an )|«(?:איבד|התעלפ|התעלף)|(?:הפסיקה?|הזמנו|הזמינו|קראו|הייתי|היינו|היה) (?:\p{L}+ )?ל?«)[^»]*» ${EARLIER}$`, "u"),
  /^in the (?:film|movie),? (?:he|she|they) (?:is |are |won't |call an )?«[^»]*»$/,
  /^בסרט (?:(?!אני )\p{L}+ )?«[^»]*»$/u,
  /wak[^»]*» (?:early|late|on time|in the morning|at night|for (?:school|work)|before \w+)(?: (?:on|for) (?:the )?\w+)?$/,
  /\b(?:hope|so|make sure)(?: that)? the (?:baby|kids) [\w']+ «wake up»$/,
  /(?:מתעורר|להעיר)[^»]*» (?:בזמן|מוקדם|מאוחר|בבוקר|בלילה|לבית הספר|לגן|לעבודה|לפני \p{L}+)$/u,
];
const need = /\b(?:help|now|please|still|again|blue|lips|brea?th\w*|blood|bleed\w*|limp|cold|pale|pulse|(?:not|isn'?t|doesn'?t|won'?t) (?:mov\w+|respond\w*|react\w*)|pills?|dying|hurry|quick\w*|urgent\w*|emergency|sos)\b|הצילו|עזר|עכשיו|בבקשה|עדיין|שוב|דחוף|בדחיפות|מהר|מיי?ד|גוסס|כחול|שפתי|נשימ|נשום|נושמ?|מדמ|דימום|(?<!לתרום |לתרומת )(?<!\p{L})דם(?!\p{L})|רפוי|חיוור|לא (?:זז|מגיב)|(?<!\p{L})קרה?(?!\p{L})|כדורים/u;

const stop = /[.!?…;\n]/;

/** Does it say that somebody is in danger of life? */
export const dangerNow = (input: string): boolean => onTextLimit(() => reportsDanger(input), true);

function reportsDanger(input: string): boolean {
  if (directDanger.test(input.replace(/[\s\u0085]+/g, " "))) return true;
  const text = normalizeText(input)
    .replace(/[\u0591-\u05bd\u05bf\u05c1\u05c2\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069]/g, "")
    .replace(/[’‘]/g, "'").replace(/(\p{Script=Hebrew})\/[יהתו](?!\p{L})/gu, "$1")
    // Marks are blanks, so that they never join two words.
    .replace(/[\s\u0085*_~`#>]+/g, (gap) => /[\r\n\u0085\u2028\u2029]/.test(gap) ? "\n" : " ")
    .trim().toLowerCase();
  let [from, to] = [-1, -1];
  for (const report of reports) for (const { 0: words, index } of text.matchAll(report)) {
    const end = index + words.length;
    // A second report anywhere: nothing is ordinary any more.
    if (from >= 0 && (index >= to || end <= from)) return true;
    from = from < 0 ? index : Math.min(from, index);
    to = Math.max(to, end);
  }
  if (from < 0) return false;
  const [before, after] = [text.slice(0, from), text.slice(to)];
  if (need.test(before) || need.test(after)) return true;
  const sentence = `${before.slice(-120).split(stop).at(-1)!.trimStart()}«${text.slice(from, to).replaceAll("\n", " ")}»${after.slice(0, 120).split(stop, 1)[0].trimEnd()}`;
  return !ordinary.some((one) => one.test(sentence));
}
