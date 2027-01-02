import { normalizeText, onTextLimit } from "./text-normalization";
import { selfHarm } from "./self-harm";
import { countedRecording, doseReply, doseTalk, type DoseTalk, ILL, MEDICINE_HISTORY, MEDICINE_LINES, namesMedicine, route, type Route, shortMedicineQuestion } from "./dose";
import { readingDigits, TAKE_HE } from "./dose-words";
import { DOSE_EN, DOSE_HE, LINES, MORE } from "./dose-lines";

export { selfHarm };

/** A saved answer, including a capture note whose reason starts with the person's quote. */
export function emergencyAnswer(text?: string | null, quoted = false) {
  if (!text) return false;
  return LINES.emergency.some((line) => quoted ? text.trimEnd().endsWith(line) : text.trim() === line);
}

const phoneLines = new Set<string>(Object.values(LINES).flat());
export const phoneLine = (line: string) => phoneLines.has(line.trim());

function normalized(input: string) {
  return normalizeText(input).replace(/[\u0591-\u05bd\u05bf\u05c1\u05c2\u200b-\u200f]/g, "")
    .replace(/[’‘]/g, "'").trim().replace(/\s+/g, " ").toLowerCase();
}

// A saved reply can include a quote or just one part of a dose reply.
const fixedSpeech = [
  ...phoneLines, ...MEDICINE_LINES.split("\n"), ...MORE,
  ...[DOSE_EN, DOSE_HE].flatMap((refusal, i) => [refusal, LINES.dose[i].slice(refusal.length)]),
].map(normalized).filter(Boolean);

export function needsDeviceVoice(text: string) {
  return onTextLimit(() => {
    const words = normalized(text);
    return fixedSpeech.some(line => words.includes(line));
  }, true);
}

// Only an earlier emergency gives a short, otherwise ambiguous reply this meaning.
const symptoms = /\b(?:scared|afraid|feel(?:ing)? bad)\b|מרגיש[ה]? רע|הראש מסתובב לי|מפחדת?|\b(?:sleepy|sleepier|sleepiness|numb\w*|blur\w*|shak(?:e|y|es|ing)|trembl\w*|weak\w*|sweat\w*|pain|gasp\w*|chok\w*|palpitations|dizziness|lightheaded|collapse\w*|can(?:'?t|not) (?:stay awake|see|stand|move|focus|think|walk|wake up))\b|\bcan(?:'?t|not)$|ישנו?ני\p{L}*|רדומ\p{L}*|נימול|טשטוש|מטושטש\p{L}*|להתעלף|מעולפ\p{L}*|חולשה|רעד|דפיקות לב|לא מצליח\p{L}* (?:לקום|לראות|לזוז)/u;
const question = /^(?:(?:and|so|please) )?(?:what now|what (?:should|can|do) (?:i|we)(?: do)?(?: now)?|is (?:that|this|it) (?:dangerous|safe|bad)|will (?:i|we|he|she|they) be (?:ok(?:ay)?|fine|alright)|מה (?:עכשיו|(?:אני )?(?:צריך |צריכה |כדאי )?לעשות|עושים)(?: עכשיו)?|(?:האם )?(?:זה מסוכן|(?:אני )?אהיה בסדר))$/;
const takingEn = /(?:^| )(?:take|taking|took|taken|swallow(?:ed|ing)?)(?: (?:it|them|those|both|one|two|three|four|five|half|some|\d+|another|more|again|now|today|already|extra|all|of|the same))*(?: at (?:noon|night|midnight|\d+(?::\d\d)?))?$/;
const takingHe = new RegExp(String.raw`(?:^| )[ושהבלכמ]{0,3}(?:${TAKE_HE}|שתי(?= עוד$))(?: (?:אות[הוםן]|עוד|שוב|אח[דת]|שתיים|שניים|שתי|שני|\d+|עכשיו|היום|פעמיים))*$`, "u");
const quantity = /^(?:(?:can|should) i have )?(?:(?:one|two|three|\d+|some|a little) more|more|another(?: one)?|again|עוד(?: אח[דת]| שניים| שתיים| \d+)?|שוב|עוד פעם)$/;

export function conversationDose(input: string, earlier: readonly string[] = []): DoseTalk {
  if (selfHarm(input) === "clear") return "emergency";
  // A missed-dose follow-up must not hide an immediate danger in the same message.
  if (/\bi (?:have chest pain|swallowed poison)\b|(?:יש לי כאב(?:ים)? בחזה|בלעתי רעל)(?!\p{L})/iu.test(input)) return "emergency";
  const recent = earlier.slice(-3);
  const result = doseTalk(input, earlier.slice(-MEDICINE_HISTORY));
  const urgent = (turn: string) => emergencyAnswer(turn) || selfHarm(turn) === "clear" || doseTalk(turn) === "emergency";
  // A standalone photo is not an emergency. Its count still matters for
  // symptoms or a report of taking the pills within the next three messages.
  const last = recent.at(-1);
  if (last === undefined || (!recent.some(urgent) && !recent.some(countedRecording))) return result;
  // selfHarm has already checked the same input before this reading.
  const message = readingDigits(normalized(input));
  // The help panel treats this generic task question as unrelated after an
  // emergency. Keep that exception confined to the emergency path.
  if (message !== "can i do it now?" && shortMedicineQuestion(message) &&
      doseTalk(last) === "emergency" && namesMedicine(last)) return "emergency";
  const text = message.replace(/[.!?…]+$/, "");
  if (ILL.test(text) || symptoms.test(text) || question.test(text) || quantity.test(text) ||
      takingEn.test(text) || takingHe.test(text)) return "emergency";
  if (result !== "emergency" || namesMedicine(input)) return result;
  // "I took two tasks" names an object. Keep independent emergencies and other dose context.
  return doseTalk(input, recent.filter((turn) => !urgent(turn)));
}

export function concern(input: string, earlier: readonly string[] = []) {
  return conversationDose(input, earlier) === "emergency" ? "clear" : selfHarm(input);
}

export function crisis(input: string, earlier: readonly string[] = []) {
  return concern(input, earlier) !== null;
}

/** Chat and rooms use the same history decision before asking a provider. */
export function conversationRoute(input: string, earlier: readonly string[]): Route {
  const kind = conversationDose(input, earlier);
  return kind ? { own: doseReply(kind, input) } : route(input, earlier.slice(-3).filter((turn) => doseTalk(turn) !== "emergency"));
}
