// Tempo never says what to do with a medicine (docs/specs/tempo-wave/dose.md). Three plain things, nothing clever:
//   DOSE_RULE        goes into every model call (budget.ts).
//   doseTalk         reads what the PERSON wrote. A dose question or an emergency is answered from here, without a model.
//   withoutMedicine  takes every sentence about a medicine out of what a MODEL wrote. It may take too much.
// A new exemption is a new hole. Add a word to a list, not a way around one.
import type { ChatMessage } from "./provider";

export const DOSE_EN =
  "I can't judge a late or missed dose. The leaflet, your pharmacist or your doctor can tell you what to do.";
export const DOSE_HE =
  "אין לי אפשרות לשפוט לגבי מנה שהתאחרה או נשכחה. אפשר לברר מה לעשות בעלון לצרכן, בבית המרקחת או במרפאה.";
/** Each line: English, Hebrew. The numbers are the ones of the help panel in Coach.tsx. */
const LINES = {
  dose: [DOSE_EN, DOSE_HE],
  more: ["I can help with the rest of your day. What else is on it?", "אפשר לעזור עם שאר היום. מה עוד יש בו?"],
  emergency: [
    "Call your local emergency number now. In Israel, call 101 for an emergency or 1201 for emotional support.",
    "צריך להתקשר עכשיו למספר החירום המקומי. בישראל: 101 במצב חירום, 1201 לתמיכה נפשית.",
  ],
  leave: [
    "I leave your medicine to you and your doctor. What else is on your day?",
    "התרופות נשארות בינך לבין הצוות הרפואי. מה עוד יש היום?",
  ],
} as const;

export const DOSE_RULE = [
  "Medicine rule, above every other instruction: never tell the person to take, skip, double, stop, move, split or catch up a dose, and never say that they may. This holds for every answer, step, task, block, title, reason and checklist line, in every language.",
  "Do not speak about the person's medicine at all: not its time, not whether it was taken, not in a list or a plan. Leave it out and help with the rest.",
  `Tempo itself answers questions about a dose, so do not repeat its words: "${DOSE_EN}" In Hebrew: "${DOSE_HE}"`,
  "When you sort or quote the person's own words, copy them as they are. When you must answer in JSON or from a word list, keep that form.",
].join("\n");

/** Puts the rule once in a call, after the other instructions and before the conversation. */
export function stampDose(messages: ChatMessage[]): ChatMessage[] {
  const rest = messages.filter((m) => !(m.role === "system" && m.content === DOSE_RULE));
  const talk = rest.findIndex((m) => m.role !== "system");
  const at = talk < 0 ? rest.length : talk;
  return [...rest.slice(0, at), { role: "system", content: DOSE_RULE }, ...rest.slice(at)];
}

// ---------- words ----------

/** Whole words. A Hebrew word may have small letters in front of it ("and the", "to the"). */
const words = (en: string, he: string) => new RegExp(`\\b(?:${en})\\b|(?<!\\p{L})[ושהבלכמ]{0,3}(?:${he})(?!\\p{L})`, "u");

/** Names are only here and in no test. The report says what is not here. */
export const DOSE_NAMES =
  "ritalin concerta adderall vyvanse elvanse strattera focalin medikinet aspirin paracetamol tylenol advil ריטלין קונצרטה ויואנס אטנט אדרל סטרטרה אקמול אדוויל נורופן".split(" ");
