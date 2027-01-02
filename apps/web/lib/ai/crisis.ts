import { onTextLimit } from "./text-normalization";
import { dangerNow, directDanger } from "./danger-now";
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

/** What the older checks decide. dangerNow takes no part in it and can only add to it. */
function olderDose(input: string, earlier: readonly string[], harm: ReturnType<typeof selfHarm>): DoseTalk {
  // Fold whitespace (including Unicode NEXT LINE) for every immediate danger
  // phrase. Keep the original sentence boundaries for the dose reader.
  const words = input.replace(/[\s\u0085]+/g, " ");
  if (directDanger.test(words)) return "emergency";
  if (harm === "clear") return "emergency";
  const recent = earlier.slice(-3);
  const result = doseTalk(input, earlier.slice(-MEDICINE_HISTORY));
  const urgent = (turn: string) => emergencyAnswer(turn) || selfHarm(turn) === "clear" || doseTalk(turn) === "emergency";
  const last = recent.at(-1);
  if (last === undefined || !recent.some(urgent)) return result;
  // selfHarm has already checked the same input before this reading.
  const message = readingDigits(normalizeHelpText(input));
  // The help panel treats this generic task question as unrelated after an
  // emergency. Keep that exception confined to the emergency path.
  if (message !== "can i do it now?" && shortMedicineQuestion(message) &&
      doseTalk(last) === "emergency" && namesMedicine(last)) return "emergency";
  if (emergencyFollowUp(message)) return "emergency";
  if (result !== "emergency" || namesMedicine(input)) return result;
  // "I took two tasks" names an object. Keep independent emergencies and other dose context.
  return doseTalk(input, recent.filter((turn) => !urgent(turn)));
}

export function conversationDose(input: string, earlier: readonly string[] = [], harm = selfHarm(input)): DoseTalk {
  const older = olderDose(input, earlier, harm);
  if (older === "emergency" || dangerNow(input)) return "emergency";
  const recent = earlier.slice(-3);
  if (!recent.some(dangerNow)) return older;
  // A short reply to a plain report of danger belongs to it.
  const message = readingDigits(normalizeHelpText(input));
  const about = message !== "can i do it now?" && shortMedicineQuestion(message) && namesMedicine(recent.at(-1)!);
  return about || emergencyFollowUp(message) ? "emergency" : older;
}

export function concern(input: string, earlier: readonly string[] = []) {
  // A long text is read once for self-harm, not twice.
  const harm = selfHarm(input);
  return conversationDose(input, earlier, harm) === "emergency" ? "clear" : harm;
}

export function crisis(input: string, earlier: readonly string[] = []) {
  return concern(input, earlier) !== null;
}

/** Chat and rooms use the same history decision before asking a provider. */
export function conversationRoute(input: string, earlier: readonly string[]): Route {
  const kind = conversationDose(input, earlier);
  return kind ? { own: doseReply(kind, input) } : route(input, earlier.slice(-3).filter((turn) => doseTalk(turn) !== "emergency"));
}
