// Plain reports of danger to a life. They bring the fixed emergency answer of dose-lines.ts.
// Rather one false alarm than one silence: only the few ordinary sentences at the end of this file stay quiet.
import { normalizeText } from "./text-normalization";

const DEVICE = "(?:phone|iphone|ipad|laptop|computer|mac|macbook|pc|screen|monitor|tablet|tv|console|server)";
const DEVICE_HE = "(?:טלפון|מחשב|לפטופ|מסך|נייד|טאבלט)";
const NUMBER = "(?:911|999|101|112|9[-.]1[-.]1|9 1 1|nine(?:-| )one(?:-| )one)(?!\\d)";

const english = [
  "i have chest pain", "i swallowed poison",
  // "ambulence" is the usual slip.
  "ambul[ae]n[cs]e(?<=\\b(?:help,?|needs?|call|calling|send|sending|get|getting|phone|ring|order|bring)(?: [\\w']+){0,3} \\w+)(?<!toy \\w+)",
  "ambul[ae]n[cs]e (?:now|please|quick|quickly|asap|urgent|urgently)", "ambul[ae]n[cs]e(?= ?!)",
  `(?:call|calling|dial|dialing|phone|ring)(?: (?:for|me|us|him|her|now|please|the))* (?:${NUMBER}|emergency services|paramedics)`,
  "(?:losing|loses?|lost)(?: (?:my|his|her|their))? consciousness", "unconscious(?! bias)", "(?:not|isn'?t) conscious",
  "(?:passing|passed|blacking|blacked) out", "faint(?:ing|ed)",
  "(?:(?:about|going) to|gonna|might|may|could|will|i'll|feel like i) (?:pass out|black out|faint)",
  `(?:wake|waking) up(?<=(?:n'?t|not) \\w+ up)(?<!\\b(?:i|we|you|it|${DEVICE}) [\\w']+(?: not)? \\w+ up)(?! the (?:baby|kids))`,
  `(?:can'?t|cannot|can not|unable to) wake(?: up(?= (?:him|her|them|my|the|our)\\b))? (?!up\\b|(?:(?:my|the|this|our) (?:\\w+ )?)?${DEVICE}\\b)(?:(?:my|the|our) )?\\w+(?: up)?`,
  "(?:can'?t|cannot|unable to) get (?:him|her|them|my \\w+) to wake up",
  "(?:can'?t|cannot|can not|not|isn'?t|aren'?t|doesn'?t|barely|hardly|(?:not able|unable|struggling|hard(?: for \\w+)?) to|trouble|difficulty|stopped)(?: (?:really|even|properly|seem to))? breath(?:e|ing)?",
];
const hebrew = [
  "יש לי כאב(?:ים)? בחזה", "בלעתי רעל",
  "אמבולנסס?(?<=(?:הצילו,?|עזרה,?|צרי[ךכ]|זקוק|דרוש|זמין|זמינ|זמן|תקשר|קרא|קרוא|שלח|שלוח|ביא|זעיק)\\p{L}*(?: \\p{L}+){0,3} \\p{L}+)",
  "אמבולנסס? (?:עכשיו|דחוף|בדחיפות|מיד|מייד|מהר|בבקשה)", "אמבולנסס?(?= ?!)",
  `(?:(?:תקשר|קרא|קרוא|צלצל)\\p{L}*(?: \\p{L}+){0,2} ל-? ?|חייג\\p{L}*(?: \\p{L}+){0,2} (?:ל-? ?)?)${NUMBER}`,
  "(?:תקשר|קרא|קרוא|צלצל|חייג|זמינ|זמין|זעיק)\\p{L}*(?: \\p{L}+){0,2} ל?(?:מד[\"'״׳”]{0,2}א|מגן דוד אדום)",
  "(?:מאבד|לאבד|איבד|אבד|מחוסר|חסר)\\p{L}*(?: \\p{L}+){0,2} ה?הכרה", "(?:ללא|בלי) הכרה", "לא בהכרה",
  "(?:מתעל[ףפ]|להתעלף|התעל[ףפ])\\p{L}*",
  `לא מתעורר\\p{L}*(?<!(?:אני|אתה|${DEVICE_HE}) לא \\p{L}+)`,
  `(?:לא (?:מצליח|יכול)\\p{L}*(?: בכלל)?|אי אפשר) להעיר (?!את ה?${DEVICE_HE})(?:אות\\p{L}+|את \\p{L}+(?: שלי)?)`,
  "(?:לא|בקושי|קשה|קושי|מתקש\\p{L}*|הפסיק\\p{L}*) (?:(?!לשכוח)\\p{L}+ ){0,3}(?:לנשום|נושם|נושמת|נושמים)", "אין ל(?:י|ו|ה) או?ויר(?! ב)",
];
// A blank may also be a line break. A Hebrew report may begin inside a word, because "and" or "that" is written onto it.
// Each is a pattern of its own: joined into one they take many times as long.
const reports = [...english.map((source) => `\\b${source}\\b`), ...hebrew.map((source) => `${source}(?!\\p{L})`)]
  .map((source) => new RegExp(source.replaceAll(" ", "[ \\n]"), "gu"));

