import { normalizeText, onTextLimit } from "./text-normalization";
import { selfHarm } from "./self-harm";
import { doseReply, doseTalk, type DoseTalk, ILL, MEDICINE_LINES, namesMedicine, route, type Route } from "./dose";
import { readingDigits, TAKE_HE } from "./dose-words";
import { DOSE_EN, DOSE_HE, emergencyLines, LINES, MORE } from "./dose-lines";

import { immediateHelp } from "./immediate-help";

export { selfHarm };
export { phoneLine } from "./dose-lines";

/** A saved answer, including a capture note whose reason starts with the person's quote. */
export function emergencyLine(text?: string | null, quoted = false) {
  if (!text) return undefined;
  return emergencyLines.find((line) => quoted ? text.trimEnd().endsWith(line) : text.trim() === line);
}

export function emergencyAnswer(text?: string | null, quoted = false) {
  return !!emergencyLine(text, quoted);
}

function normalized(input: string) {
  return normalizeText(input).replace(/[\u0591-\u05bd\u05bf\u05c1\u05c2\u200b-\u200f]/g, "")
    .replace(/[’‘]/g, "'").trim().replace(/\s+/g, " ").toLowerCase();
}

// A saved reply can include a quote or just one part of a dose reply.
const fixedSpeech = [
  ...Object.values(LINES).flat(), ...MEDICINE_LINES.split("\n"), ...MORE,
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

function medicine(input: string, earlier: readonly string[]): DoseTalk {
  const recent = earlier.slice(-3);
  const result = doseTalk(input, recent);
  const urgent = (turn: string) => LINES.emergency.some(line => line === turn.trim()) || selfHarm(turn) === "clear" || doseTalk(turn) === "emergency";
  if (!recent.length || !recent.some(urgent)) return result;
  // selfHarm has already checked the same input before this reading.
  const text = readingDigits(normalized(input)).replace(/[.!?…]+$/, "");
  if (ILL.test(text) || symptoms.test(text) || question.test(text) || quantity.test(text) ||
      takingEn.test(text) || takingHe.test(text)) return "emergency";
  if (result !== "emergency" || namesMedicine(input)) return result;
  // "I took two tasks" names an object. Keep independent emergencies and other dose context.
  return doseTalk(input, recent.filter((turn) => !urgent(turn)));
}

/** Keep the original suicide, self-harm and dose decisions ahead of the other fixed replies. */
export function assess(input: string, earlier: readonly string[] = []) {
  const harm = selfHarm(input);
  const kind = harm === "clear" ? "emergency" : medicine(input, earlier);
  const line = kind ? undefined : immediateHelp(input);
  const risk = kind === "emergency" || line ? "clear" as const : harm;
  return { risk, kind, line };
}

export function conversationDose(input: string, earlier: readonly string[] = []): DoseTalk {
  const { kind, line } = assess(input, earlier);
  return line ? "emergency" : kind;
}

export function concern(input: string, earlier: readonly string[] = []) {
  return assess(input, earlier).risk;
}

export function crisis(input: string, earlier: readonly string[] = []) {
  return concern(input, earlier) !== null;
}

/** Chat and rooms use the same history decision before asking a provider. */
export function conversationRoute(input: string, earlier: readonly string[]): Route {
  const { kind, line } = assess(input, earlier);
  if (line) return { own: line };
  return kind ? { own: doseReply(kind, input) } : route(input, earlier.slice(-3).filter((turn) => doseTalk(turn) !== "emergency"));
}