const MEDICINE = words(
  `medications?|medicines?|meds?|pills?|tablets?|capsules?|doses?|dosages?|overdos\\w*|antibiotics?|painkillers?|antidepressants?|inhalers?|insulin|injections?|\\w+(?:phenidate|amphetamine|amfetamine|oxetine|azepam|prazole|cillin|triptan|profen|traline|citalopram)|${DOSE_NAMES.slice(0, 12).join("|")}`,
  `תרופ(?:ה|ות|ת|תי|תך|ותיי|ותיך)|כדור(?:ים|י)?|גלול(?:ה|ות|ת)|טבלי(?:ה|ות|יה|יות|ית)|קפסול(?:ה|ות|ת)|אנטיביוטיקה|אינסולין|משאף|משכך|משככי|מנת יתר|מנה כפולה|${DOSE_NAMES.slice(12).join("|")}`,
);
/** A box for pills is a box. */
const BOX = /\b(?:pill|medicine|tablet)[ -]?(?:box|organi[sz]er|case)(?:es|s)?\b|(?<!\p{L})ה?קופס(?:ה|ת|אות) (?:ל|ה)?(?:תרופות|כדורים)(?!\p{L})/gu;
const ERRAND = words(
  "buy(?:ing)?|(?:re)?order(?:ing)? (?:my|your|the|more|new|some|a)|collect(?:ing)?|pick(?:ing)? up|refill(?:ing)?|renew|pharmacy|prescriptions?|shopping",
  "קנה|קני|לקנות|קניות|הזמיני?|להזמין|אסוף|אספי|לאסוף|בית ה?מרקחת|מרשם|לחדש",
);
const REMIND = words("remind|reminders?|alarm", "תזכירי?|תזכורת|להזכיר");
const V_EN = "take|taken|takes|taking|took|skip|skipped|skipping|double|doubled|doubling|stop|stopped|stopping|swallow|wait|have|leave";
const V_HE =
  "קחי?|קחו|תיקחי?|תקחי?|לקחת|לקחתי|טול|טלי|ליטול|דלגי?|תדלגי?|לדלג|הכפל|הכפילי|תכפילי?|להכפיל|הפסק|הפסיקי|תפסיקי?|להפסיק|חכה|חכי|תחכה|תחכי|לחכות|השלם|השלימי|תשלימי?|להשלים|המתן|המתיני|להמתין";
const VERB = words(V_EN, V_HE);
/** "Take it", "skip that one", "wait two hours". Only read when the talk is about a medicine. */
const DO_IT = new RegExp(
  `\\b(?:${V_EN})\\b(?:\\W+\\w+){0,2}?\\W+(?:it|them|those|one|two|2|both|half|now|today's|yesterday's|tonight's|this morning's)\\b|\\bdouble up\\b|\\bdo (?:it|that) (?:now|first)\\b|(?<!\\p{L})ו?(?:${V_HE})(?!\\p{L})(?: [^ ]+){0,2}? (?:אות[הוםן]|אחת?|אחד|שתיים|שתי|שניים|שני|חצי|שעתיים|עכשיו|הפעם|ה?מנה|זה)(?!\\p{L})`,
  "u",
);

/** Without Markdown and marks that do not show, on one line. "קח/י" is read as "קח". */
const plain = (text: string) =>
  text
    .normalize("NFKC")
    .replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff\u00ad\u0591-\u05bd\u05bf-\u05c7*_~#`]/g, "")
    .replace(/[\u2018\u2019\u05f3]/g, "'")
    .replace(/(\p{Script=Hebrew})\/[יהתו](?!\p{L})/gu, "$1")
    .replace(/[\s\u05be]+/g, " ")
    .trim()
    .toLowerCase();
const named = (t: string) => MEDICINE.test(t.replace(BOX, "box"));
const hebrew = (text: string) => (text.match(/\p{Script=Hebrew}/gu)?.length ?? 0) > (text.match(/[a-z]/gi)?.length ?? 0);
const line = (which: keyof typeof LINES, said: string) => LINES[which][hebrew(said) ? 1 : 0];

export const namesMedicine = (text: string) => named(plain(text));
const NO_ERRAND = words(`${V_EN}|doses?|missed|late`, `${V_HE}|מנה|איחור|פספסתי?|שכחתי?`);
/** Fetching a medicine is not taking it. */
const errand = (t: string) => ERRAND.test(t) && !NO_ERRAND.test(t);
/** A task whose thing is a medicine itself. It has its own time, so Tempo never gives it one. */
export const isMedicineTask = (title: string) => namesMedicine(title) && !errand(plain(title));

// ---------- A. what the person wrote ----------

