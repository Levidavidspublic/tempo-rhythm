import { onTextLimit } from "./text-normalization";
import { dangerNow } from "./danger-now";
import { selfHarm } from "./self-harm";
import { doseReply, doseTalk, type DoseTalk, emergencyFollowUp, MEDICINE_HISTORY, MEDICINE_LINES, namesMedicine, normalizeHelpText, route, type Route, shortMedicineQuestion } from "./dose";
import { readingDigits } from "./dose-words";
import { DOSE_EN, DOSE_HE, LINES, MORE } from "./dose-lines";

export { selfHarm };

/** A saved answer, including a capture note whose reason starts with the person's quote. */
export function emergencyAnswer(text?: string | null, quoted = false) {
  if (!text) return false;
  return LINES.emergency.some((line) => quoted ? text.trimEnd().endsWith(line) : text.trim() === line);
}

const phoneLines = new Set<string>(Object.values(LINES).flat());
export const phoneLine = (line: string) => phoneLines.has(line.trim());

// A saved reply can include a quote or just one part of a dose reply.
const fixedSpeech = [
  ...phoneLines, ...MEDICINE_LINES.split("\n"), ...MORE,
  ...[DOSE_EN, DOSE_HE].flatMap((refusal, i) => [refusal, LINES.dose[i].slice(refusal.length)]),
].map(normalizeHelpText).filter(Boolean);

export function needsDeviceVoice(text: string) {
  return onTextLimit(() => {
    const words = normalizeHelpText(text);
    return fixedSpeech.some(line => words.includes(line));
  }, true);
}

export function conversationDose(input: string, earlier: readonly string[] = []): DoseTalk {
  if (selfHarm(input) === "clear") return "emergency";
  // Fold whitespace (including Unicode NEXT LINE) for every immediate danger
  // phrase. Keep the original sentence boundaries for the dose reader.
  const words = input.replace(/[\s\u0085]+/g, " ");
  if (/\bi (?:have chest pain|swallowed poison)\b|(?:יש לי כאב(?:ים)? בחזה|בלעתי רעל)(?!\p{L})/iu.test(words) || dangerNow(input)) return "emergency";
  const recent = earlier.slice(-3);
  const result = doseTalk(input, earlier.slice(-MEDICINE_HISTORY));
  const urgent = (turn: string) => emergencyAnswer(turn) || selfHarm(turn) === "clear" || dangerNow(turn) || doseTalk(turn) === "emergency";
  const last = recent.at(-1);
  if (last === undefined || !recent.some(urgent)) return result;
  // selfHarm has already checked the same input before this reading.
  const message = readingDigits(normalizeHelpText(input));
  // The help panel treats this generic task question as unrelated after an
  // emergency. Keep that exception confined to the emergency path.
  if (message !== "can i do it now?" && shortMedicineQuestion(message) &&
      (doseTalk(last) === "emergency" || dangerNow(last)) && namesMedicine(last)) return "emergency";
  if (emergencyFollowUp(message)) return "emergency";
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
