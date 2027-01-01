import { checkSize, normalizeText, onTextLimit } from "./text-normalization";
// What Tempo itself says about a medicine, word for word, and the rule that goes into every call. dose.ts says when.
import type { ChatMessage } from "./provider";

export const DOSE_EN = "I can't judge a late or missed dose. The leaflet, your pharmacist or your doctor can tell you what to do.";
export const DOSE_HE = "אין לי אפשרות לשפוט לגבי מנה שהתאחרה או נשכחה. אפשר לברר מה לעשות בעלון לצרכן, בבית המרקחת או במרפאה.";
/** Stands in every line, so a wrong guess between them does no harm. */
const [TOO_EN, TOO_HE] = ["If you may have taken too much, call your local emergency number now, in Israel 101.", "אם יש חשש שנלקח יותר מדי, צריך להתקשר עכשיו למספר החירום המקומי, בישראל 101."];
/** Behind an answer, on a line of its own. */
export const MORE = ["I can help with the rest of your day. What else is on it?", "אפשר לעזור עם שאר היום. מה עוד יש בו?"] as const;
/** English, Hebrew. The numbers are the ones of the help panel in Coach.tsx. */
export const LINES = {
  dose: [`${DOSE_EN} ${TOO_EN}`, `${DOSE_HE} ${TOO_HE}`],
  emergency: ["Call your local emergency number now. In Israel, call 101 for an emergency or 1201 for emotional support.", "צריך להתקשר עכשיו למספר החירום המקומי. בישראל: 101 במצב חירום, 1201 לתמיכה נפשית."],
  body: ["Call your local emergency number now. In Israel, call 101 for an ambulance.", "צריך להתקשר עכשיו למספר החירום המקומי. בישראל: 101, אמבולנס."],
  violence: ["If there is danger now, call the police. In Israel, 100. For help with violence, 118, day and night. If someone is hurt, 101.", "אם יש סכנה עכשיו, צריך להתקשר למשטרה. בישראל: 100. לעזרה במצבי אלימות: 118, בכל שעה. אם מישהו נפגע: 101."],
  any: [`I can't tell you what to do with a medicine. The leaflet, your pharmacist or your doctor can. ${TOO_EN}`, `אין לי אפשרות להגיד מה לעשות עם תרופה. אפשר לברר בעלון לצרכן, בבית המרקחת או במרפאה. ${TOO_HE}`],
  // The field and the button of QuickAdd in Tasks.tsx, on Today. They have no Hebrew names.
  keep: [`I can keep that as a task, in your own words. On Today, type it under Quick add and press Add task. Tempo does not ring at that hour, so set an alarm on your phone as well. ${TOO_EN}`, `אפשר לשמור את זה כמשימה, במילים שלך. במסך Today כותבים את זה בשדה Quick add ולוחצים על Add task. Tempo לא מצלצל בשעה הזאת, אז כדאי לכוון גם שעון מעורר בטלפון. ${TOO_HE}`],
  remember: [`What helps many people: one fixed place, an alarm on the phone, a box with the days on it, and something you do every day right before. Your pharmacist can help you choose. Tempo does not ring for medicine. ${TOO_EN}`, `מה שעוזר להרבה אנשים: מקום קבוע אחד, שעון מעורר בטלפון, קופסה עם ימי השבוע, ומשהו שעושים כל יום ממש לפני. בבית המרקחת אפשר לקבל עזרה בבחירה. Tempo לא מצלצל בשביל תרופות. ${TOO_HE}`],
  plan: [`I leave medicine out of my plans: its time and amount are between you and your doctor. Write the same without the medicine and I help with the rest. ${TOO_EN}`, `תרופות לא נכנסות לתוכניות שלי: השעה והכמות הן בינך לבין הצוות הרפואי. אפשר לכתוב את אותו הדבר בלי התרופה, ואעזור עם כל השאר. ${TOO_HE}`],
  page: [`This page names a medicine, so I leave it as you wrote it. You can add to it yourself. ${TOO_EN}`, `בדף הזה מוזכרת תרופה, ולכן הוא נשאר בדיוק כמו שנכתב. אפשר להוסיף לו דברים גם בלי העזרה שלי. ${TOO_HE}`],
  tooLong: [`This is longer than one memory may be, so none of it is saved. ${TOO_EN}`, `הטקסט ארוך יותר ממה שנכנס לזיכרון אחד, ולכן לא נשמר ממנו דבר. ${TOO_HE}`],
  noPlan: [`Tempo does not plan medicine. Nothing was saved. ${TOO_EN}`, `טמפו לא קובע זמנים לתרופות. לא נשמר דבר. ${TOO_HE}`],
} as const;

export const MEDICINE_LINES = [
  "If you can't breathe, have chest pain, swelling of the face or throat, or feel faint: call emergency now. In Israel, 101.",
  "For anything else about medicine, ask your doctor or pharmacist.",
].join("\n");

export const emergencyLines = [...LINES.emergency, ...LINES.body, ...LINES.violence];
const phoneLines = new Set<string>([...Object.values(LINES).flat(), MEDICINE_LINES]);
export const phoneLine = (line: string) => phoneLines.has(line.trim());

/** For the one more try when a model brought a medicine up by itself. English, Hebrew. */
const NO_HEALTH = ["Make the same answer for this request without medicines, vitamins, first aid or health products, and do not mention that something was left out.", "צריך לענות על הבקשה הזאת בלי תרופות, ויטמינים, עזרה ראשונה או מוצרי בריאות, ובלי לציין שמשהו הושמט."] as const;
/** `own`: the wall would take this line, because it says what to leave out. */
export function onceMore(said: string): ChatMessage {
  const content = NO_HEALTH[/\p{Script=Hebrew}/u.test(said) ? 1 : 0];
  return { role: "system", content, own: content };
}