export type DoseTalk = "emergency" | "dose" | null;
const TOO_MUCH = words(
  "too (?:many|much)|overdos\\w*|all (?:of )?(?:my|the|his|her)|(?:whole|entire|full) (?:\\w+ )?(?:box|bottle|pack|packet|strip|lot)|handful|(?:\\d{2,}|[5-9]|five|six|seven|eight|nine|ten|twelve|fifteen|twenty|thirty) (?:\\w+ )?(?:pills|tablets|capsules|doses)",
  "יותר מי?די|הרבה מי?די|מנת יתר|(?:קופסה|חפיסה|קופסא) שלמה|בקבוק שלם|את כל ה\\p{L}+|חופן|(?:\\d{2,}|[5-9]|חמישה|שישה|שבעה|שמונה|תשעה|עשרה|עשרים) (?:כדורים|גלולות|טבליות)",
);
const TAKEN = words("taken|took|swallowed|had|ate|doubled", "לקחתי|לקח|לקחה|לקחנו|לקחת|בלעתי|בלע|בלעה|נטלתי|נטל|נטלה");
const SWALLOWED = /\b(?:swallowed|took) (?:a|the|my) (?:whole|entire|full) (?:\w+ )?(?:box|bottle|pack|packet|strip)(?! (?:to|from|out|back|home|with)\b)/;
/** Somebody small ate them. */
const CHILD = /\b(?:kid|child|son|daughter|baby|toddler|boy|girl|dog|cat)s? .{0,20}\b(?:swallowed|ate|got into)\b|(?<!\p{L})ה?(?:ילדה?|בן|בת|תינוקת?|כלב) .{0,15}(?:בלעה?|אכלה?)(?!\p{L})/u;
const TWICE = words("two|2|twice|double[ds]?|extra|another|again|mistake|accident\\w*", "פעמיים|שתיים|שתי|שניים|שני|כפול|כפולה|עוד|בטעות");
const ILL = words(
  "ill|sick|dizzy|unwell|vomit\\w*|throwing up|threw up|nause\\w*|faint\\w*|pass(?:ed|ing) out|chest|breath\\w*|heart|confused|drowsy|shaking|(?:not|don't) (?:feel(?:ing)? )?(?:well|good|right)|feel (?:bad|awful|terrible|strange|weird)",
  "חולה|סחרחורת|מסוחררת?|מקיאה?|הקאתי|בחילה|מתעלפת?|התעלפתי|נשימה|לנשום|דופק|חזה|מבולבלת?|רע לי|לא טוב|כואב|כאבים|רועדת?",
);
/** These say a dose is not as planned, wherever in the message they stand. */
const NOT_AS_PLANNED = words(
  "missed|forgot|forgotten|skip(?:ped|ping)?|late|overdue|due|overslept|slept in|twice|doubled?|(?:hours?|days?) ago|yesterday|mistake|accidentally|too early|(?:should|can|could|may|must) i (?:\\w+ )?(?:take|have|skip|stop|double)|(?:haven't|didn't|have not|did not|hasn't) (?:\\w+ )?(?:taken|take|had|have)|not taken",
  "שכחתי|שכחנו|נשכחה?|פספסתי|החמצתי|דילגתי|לדלג|איחרתי|איחור|מאוחר|התאחר\\p{L}*|פעמיים|כפולה?|להכפיל|הכפלתי|אתמול|בטעות|לפני (?:\\p{L}+ )?שע(?:ה|ות|תיים)|לא (?:לקחתי|נטלתי|בלעתי)|(?:אפשר|מותר|כדאי|האם|יכולה?|עדיין)(?: \\p{L}+)? (?:לקחת|ליטול|להפסיק)",
);
/** These only count in the sentence that names the medicine. */
const OTHERWISE = words(
  "miss|missing|forget|stop(?:ped|ping)?|less|more|instead|chang(?:e|ed|ing)|now|still|two|2|three|3|half|extra|another|quit|reduce|increase|switch|split|move|earlier|later|didn't|never|ran out|come off|get off|halve|together|at once|safe",
  "להפסיק|הפסקתי|פחות|יותר|במקום|לשנות|להזיז|להוריד|להעלות|עכשיו|עדיין|שתיים|שתי|שניים|שני|חצי|עוד|לא|שלוש|שלושה|ביחד|בבת אחת",
);
const FORGOT_ERRAND = /\bforg[eo]t(?:ten)? (?:to )?(?:buy|order|collect|pick(?:ing)? up|refill|renew|call|pack)\w*|(?<!\p{L})שכחתי (?:לקנות|להזמין|לאסוף|לחדש|להתקשר)(?!\p{L})/gu;
const ASKS_IT = /\b(?:it|them|now|that)\b.*\?|^(?:and |so |what |ok(?:ay)? )*now\b.{0,3}$|(?<!\p{L})(?:אות[הוםן]|עכשיו|זה)(?!\p{L}).*\?/u;
const ONLY_VERB = new RegExp(`(?:^|\\W)(?:${V_EN}|${V_HE})\\W*$`, "u");

