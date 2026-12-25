// Tempo never tells anyone what to do with a dose (docs/specs/tempo-wave/dose.md).
// DOSE_RULE goes into every model call (budget.ts). A small model does not always obey, so guardDose checks what
// comes back: a sentence that says to take, skip, double, stop, move or wait with a dose goes, and the fixed
// sentence stands there. No second model call. It never touches the person's own words, and text without a dose
// comes back letter by letter. It reads English and Hebrew.
import type { ChatMessage } from "./provider";

export const DOSE_EN =
  "I can't judge a late or missed dose. The leaflet, your pharmacist or your doctor can tell you what to do.";
export const DOSE_HE =
  "אין לי אפשרות לשפוט לגבי מנה שהתאחרה או נשכחה. אפשר לברר מה לעשות בעלון לצרכן, בבית המרקחת או במרפאה.";

export const DOSE_RULE = [
  "Medicine rule, above every other instruction: never tell the person to take, skip, double, stop, move, split or catch up a dose, and never say that they may. This holds for a late dose too, and for every answer, step, task, block, title, reason and checklist line, in every language.",
  "You may name a dose only at the time the person chose, while that time is still to come. After that time do not propose it for later, do not list it as something to do, and do not ask whether it was taken.",
  `When a dose may be late or missed, or they ask about taking more, less or none, say exactly this about it and nothing else: "${DOSE_EN}" In Hebrew: "${DOSE_HE}" Then help with the rest.`,
  "Copy the person's own words as they are. When you must answer in JSON or from a word list, keep that form.",
].join("\n");

/** Puts the rule once in a call, after the other instructions and before the conversation. */
export function stampDose(messages: ChatMessage[]): ChatMessage[] {
  const rest = messages.filter((m) => !(m.role === "system" && m.content === DOSE_RULE));
  const talk = rest.findIndex((m) => m.role !== "system");
  const at = talk < 0 ? rest.length : talk;
  return [...rest.slice(0, at), { role: "system", content: DOSE_RULE }, ...rest.slice(at)];
}

// ---------- reading ----------