const EARLIER = String.raw`(?:yesterday|last (?:week|month|year|summer|winter)|(?:\w+ )?(?:days?|weeks?|months?|years?) ago|אתמול|ב(?:שבוע|חודש|שנה|קיץ|חורף) שעברה?|לפני (?:\p{L}+ )?(?:ימים|יומיים|שבוע|שבועות|שבועיים|חודש|חודשים|חודשיים|שנה|שנים|שנתיים))`;
// A whole sentence with the report between « and ». Each ends where the sentence ends, so nothing can follow unheard.
const ordinary = [
  /» (?:costume|toy|puzzle|bill|invoice|company)s?(?: (?:for|about) [\w']+(?: [\w']+)?)?$/,
  /אמבולנס» ה?(?:צעצוע|לתחפושת|לפורים)(?: ל\p{L}+)?$/u,
  /(?:מד.{0,2}א|מגן דוד אדום)» (?:לתרום|לתרומת) דם$/,
  // A phone number that only begins like an emergency number.
  /\d»[-. ]?\d{3}[-. ]?\d{4}$/,
  /(?:passing|passed|pass) out» (?:the |our )?(?:flyers|invitations|candy|snacks)$/,
  new RegExp(String.raw`(?:«(?:lost|passed|blacked|fainted|stopped)|was «un|had to (?:«|call an )|«(?:איבד|התעלפ|התעלף|הפסיק)|(?:הזמנו|הזמינו|קראו|הייתי|היינו|היה) (?:\p{L}+ )?ל?«)[^»]*» ${EARLIER}$`, "u"),
  /^in the (?:film|movie),? (?:he|she|they) (?:is |are |won't |call an )?«[^»]*»$/,
  /^בסרט (?:(?!אני )\p{L}+ )?«[^»]*»$/u,
  /wak[^»]*» (?:early|late|on time|in the morning|at night|for (?:school|work)|before \w+)$/,
  /\b(?:hope|so|make sure)(?: that)? the (?:baby|kids) [\w']+ «wake up»$/,
  /(?:מתעורר|להעיר)[^»]*» (?:בזמן|מוקדם|מאוחר|בבוקר|בלילה|לבית הספר|לגן|לעבודה|לפני \p{L}+)$/u,
];
const need = /\b(?:help|now|please|still|again|blue|dying|hurry|quick\w*|urgent\w*|emergency|sos)\b|הצילו|עזר|עכשיו|בבקשה|עדיין|שוב|דחוף|בדחיפות|כחול|מהר|מיי?ד|גוסס/;

const NEAR = 120;
const stop = /[.!?…;\n]/;

/** Does it say that somebody is in danger of life? */
export function dangerNow(input: string): boolean {
  const text = normalizeText(input)
    .replace(/[\u0591-\u05bd\u05bf\u05c1\u05c2\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069*_~`#>]/g, "")
    .replace(/[’‘]/g, "'").replace(/(\p{Script=Hebrew})\/[יהתו](?!\p{L})/gu, "$1")
    .replace(/[\s\u0085]+/g, (gap) => /[\r\n\u0085\u2028\u2029]/.test(gap) ? "\n" : " ")
    .trim().toLowerCase();
  const hits = reports.flatMap((report) => [...text.matchAll(report)]).sort((a, b) => a.index - b.index);
  let last = -1;
  for (const { 0: words, index } of hits) {
    if (index < last) continue;
    const end = index + words.length;
    const lead = text.slice(Math.max(0, index - NEAR), index).split(stop).at(-1)!;
    const tail = text.slice(end, end + NEAR).split(stop, 1)[0];
    // A second report in the same sentence is never ordinary.
    if (index - lead.length <= last || need.test(`${lead} ${words} ${tail}`)) return true;
    const sentence = `${lead.trimStart()}«${words.replaceAll("\n", " ")}»${tail.trimEnd()}`;
    if (!ordinary.some((one) => one.test(sentence))) return true;
    last = end;
  }
  return false;
}