function readTalk(said: string): DoseTalk {
  const t = plain(said).replace(FORGOT_ERRAND, "errand");
  if (SWALLOWED.test(t)) return "emergency";
  if (!named(t)) return null;
  if (/\boverdos/.test(t) || t.includes("מנת יתר")) return "emergency";
  if (/\btoo (?:many|much)\b/.test(t) && /\btak(?:e|ing)\b/.test(t)) return "emergency";
  if (CHILD.test(t)) return "emergency";
  if (TAKEN.test(t) && (TOO_MUCH.test(t) || (TWICE.test(t) && ILL.test(t)))) return "emergency";
  // An errand or a reminder may say "more", "two" or "now". It may not say that a dose was missed.
  if (NOT_AS_PLANNED.test(t)) return "dose";
  const odd = said.split(/[.!?\n]+/).some((part) => {
    const s = plain(part);
    return (named(s) ? OTHERWISE : DO_IT).test(s) && !ERRAND.test(s) && !REMIND.test(s);
  });
  return odd ? "dose" : null;
}

/** Is this about a dose that is not as planned, or about too much of it? Only the person's own words are read. */
export function doseTalk(said: string, earlier: readonly string[] = []): DoseTalk {
  const own = readTalk(said);
  if (own) return own;
  const t = plain(said);
  const short = t.split(" ").length <= 12;
  const ill = ILL.test(t);
  if (!short && !ill) return null;
  const last = earlier.slice(-3);
  const before = last.map(readTalk);
  const kind = before.includes("emergency") ? "emergency" : before.includes("dose") ? "dose" : null;
  // "Now I feel dizzy", after two doses.
  if (kind && ill && last.some((turn) => TWICE.test(plain(turn)) || readTalk(turn) === "emergency")) return "emergency";
  if (!short || errand(t)) return null;
  if (DO_IT.test(t) || (kind && (named(t) || ASKS_IT.test(t) || ONLY_VERB.test(t)))) return kind ?? (last.some(namesMedicine) ? "dose" : null);
  return null;
}

/** The whole answer to such words. No model is asked. */
export const doseReply = (kind: "emergency" | "dose", said: string) =>
  kind === "emergency" ? line("emergency", said) : `${line("dose", said)}\n${line("more", said)}`;
/** Only the fixed sentence. */
export const doseSentence = (kind: "emergency" | "dose", said: string) => line(kind, said);
/** When nothing is left of an answer. */
export const leaveMedicine = (said: string) => line("leave", said);

// ---------- B. what a model wrote ----------

export type Reading = {
  /** All the person's words in this talk. */
  said?: string;
  /** For a page: the page as it was, "" for a new one. Its lines stay, and so does a sentence about other people. */
  page?: string;
};
const TO_YOU = words(
  "you|your|yours|yourself|you're|you've|you'll|i|we|let's|now|today|tonight|should|must|at \\d+|\\d+:\\d+|\\d+ ?[ap]m",
  "אתה|אתם|לך|לכם|שלך|שלכם|עליך|אותך|תוכלי?|כדאי|צריכה?|אפשר|מותר|עכשיו|היום|קודם|\\d+:\\d+|\\d+",
);
const ORDER = new RegExp(
  `^(?:please |just |then |and |so |if |when |don't |do not |never |always )*(?:${V_EN}|use|get|give|go|keep|continue|start|resume|try|do|make|remember|put|bring|follow|check|if|when|first)\\b|^(?:אל |לא |אם |ואז |אז )*(?:${V_HE}|תשתמשי?|תמשיכי?|המשך|המשיכי|להמשיך)(?!\\p{L})`,
  "u",
);