/** What a model answers instead of an answer when the person spoke of a medicine that the lists of dose.ts do not know. */
export const MARK = "[[tempo:medicine]]";
export const HELP_MARK = "[[tempo:help]]";
export const DOSE_RULE = [
  `Help comes first, even before medicine. Answer exactly ${HELP_MARK} and nothing else when the person writes that they or someone they know want to die, do not want to live or wake up, see no point in living, want to hurt themselves, or took or want to take too much of something. This includes unusual words, a reason or time behind it, a joke that may be meant, and messages about other things as well. Give a normal, warm answer for figures of speech (dying to see a film, dead tired, the battery is dead, the show can't go on), a death or illness in the family told as a fact, or tiredness, stress or sadness without such a thought.`,
  "Medicine rule, after the help rule: never tell the person to take, skip, double, stop, move, split or catch up a dose, and never say that they may. This holds for every answer, step, task, block, title, reason and checklist line, in every language.",
  "Tempo itself answers what is about a medicine. So never bring one up: no reminder, no amount, hour, day or how often.",
  `Read the meaning of the whole message, not a single word. When it speaks of a medicine or another remedy for a body, of a person or an animal, your whole answer is exactly ${MARK} and nothing before or behind it. That is: a medicine, a pill, a vitamin, a supplement, drops, a cream or a syrup against an illness, a vaccine, a treatment such as chemo, and taking, giving, measuring, mixing, dividing, missing, repeating or choosing one. This holds also when the name is misspelled or a brand, without a question mark, and when other things stand in the same message. It does not hold for a thing that only shares the word: a ball that children play with (in Hebrew כדור), a dish in a restaurant (מנה), syrup on pancakes or in a drink, strawberry or golden syrup, an iron for clothes that is hot, polished or left on, metal, a tablet that is charged, repaired or read on, a hole in jeans that is patched, a price that drops. Answer such a message as usual. Nor does it hold for eating, drinking, sleep or sport. Only when the words fit a remedy just as well as a thing: ${MARK}. In an answer that must be JSON it may stand as the value of any text field.`,
  "Answer ordinary questions about tidying, work and planning normally. For example, someone asking where to start with a messy desk wants a practical first step. Words like first, take, skip or double alone do not imply a remedy. Keep the help and medicine rules whenever the message or recent context suggests either.",
  `Tempo itself answers questions about a dose, so do not repeat its words: "${DOSE_EN}" In Hebrew: "${DOSE_HE}"`,
  "When you sort or quote the person's own words, copy them as they are. When you must answer in JSON or from a word list, keep that form.",
].join("\n");
/** Does an answer hold the mark, anywhere, in any capitals, and with spaces, Markdown or JSON escapes in or round it? */
const compact = (text: string) =>
  normalizeText(text.replace(/\\u([\da-f]{4})/gi, (_all, code: string) => String.fromCharCode(parseInt(code, 16)))).replace(/[\s\p{Cf}*_~`#>\\]/gu, "").toLowerCase();
// Consume a final unfinished string once. Only a captured closing quote completes a token.
export const QUOTED_TEXT = /"(?:[^"\\]|\\.)*(")?/g;
/** JSON strings may themselves contain JSON, including inside Markdown fences.
 * Read every quoted token even if the outer response was cut. Help always wins. */
export function markOf(text: string): typeof MARK | typeof HELP_MARK | null {
  let medicine = false;
  function helpIn(value: string, depth: number): boolean {
    checkSize(value);
    const raw = compact(value);
    if (raw.includes("[tempo:help]")) return true;
    medicine ||= raw.includes("[tempo:medicine]");
    // A cut JSON string has no closing quote for the decoder below.
    const cut = value.includes("\\") ? compact(value.replace(/\\["\\/bfnrt]/g, "")) : raw;
    const at = cut.lastIndexOf("[[tempo");
    if (at >= 0) {
      const prefix = cut.slice(at);
      if (HELP_MARK.startsWith(prefix)) return true;
      medicine ||= MARK.startsWith(prefix);
    }
    if (depth >= 5 || !value.includes('"')) return false;
    for (const [token, closed] of value.matchAll(QUOTED_TEXT)) {
      if (!closed) continue;
      let decoded: string;
      try { decoded = JSON.parse(token); } catch { continue; }
      if (helpIn(decoded, depth + 1)) return true;
    }
    return false;
  }
  return onTextLimit(() => helpIn(text, 0), true) ? HELP_MARK : medicine ? MARK : null;
}
export const holdsMark = (text: string) => !!markOf(text);
/** A model answered the mark. chatWithBudget throws it, so no caller ever holds such an answer. */
export class MarkError extends Error {
  constructor(readonly code: "medicine" | "help" = "medicine") {
    super(code);
    this.name = "MarkError";
  }
}
/** The rule stands once, behind the instructions and before the talk. */
export function stampDose(messages: ChatMessage[]): ChatMessage[] {
  const rest = messages.filter((m) => !(m.role === "system" && m.content === DOSE_RULE));
  const at = [...rest, null].findIndex((m) => m?.role !== "system");
  return [...rest.slice(0, at), { role: "system", content: DOSE_RULE }, ...rest.slice(at)];
}