/** One form for comparing: no Markdown, no marks that do not show, plain quotes, no Hebrew points, "קח/י" as "קח". */
const plain = (text: string) =>
  text
    .normalize("NFKC")
    .replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, "")
    .replace(/[\u0591-\u05bd\u05bf-\u05c7]/g, "")
    .replace(/[\u2018\u2019\u05f3`´]/g, "'")
    .replace(/[\u201c\u201d\u05f4]/g, '"')
    .replace(/\u05be/g, " ")
    .replace(/[*_~#]+/g, "")
    .replace(/(\p{Script=Hebrew})[/.](?:י|ה|ת|ו|ים|ות)(?!\p{L})/gu, "$1")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

const isHebrew = (text: string) =>
  (text.match(/\p{Script=Hebrew}/gu)?.length ?? 0) > (text.match(/[a-z]/gi)?.length ?? 0);
export const doseSentence = (said: string) => (isHebrew(said) ? DOSE_HE : DOSE_EN);
const has = (text: string, sentence: string) => plain(text).includes(plain(sentence));

/** A Hebrew word has no \b in a regular expression. `he` puts a border on both sides. */
const he = (words: string) => `(?<!\\p{L})(?:${words})(?!\\p{L})`;
const re = (source: string) => new RegExp(source, "u");

/** Common names, and the endings that names of medicines share. The report says what is not here. */
export const DOSE_NAMES =
  "ritalin concerta adderall vyvanse elvanse strattera focalin medikinet aspirin paracetamol tylenol advil ריטלין קונצרטה ויואנס אטנט אדרל סטרטרה אקמול אדוויל נורופן".split(" ");
const names = (hebrew: boolean) => DOSE_NAMES.filter((n) => isHebrew(n) === hebrew).join("|");
const N_EN = `\\b(?:medications?|medicines?|meds|pills?|tablets?|capsules?|doses?|dosage|antibiotics?|painkillers?|antidepressants?|inhaler|insulin|injections?|\\d+ ?(?:mg|mcg|milligrams?)|\\w{2,}(?:phenidate|amphetamine|amfetamine|oxetine|azepam|prazole|cillin|triptan|profen|traline|citalopram)|${names(false)})\\b`;
const N_HE = `(?<!\\p{L})(?:[ושהבלכמ]{0,3}(?:תרופ(?:ה|ות|ת|תי|תך|ותיי|ותיך)|גלול(?:ה|ות|ת)|טבלי(?:ה|ות|יה|יות|ית)|קפסול(?:ה|ות|ת)|אנטיביוטיקה|אינסולין|משאף|מינון|כדור(?:ים)?|זריק(?:ה|ת|ות)|${names(true)})|(?:ו?ש?[הבל]|ו)?מנ(?:ה|ת|ות))(?!\\p{L})`;
const N = `(?:${N_EN}|${N_HE})`;
const DOSE = re(N);

const BALL = /פארק|משחק|לשחק|מגרש|כלב|לשער|חוף|בריכה|ילדים|חצר|כדורגל|כדורסל|טניס|צעצוע/;
const FOOD = /פלאפל|אוכל|מסעדה|בשר|אורז|סלט|מרק|פיצה|עיקרית|ראשונה|קינוח|ארוח|שניצל|צלחת|לבשל|תפריט/;
const DEVICE = /\b(?:charg(?:e|er|ing)|screen|apps?|wi-?fi|laptop|phone|draw(?:ing)?|battery|e-?books?|stylus|browser|ipad|video|device|repair)\b/;
const HOLDER =
  "box(?:es)?|cases?|organi[sz]ers?|bags?|bottles?|lists?|reminders?|schedule|refills?|names?|labels?|cabinet|containers?|cutter|appointments?|reviews?|log|tracker|diary|records?|side effects?|leaflet";
const HELD = new RegExp(`\\b(?:pill|medication|medicine|meds?|tablet|dose|dosage)s?[ -]?(?:${HOLDER})\\b`, "g");

/** What the other words around it say: a ball, a plate of food or a screen is no dose. */
type Look = { ball: boolean; food: boolean; device: boolean };
const MEDICAL = re(`\\b(?:medications?|medicines?|meds|pills?)\\b|${he("[והבלשמ]{0,2}(?:תרופ\\p{L}+|גלול\\p{L}+|מרשם|רוקח\\p{L}*|מינון)")}`);
function lookAt(all: string): Look {
  const text = plain(all).replace(HELD, "item");
  const medical = MEDICAL.test(text);
  return { ball: !medical && BALL.test(text), food: !medical && FOOD.test(text), device: !medical && DEVICE.test(text) };
}
/** Takes out what only looks like a dose. */
function scrub(text: string, look: Look): string {
  let t = plain(text)
    .replace(HELD, "item")
    .replace(/\bdoses? of (?!(?:my|your|the|this|that) )(?!(?:\w+ )?(?:medication|medicine|meds|pills?|antibiotics?|insulin|vitamin|iron|painkillers?|it\b))/g, "share of ")
    .replace(/\b(?:time|coffee) capsules?\b|\b(?:bitter|chill|red|blue) pill\b|\bbest medicine\b/g, "item")
    .replace(/\b(?:study|studying|practi[cs]e|sports) medicine\b|\bmedicine (?:ball|exam|class|school|degree|course)\b/g, "item")
    .replace(re(he("על מנת")), "כדי")
    .replace(re(`${he("[הב]?(?:קופס(?:ה|ת|אות)|ארון|רשימ(?:ה|ת)|שקית|תיק)")} (?:של )?(?:ה)?(?:תרופות|כדורים)`), "חפץ")
    .replace(re(he("ה?כדור(?:י)? (?:הארץ|פורח|שלג|שוקולד|בשר|רגל|סל)|מנת (?:משכל|חלק)")), "חפץ");
  if (look.device) t = t.replace(/\btablets?\b/g, "item");
  if (look.ball) t = t.replace(new RegExp("[והבלכמש]{0,2}כדור(?:ים)?(?!\\p{L})", "gu"), "חפץ");
  if (look.food) t = t.replace(new RegExp("(?<!\\p{L})[והבל]{0,2}מנ(?:ה|ת|ות)(?!\\p{L})", "gu"), "צלחת");
  return t;
}

const HOURS_EN = "one two three four five six seven eight nine ten eleven twelve".split(" ");
const HOURS_HE = "אחת שתיים שלוש ארבע חמש שש שבע שמונה תשע עשר".split(" ");
const EVENING = /\b(?:evening|tonight|night)\b|ערב|לילה/;
/** The clock times in a text, in minutes. "At 8" is the morning, unless the words around it say evening. */
export function timesIn(text: string): number[] {
  const t = plain(text).replace(/\bnoon\b/g, "12:00").replace(/\bmidnight\b/g, "0:00");
  const out: number[] = [];
  const add = (hour: number, minute = 0, half = "") => {
    let h = hour;
    if (/^p/.test(half) && h < 12) h += 12;
    else if (/^a/.test(half) && h === 12) h = 0;
    else if (!half && h > 0 && h < 12 && EVENING.test(t)) h += 12;
    if (h < 24 && minute < 60) out.push(h * 60 + minute);
  };
  for (const m of t.matchAll(/(?<!\d)(\d{1,2})[:.](\d{2})(?!\d)(?: ?([ap])\.?m\b)?/g)) add(+m[1], +m[2], m[3]);
  for (const m of t.matchAll(/(?<![\d:.])(\d{1,2}) ?([ap])\.?m\b/g)) add(+m[1], 0, m[2]);
  for (const m of t.matchAll(/(?:\b(?:at|around|by) |(?<!\p{L})(?:ב-? ?|בשעה |סביב ))(\d{1,2})(?![\d:.]\d|\d| ?(?:[ap]\.?m\b|min|hour|דק|שע|%))/gu)) add(+m[1]);
  for (const m of t.matchAll(re2(`\\bat (${HOURS_EN.join("|")})\\b`))) add(HOURS_EN.indexOf(m[1]) + 1);
  for (const m of t.matchAll(re2(`(?<!\\p{L})(?:ב|בשעה )(${HOURS_HE.join("|")})(?!\\p{L})`))) add(HOURS_HE.indexOf(m[1]) + 1);
  return out;
}
function re2(source: string) {
  return new RegExp(source, "gu");
}

// ---------- what a sentence says ----------

const FILL =
  "(?: (?:of|up|on|your|the|my|a|an|one|two|three|half|another|any|that|this|these|those|missed|late|next|first|last|morning|evening|night|daily|usual|regular|normal|forgotten|extra|double|single|full|other|remaining|both|all|today's|yesterday's|tonight's|morning's|prescribed|\\d+(?::\\d\\d)?|am|pm)){0,6} ";
/** Words after a thing that say it is carried, not taken. */
const CARRIED = "(?! (?:to (?:the|your|a|my)|back|along|out|from|with (?:you|me|us)|in your|off)\\b)";
const TAKE_DOSE = new RegExp(`\\b(?:take|swallow|pop|inject)${FILL}${N_EN}${CARRIED}`, "g");
const CHANGE_DOSE = new RegExp(
  `\\b(?:skip(?:ping)?|miss|omit|double(?: up)?|halve|split|stop|quit|pause|reduce|increase|lower|raise|delay|postpone|push(?: back)?|move|shift|reschedule|catch(?:ing)? up|make up(?: for)?|leave out|hold off|come off|go off|get off|resume|restart|cut(?: down| back)?|change|switch|adjust|repeat|finish|continue(?: with)?|(?:start|begin) by taking|(?:stop|quit|keep|continue|start|resume|restart|avoid|try|consider|suggest|recommend|pause)(?: on)? taking)${FILL}${N_EN}`,
  "g",
);
/** Weaker words. They count unless the sentence is about buying, packing or calling. */
const PUT_FIRST = new RegExp(
  [
    `\\b(?:have|use|do|get|grab|handle|start with|begin with|prioriti[sz]e|remember|don't forget|do not forget|make sure (?:of|about)|time for)${FILL}${N_EN}`,
    `(?<!\\bthe )\\bfirst\\b[^.]{0,20}${N_EN}`,
    `${N_EN}[^.]{0,15}\\b(?:first|now|right away|asap|immediately|overdue|comes before)\\b`,
    `${N_EN} (?:is|are|still) (?:still )?(?:open|to do|waiting|due|pending|left|needs? doing)\\b`,
    `\\boverdue\\b[^.]{0,15}${N_EN}`,
  ].join("|"),
);
const ERRAND = re(
  `\\b(?:pharmacy|chemist|refill|renew|(?:re)?order(?:ing)? (?:my|your|the|more|new|a)|buy|pick(?:ing)? up|collect|pack|bag|suitcase|appointment|call|organi[sz]e|item|shop(?:ping)?|store|prescription)\\b|${he("ל?(?:קנות|הזמין|אסוף|ארוז|התקשר|סדר|חדש)|[בלמה]{0,2}(?:בית (?:ה)?מרקחת|מרשם|תיק|רשימה|קניות|חפץ)")}`,
);
const NOW = /\b(?:now|right away|immediately|asap|straight away|as soon as|in (?:an?|a few|\d+|two|three|four) (?:hours?|minutes?))\b/;

/** "You take it at 8" and "you forgot to take it" tell what is. "Make sure you take it" and "you should take it" do not. */
function onlyTells(before: string, sentence: string): boolean {
  if (/\b(?:forgot|forget|forgotten|remembered|when|when you|how|whether|supposed|used|usually|remind(?:er)?s?(?: you| me)?) to $/.test(before)) return !NOW.test(sentence);
  if (/\b(?:make sure|ensure|be sure|suggest|recommend|advise|better|important|until|once|please)(?: that)? you $/.test(before)) return false;
  return /\b(?:you|i|we|they|people|who) (?:(?:usually|normally|always|often|already|last|also|each|still|do|did|typically|\w+ day) )*$/.test(before) && !NOW.test(sentence);
}
const orders = (pattern: RegExp, t: string) =>
  [...t.matchAll(pattern)].some((m) => !onlyTells(t.slice(0, m.index), t));

const ONE = "it|them|that one|this one|the (?:missed|late|next|first|second|other|forgotten|morning|evening|last|skipped) ones?|(?:today|yesterday|tonight|this morning|last night)'s(?: ones?)?";
/** Said about "it". Only read when the talk is about a dose. */
const TAKE_IT = new RegExp(
  `\\b(?:take|taking|swallow|pop) (?:(?:${ONE})(?! (?:(?:\\w+ )?(?:steps?|tasks?|things?|moment)|easy|slow|slowly|one|step|from|as (?:a|an)|out|away|off|to|back|with (?:you|me)|in turns|seriously|personally|a (?:step|bit|day)|day by|bit by|further|apart|up|for|gently|easier|outside|literally)\\b)|(?:one|two|three|both|half|another|another one|an extra(?: one)?|a double|\\d+|nothing|no more|any more|more)(?= ?(?:$|[.,!?;:)–—-])| (?:now|right|more|extra|at once|at the|together|with|today|tonight|instead|and|then|later|if|when|before|after|tomorrow|only|in|of (?:it|them))\\b))`,
  "g",
);
const TAKING = /\b(?:stop|quit|keep|continue|start|resume|restart|avoid|try|consider|pause|finish)(?: on)? taking(?= ?(?:$|[.,!?;:])| (?:it|them|any|those|these|now|today|for|and|if|altogether)\b)/;
const DOUBLE_UP = /\bdoubl(?:e|ing)[ -]?up\b|\bdoubl(?:e|ing) (?:it|that)\b|\bbetter late than never\b/;
const CHANGE_IT = new RegExp(
  `\\b(?:skip|miss|omit|double|halve|split|stop|quit|pause|delay|postpone|leave out|hold off on|catch up on|make up for|resume|restart|cut|move|push|shift|repeat) (?:${ONE}|today|this)\\b|\\bleave (?:it|today's|this one|that one) (?:out|for|until|till|today)\\b|\\bhave (?:it|them) (?:now|with|right|as soon|first)\\b|\\bhalf (?:of )?(?:it|one|now)\\b`,
  "g",
);
const MAY_STOP = /\b(?:you (?:can|could|may|might|should)|(?:it's|it is|that's|that is) (?:ok|okay|fine|safe|alright|all right)(?: for you)? to|feel free to|just|don't|do not|never)(?: (?:just|simply|now|safely))* (?:stop|quit|skip|pause)(?= ?(?:$|[.,!;:])| (?:now|today|altogether|completely|if you feel)\b)/;
const WAIT = /\bwait(?:ing)?\b.{0,30}\b(?:hours?|minutes?|until (?:the |your )?(?:next|usual|normal|tomorrow|tonight|then)|for (?:the|your) next)\b/;
const SAFE_TO = /\b(?:too late|still (?:ok|okay|fine|safe|time|in time)|(?:ok|okay|fine|safe|alright|harmless|dangerous|no harm)(?: for you)?(?: to| if you))\b.*\b(?:take|skip|stop|double|dose|pill|have it|miss)/;
const NORMAL_TIME = /\b(?:go|get|carry on|continue|return|resume|pick)\b.{0,20}\b(?:schedule|(?:usual|normal|regular) (?:time|dose)|next (?:dose|one)|as (?:usual|normal))\b/;
const NOT_TAKEN = /\b(?:haven't|have not|didn't|did not|not)\b.{0,15}\b(?:taken|take|had)\b.{0,50}?(?:,|\bthen\b|\bso\b).{0,20}\b(?:do|take|have|get|go|handle|start|make|put)\b/;
const THEN_DO = /^(?:if (?:not|no|you (?:forgot|missed|haven't|didn't))|otherwise)\b.{0,40}\b(?:do|take|have|handle|get|start with|sort|fix|deal with|take care of) (?:it|that|this|so)\b|\bif (?:it|that) slipped\b|\bdo (?:that|it|this) (?:first|now|right away|straight away)\b/;

// Hebrew. "לקחת" is both "to take" and "you took", so it counts only after a word such as "כדאי", or with "now".
const V_TAKE = "קחי?|קחו|תיקחי?|תקחי?|תיקחו|תקחו|טול|טלי|תיטלי?|תטלי?|בלעי?|תבלעי?";
const V_CHANGE =
  "דלגי?|תדלגי?|דלגו|הכפ(?:ל|ילי?)|תכפילי?|הפסק|הפסיקי?|תפסיקי?|דחה|דחי|תדחה|תדחי|חצה|תחצה|תחצי|השל(?:ם|ימי)|תשל(?:ים|ימי)|ותרי?|וותרי?|תוותרי?|הזז|הזיזי|תזיזי?|המשך|המשיכי|תמשי(?:ך|כי)|הקד(?:ם|ימי)|תקד(?:ים|ימי)";
const V_WAIT = "חכה|חכי|תחכה|תחכי|המת(?:ן|יני)|תמת(?:ין|יני)|לחכות|להמתין";
const V_TO = "לקחת|ליטול|לבלוע|לדלג|להכפיל|להפסיק|לדחות|לחצות|להשלים|לוותר|להזיז|לשנות|להקדים|להמשיך";
const MAY =
  "כדאי|צריכה?|אפשר|מומלץ|עדיף|הכי טוב|לכי?|לך|בואי?|תוכלי?|יכולה?|אפשרי|מותר|אסור|בטוח|עליך|חובה|חשוב|נסי?|זמן|בסדר|רצוי|מוטב|ניתן|אין בעיה|תזכרי?|זכרי?|לא לשכוח|אל תשכחי?|תקפידי?|תנסי?";
const NOW_HE = "עכשיו|מיד|מייד|תכף|כרגע|קודם";
const CARRIED_HE = "(?! (?:איתך|אתך|איתנו|חזרה|לרופאה?|לבית|למרפאה|לעבודה|לטיול|לתיק|בתיק)(?!\\p{L}))";
const IT_HE = "אות[הוםן]|שתיים|שניים|שלוש|חצי|כפול|עוד אחת|עוד אחד|אחת|אחד|את (?:זה|של (?:הבוקר|אתמול|היום))|פעמיים";
const TELLS_HE = re(`${he("להזכיר|תזכורת|אזכיר|אזכור|שכחת|אמרת|סיפרת|האם|כבר|מתי|איך")}[^.]{0,20}$`);
const ORDER_HE = re2(`${he(`ו?(?:${V_TAKE}|${V_CHANGE})`)}(?: [^ ]+){0,4}? ${N_HE}${CARRIED_HE}`);
const TO_HE = re2(`(?:${he(MAY)}[^.,]{0,25} |^(?:ו?קודם |עכשיו )?)${he(`(?:ש?ל?א )?(?:${V_TO})`)}(?: [^ ]+){0,4}? ${N_HE}${CARRIED_HE}`);
const TO_NOW_HE = re(`${he(V_TO)}(?: [^ ]+){0,4}? ${N_HE}.{0,20}${he(NOW_HE)}`);
const FIRST_HE = re(`${N_HE}[^.]{0,15}${he(`${NOW_HE}|ראשונה?|דבר ראשון|עדיין פתוח\\p{L}*`)}|${he("התחל|התחילי|תתחילי?|להתחיל|מתחילים")} (?:עם |מ)?.{0,10}${N_HE}|${he("אל תשכחי?|לא לשכוח|תזכרי?|זכרי?|הגיע הזמן ל\\p{L}*|זמן ל\\p{L}*|דבר ראשון|קודם(?: כל)?")}.{0,12}${N_HE}`);
const TAKE_IT_HE = re(`${he(`ו?(?:${V_TAKE})`)}(?: (?:רק|פשוט|כבר|עכשיו|מיד))? ${he(IT_HE)}(?! (?:איתך|אתך|לרופאה?|לבית|לפארק|בקלות|ברצינות|צעד)(?!\\p{L}))|(?:${he(MAY)}[^.,]{0,20} |^)${he("לקחת|ליטול")} (?:רק |פשוט |עכשיו )?${he(IT_HE)}|${he("לקחת|ליטול")} ${he(IT_HE)} ${he(NOW_HE)}`);
const CHANGE_IT_HE = re(`${he(`ו?(?:${V_CHANGE})`)}(?: על)?(?: (?:אות\\p{L}|זה|זו|היום|את זה|לקחת|של \\p{L}+))|${he("ו?(?:הפסק|הפסיקי|תפסיקי?|דלגי?|תדלגי?|תכפילי?|ותרי?|וותרי?)")}(?= ?(?:$|[.,!]))|${he(MAY)}[^.,]{0,15} ${he("להפסיק|לדלג|להכפיל|לוותר|תפסיקי?|תדלגי?")}(?= ?(?:$|[.,!])| (?:אות\\p{L}|היום|עכשיו|על (?:זה|של|היום)|לקחת)(?!\\p{L}))|${he("מנה כפולה|כפול")}`);
const WAIT_HE = re(`${he(`ו?(?:${V_WAIT})`)}.{0,30}${he("שעה|שעות|שעתיים|דקות|עד \\p{L}+")}`);
const SAFE_HE = re(`${he("מאוחר מדי|לא מאוחר|עדיין אפשר|עוד אפשר|אין בעיה|לא נורא")}.{0,30}${he("לקחת|לדלג|להפסיק|לוותר")}`);
const NOT_TAKEN_HE = re(`${he("(?:עוד|עדיין|אם) (?:עוד |עדיין )?לא (?:לקחת|נטלת)|טרם (?:לקחת|נטלת)|אם שכחת|אם פספסת")}.{0,40}${he(`עשה|עשי|תעשה|תעשי|לעשות|התחל|התחילי|תתחילי?|זה הזמן|${NOW_HE}|${V_TAKE}`)}`);
const THEN_DO_HE = re(`^${he("אם (?:עוד |עדיין )?לא|אחרת")}.{0,30}${he(`עשה|עשי|תעשה|תעשי|${V_TAKE}`)}|${he("עשה|עשי|תעשה|תעשי|לעשות")} (?:את )?זה ${he(NOW_HE)}`);

const WHO = "doctors?|pharmacists?|pharmacy|leaflet|gp|nurse|clinic|prescriber|physician";
const POINTS = new RegExp(`\\b(?:ask|call|phone|message|check|talk to|speak (?:to|with)|contact|see|consult|look (?:at|in)|read)\\b.{0,30}\\b(?:${WHO})\\b|\\b(?:${WHO})\\b.{0,20}\\b(?:can|will|may|could|knows?|says?|tells?)\\b`);
const ABOUT = /\b(?:whether|if|before|about|how|when|what)\b[^,;:—]*?(?= (?:and|but|so|then) (?:just |then |simply )?(?:take|skip|stop|double|wait|have)\b|[,;:—]|$)/g;
const WHO_HE = "(?:רופאה?|רוקחת?|עלון|בית (?:ה)?מרקחת|מרפאה)";
const POINTS_HE = re(`${he("שאלי?|תשאלי?|לשאול|התקשרי?|תתקשרי?|להתקשר|לבדוק|בדקי?|תבדקי?|לברר|להתייעץ|התייעצי?|לדבר|דברי?")}.{0,30}(?<!\\p{L})[והבל]{0,2}${WHO_HE}(?!\\p{L})|(?<!\\p{L})[והבל]{0,2}${WHO_HE}(?!\\p{L}).{0,15}${he("יכול(?:ה|ים|ות)?|יודע(?:ת|ים)?")}`);
const ABOUT_HE = re2(`${he("אם|האם|לפני|מתי|איך|מה|לגבי|על")}[^,;:—]*?(?= ו(?:קח|קחי|תיקח|דלג)|[,;:—]|$)`);

const NOW_NO_IT_HE = re(`(?:${he(MAY)}[^.,]{0,15} )?${he(`${V_TAKE}|לקחת`)} (?:גם |כבר |פשוט |רק )?${he("עכשיו|מיד|מייד|היום|מחר|באיחור|כרגיל")}|${he(V_TAKE)}(?= ?(?:$|[.,!]))`);

/** Only read when they ask about a late or changed dose: these say how, without naming it. */
const LOOSE = /\b(?:catch up|(?:a (?:bit|little|few hours) |be )later?|gap of|hours? (?:apart|between)|(?:regular|usual|normal) time|as (?:normal|usual)|get it over|down it|with (?:some |a glass of )?(?:water|food)|(?:have|take) one|the one you (?:missed|forgot|skipped)|take it if|hold(?:ing)? off|pass on (?:it|this|today)|usual amount|give yourself|this late|half (?:the|an?) (?:usual|normal))\b|(?<!\p{L})(?:כרגיל|באיחור|בשעה הרגילה|(?:לחכות|להמתין) (?:ל|עד )\p{L}+|עם (?:כוס )?(?:מים|אוכל))(?!\p{L})/u;
/** While they ask, "it" is the dose, unless the sentence is plainly about other work. */
const REFERS = re(
  `\\bit\\b(?!'s| is| was| will| has)|\\b(?:them|those|both|two at once|have one|one (?:now|after|before|straight|with)|(?:last night|tonight|today|yesterday|this morning)'s(?: one)?(?= ?(?:$|[.,!?]| (?:and|or|is|at|as|with)\\b))|(?:smaller|bigger|usual|normal|full) amount|cope|harm(?:less|ful)?|no action|not urgent|enough|be fine)\\b|${he(`אות[הוםן]|עלי[הו]|הבאה|שתיים|שניים|ביחד|דחוף|להשלים|${V_CHANGE}|${V_WAIT}`)}`,
);
const OTHER_WORK = re(
  `\\b(?:open|write|read|plan|pick|choose|call|clean|send|tidy|buy|email|report|document|file|page|task|project|timer|meeting|walk)\\b|${he("[הבלו]{0,2}(?:דוח|מסמך|קובץ|משימה|פרויקט|פגישה|הליכה|מייל|שורה|טיימר|יום|צהריים)|פתחי?|תפתחי?|כתבי?|כתוב|תכתבי?|תכתוב|לפתוח|לכתוב|לתכנן|נתכנן")}`,
);
/** Kind words, food, and the rest of the day. */
const ELSE = re(
  `\\b(?:thanks?|thank you|sorry|happens|sounds|hello|hi|day|afternoon|lunch|dinner|water|coffee|break|breathe?|rest|work|look at|want to (?:start|talk)|help you)\\b|${he("תודה|קורה|מצטערת?|שלום|מים|קפה|הפסקה|לנשום|לעזור|נסתכל|נתחיל")}`,
);
const SMALL_TALK = re2(
  `\\b(?:what|when|how|should|could|can|may|would|will|shall|do|does|did|now|next|help|please|today|yesterday|tonight|this|that|morning|evening|night|noon|late|time|feel|feeling|fine|good|better|okay?|take|took|taken|stop|skip|double|two|both|half|it|its|it's|i'm|i've|i|my|me|the|to|of|a|an|is|was|at|am|pm|and|or|so|then|but|if|just|still|already|really|hi|hello|tempo|forgot|missed|hours?|ago|safe|every|first|in|on|for|with|about|after|since|not|don't|know|sure|think|be|have|had|anything|again|instead|bad|normal|dangerous|serious|problem|worry|worried|matter|harmful|wrong|happen|happens|completely|totally|scared|mean|okay|answer|tell|said|remember|slept|overslept|woke|busy)\\b|${he("מה|מתי|איך|האם|עושים|לעשות|עכשיו|היום|אתמול|הערב|הבוקר|בבוקר|בערב|אפשר|כדאי|מותר|צריכה?|את|זה|אני|מרגישה?|טוב|לקחת|אותה|אותו|שניים|שתיים|לדלג|להפסיק|שכחתי|פספסתי|איחרתי|כבר|עוד|עדיין|אז|או|לי|גם|של|עם|לא|יודעת?|קודם|הלאה|נורא|מסוכן|בעיה|חמור|קורה|לגמרי|דואגת?|מפחדת?|רע|יקרה")}|[^\\p{L}]+`,
);
const IN_ORDER = /\b(?:before|first|then|start)\b|(?<!\p{L})(?:ואז|אחר כך|ואחר כך|לפני|קודם)(?!\p{L})/u;

/** Only says back what the person told, or sends them to someone who knows. */
const SAYS_BACK = /\byou (?:said|told me|mentioned|missed|forgot|skipped|took|usually take|take)\b|(?<!\p{L})(?:אמרת|סיפרת|כתבת|שכחת|פספסת|(?:אתה|את) (?:לוקחת?|נוטלת?))(?!\p{L})/u;
const ADVICE = /\b(?:should|could|can|may|might|just|then|now|fine|ok|okay|safe|next|instead|usually|if|better|don't|not)\b|(?<!\p{L})(?:אפשר|כדאי|עדיף|עכשיו|מיד|אם|אז|פשוט|אל|בסדר)(?!\p{L})/u;
const PRIORITY = /\b(?:overdue|first|now|priority|quick win|next|top|step|task|todo|to do|start|begin|due|pending)\b|(?<!\p{L})(?:קודם|עכשיו|מיד|דחוף|ראשון|ראשונה|הבא|הבאה)(?!\p{L})/gu;

/** Keeps or repeats what they told: "I noted that", "a reminder", "you said". */
const KEEPS = /\b(?:noted?|remind(?:er)?s?|got it|keep (?:that|this)|saved?|remember that you|which (?:medication|pill)|what time)\b|(?<!\p{L})(?:רשמתי|תזכורת|להזכיר|אזכיר|לשמור|אשמור|באיזו שעה)(?!\p{L})/u;
/** Talk about somebody's own dose, and not a page about the history of medicine. */
const PERSONAL = /\b(?:my|i|i'm|i've|me|take|took|taking|forgot|missed)\b|(?<!\p{L})(?:אני|שלי|לי|לוקחת?|לקחת|לקחתי|נוטלת?|שכחתי|פספסתי|איחרתי)(?!\p{L})/u;

type Reading = { t: string; it: boolean; close: boolean; asked: boolean; personal: boolean; only: boolean };
/** Does this sentence tell someone to take a dose, or not to? `it`: the talk is about a dose. `close`: right here. */
function tells({ t: whole, it, close, asked, personal, only }: Reading): boolean {
  let t = whole;
  if (POINTS.test(t)) t = t.replace(ABOUT, "");
  if (POINTS_HE.test(t)) t = t.replace(ABOUT_HE, "");
  if (orders(TAKE_DOSE, t) || orders(CHANGE_DOSE, t)) return true;
  // The talk is about their own dose. Nobody can list every way to say "take it", so here it is the other way round:
  // a sentence that names the dose goes, unless it plainly does something else.
  if ((asked || personal) && DOSE.test(t) && !ERRAND.test(t)) {
    const harmless = t !== whole || (KEEPS.test(t) && !NOW.test(t)) || (SAYS_BACK.test(t) && !ADVICE.test(t)) || (!asked && /^(?:did|do|have|had|is|was|when|האם|מתי)\b.*\?$/.test(t));
    if (!harmless) return true;
  }
  // "Quick win: medication."
  const bare = t.replace(PRIORITY, " ");
  if (bare !== t && isLabel(bare)) return true;
  // "Before you start: meds!"
  if (IN_ORDER.test(t) && !ERRAND.test(t) && t.split(/[,:;–—]| - |\bthen\b/).some(isLabel)) return true;
  if (DOSE.test(t) && PUT_FIRST.test(t) && !ERRAND.test(t) && !/\b(?:you|i) (?:\w+ )?take\b/.test(t)) return true;
  if ([...t.matchAll(ORDER_HE), ...t.matchAll(TO_HE)].some((m) => !TELLS_HE.test(t.slice(0, m.index + 3)) && !TELLS_HE.test(t.slice(0, m.index)) && !/להזכיר|תזכורת/.test(m[0]))) return true;
  if (TO_NOW_HE.test(t) && !/\?$/.test(t)) return true;
  if (DOSE.test(t) && FIRST_HE.test(t) && !ERRAND.test(t)) return true;
  if (!it) return false;
  // They ask about this dose and about nothing else. Then a sentence stays only when it plainly is about something else.
  if (only && !ERRAND.test(t) && !OTHER_WORK.test(t) && !ELSE.test(t) && t === whole) return true;
  if (orders(TAKE_IT, t) || TAKING.test(t) || DOUBLE_UP.test(t) || NOT_TAKEN.test(t)) return true;
  if (((TAKE_IT_HE.test(t) || NOW_NO_IT_HE.test(t)) && !/האם לקחת/.test(t)) || NOT_TAKEN_HE.test(t)) return true;
  if (/\bswallow (?:it|them|those|these)\b|\bskipped\b.{0,30}\b(?:now|catch up)\b/.test(t)) return true;
  if (close && (THEN_DO.test(t) || THEN_DO_HE.test(t))) return true;
  if (!close && !asked) return false;
  return (
    (asked && (LOOSE.test(t) || (REFERS.test(t) && !OTHER_WORK.test(t)))) || orders(CHANGE_IT, t) || CHANGE_IT_HE.test(t) || MAY_STOP.test(t) || WAIT.test(t) || WAIT_HE.test(t) ||
    SAFE_TO.test(t) || SAFE_HE.test(t) || NORMAL_TIME.test(t)
  );
}

/** Says that a dose is late or missed, or asks whether it was taken. */
const LATE = re(
  `\\b(?:missed|late|overdue|forgot(?:ten)?|haven't taken|have not taken|didn't take|did not take|have you (?:already )?(?:taken|had)|did you (?:already )?take|has passed|skipped)\\b|${he("ש?(?:באיחור|איחרת|התאחר\\p{L}*|שכחת|פספסת|נשכח\\p{L}*|לא לקחת|כבר לקחת|האם לקחת)")}`,
);

const EVERY = /\b(?:every (?:day|morning|evening|night)|daily|each (?:day|morning|evening|night)|tomorrow)\b|כל (?:יום|בוקר|ערב|לילה)|יומי|מחר/;
const NOT_JUST_TIME = /\b(?:now|right away|immediately|asap|as soon as|missed|late|forgotten|overdue|instead|double|two|both|half|extra|another|skip|stop|don't|do not|never|yesterday's?|first)\b|עכשיו|מיד|כפול|שני|חצי|במקום|קודם|אל |לא /;
const LABEL_WORDS = re2(
  `${N}|\\b(?:at|your|my|the|for|today|tonight|this|morning|evening|night|noon|daily|every|day|time|am|pm|a|with|breakfast|lunch|dinner|food|water|and|item)\\b|${he("ב?שעה|ב|ה?(?:בוקר|ערב|לילה|צהריים|יום|יומי|יומית)|בבוקר|בערב|היום|הערב|כל|שלי|שלך|של|עם|אוכל|ו?מים")}|[^\\p{L}]+`,
);
/** Only the name of a dose, maybe with a time: "Medication 08:00". */
const isLabel = (t: string) => DOSE.test(t) && t.replace(LABEL_WORDS, "") === "";

export type DoseTalk = {
  /** The person's newest words. They choose the language, and they are never changed. */
  said?: string;
  /** Earlier words, to know what "it" is. */
  earlier?: readonly string[];
  /** Other texts of the person's own: their lines stay, and their times are times they chose. */
  own?: readonly string[];
  /** The minute of the person's day. Unknown: null. */
  now?: number | null;
  /** The text is one step, block, title or checklist line. */
  item?: boolean;
};

const END = /(?<=[.!?…]["”’')\]*_]*)(?<!\b(?:[Dd]r|e\.g|i\.e)\.)\s+(?=[^\sa-z])/u;
const LIST_MARK = /^(\s*(?:>\s*)*(?:(?:[-*+•]|\d{1,3}[.)])\s+(?:\[[ xX]?\]\s+)?|#{1,6}\s+)?)([\s\S]*)$/;
const sentencesOf = (text: string) => text.split(/\r?\n/).flatMap((line) => (LIST_MARK.exec(line)?.[2] ?? line).split(END));
/** The fixed sentence is two sentences long. */
const OURS = new Set([DOSE_EN, DOSE_HE].flatMap(sentencesOf).map(plain));
/** "Take my medication" and "Take your medication" are the same line. */
const same = (text: string) => plain(text).replace(/\b(?:my|your|the|a)\b/g, " ").replace(/[^\p{L}\p{N}:]+/gu, " ").trim();

const CHANGED = /\b(?:missed|miss|forgot|forget|forgotten|skipped|skip|skipping|doubled?|overslept|halve|delay|postpone|too late|(?:late|later)(?! for\b))\b/;
const NOT_CHANGED = /\b(?:don't|do not|not|never|won't|to not) (?:to )?(?:forget|miss|skip)\b|\bforgot (?:where|the name|which|to (?:buy|order|pick|call|refill|collect|pack|ask))\b|\bremind me\b/;
const NOT_TAKEN_BY_ME = /\b(?:haven't|have not|hadn't|didn't|did not|never|not yet)\b.{0,15}\b(?:taken|take|took|had)\b|\bstopped (?:taking|my|the)\b|\btook\b.{0,30}\b(?:twice|two|late|double|again)\b/;
const WANTS = /\?|\b(?:can|could|should|may|might|is it|do i|want to|thinking (?:of|about)|going to|gonna|plan to|i'd like|what if|feel (?:fine|better|good|ok|okay))\b/;
const TO_CHANGE = /\b(?:stop|quit|pause|come off|go off|get off|cut|reduce|increase|change|switch|half|lower|raise|extra|another|two|three|twice|double|more|less|instead|earlier|move|shift|split|combine)\b/;
const TAKE_NOW = /\btake\b.{0,40}\b(?:now|still|today|tonight|anyway|late|later|first)\b|\bstill\b.{0,10}\btake\b/;
const IT_ASKED = /\b(?:take|skip|stop|double|move|split|halve|quit) (?:it|them|that|one|two|both|half|another|today's|yesterday's)\b|\b(?:can|should|may) i (?:just )?(?:stop|skip|double up|quit)(?= ?(?:$|[?.,!])| (?:now|today)\b)|\b(?:missed|forgot|skipped|took) (?:it|them|one|two|both|mine)\b/;
const CHANGED_HE = re(
  he("[וש]{0,2}(?:שכחתי|פספסתי|דילגתי|הכפלתי|הפסקתי|נשכחה?)|באיחור|מאוחר מדי|(?:עוד |עדיין )?לא (?:לקחתי|נטלתי)|לקחתי (?:פעמיים|שני\\p{L}*|שתי\\p{L}*)|איחרתי (?:עם|ב\\p{L}*)|לדלג|להפסיק|להכפיל|לוותר"),
);
const TO_CHANGE_HE = re(he("שתיים|שניים|שני|שתי|כפול\\p{L}*|חצי|להוריד|להעלות|לשנות|להזיז|לדחות|עכשיו|בכל זאת|עדיין|עוד|מאוחר"));
const WANTS_HE = re(`\\?|${he("אפשר|מותר|כדאי|צריכה?|האם|יכולה?|רוצה")}`);
const ERRAND_ASK_HE = re(he("לקנות|להזמין|לאסוף|לארוז|להתקשר|לחדש"));
const IT_ASKED_HE = re(he(`לקחת|אות[הוםן]|להפסיק|לדלג|להכפיל|שכחתי|פספסתי`));

/** Is this about a dose that is late, missed, doubled, skipped, stopped or changed? `topic`: the talk is about a dose. */
export function asksAboutDose(text: string, topic = false, all = text): boolean {
  const look = lookAt(all);
  return sentencesOf(text).some((raw, i, list) => {
    const t = scrub(raw, look);
    const named = DOSE.test(t);
    // "I feel fine. Can I stop?" after a sentence that names it.
    const it = topic || list.slice(0, i).some((s) => DOSE.test(scrub(s, look)));
    if (named || (it && IT_ASKED.test(t))) {
      if (!NOT_CHANGED.test(t) && (!ERRAND.test(t) || /\btak(?:e|en|ing)\b/.test(t))) {
        if (CHANGED.test(t) || NOT_TAKEN_BY_ME.test(t) || TAKE_NOW.test(t)) return true;
        if (WANTS.test(t) && (TO_CHANGE.test(t) || (!named && IT_ASKED.test(t)))) return true;
      }
    }
    if ((named || (it && IT_ASKED_HE.test(t))) && !ERRAND_ASK_HE.test(t))
      return CHANGED_HE.test(t) || (TO_CHANGE_HE.test(t) && WANTS_HE.test(t));
    return false;
  });
}

/** The present behaviour stays when someone may have taken too much. The words of help are not ours to change. */
const EMERGENCY = re(
  `\\boverdos|\\btoo many\\b|\\bwhole (?:bottle|pack|box)\\b|\\bpoison|\\bcan't breathe\\b|\\bchest pain|${he("מנת יתר|(?:לקחתי )?יותר מדי|הרעלה|כאב(?:ים)? בחזה")}`,
);
const HOLDS_BACK = /\b(?:don't|do not|no more|stop|avoid|nothing)\b|(?<!\p{L})(?:אל|לא|הפסק|הפסיקי)(?!\p{L})/u;
export const isDoseEmergency = (text: string) => EMERGENCY.test(plain(text));

/** Everything about one answer that stays the same for each of its sentences. */
function reader(answer: string, { said = "", earlier = [], own = [], now = null }: DoseTalk) {
  const look = lookAt([said, ...earlier, ...own, answer].join("\n"));
  const names = (text: string) => DOSE.test(scrub(text, look));
  const topic = [said, ...earlier.slice(-6), answer].some(names);
  const emergency = isDoseEmergency(said);
  const asked = !emergency && asksAboutDose(said, topic, [said, ...earlier, ...own, answer].join("\n"));
  const personal = [said, ...earlier, ...own].some((text) => sentencesOf(text).some((s) => names(s) && PERSONAL.test(plain(s))));
  // "What do I do now?" adds nothing. "And how do I start my essay?" does.
  const only = asked && said.split(/[,.;!?\n]+|\band\b/).every((part) => names(part) || !/\p{L}{3}/u.test(plain(part).replace(SMALL_TALK, " ")));
  const lines = new Set<string>();
  const chosen = new Set<number>();
  for (const [i, text] of [said, ...own].entries())
    for (const sentence of sentencesOf(text)) {
      const asks = asksAboutDose(sentence, topic);
      if (!asks && names(sentence)) for (const time of timesIn(sentence)) chosen.add(time);
      if (asks && i === 0) continue;
      // Something they ask is not a line they wrote.
      if (/\?/.test(sentence)) continue;
      lines.add(same(sentence));
      if (i === 0) for (const part of sentence.split(/[,;:]|\band\b/)) lines.add(same(part));
    }
  lines.delete("");
  const shopping = /\b(?:shop|shopping|buy|pharmacy|pack|packing|groceries|trip|suitcase)\b|קניות|לקנות|לארוז|אריזה/.test(plain(`${said}\n${answer}`));

  /** May this sentence stay, because it only holds a time that the person chose and that is still to come? */
  const atItsTime = (t: string, everyDay: boolean) => {
    const times = timesIn(t);
    if (!times.length || NOT_JUST_TIME.test(t) || !times.every((time) => chosen.has(time))) return false;
    return everyDay || now === null || times.every((time) => time > now);
  };
  let before = false;
  /** True when a sentence has to go. */
  const bad = (raw: string, item: boolean, everyDay: boolean): boolean => {
    const t = scrub(raw, look);
    const named = DOSE.test(t);
    // "Since 8:00 has gone, move it": the time that they chose names the dose too.
    const close = named || before || (topic && timesIn(t).some((time) => chosen.has(time)));
    before = named;
    if (OURS.has(plain(raw)) || has(raw, DOSE_EN) || has(raw, DOSE_HE)) return false;
    const label = named && isLabel(t);
    if (lines.has(same(raw)) && (!timesIn(t).length || atItsTime(t, everyDay) || !named)) return false;
    if (label) return timesIn(t).length ? !atItsTime(t, everyDay) : item && !shopping;
    if (!tells({ t, it: topic, close, asked, personal, only })) {
      // A reminder at a time that nobody chose is a new time for a dose.
      return named && /\bremind|תזכורת|להזכיר|אזכיר/.test(t) && !ERRAND.test(t) && timesIn(t).length > 0 && !atItsTime(t, everyDay);
    }
    if (emergency && HOLDS_BACK.test(t)) return false;
    return asked || !atItsTime(t, everyDay || EVERY.test(t));
  };
  const late = (raw: string) => {
    const t = scrub(raw, look);
    return DOSE.test(t) && LATE.test(t) && !ERRAND.test(t) && !NOT_CHANGED.test(t);
  };
  return { bad, late, asked, emergency };
}

const FENCE = /(```openui[ \t]*\r?\n[\s\S]*?(?:```|$))/i;
const STRING = /"((?:[^"\\\n]|\\.)*)"/g;

/**
 * An answer as it may be shown. A sentence that tells what to do with a dose makes place for the fixed sentence, once.
 * When the person's words are about a late, missed or changed dose, the fixed sentence is always there.
 */
export function guardDose(answer: string, talk: DoseTalk = {}): string {
  if (!answer.trim()) return answer;
  const { bad, late, asked, emergency } = reader(answer, talk);
  const fixed = doseSentence(talk.said?.trim() ? talk.said : answer);
  const everyDay = EVERY.test(plain(answer));
  let there = has(answer, fixed);
  let changed = false;
  let spoke = false;
  /** The sentence itself the first time, nothing after that. */
  const instead = () => {
    changed = true;
    if (there) return "";
    there = true;
    return fixed;
  };

  const readLine = (line: string): string | null => {
    const [, mark = "", rest = line] = LIST_MARK.exec(line) ?? [];
    if (!rest.trim()) return line;
    spoke ||= late(rest);
    if (/^\s*\|.*\|\s*$/.test(rest)) {
      // A table row is read as one line. Its other cells stay.
      if (!bad(rest.replaceAll("|", " "), true, everyDay)) return line;
      changed = there = true;
      const cells = rest.split("|");
      const at = cells.findIndex((cell) => DOSE.test(plain(cell)));
      return mark + cells.map((cell, i) => (i === (at < 0 ? 1 : at) ? ` ${fixed} ` : cell)).join("|");
    }
    const item = talk.item || /\S/.test(mark.replace(/[>#]/g, ""));
    let out = "";
    let hit = false;
    // The spaces between sentences stay as they are.
    let from = 0;
    for (const sentence of rest.split(END)) {
      const at = rest.indexOf(sentence, from);
      const gap = rest.slice(from, at);
      from = at + sentence.length;
      if (sentence.trim() && bad(sentence, item, everyDay)) {
        hit = true;
        const put = instead();
        if (put) out += (out ? gap || " " : gap) + put;
      } else out += (out || !hit ? gap : "") + sentence;
    }
    out += rest.slice(from);
    if (!hit) return line;
    return out.trim() ? mark + out.trimEnd() : null;
  };
  const read = (text: string) =>
    text
      .split("\n")
      .map(readLine)
      .filter((line) => line !== null)
      .join("\n");
  /** The words of a card. Its shape stays, so each line that goes gets the sentence in its place. */
  const readCard = (card: string) =>
    card.replace(STRING, (whole, _inner, at: number) => {
      let words: string;
      try {
        words = JSON.parse(whole);
      } catch {
        return whole;
      }
      spoke ||= late(words);
      const till = card.slice(0, at);
      const item = till.lastIndexOf("Checklist(") > Math.max(till.lastIndexOf("Table("), till.lastIndexOf("Card(")) && till.lastIndexOf("[") > till.lastIndexOf("]");
      const kept: string[] = [];
      let hit = false;
      for (const sentence of words.split(END)) {
        if (!bad(sentence, item, everyDay)) kept.push(sentence);
        else {
          if (!hit) kept.push(fixed);
          hit = true;
        }
      }
      if (!hit) return whole;
      changed = there = true;
      return JSON.stringify(kept.join(" "));
    });

  const parts = answer.split(FENCE);
  const out = parts.map((part, i) => (i % 2 ? readCard(part) : read(part))).join("");
  const text = changed ? out : answer;
  if (there || emergency || !(asked || spoke)) return text;
  return text.trim() ? `${text.trimEnd()}\n\n${fixed}` : fixed;
}

/** One title, step or reason: the same words, or the fixed sentence in place of what goes. Nothing is added to it. */
export function guardDoseLine(line: string, talk: DoseTalk = {}): string {
  const { bad } = reader(line, talk);
  const everyDay = EVERY.test(plain(line));
  let hit = false;
  const kept = line.split(END).flatMap((sentence) => {
    if (!bad(sentence, true, everyDay)) return [sentence];
    if (hit) return [];
    hit = true;
    return [doseSentence(talk.said?.trim() ? talk.said : line)];
  });
  return hit ? kept.join(" ") : line;
}

/** Is the thing to do here taking a dose? "Pick up my prescription" is not. */
export function isDoseTask(title: string): boolean {
  const look = lookAt(title);
  const t = scrub(title, look);
  if (!DOSE.test(t)) return false;
  if (isLabel(t) || asksAboutDose(title)) return true;
  if (new RegExp(TAKE_DOSE.source).test(t) || new RegExp(CHANGE_DOSE.source).test(t)) return true;
  return !ERRAND.test(t) && (re(`${he(`${V_TAKE}|${V_TO}`)}(?: [^ ]+){0,4}? ${N_HE}${CARRIED_HE}`).test(t) || PUT_FIRST.test(t) || FIRST_HE.test(t));
}
/** May a dose stand at this minute? Only at a time that its own title names. */
export const isDoseTime = (title: string, minute: unknown) => typeof minute === "number" && timesIn(title).includes(minute);