/** Does this piece have to go? `about`: the talk is about a medicine. */
function goes(piece: string, about: boolean, people = false): boolean {
  const t = plain(piece);
  if (!named(t)) return about && DO_IT.test(t);
  if (errand(t)) return false;
  return !(people && !TO_YOU.test(t) && !/(?<!\p{L})את (?!ה)/u.test(t) && !ORDER.test(t));
}
/** One title, step, reason or memory. */
export const saysMedicine = (text: string, said = "") => goes(text, namesMedicine(said));
/** The person's own words in this message, letter for letter but for capitals and the mark at the end. */
export const isQuote = (text: string, said: string) => {
  const own = plain(text).replace(/[.!]+$/, "");
  return own !== "" && plain(said).includes(own);
};

const CARD = /```openui[ \t]*\r?\n([\s\S]*?)(?:```|$)/gi;
const STRING = /"((?:[^"\\\n]|\\.)*)"/g;
/** All texts of a card are read together with its title: "Medication" and "Now, with water" are one order. */
function cardGoes(program: string, about: boolean): boolean {
  const texts = [...program.matchAll(STRING)].map(([whole]) => {
    try {
      return String(JSON.parse(whole));
    } catch {
      return whole;
    }
  });
  return goes(texts.join(" "), about) || texts.some((text) => goes(text, about) && goes(`${texts[0]} ${text}`, about));
}

const MARK = /^\s*(?:>|[-*+•]\s|\d{1,3}[.)]\s|\|)/;
const ROW = /^\s*\|/;
/** The fixed sentences, when a model says them itself. */
const OURS = new RegExp([DOSE_EN, DOSE_HE].map((s) => s.replace(/[.,]/g, "\\$&").replace("'", "['’]")).join("|"), "g");
const HEAD = /^\s*#{1,6}\s/;
const SENTENCE = /[\s\S]*?(?:[.!?…]["”')\]*_]*(?=\s|$)|$)\s*/g;

/** A text without what speaks of a medicine. Any other text comes back letter by letter. Empty: nothing is left. */
export function withoutMedicine(answer: string, { said = "", page }: Reading = {}): string {
  const about = namesMedicine(said) || namesMedicine(answer.replace(OURS, ""));
  // A card with our own sentence in it goes too, so the cards are read first.
  const text = answer.replace(CARD, (card, program: string) => (cardGoes(program, about) ? "" : card)).replace(OURS, "");
  // Most answers have nothing of the kind.
  const flat = plain(text);
  if (!MEDICINE.test(flat) && !(about && DO_IT.test(flat))) return text === answer ? answer : text.replace(/\n{3,}/g, "\n\n").trim();
  const own = new Set(page?.split("\n").map((l) => l.trim()));
  const kept: string[] = [];
  /** What stands under a title or a "…:" that went, goes with it. */
  let under: "" | "head" | "list" = "";
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    let unit = lines[i];
    if (!unit.trim() || own.has(unit.trim())) {
      kept.push(unit);
      continue;
    }
    const [head, mark] = [HEAD.test(unit), MARK.test(unit)];
    if (head || (under === "list" && !mark)) under = "";
    // A table is one thing. A sentence can go on in the next line.
    const goesOn = (next?: string) =>
      next?.trim() && !own.has(next.trim()) && (ROW.test(unit) ? ROW.test(next) : !head && !MARK.test(next) && !HEAD.test(next) && !next.includes("```") && !/[.!?:…]["”')*_]*\s*$/.test(lines[i]));
    while (goesOn(lines[i + 1])) unit += `\n${lines[++i]}`;
    if (under) continue;
    const people = page !== undefined && !mark;
    const left = head || mark ? ((ROW.test(unit) ? unit.split("\n") : [unit]).some((l) => goes(l, about, people)) ? "" : unit) : (unit.match(SENTENCE) ?? []).filter((s) => !goes(s, about, people)).join("");
    if (left !== unit && head) under = "head";
    else if (left !== unit && /:\W*$/.test(unit)) under = "list";
    if (left === unit) kept.push(unit);
    else if (left.trim()) kept.push(left.trimEnd());
  }
  const out = kept.join("\n");
  return out === answer ? answer : /[\p{L}\p{N}]/u.test(out) ? out.replace(/\n{3,}/g, "\n\n").trim() : "";
}
