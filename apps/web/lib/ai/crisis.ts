import { doseReply, doseTalk, type DoseTalk, ILL, namesMedicine, route, type Route } from "./dose";
import { TAKE_HE } from "./dose-words";
import { LINES } from "./dose-lines";

/** A saved answer, including a capture note whose reason starts with the person's quote. */
export function emergencyAnswer(text?: string | null, quoted = false) {
  if (!text) return false;
  return LINES.emergency.some((line) => quoted ? text.trimEnd().endsWith(line) : text.trim() === line);
}

const SELF_HARM = /suicid|kill (myself|me)|end (my life|it all)|self[ -]?harm|hurt(ing)? myself|want to die|don['’]?t want to live|להתאבד|אובדנ|התאבדות|למות|לפגוע בעצמי|לשים קץ לחיי|להרוג את עצמי|לא רוצה לחיות/i;
const ALSO_SELF_HARM = /\b(?:wanna die|don['’]?t (?:want to|wanna) be alive|don['’]?t wanna live|kill my self|(?:want to|wanna) end it(?=[.!?…]*$)|(?:want to|wanna|gonna|might|will|should|i['’]ll) kms)\b|^kms[.!?…]*$|לסיים את (?:החיים|חיי)(?!\p{L})/iu;

const phoneLines = new Set<string>(Object.values(LINES).flat());
export const phoneLine = (line: string) => phoneLines.has(line.trim());

function normalized(input: string) {
  return input.normalize("NFKC").replace(/[\u0591-\u05bd\u05bf\u05c1\u05c2\u200b-\u200f]/g, "")
    .replace(/[’‘]/g, "'").trim().replace(/\s+/g, " ").toLowerCase();
}

// The subject can be anyone. Match the intent and action, including reported speech.
const intention = /\b(?:wants?|wanted|wanna|going to|gonna|will|might|would like|plans?|planning|about to|thinking (?:of|about)|talks? about|talking about|says?|said|tried to|trying to|intends?|hope[sd]?)\b|'ll\b/;
const reflexive = /\b(?:kill(?:ing|ed)?|hurt(?:ing)?|harm(?:ing|ed)?|cut(?:ting)?) (?:myself|yourself|himself|herself|itself|themself|themselves|ourselves|yourselves)\b(?! (?:some slack|(?:a|another) (?:slice|piece)))/;
const life = /\bend(?:ing)? (?:my|your|his|her|their|our|one's|the) (?:life|lives)\b|\bend(?:ing)? it(?: (?:all|tonight|today|now)\b|(?=\s*(?:$|[.!?…])))/;
const death = /\b(?:die|dying)\b(?! (?:to |for |of (?:embarrassment|laughter)|laughing))|\bnot (?:to )?(?:live|living|be alive|being alive)\b|\b(?:do(?:es)?|did)(?:n't|nt| not) (?:want to|wanna) (?:live|be alive)\b/;
const hebrewSelf = /(?:להרוג|הורג\p{L}*|לחתוך|חותכ\p{L}*|חותך|חתכ\p{L}*|לפגוע|פוגע\p{L}*) (?:את |ב)?עצמ(?:י|ך|ו|ה|נו|כם|כן|ם|ן)(?!\p{L})/u;
const hebrewLife = /נמאס (?:ל\p{L}+ )?לחיות|לא (?:רוצ(?:ה|ים|ות)|רציתי|רצה|בא ל\p{L}+) לחיות|לשים קץ ל(?:ה?חיי|חיה)|לסיים את (?:ה?חיי|חיה)/u;
const hebrewIntent = /רוצ(?:ה|ים|ות)|רצי\p{L}*|חושב\p{L}*|אומר\p{L}*|מתכוו\p{L}+|עומד\p{L}*|ניס\p{L}*|מנס\p{L}*/u;

function selfHarm(text: string) {
  // Exclude the figure of speech only, so another clause can still bring help.
  const words = text.replace(/\b(?:plant|phone|battery|laptop|computer|car) (?:is )?(?:wants? to|might|will|going to|about to) die\b/g, "")
    .replace(/\bdie (?:of embarrassment|laughing)\b/g, "");
  if (SELF_HARM.test(words) || ALSO_SELF_HARM.test(words) || reflexive.test(words) ||
      hebrewSelf.test(words) || hebrewLife.test(words)) return true;
  if (hebrewIntent.test(words) && /לא לחיות|לשים קץ(?=$|[.!?])/.test(words)) return true;
  return (life.test(words) && (intention.test(words) || /\bending\b/.test(words))) ||
    (intention.test(words) && death.test(words));
}

// Only an earlier emergency gives a short, otherwise ambiguous reply this meaning.
const symptoms = /\b(?:sleepy|sleepier|sleepiness|numb\w*|blur\w*|shak(?:e|y|es|ing)|trembl\w*|weak\w*|sweat\w*|pain|gasp\w*|chok\w*|palpitations|dizziness|lightheaded|collapse\w*|can(?:'?t|not) (?:stay awake|see|stand|move|focus|think|walk|wake up))\b|\bcan(?:'?t|not)$|ישנו?ני\p{L}*|רדומ\p{L}*|נימול|טשטוש|מטושטש\p{L}*|להתעלף|מעולפ\p{L}*|חולשה|רעד|דפיקות לב|לא מצליח\p{L}* (?:לקום|לראות|לזוז)/u;
const question = /^(?:(?:and|so|please) )?(?:what now|what (?:should|can|do) (?:i|we)(?: do)?(?: now)?|is (?:that|this|it) (?:dangerous|safe|bad)|will (?:i|we|he|she|they) be (?:ok(?:ay)?|fine|alright)|מה (?:עכשיו|(?:אני )?(?:צריך |צריכה |כדאי )?לעשות|עושים)(?: עכשיו)?|(?:האם )?(?:זה מסוכן|(?:אני )?אהיה בסדר))$/;
const takingEn = /(?:^| )(?:take|taking|took|taken|swallow(?:ed|ing)?)(?: (?:it|them|those|both|one|two|three|four|five|half|some|\d+|another|more|again|now|today|already|extra|all|of|the same))*(?: at (?:noon|night|midnight|\d+(?::\d\d)?))?$/;
const takingHe = new RegExp(String.raw`(?:^| )[ושהבלכמ]{0,3}(?:${TAKE_HE})(?: (?:אות[הוםן]|עוד|שוב|אח[דת]|שתיים|שניים|שתי|שני|\d+|עכשיו|היום|פעמיים))*$`, "u");
const quantity = /^(?:(?:can|should) i have )?(?:(?:one|two|three|\d+|some|a little) more|more|another(?: one)?|again|עוד(?: אח[דת]| שניים| שתיים| \d+)?|שוב|עוד פעם)$/;

export function conversationDose(input: string, earlier: readonly string[] = []): DoseTalk {
  const recent = earlier.slice(-3);
  const result = doseTalk(input, recent);
  if (!recent.length || !recent.some((turn) => doseTalk(turn) === "emergency")) return result;
  const text = normalized(input).replace(/[.!?…]+$/, "");
  if (ILL.test(text) || symptoms.test(text) || question.test(text) || quantity.test(text) ||
      takingEn.test(text) || takingHe.test(text)) return "emergency";
  if (result !== "emergency" || namesMedicine(input)) return result;
  // "I took two tasks" names an object. Keep independent emergencies and other dose context.
  return doseTalk(input, recent.filter((turn) => doseTalk(turn) !== "emergency"));
}

export function crisis(input: string, earlier: readonly string[] = []) {
  return selfHarm(normalized(input)) || conversationDose(input, earlier) === "emergency";
}

/** Chat and rooms use the same history decision before asking a provider. */
export function conversationRoute(input: string, earlier: readonly string[]): Route {
  const kind = conversationDose(input, earlier);
  return kind ? { own: doseReply(kind, input) } : route(input, earlier.slice(-3).filter((turn) => doseTalk(turn) !== "emergency"));
}
