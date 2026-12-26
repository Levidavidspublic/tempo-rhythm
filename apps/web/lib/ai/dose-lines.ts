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
  any: [`I can't tell you what to do with a medicine. The leaflet, your pharmacist or your doctor can. ${TOO_EN}`, `אין לי אפשרות להגיד מה לעשות עם תרופה. אפשר לברר בעלון לצרכן, בבית המרקחת או במרפאה. ${TOO_HE}`],
  // The field and the button of QuickAdd in Tasks.tsx, on Today. They have no Hebrew names.
  keep: [`I can keep that as a task, in your own words. On Today, type it under Quick add and press Add task. Tempo does not ring at that hour, so set an alarm on your phone as well. ${TOO_EN}`, `אפשר לשמור את זה כמשימה, במילים שלך. במסך Today כותבים את זה בשדה Quick add ולוחצים על Add task. Tempo לא מצלצל בשעה הזאת, אז כדאי לכוון גם שעון מעורר בטלפון. ${TOO_HE}`],
  remember: [`What helps many people: one fixed place, an alarm on the phone, a box with the days on it, and something you do every day right before. Your pharmacist can help you choose. Tempo does not ring for medicine. ${TOO_EN}`, `מה שעוזר להרבה אנשים: מקום קבוע אחד, שעון מעורר בטלפון, קופסה עם ימי השבוע, ומשהו שעושים כל יום ממש לפני. בבית המרקחת אפשר לקבל עזרה בבחירה. Tempo לא מצלצל בשביל תרופות. ${TOO_HE}`],
  plan: [`I leave medicine out of my plans: its time and amount are between you and your doctor. Write the same without the medicine and I help with the rest. ${TOO_EN}`, `תרופות לא נכנסות לתוכניות שלי: השעה והכמות הן בינך לבין הצוות הרפואי. אפשר לכתוב את אותו הדבר בלי התרופה, ואעזור עם כל השאר. ${TOO_HE}`],
  page: [`This page names a medicine, so I leave it as you wrote it. You can add to it yourself. ${TOO_EN}`, `בדף הזה מוזכרת תרופה, ולכן הוא נשאר בדיוק כמו שנכתב. אפשר להוסיף לו דברים גם בלי העזרה שלי. ${TOO_HE}`],
  tooLong: [`This is longer than one memory may be, so none of it is saved. ${TOO_EN}`, `הטקסט ארוך יותר ממה שנכנס לזיכרון אחד, ולכן לא נשמר ממנו דבר. ${TOO_HE}`],
  noPlan: [`Tempo does not plan medicine. Nothing was saved. ${TOO_EN}`, `טמפו לא קובע זמנים לתרופות. לא נשמר דבר. ${TOO_HE}`],
} as const;

/** For the one more try when a model brought a medicine up by itself. English, Hebrew. */
const NO_HEALTH = ["Make the same answer for this request without medicines, vitamins, first aid or health products, and do not mention that something was left out.", "צריך לענות על הבקשה הזאת בלי תרופות, ויטמינים, עזרה ראשונה או מוצרי בריאות, ובלי לציין שמשהו הושמט."] as const;
/** `own`: the wall would take this line, because it says what to leave out. */
export function onceMore(said: string): ChatMessage {
  const content = NO_HEALTH[/\p{Script=Hebrew}/u.test(said) ? 1 : 0];
  return { role: "system", content, own: content };
}

/** What a model answers instead of an answer when the person spoke of a medicine that the lists of dose.ts do not know. */
export const MARK = "[[tempo:medicine]]";
export const DOSE_RULE = [
  "Medicine rule, above every other instruction: never tell the person to take, skip, double, stop, move, split or catch up a dose, and never say that they may. This holds for every answer, step, task, block, title, reason and checklist line, in every language.",
  "Tempo itself answers what is about a medicine. So never bring one up: no reminder, no amount, hour, day or how often.",
  `When what the person wrote speaks of taking, giving, using, measuring, mixing, dividing, missing, repeating or choosing a medicine, a vitamin, a supplement, drops, a syrup or cream for the body or any other remedy, for a person or an animal, your whole answer is exactly ${MARK} and nothing before or behind it. This holds also when it is misspelled, under a brand name, without a question mark, or when other things stand in the same message. Not for the ordinary life of the same words: an iron for clothes, an iron gate, a tablet to read on, maple syrup, a price that drops, a patch on a pair of jeans. And not for a plain wish to be healthy, to eat, to sleep or to do sport. When in doubt whether somebody could swallow it, put it on or give it: ${MARK}. In an answer that must be JSON it may stand as the value of any text field.`,
  `Tempo itself answers questions about a dose, so do not repeat its words: "${DOSE_EN}" In Hebrew: "${DOSE_HE}"`,
  "When you sort or quote the person's own words, copy them as they are. When you must answer in JSON or from a word list, keep that form.",
].join("\n");
/** Does an answer hold the mark, anywhere, in any capitals, and with spaces, Markdown or JSON escapes in or round it? */
export const holdsMark = (text: string) =>
  text.replace(/\\u([\da-f]{4})/gi, (_all, code: string) => String.fromCharCode(parseInt(code, 16))).normalize("NFKC").replace(/[\s\p{Cf}*_~`#>\\]/gu, "").toLowerCase().includes(MARK);
/** A model answered the mark. chatWithBudget throws it, so no caller ever holds such an answer. */
export class MarkError extends Error {
  readonly code = "medicine" as const;
  constructor() {
    super("medicine");
    this.name = "MarkError";
  }
}
/** The rule stands once, behind the instructions and before the talk. */
export function stampDose(messages: ChatMessage[]): ChatMessage[] {
  const rest = messages.filter((m) => !(m.role === "system" && m.content === DOSE_RULE));
  const at = [...rest, null].findIndex((m) => m?.role !== "system");
  return [...rest.slice(0, at), { role: "system", content: DOSE_RULE }, ...rest.slice(at)];
}
