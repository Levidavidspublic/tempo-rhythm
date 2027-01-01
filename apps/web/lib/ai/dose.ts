import { checkSize, MAX_TEXT, normalizeText, onTextLimit } from "./text-normalization";
// Tempo never says what to do with a medicine: docs/specs/tempo-wave/dose.md.
import { hasPhrase, inOrder } from "./word-scan";
import type { ChatMessage } from "./provider";
import { holdsMark, LINES, MORE, QUOTED_TEXT } from "./dose-lines";
import { AMOUNT_EN, AMOUNT_HE, asPills, readingDigits, BOX, DOSE_NAMES, english, he, isPill, isPortion, isTwoLives, ML_EN, ML_HE, NOUNS, NUMBER_EN, STRONG, TAKE, TAKE_HE, SECOND_EN, SECOND_HE, UNIT_EN, UNIT_HE, WHEN_EN, WHEN_HE, words } from "./dose-words";
import { BULLET, sentencesOf } from "./sentences";

export { DOSE_NAMES, NOUNS } from "./dose-words";

const [SURE_EN, SURE_HE] = [`(?:cough|cold|flu) syrups?|(?:nicotine|pain) patch(?:es)?|${AMOUNT_EN}|overdos\\w*|(?:get|gets|got|getting|had) (?:my|a|the|his|her) shots?|${english(`${NOUNS[0]}|\\w+(?:phenidate|amphetamine|amfetamine|oxetine|azepam|prazole|cillin|triptan|profen|traline|citalopram|statin|sartan|mycin|gliptin|glutide)`)}`, `${he(NOUNS[1])}|סירופ(?:ים)? (?:ל|נגד )ה?(?:שיעול|צינון|שפעת)`];
const [MED_EN, MED_HE] = [`tablets?|syrups?|${SURE_EN}`, `${he("כדור|סירופ|טבליה|טבלייה")}|${SURE_HE}`];
const MEDICINE = words(SURE_EN, `${SURE_HE}|${AMOUNT_HE}`);
const V_EN = "tak(?:e|en|es|ing)|took|skip(?:ped|ping)?|doubl(?:e|ed|ing)|stop(?:ped|ping)?|swallow|wait|have|leave";
const V_HE = `(?:תי?)?קחי?|קחו|לקחתי?|טול|טלי|ליטול|[לת]?דלגי?|(?:ל?ה|ת)(?:כפי?ל|פסי?ק|שלי?[םמ]|מתי?[ןנ])י?|ת?חכ[הי]|לחכות`;
const VERB = words(V_EN, V_HE);
const DO_IT = new RegExp(`\\b(?:${V_EN})\\b(?:\\W+\\w+){0,2}?\\W+(?:it|them|those|one|two|2|both|half|now|today's|yesterday's|tonight's|this morning's)\\b|\\bdouble up\\b|\\bdo (?:it|that) (?:now|first)\\b|(?<!\\p{L})ו?(?:${V_HE})(?!\\p{L})(?: [^ ]+){0,2}? (?:אות[הוםן]|אחת?|אחד|שתיים|שתי|שניים|שני|חצי|שעתיים|עכשיו|הפעם|זה)(?!\\p{L})`, "u");
const [TOOK_EN, TOOK_HE] = ["took|taken|had|used|drank|drunk|swallowed|finished|ate|eaten|emptied|downed|gulped|chugged|injected|popped|polished off|knocked back|(?:went|gone) through|doubled", "לקח(?:תי|נו|ת|ה|ו)?|בלע\\p{L}*|נטל\\p{L}*|שת(?:ית|ה|ו|ת)\\p{L}*|שותה|גמר\\p{L}*|סיימ\\p{L}*|רוקנ\\p{L}*|חיסל\\p{L}*|אכל\\p{L}*|השתמש\\p{L}*|הזרי?ק\\p{L}*"];
const TOOK = words(TOOK_EN, TOOK_HE);
const NOT_AS_PLANNED = words("missed|forgot\\w*|skip\\w*|late|overdue|due|overslept|slept in|twice|doubled?|(?:hours?|days?) ago|yesterday|mistake|accidentally|too early|mixed up|threw up|catch up|untouched|already (?:past|after|gone|\\d+|eight|nine|ten)|(?:it's|is|now|well|just) (?:past|after)|passed|(?:haven't|hasn't|not) (?:\\w+ )?taken|(?:was|were) (?:supposed|meant) to|should have", "שכחתי|שכחנו|נשכחה?|פספסתי|החמצתי|דילגתי|לדלג|איחרתי|איחור|מאוחר|התאחר\\p{L}*|פעמיים|כפולה?|להכפיל|הכפלתי|אתמול|בטעות|התבלבלתי|הקאתי|היית[יה]? (?:צריכה?|אמורה?)|כבר (?:אחרי|עבר\\p{L}*|\\d+|שמונה|תשע|עשר)|(?:השעה|הזמן) (?:\\p{L}+ ){0,4}(?:עבר|חלפ)\\p{L}*|עברה? ה(?:שעה|זמן)|לפני (?:[\\p{L}\\d]+ )?שע(?:ה|ות|תיים)");
const OTHERWISE = words("miss\\w*|forget|stop\\w*|less|more|instead|chang\\w*|now|still|two|2|three|3|half|extra|another|quit|reduce|increase|switch|split|earlier|later|did(?:n't| not)|never|ran out|come off|get off|halve|together|at once|safe", "להפסיק|הפסקתי|פחות|יותר|במקום|לשנות|להוריד|להעלות|עכשיו|עדיין|שתיים|שתי|שניים|שני|חצי|עוד|נוספת|נוסף|לא|שלוש|שלושה|ביחד|בבת אחת");
const DOTTED_IU = new RegExp(`(?<=(?<!\\w)${NUMBER_EN}[ -]?)i ?\\.? ?u(?: ?\\.|(?!\\w))`, "g");
/** "Advil200mg" is three words, and "I. U." behind a number is one. */
const apart = (t: string) => !/\d|i ?\.? ?u/.test(t) ? t : readingDigits(t).replace(/(?<=\d)(?=[a-zא-ת])|(?<=[a-zא-ת])(?=\d)/g, " ").replace(DOTTED_IU, "iu");
// UUIDs and block IDs can spell B12 or 1MG. Keep one word between their neighbours
// in the reading only, so links, prompts and saved text keep their original IDs.
const IDENTIFIER = /(?<![\p{L}\p{N}_])(?:[a-fA-F0-9]{8}-(?:[a-fA-F0-9]{4}-){3}[a-fA-F0-9]{12}|blk_[0-9A-HJKMNP-TV-Z]{26})(?![\p{L}\p{N}_])/gu;
const maskIds = (text: string) => text.length < 30 || (!text.includes("-") && !text.includes("blk_")) ? text : text.replace(IDENTIFIER, " identifier ");
const MARKS = /[*_~#`>]/;
const simple = /^[a-z\d\sא-ת.,!?;:()'"-]*$/i;
function prepare(text: string) {
  if (text.includes("\\")) text = text.replace(/\\(?:u([\da-f]{4})|(.))/gi, (_all, code?: string, one = "") => (code ? String.fromCharCode(parseInt(code, 16)) : /[nrtbf]/.test(one) ? " " : one));
  return normalizeText(text.replace(/(?![\u24b6-\u24e9])[\p{So}\p{Lm}\p{No}]/gu, " "))
    .replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff\u00ad\u0591-\u05bd\u05bf-\u05c7]/g, "");
}
function finish(text: string, mark: string) {
  let t = text.replace(/[*_~#`>]+/g, mark)
    .replace(/[\u2018\u2019\u05f3]/g, "'")
    .replace(/[\u2010-\u2015]/g, "-");
  if (/[μΜµ]/.test(t)) t = t.replace(/(?<!\p{L})\u03bcg(?!\p{L})/giu, "mcg");
  if (t.includes("/")) t = t.replace(/(\p{Script=Hebrew})\/[יהתו](?!\p{L})/gu, "$1");
  return apart(t.replace(/[\s\u05be]+/g, " ").trim().toLowerCase());
}
const plain = (input: string) => {
  checkSize(input);
  const text = maskIds(input);
  if (!simple.test(text)) return finish(prepare(text), " ");
  return apart((/[^\S ]|  /.test(text) ? text.replace(/\s+/g, " ") : text).trim().toLowerCase());
};
// Spaced and compact readings share decoding and normalization. Joining
// letters has to precede decoding, but only when it changes the source.
function readings(text: string) {
  checkSize(text);
  if (!MARKS.test(text)) return [plain(text)];
  const masked = maskIds(text);
  const base = prepare(masked);
  const spaced = finish(base, " ");
  // Edge marks and marks next to whitespace yield the same trimmed,
  // space-normalized text. Test the decoded and original contexts separately.
  const inside = /[^\s*_~#`>][*_~#`>]+[^\s*_~#`>]/;
  const compact = inside.test(base) ? finish(base, "") : spaced;
  const joined = inside.test(masked) ? masked.replace(/(?<=\p{L})[*_~`]+(?=\p{L})/gu, "") : masked;
  const results = compact === spaced ? [spaced] : [spaced, compact];
  if (joined !== masked) {
    const together = finish(prepare(joined), " ");
    if (together !== spaced && together !== compact) results.push(together);
  }
  return results;
}
const TAKING = words("tak(?:e|es|en|ing)|took|swallow\\w*", TAKE_HE);
/** A word of taking at the end of a line. */
export const isTaking = (word: string) => onTextLimit(() => TAKING.test(plain(word)), true);
/** Does one name stand over the end of one text and the start of the next, "eye" and "drops"? */
export const isNameOver = (end: string, start: string) => onTextLimit(() => MEDICINE.test(plain(`${end} ${start}`)) && !MEDICINE.test(plain(end)) && !MEDICINE.test(plain(start)), true);
const INTAKE = words(`tak(?:e|es|en|ing)|took|swallow\\w*|skip\\w*|miss(?:ed)?|forg[eo]t|halve|untouched|noon|too many|ate|dos(?:e|es|age)|${UNIT_EN}|doctor|pharmacy|prescription`, `${TAKE}|${UNIT_HE}|מינון|כמות|רופאה?|מרשם`);
const AMOUNT = new RegExp(`(?<!\\p{L})(?:${UNIT_EN}|${ML_EN}|(?:${NUMBER_EN}|a few) drops|${UNIT_HE}|${ML_HE}|(?:\\d+|שתי|שלוש|ארבע|חמש|שש|שבע|שמונה|תשע|עשר) טיפות)(?!\\p{L})`, "u");
/** Does a line speak of a dose, or of remembering, whatever it names? */
export const isStrong = (text: string) => onTextLimit(() => {
  const t = plain(text);
  return STRONG.test(t) || /\b(?:forget|remember)\b|(?<!\p{L})(?:[אלת]?תשכח\p{L}*|לשכוח|לזכור|תזכרי?|זכרו?)(?!\p{L})/u.test(t);
}, true);
// Every inflected brand retains the letters before its final letter.
// On sentences with no such stem, avoid a callback for each word.
// Search anywhere in the word so attached Hebrew prefixes still count.
// Each branch consumes one letter. An empty suffix means a stem ends
// here, so the longer continuations sharing this prefix are optional.
function stemPattern(stems: string[]): string {
  const groups = new Map<string, string[]>();
  for (const stem of stems) {
    if (!stem) continue;
    const tails = groups.get(stem[0]);
    if (tails) tails.push(stem.slice(1));
    else groups.set(stem[0], [stem.slice(1)]);
  }
  const branches = Array.from(groups, ([letter, tails]) => letter + stemPattern(tails));
  if (!branches.length) return "";
  if (stems.includes("")) return `(?:${branches.join("|")})?`;
  return branches.length === 1 ? branches[0] : `(?:${branches.join("|")})`;
}
export const brandStem = new RegExp(stemPattern(DOSE_NAMES.map((name) => /^[a-zא-ת]*/.exec(name.slice(0, -1))![0])));
const pills = (t: string) => brandStem.test(t) ? asPills(t) : t;
/** One sentence. A name is enough. */
const names = (sentence: string, ball = false, asked = "") => {
  const boxed = sentence.replace(BOX, "box");
  const t = pills(boxed);
  return MEDICINE.test(t) || isTwoLives(t, asked) || (t.includes("כדור") && (t !== boxed || isPill(t, ball, INTAKE.test(t), TAKING.test(t)))) || (t.includes("מנ") && isPortion(t, TAKING.test(t)));
};
const hebrew = (text: string) => (text.match(/\p{Script=Hebrew}/gu)?.length ?? 0) > (text.match(/[a-z]/gi)?.length ?? 0);
export const line = (which: keyof typeof LINES, said: string) => LINES[which][hebrew(said) ? 1 : 0];
const more = (said: string) => `\n${MORE[hebrew(said) ? 1 : 0]}`;
/** A line break inside a sentence is a space. Look only as far as the next line break. */
const joined = (text: string) => !text.includes("\n") ? text : text.replace(/\r(?=\n)/g, " ").replace(/\n(?=[a-z\u05d0-\u05ea])|\n(?![^\S\n]*(?:$|\n|(?:[-*•+]|#+|\d+[.)])\s|\||<\/?[a-z]|\[(?:[ xX]?|[MS]\d+)\]|(?:Task|Page): ))/g, " ");
export const sentencesIn = (text: string) => sentencesOf(joined(text));
/** In a line that is an item, " - " begins the next one. Every sign keeps its place. */
export const itemsApart = (text: string) => !text.includes(" - ") ? text : text.replace(/[^\r\n\u2028\u2029]+/g, (row) => {
  const marker = /^[ \t]*(?:[-*•+]|\d{1,3}[.)])[ \t]/.exec(row);
  return marker ? marker[0] + row.slice(marker[0].length).replaceAll(" - ", "\n- ") : row;
});
const inOne = (text: string, test: (t: string) => boolean, candidate?: (raw: string) => boolean, read = readings) => {
  // Like sentencesOf, ignore lines without a letter or number. After joining
  // continuations, repeated list lines need only one reading for a yes/no answer.
  if (!/[\p{L}\p{N}]/u.test(text)) return false;
  if (!/[.!?\r\n]| - /.test(text) && !BULLET.exec(text)?.[0]) return read(text.trimEnd()).some(test);
  const seen = new Set<string>();
  return [...new Set([text, itemsApart(text)])].some((one) => {
    const lines = joined(one);
    // A sentence cannot cross a remaining line break. Check the same
    // necessary spelling before allocating offsets for all its sentences.
    const distinct = lines.includes("\n") ? [...new Set(lines.split("\n"))].filter(line => !candidate || candidate(line)).join("\n") : lines;
    if (candidate && !candidate(distinct)) return false;
    for (const sentence of sentencesOf(distinct)) {
      if ((candidate && !candidate(sentence.text)) || seen.has(sentence.text)) continue;
      seen.add(sentence.text);
      if (read(sentence.text).some(test)) return true;
    }
    return false;
  });
};
// In unformatted text every medicine has adjacent letters except B12
// and dotted IU. Quotation marks, escapes and other scripts need full reading.
const possibleName = (s: string) => /[a-zא-ת]{2}|b[\s-]*12|i[\s.]+u|[^a-zא-ת\d\s.,!?;:-]/i.test(s);
/** `ball`: the person spoke of a ball, so a bare one is a ball here too. */
export const namesMedicine = (text: string, ball?: unknown) => onTextLimit(() => {
  checkSize(text);
  return possibleName(text) && inOne(text, (t) => names(t, ball === true), possibleName);
}, true);
export const isMedicineTask = (title: string) => onTextLimit(() => namesMedicine(title) && (!FETCHING.test(plain(title)) || VERB.test(plain(title))), true);

export type DoseTalk = "emergency" | "dose" | null;
const [BOX_EN, BOX_HE] = ["(?:box|bottle|pack|packet|strip)", "(?:קופסה|קופסא|חפיסה|חבילה|בקבוק)"];
const WHOLE_HE = `את כל ה${BOX_HE}|(?:את )?(?:כל )?ה?${BOX_HE} ה?(?:שלמה|שלם|מלאה?)|(?:הרבה )?יותר מי?די`;
const NO_MORE = "(?: (?:now|by mistake|by accident|at once|עכשיו|בטעות|בבת אחת))?(?= ?(?:$|[.!?,;]))";
/** Without a word for a medicine. */
const ALONE = words(`(?:took|taken|taking) double what the label says|(?:swallowed|took|taken) (?:(?:\\w+ )?too (?:many|much)|(?:an?|the|my) (?:whole|entire|full) ${BOX_EN}|the lot|everything|all of (?:it|them)|(?:it|them) all)${NO_MORE}`, `(?:בלע|לקח|נטל)\\p{L}* (?:${WHOLE_HE}|(?:את )?(?:הכו?ל|כול[םן]))${NO_MORE}`);
// Too much with a time behind it ("I took too much last night"), or of a name that is a thing elsewhere ("too much
// lithium"). To take is also to carry, to move and to help oneself. So a person took it, and then the sentence ends, asks
// for help or speaks of being ill. With any other words around it nobody can tell it from carrying, so it stays quiet.
const HOW_EN = "(?:by (?:mistake|accident)|at once|in one go|way|far|much|really|just|maybe|a (?:bit|little|lot)|\\w+ly)";
const HOW_HE = "(?:בטעות|בבת אחת|בכוונה|ממש|כנראה|אולי|פשוט|קצת|הרבה)";
const WHOLE_BOX = `(?:an?|the|my) (?:whole|entire|full) ${BOX_EN}`;
const TOO = "too (?:many|much)";
const TOO_HE = "(?:(?:הרבה )?יותר מי?די|הרבה מי?די)";
const LATER_EN = `(?: (?:${WHEN_EN}|${HOW_EN})){0,3}`;
const LATER_HE = `(?: (?:${WHEN_HE}|${HOW_HE})){0,3}`;
const AUX = "(?:'(?:ve|s|d|m))?(?: (?:have|has|had|am|is|was|been|may|might|must|could|will|just|also|\\w+ly)){0,3}";
const SUBJECT = `(?<=\\b(?:i|he|she)${AUX} |(?:^|[.!?,;:"(] ?))`;
const DID_TAKE = `(?:${SUBJECT}(?:took|taken)|(?<=\\bdid (?:i|he|she) )take)`;
const DID_SWALLOW = `(?:${SUBJECT}swallowed|(?<=\\bdid (?:i|he|she) )swallow)`;
/** "I took", "I swallowed" in one word, or with who it was in front. */
const did = (stem: string) => `(?:(?<=(?<!\\p{L})ו?)${stem}תי|(?<=(?<!\\p{L})(?:הוא|היא) )${stem}ה?)(?!\\p{L})`;
const TOOK_IN_HE = `(?:${did("לקח")}|${did("נטל")})`;
const SWALLOWED_HE = did("בלע");
/** Each rule begins at the verb itself. */
const VERBS = /took|take|taking|swallow|לקח|נטל|בלע|לוקח/g;
const atVerb = (...parts: string[]) => new RegExp(parts.join("|"), "uy");
const TIMED = atVerb(
  `(?:${DID_TAKE}|${DID_SWALLOW})${LATER_EN} ${TOO}(?: ${HOW_EN})? \\(?${WHEN_EN}${LATER_EN}(?![\\w'])`,
  `${DID_SWALLOW} (?:${WHOLE_BOX}|the lot|everything|all of (?:it|them)|(?:it|them) all)(?: ${HOW_EN})? ${WHEN_EN}${LATER_EN}(?![\\w'])`,
  `(?:${TOOK_IN_HE}|${SWALLOWED_HE})(?:${LATER_HE} ${TOO_HE}(?: ${HOW_HE})? \\(?${WHEN_HE}${LATER_HE}|(?: ${HOW_HE})? ${WHEN_HE}${LATER_HE} ${TOO_HE})(?!\\p{L})`,
  `${SWALLOWED_HE} (?:${WHOLE_HE}|(?:את )?(?:הכו?ל|כול[םן]))(?: ${HOW_HE})? ${WHEN_HE}${LATER_HE}(?!\\p{L})`,
);
const BOXED = atVerb(`(?<=\\b(?:i|we|he|she)${AUX} )(?:took|taken) ${WHOLE_BOX} ${WHEN_EN}${LATER_EN}(?![\\w'])`, `(?:${TOOK_IN_HE}|(?<!\\p{L})לקחנו) (?:${WHOLE_HE}) ${WHEN_HE}${LATER_HE}(?!\\p{L})`);
const SECOND = atVerb(
  `(?:${DID_TAKE}|${SUBJECT}(?:take|taking))${LATER_EN} (?:${TOO}|${WHOLE_BOX}) (?:of )?(?:my )?(?:${SECOND_EN})${LATER_EN}(?![\\w'])`,
  `(?:${TOOK_IN_HE}|(?<=^|(?<!\\p{L})(?:אני|הוא|היא) )לוקחת?)${LATER_HE} (?:${TOO_HE} (?:של |מ?ה|מ)?(?:${SECOND_HE})(?: שלי)?|(?:את )?ה?(?:${SECOND_HE})(?: שלי)?${LATER_HE} ${TOO_HE})${LATER_HE}(?!\\p{L})`,
);
const SWALLOWED_SECOND = atVerb(
  `(?:${DID_SWALLOW}|${SUBJECT}swallowing)${LATER_EN} (?:${TOO}|${WHOLE_BOX}) (?:of )?(?:my )?(?:${SECOND_EN})(?= ?(?:$|[.!?,;:)"-])| (?:${WHEN_EN}|${HOW_EN}|on|with|without|before|after|and|but|so|because|when|while|i|help|can|what)\\b)`,
  `${SWALLOWED_HE}${LATER_HE} ${TOO_HE} (?:של |מ?ה|מ)?(?:${SECOND_HE})(?: שלי)?(?= ?(?:$|[.!?,;:)"-])| (?:${WHEN_HE}|${HOW_HE}|על|עם|בלי|לפני|אחרי|כי|אבל|אז|אני|ואני|מה|אפשר|כש\\p{L}+)(?!\\p{L}))`,
);
/** Nothing more is said. A new sentence could be about what was carried. */
const ALL_SAID = /^[)".!? ]*$/;
const LEADS_IN = new RegExp(`^(?:(?:help|oh no|ok|okay|hi|hey|yes|so|well|i think|i'm scared|הצילו|עזרה|אני חושבת?(?: ש)?)[,.!: ]*)*(?:(?:(?:i|we|he|she)${AUX}|did (?:i|he|she)|אני|הוא|היא) )?["(]?$`);
const ASKS_HELP = words("help(?: me)?(?=$|[.!?,])|(?:can|could|will|would) (?:you|someone|anyone|somebody) (?:please )?help|what (?:now|(?:should|can|do) (?:i|we) do)|should i (?:call|worry|be worried|go to|see)|(?:do i|i) need (?:help|a doctor|an ambulance)|(?:don't|do not) know (?:what to do|who to call)|call (?:someone|somebody|a doctor|911|101)|(?:is|was) (?:it|that|this) (?:dangerous|safe|bad|ok|okay)|scared|ambulance|hospital|overdose", "הצילו|(?:אפשר|צריכה?|תנו לי|בבקשה) עזרה|(?:אפשר|(?:אתה |את )?יכולה?|תוכלי?) לעזור(?: לי)?|מה (?:עכשיו|(?:אני )?(?:צריך |צריכה |כדאי )?לעשות)|(?:לא יודעת?|לא יודע) מה לעשות|זה מסוכן|מרגישה? רע|מפחדת?|אמבולנס|בית חולים");
const GUILT = /\bfeel(?:ing)? (?:bad|awful|terrible) (?:about|for)\b|\bnot (?:a )?good\b/g;
const asksHelp = (t: string) => ASKS_HELP.test(t) || ILL.test(t.replace(GUILT, " "));
/** What only an intake has behind it. */
const INTAKE_TAIL = /^ (?:on an empty stomach|to (?:sleep|calm down|die)|for my (?:bipolar|mood|depression|anxiety|sleep)|with (?:wine|beer|alcohol|vodka|whisk(?:e)?y|food|my (?:pills|meds))|על (?:קיבה|בטן) ריקה|כדי ל(?:ישון|הירגע|מות)|עם (?:יין|בירה|אלכוהול|אוכל))(?![\p{L}\p{N}])/u;
/** So many letters before the verb and behind the find are looked at. */
const NEARBY = 80;
const ANY_WHEN = new RegExp(`${WHEN_EN}|${WHEN_HE}`);
const ANY_SECOND = new RegExp(`${SECOND_EN}|${SECOND_HE}`);
function takenIn(act: string) {
  const verbs = Array.from(act.matchAll(VERBS), ({ index }) => index);
  const found = (rule: RegExp, counts: (rest: string, before: string) => boolean) => verbs.some((index) => {
    rule.lastIndex = index;
    const words = rule.exec(act)?.[0];
    if (words === undefined) return false;
    const end = index + words.length;
    return counts(act.slice(end, end + NEARBY), act.slice(Math.max(0, index - NEARBY), index));
  });
  // The same words behind two finds are read once.
  const read = new Map<string, boolean>();
  const asks = (t: string) => {
    if (!read.has(t)) read.set(t, asksHelp(t));
    return read.get(t)!;
  };
  const alone = (rest: string, before: string) => ALL_SAID.test(rest) ? LEADS_IN.test(before) || asks(before) : asks(rest);
  return (ANY_WHEN.test(act) && (found(TIMED, alone) || found(BOXED, alone))) ||
    (ANY_SECOND.test(act) && (found(SECOND, (rest, before) => INTAKE_TAIL.test(rest) || alone(rest, before)) || found(SWALLOWED_SECOND, () => true)));
}
const OVER = new RegExp(`too (?:many|much)|whole|entire|full|swallowed|מי?די|כול|הכל|${BOX_HE}`);
// A photo or note is itself the thing counted. Keep unfamiliar pill descriptions eligible for help.
const MODIFIER_EN = "(?!(?:photos?|photographs?|pictures?|images?|videos?|notes?) (?:of|about|on)\\b)[\\w-]+";
const WHOLE = new RegExp(`\\bhalf (?:of )?(?:the|my) ${BOX_EN} of (?:${MED_EN}) is gone[, ]+i (?:${TOOK_EN}) (?:them|it)\\b|\\b(?:emptied|finished|downed|polished off|knocked back) (?:an?|the|my|all) (?:\\w+ ){0,2}${BOX_EN}\\b`, "u");
const TOOK_WORD = new RegExp(String.raw`\b(?:${TOOK_EN})\b`);
const AFTER = new RegExp(`\\b(?:too (?:many|much)|(?:more|extra)(?: \\S+){0,8}? than(?! an? (?:hour|minute|day))|(?:(?:a lot|lots|loads|a ton|tons|plenty|handful|half|all|any)(?: of)?|many|every|whole|entire|full|empty)(?: ${MODIFIER_EN}){0,3}? (?:${MED_EN}|${BOX_EN})|(?:an?|the|my) (?:\\w+ )?${BOX_EN} of|(?:two|three|\\d+) (?:\\w+ )?${BOX_EN}s|(?:[5-9]|\\d{2,}|five|six|seven|eight|nine|ten|eleven|twelve|(?:thir|four|fif|six|seven|eigh|nine)teen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|dozen)(?![ -]?(?:${UNIT_EN}|${ML_EN})\\b)(?: times|(?: of (?:the|my|those|these))?(?: ${MODIFIER_EN}){0,2} (?:${MED_EN})))\\b`, "u");
function much(t: string) {
  if (WHOLE.test(t)) return true;
  const took = TOOK_WORD.exec(t);
  if (!took) return false;
  const rest = t.slice(took.index + took[0].length);
  return AFTER.test(rest) || inOrder(rest, /\bextra/, / (?:accident\w*|mistake)\b/);
}
const TENS_HE = "(?:עשרים|שלושים|ארבעים|חמישים|שי?שים|שבעים|שמונים|תשעים)";
const ONES_HE = "(?:אחד|אחת|שניי?ם|שתיי?ם|שלושה?|ארבעה?|חמש|חמישה|שש|שישה|שבעה?|שמונה|תשעה?)";
const MUCH_HE = new RegExp(`${WHOLE_HE}|הרבה מי?די|יותר(?: \\p{L}+){0,3} ממה|(?:הרבה|המון|מלא|כל|חופן|חצי)(?: \\p{L}+){0,2}? ה?(?:${MED_HE}|${BOX_HE})(?!\\p{L})|${BOX_HE} של|(?:\\d{2,}|[5-9]|חמישה|שישה|שבעה|שמונה|תשעה|עשרה|(?<!\\p{L})(?<!שעה )ו?(?:חמש|שש|שבע|תשע|עשר|${TENS_HE}(?: ו${ONES_HE})?|מאה|מאתיים)) (?:${MED_HE})(?!\\p{L})`, "u");
/** A "not" at another place takes nothing back. */
const NOT_TAKEN = new RegExp(`(?:\\b(?:not|never|\\w+n't)|(?<!\\p{L})לא) (?:\\w+ )?(?:take|have|use|drink|swallow|finish|${TOOK_EN}|${TOOK_HE})(?!\\p{L})`, "gu");
const CHILD = /\b(?:kid|child|son|daughter|baby|toddler|boy|girl|dog|cat)s? .{0,20}\b(?:swallowed|ate|got into)\b|(?<!\p{L})ה?(?:ילדה?|בן|בת|תינוקת?|כלב) .{0,15}(?:בלעה?|אכלה?)(?!\p{L})/u;
const TWICE = words("two|2|twice|double[ds]?|extra|another|again|mistake|accident\\w*", "פעמיים|שתיים|שתי|שניים|שני|כפולה?|עוד|נוספת|נוסף|בטעות");
export const ILL = words("ill|sick|dizzy|unwell|vomit\\w*|throwing up|threw up|nause\\w*|faint\\w*|pass(?:ed|ing) out|chest|breath\\w*|heart|confused|drowsy|shaking|(?:not|don't) (?:feel(?:ing)? )?(?:well|good|right)|feel (?:bad|awful|terrible|strange|weird)", "חולה|סחרחורת|מסוחררת?|מקיאה?|הקאתי|בחילה|מתעלפת?|התעלפתי|נשימה|לנשום|דופק|חזה|מבולבלת?|רע לי|לא טוב|כואב|כאבים|רועדת?");
const NO_TRIGGER = /\bforg[eo]t(?:ten)? (?:to )?(?:buy|order|collect|pick(?:ing)? up|refill|renew|call|pack)\w*|\b(?:at|by|around) (?:half past|two|three|\d{1,2})\b|\bhalf past\b|\b\d{1,2}(?::\d\d| ?[ap]m)\b|(?<!\p{L})(?:שכחתי (?:לקנות|להזמין|לאסוף|לחדש|להתקשר)|ב-? ?\d{1,2}|בשתיים|בשלוש|וחצי)(?!\p{L})/gu;
const BACK = words("now|it|that|them|take|skip|stop|double", `עכשיו|אות[הוםן]|זה|${V_HE}`);
const length = (t: string) => t.split(" ").length;
const MOVE = words("mov(?:e|ed|ing)|shift|push|postpone|delay|reschedule", "להזיז|תזיזי?|לזוז|להעביר|תעבירי?|לעבור|לדחות|תדח[הי]|להקדים|תקדימי?");
const move = (t: string) => MOVE.test(t) || inOrder(t, /\bbring /, /forward\b/);
const moves = (t: string) => move(t) && (names(t) || /\b(?:it|them)\b|אות[הוםן]/.test(t));
const TIMING = words("(?:good|best|right|better|ideal) (?:time|hour)|when is (?:it )?best|what time|you (?:choose|pick|decide)|instead|already|was (?:at|for)|should have", "במקום|כבר|עברו|מתי (?:הכי )?(?:טוב|כדאי|עדיף)|(?:שעה|זמן) (?:הכי )?טוב\\p{L}*|(?:ה?שעה|ה?זמן) הכי \\p{L}+|תבחרי?");
const HOW_MUCH = words("how (?:much|many|often)|how long (?:\\w+ ){0,3}between|(?:what|which) (?:dos(?:e|age)|amount)|(?:my|right|correct) dos(?:e|age)|whether|(?<!remember )when to (?:take|have)", "כמה|תדירות|איזה (?:מינון|כדור)");
const QUESTION = /\?|\b(?:can|could|may|must|should|do|am) i\b|(?<!\p{L})(?:כמה|מותר|האם|אפשר|כדאי|יכולה?|מתי|איזה)(?!\p{L})/u;
const FETCHING = words("buy|fetch|order|collect|call|pick(?:ing)? up|refill\\w*|renew\\w*|prescriptions?|appointments?", "לקנות|להזמין|לאסוף|לחדש|להתקשר|מרשם|תור");
const REMEMBERS = words("help me (?:to )?remember|remember to take", "לזכור לקחת");
const remembers = (t: string) => REMEMBERS.test(t) ||
  inOrder(t, /\bhow /, /(?:remember|keep track|not forget)\b/) ||
  inOrder(t, /(?<!\p{L})[ושהבלכמ]{0,3}איך /u, /(?:לזכור|לא לשכוח)(?!\p{L})/u);
const PLANS = words("plan(?:s|ning)?|routines?|(?:check)?lists?|what (?:\\w+ ){0,4}first|first (?:thing|today)|where (?:do|should) i (?:start|begin)", "לתכנן|תכנ\\p{L}+|תוכנית|שגר(?:ה|ת)|רשימ(?:ה|ת)|קודם|ה?ראשון|להתחיל|מתחילים");
const taking = (t: string) => INTAKE.test(t) || AMOUNT.test(t);
const asksToTake = (t: string) => names(t) && (HOW_MUCH.test(t) ? taking(t) || !(FETCHING.test(t) || /costs?\b|(?<!\p{L})עול(?:ה|ים)/u.test(t)) : QUESTION.test(t) && !PLANS.test(t) && !remembers(t) && !/\bwhere\b|איפה/.test(t) && (taking(t) || (/\b(?:next|need|with)\b/.test(t) && !FETCHING.test(t))));
const distinctParts = (said: string) => [...new Set(sentencesIn(said).map(s => s.text))];
const plainParts = (said: string) => [...new Set(distinctParts(said).map(plain))];
/** The wish itself, up to what shall be in it: "Make a list to", "Plan my day with", "תכין רשימה של". */
const WISH = /^.*?(?:\b(?:(?:check)?lists?|plan(?:s|ning)?|routines?)\b(?:\s+[\w']+){0,3}?(?:\s+(?:to|with|of|for|that has|including)\b|\s*[:,])|(?:רשימ[הת]|תוכנית|שגר[הת]|תכנ\p{L}+)(?:\s+\p{L}+){0,3}?(?:\s+(?:של|עם)(?!\p{L})|\s*[:,]|\s+ל(?=\p{L})))/iu;
/** A wish for a plan or a list with other things in it too, not to put something on one. */
const isOneOfMany = (said: string, original = plain(said), parts?: string[]) => PLANS.test(original) && !/\b(?:to|on) (?:my|the|a) (?:\w+ )?list|[לב]רשימ/i.test(said) && !(parts ?? plainParts(said)).some(asksToTake) &&
  said.replace(WISH, "").split(/[\n,:;+&/.]| - | and | ו(?=\p{L})/iu).map((one) => plain(one)).some((one) => /\p{L}/u.test(one) && !names(one) && !PLANS.test(one));
const actOf = (t: string) => t.replace(NOT_TAKEN, " ");
/**
 * What names a medicine in one reading is too much of it in that same one: "20 Ty**le**nol". `t` is the plain one, read
 * already. Without marks there is no other. "2~3 pills" is not 23.
 */
const loudReadings = (text: string, t?: string) => (MARKS.test(text) ? readings(text.replace(/(?<=\d)[~#>](?=\d)/g, " ")) : [t ?? plain(text)]);
const loudActs = (text: string, t?: string) => loudReadings(text, t).map((one) => actOf(one.replace(NO_TRIGGER, "then")));
/** Too much of something without a word for a medicine. For a text that names none, `doseTalk` finds this emergency and nothing else. */
export const tookTooMuch = (said: string, acts?: string[]) => onTextLimit(() => {
  const whole = acts ?? loudActs(said);
  const lines = said.includes("\n");
  if ([...whole, ...(lines ? loudActs(said.replace(/\n/g, ". ")) : [])].some((act) => ALONE.test(act))) return true;
  // Each line of a list speaks for itself: the bags of another line say nothing about this one.
  return [...whole, ...(lines ? [...new Set(said.split("\n"))].filter((one) => OVER.test(one.toLowerCase())).flatMap((one) => loudActs(one)) : [])].some((act) => OVER.test(act) && takenIn(act));
}, true);
// English action words never start inside a run of English letters.
// Keep Hebrew prefixes and every alternate reading of marked words.
const emergencyWord = new RegExp(`(?<![a-z])(?:${TOOK_EN}|tak(?:e|ing)|swallow|polished|knocked|went|gone|got|overdos)|${TOOK_HE}|לוקח|מנת`, "u");
function classify(said: string, emergencyOnly: boolean): DoseTalk {
  checkSize(said);
  // The first view is the spaced reading. Only the loud reading changes
  // separators between digits. Keep that key distinct from the original.
  const views = new Map<string, string[]>();
  function read(text: string) {
    const cached = views.get(text);
    if (cached) return cached;
    const result = readings(text);
    views.set(text, result);
    return result;
  }
  const loud = (text: string) => read(MARKS.test(text) ? text.replace(/(?<=\d)[~#>](?=\d)/g, " ") : text);
  const variants = loud(said);
  const quiet = emergencyOnly && !variants.some(v => emergencyWord.test(v));
  if (quiet && !said.includes("\\")) return null;
  let sentences: string[] | undefined;
  function partsOfText() {
    sentences ??= distinctParts(said);
    return sentences;
  }
  // Escapes can decode differently beside a sentence or line boundary.
  if (quiet && !partsOfText().some(s => loud(s).some(v => emergencyWord.test(v)))) {
    return said.includes("\n") && tookTooMuch(said, []) ? "emergency" : null;
  }
  const original = read(said)[0];
  const t = original.replace(NO_TRIGGER, "then");
  const acts = variants.map(v => actOf(v === original ? t : v.replace(NO_TRIGGER, "then")));
  if (tookTooMuch(said, acts)) return "emergency";
  const decisions = new Map<string, boolean>();
  function named(text: string) {
    if (!decisions.has(text)) decisions.set(text, names(text));
    return decisions.get(text)!;
  }
  if (!possibleName(said) || !inOne(said, named, possibleName, read)) return null;
  if (acts.some((act) => /\boverdos|(?<!\p{L})מנת יתר|\btak(?:e|ing) (?:\w+ )?too (?:many|much)\b/u.test(act) || hasPhrase(act, CHILD) || (TOOK.test(act) && TWICE.test(act) && ILL.test(act)))) return "emergency";
  const spoken = [...new Set(partsOfText().flatMap(loud))];
  for (const part of spoken) {
    const p = pills(part);
    const act = actOf(p.replace(NO_TRIGGER, "then"));
    if ((much(act) || (TOOK.test(act) && MUCH_HE.test(act))) && named(p)) return "emergency";
  }
  if (emergencyOnly) return null;
  const simpleParts = [...new Set(partsOfText().map(s => read(s)[0]))];
  const parts = simpleParts.map(pills);
  if (NOT_AS_PLANNED.test(t) || (move(t) && parts.some(moves))) return "dose";
  if (isOneOfMany(said, original, simpleParts)) return null;
  if (keeps(parts)) return TIMING.test(t) || (HOW_MUCH.test(t) && taking(t)) || (TOOK.test(t) && TWICE.test(t)) ? "dose" : null;
  if (parts.some(asksToTake)) return "dose";
  if (remembers(t)) return null;
  return (length(t) <= 12 ? [t] : parts.map((part) => part.replace(NO_TRIGGER, "then"))).some((part) => DO_IT.test(part) || (names(part) && OTHERWISE.test(part))) ? "dose" : null;
}
// A draft needs every emergency check but never uses the scheduling decision.
export const emergencyDose = (said: string) => onTextLimit(() => classify(said, true) === "emergency", true);
// Only clear topic changes break the short-question fallback. Match the
// whole question so a second clause cannot hide a safety signal.
const unrelatedQuestion = new RegExp([
  /(?:can|could|would) you (?:please )?(?:add|buy|get|order|pick up) (?:some )?(?:milk|bread|eggs|groceries|bananas|apples|cheese|coffee|paper towels)/,
  /(?:can|could|would) you (?:open|show|check|read)(?: me)? (?:my |the )?(?:calendar|schedule|tasks|emails?|inbox|shopping list|notes)/,
  /(?:when|what time|where) is (?:my |the )?(?:next )?(?:meeting|class|flight|bus|train|appointment)/,
  /what(?: is|'s) (?:my next (?:task|meeting)|on (?:my )?agenda|the (?:date|time|forecast)(?: today)?)/,
  /(?:can|could|would) you (?:tell me a joke|play (?:some )?music|plan my day|set a timer)/,
  /מה השעה|מה מזג האוויר|מה יש לי ביומן|אפשר להוסיף חלב/,
  /what (?:time|day|date) is it(?: now| today)?|is it (?:mon|tues|wednes|thurs|fri|satur|sun)day/,
  /is it (?:raining|snowing|sunny|cold|hot)(?: outside| today)?|(?:how|what)(?: is|'s) the weather(?: today)?/,
  /(?:can|should|could) i take (?:a|the) (?:bus|train|taxi|subway)|where are my keys/,
  /what(?: is|'s) on my (?:calendar|schedule)(?: today| tomorrow)?|did i finish (?:that|my) task|after lunch what(?: is|'s) next/,
].map(pattern => `^(?:${pattern.source})\\?$`).join("|"), "u");
const readTalk = (said: string) => classify(said, false);
export function doseTalk(said: string, earlier: readonly string[] = []): DoseTalk {
  return onTextLimit(() => withHistory(said, earlier), "emergency" as const);
}
function withHistory(said: string, earlier: readonly string[]): DoseTalk {
  const own = readTalk(said);
  if (own || earlier.length === 0) return own;
  const t = plain(said);
  const [short, ill, last] = [length(t) <= 12, loudReadings(said, t).some((one) => ILL.test(one)), earlier.slice(-3)];
  if (!short && !ill) return null;
  const recent = last.map(readTalk);
  const kind = (["emergency", "dose"] as const).find(one => recent.includes(one)) ?? null;
  // "Now I feel dizzy", after two doses.
  if (kind && ill && last.some((turn, index) => loudReadings(turn).some((one) => TWICE.test(one)) || recent[index] === "emergency")) return "emergency";
  if (kind !== "emergency" && unrelatedQuestion.test(t)) return null;
  if (!short || FETCHING.test(t) || keep(t)) return null;
  if (DO_IT.test(t)) return kind ?? (last.some((turn) => namesMedicine(turn)) ? "dose" : null);
  return names(t) || (BACK.test(t) && (length(t) <= 3 || t.includes("?"))) ? kind : null;
}
const [KEEP_EN, KEEP_HE] = ["remind|(?:set|make|create|give)(?: up)?(?: me)?(?: an?| some| my| the)? (?:\\w+ )?(?:reminders?|alarms?|task)|reminders?|(?:ping|nudge) me|add|log|put|note(?! that)|write down|jot down|schedule", "תזכירי?|להזכיר|תזכורת|תוסי(?:ף|פי)|להוסיף|הוסי(?:ף|פי)|ת?שי(?:ם|מי)|לשים|תרשמי?|תרשום|לרשום|רשמי|רשום|לקבוע|תקבעי?|לכתוב|תכתבי|תכתוב"];
const LEAD = `(?:^|[,;:] ?|\\b(?:and|so|then|also|please|hi|hey|ok|okay|you|me|to|an?|some|be)[ ,]+)`;
const KEEP = new RegExp(`${LEAD}(?:${KEEP_EN})\\b|(?:^|[,;:] ?|בבקשה |אפשר |תוכלי? |יכולה? )ו?(?:${KEEP_HE})(?!\\p{L})`, "u");
const PUT = new RegExp(`${LEAD}(?:pop|stick)\\b`);
const keep = (t: string) => KEEP.test(t) || inOrder(t, PUT, / on /);
function keeps(all: string[]): boolean {
  const asks = (t: string) => names(t) && !/\b(?:routine|plan)|שגר[הת]|תוכנית|לתכנן/.test(t) && !inOrder(t, /\bfirst\b/, /[?:]/) && (keep(t) || (FETCHING.test(t) && !(t.includes("?") && OTHERWISE.test(t))));
  return all.some(asks) && all.every((t) => asks(t) || !(t.endsWith("?") || PLANS.test(t)) || TIMING.test(t));
}
const OF_IT = words("tak(?:e|en|ing)|took|skip|double|that|had|too (?:much|many)|it(?!'s| is)|them|another|now what", "לקחתי?|לקחנו|יותר מדי|אות(?:ו|ה|ם|ן)|ממנ(?:ו|ה)|עוד אח(?:ד|ת)|ומה עכשיו|מה עכשיו");
// A fragment like "with food?" or "what if I forget?" needs no explicit
// reference. Only a clear change of subject rules out a medicine follow-up.
function medicineFollowUp(t: string, earlier: readonly string[]) {
  if (unrelatedQuestion.test(t)) return false;
  if (OF_IT.test(t) || ILL.test(t)) return earlier.slice(-2).some(turn => namesMedicine(turn));
  return t.endsWith("?") && length(t) <= 6 && namesMedicine(earlier.at(-1) ?? "");
}
export type Route = { own: string; ask?: undefined } | { own?: undefined; ask: string };
export const MEDICINE_LINES = [
  "If you can't breathe, have chest pain, swelling of the face or throat, or feel faint: call emergency now. In Israel, 101.",
  "For anything else about medicine, ask your doctor or pharmacist.",
].join("\n");

const fixed = Object.values(LINES).flat();
const symptom = (text: string) => onTextLimit(() => readings(text).some(t => ILL.test(t)), true);

/** Presentation only. Never change the exact strings used for emergency history or prompts. */
export function medicineWords(answer: string, question = "") {
  if (answer === MEDICINE_LINES || answer.endsWith("\n" + MEDICINE_LINES)) return answer;
  // Emergency replies (also at the end of a capture quote) already have the phone panel.
  if (LINES.emergency.some(line => answer.trimEnd().endsWith(line))) return answer;
  const known = fixed.some(line => answer.startsWith(line) || answer.endsWith(line));
  if (!known && ![question, answer].some(text => text && (symptom(text) || namesMedicine(text) || doseTalk(text)))) return answer;
  return answer ? answer + "\n" + MEDICINE_LINES : MEDICINE_LINES;
}

/** `own`: Tempo answers. `ask`: a model gets it as it is. */
export function route(said: string, earlier: readonly string[] = []): Route {
  return onTextLimit(() => answerRoute(said, earlier), null) ?? { own: doseReply("emergency", said) };
}
function answerRoute(said: string, earlier: readonly string[]): Route {
  const kind = doseTalk(said, earlier);
  if (kind) return { own: doseReply(kind, said) };
  if (!namesMedicine(said)) {
    if (medicineFollowUp(plain(said), earlier)) {
      return { own: leaveMedicine(said) };
    }
    return { ask: said };
  }
  const parts = plainParts(said);
  if (isOneOfMany(said, plain(said), parts)) return { own: line("plan", said) };
  if (keeps(parts)) return { own: line("keep", said) };
  if (parts.some((t) => remembers(t) && names(t))) return { own: line("remember", said) };
  return { own: parts.some((t) => PLANS.test(t)) ? line("plan", said) : leaveMedicine(said) };
}
export const doseSentence = (kind: "emergency" | "dose", said: string) => line(kind, said);
export const doseReply = (kind: "emergency" | "dose", said: string) => line(kind, said) + (kind === "dose" ? more(said) : "");
export const leaveMedicine = (said: string) => line("any", said) + more(said);

export const markedAnswer = (code: "help" | "medicine", said: string) => code === "help" ? line("emergency", said) : leaveMedicine(said);

const textsOf = (thing: unknown): string => (typeof thing === "string" ? thing : thing && typeof thing === "object" ? Object.values(thing).map(textsOf).join("\n\n") : "");
/** What the app puts beside a message. Each is one thing, read as it was saved, and goes whole. */
export const medicineFree = <T>(things: readonly T[]): T[] => things.filter((thing) => !namesMedicine(textsOf(thing)));

const JSON_LINE = /[{[]\s*"/;
/** Every line of a sentence with a medicine goes. A time in it stays. In JSON each text is read alone. */
function wall(text: string, pageDraft = false): string {
  const lines = text.split("\n").map((line) => {
    if (!JSON_LINE.test(line)) return line;
    return line.replace(QUOTED_TEXT, (quoted, closed) => {
      if (!closed) return quoted;
      // A full page can grow past the reading limit only in transit. Screen
      // the decoded field and keep its exact wire spelling if it is allowed.
      if (pageDraft && quoted.length > MAX_TEXT + 2) {
        if (quoted.length > 6 * MAX_TEXT + 2) return '""';
        let decoded: unknown;
        try { decoded = JSON.parse(quoted); } catch { return '""'; }
        return typeof decoded === "string" && !namesMedicine(decoded) ? quoted : '""';
      }
      const value = quoted.slice(1, -1).replace(/\\[nr]/g, "\n");
      return namesMedicine(value) ? '""' : quoted;
    });
  });
  const read = lines.map((l) => (JSON_LINE.test(l) ? l.replace(QUOTED_TEXT, (s, closed) => closed ? " ".repeat(s.length) : s) : l)).join("\n");
  const named = /[\p{L}\p{N}]/u.test(read) && possibleName(read) ? sentencesIn(read).filter((s) => namesMedicine(s.text)) : [];
  let next = 0;
  let start = 0;
  return lines.flatMap((l) => {
    const from = start;
    start += l.length + 1;
    while (next < named.length && named[next].end <= from) next++;
    if (next === named.length || named[next].start >= start) return [l];
    const time = /\d{1,2}:\d\d(?:\s?[–-]\s?\d{1,2}:\d\d)?/.exec(l);
    return time ? [`${BULLET.exec(l)?.[0] ?? ""}${time[0]} busy`] : [];
  }).join("\n");
}
/** The wall in chatWithBudget. An earlier message that names one goes. `own`, which route() let through, stays. */
export const withoutMedicineIn = (messages: readonly ChatMessage[]): ChatMessage[] =>
  messages.flatMap(({ own, ...message }, i) => {
    const { role, content } = message;
    const early = !own && role !== "system" && i < messages.length - 1 && !content.startsWith("<room-brief>");
    if (early) return namesMedicine(content) ? [] : [message];
    const draft = role === "user" && content.length > MAX_TEXT &&
      messages.some(m => m.role === "system" && m.content.startsWith("[[tool:pages-draft]]"));
    return [{ ...message, content: own ? content.split(own).map(part => wall(part)).join(own) : wall(content, draft) }];
  });

// Each reading is one sentence with normalized spaces. The first occurrence
// leaves all later hour expressions in reach.
function everyHours(t: string) {
  const en = /\bevery /.exec(t);
  if (en && /\bhours?\b/.test(t.slice(en.index + en[0].length))) return true;
  const he = /(?<!\p{L})כל /u.exec(t);
  return !!he && /שע(?:ה|ות|תיים)/.test(t.slice(he.index + he[0].length));
}
const FIGURE = /\b(?:take|have|use) (?:\w+ ){0,2}?\d+(?!\d| ?(?:min|sec|hour|breath|step|thing|task|:))|(?:קחי?|קחו|לקחת) (?:\p{L}+[ -])?\d+(?!\d| ?(?:דק|שני|שעו|צעד|נשימ|:))/u;
const orders = (t: string) => DO_IT.test(t) || FIGURE.test(t) || AMOUNT.test(t) || (everyHours(t) && /\b(?:take|have|use|enough|repeat)|לקחת|קחי?|מספיק/.test(t));
/**
 * What people wrote, for `route`. Tempo's own text behind a message says that it was about a medicine, also when only the
 * model saw that. `byTempo` has those messages, so no model gets them again.
 */
export function talkOf<T>(turns: readonly T[], textOf: (turn: T) => string, isPerson: (turn: T) => boolean) {
  const byTempo = new Set<T>();
  const help = new Set<T>();
  let last: T | undefined;
  for (const turn of turns) {
    if (isPerson(turn)) last = turn;
    else if (last && LINES.emergency.some(line => textOf(turn) === line)) {
      help.add(last);
      byTempo.add(last);
    } else if (last && LINES.any.some((line) => textOf(turn).startsWith(line))) byTempo.add(last);
  }
  return { byTempo, words: turns.filter(isPerson).map((turn) => (help.has(turn) ? LINES.emergency[0] : byTempo.has(turn) ? `${textOf(turn)}\n\n(medicine)` : textOf(turn))) };
}
/** With `said` about one, in a job, "take it" and "400 mg" count too. */
export const saysMedicine = (text: string, said = "") => onTextLimit(() => holdsMark(text) || namesMedicine(text) || (namesMedicine(said) && inOne(text, orders)), true);

/** `asked`: the message that this answers. */
export const withoutMedicine = (answer: string, { said = "", asked = "" }: { said?: string; asked?: string } = {}) => onTextLimit(() => {
  checkSize(answer);
  const ordinary = asked && !namesMedicine(asked) ? plain(asked) : "";
  // A device or other ordinary meaning carries over only into a neutral sentence.
  const named = inOne(answer, t => {
    const instruction = /(?<!\b(?:i|we|you|they)(?:'ll|'d)? )\bhave\b/.test(t)
      || /\b(?:take|skip|use|apply|give|pain|ache|cramps?|headache|migraine|flu|illness|fever|infection|sick)\b/.test(t)
      || /(?<!\p{L})[וש]{0,2}(?:[לתאינ]?דלג[יו]?|למרוח|[תאינ]?מרח[יו]?|להשתמש|[התאינ]?שתמש[יו]?|לתת|(?:תי?|יי?)?ת(?:ן|ני|נו))(?!\p{L})|כאב|מחלה|שפעת|חום/u.test(t);
    const context = instruction ? "" : ordinary;
    return names(t, context.includes("כדור"), context);
  });
  return holdsMark(answer) || named || (namesMedicine(said) && inOne(answer, orders)) ? "" : answer;
}, "");
