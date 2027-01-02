import { conversationRoute, emergencyAnswer } from "@/lib/ai/crisis";
import { MEDICINE_LINES, medicineWords, saysMedicine } from "@/lib/ai/dose";
import { LINES } from "@/lib/ai/dose-lines";
import { findDanger } from "@/lib/ai/help-scan";

const fixed = [MEDICINE_LINES, ...Object.values(LINES).flat()].filter((line) => line.length > 20);
const holdsFixed = (text: string) => fixed.some((line) => text.includes(line));

/** The fixed answer for danger or medicine, by the checks that exist. Null: an ordinary question. */
export const fixedAnswer = (words: string, earlier: readonly string[] = []) =>
  conversationRoute(words, earlier).own ?? (saysMedicine(words) ? LINES.any[/[א-ת]/.test(words) ? 1 : 0] : null);
/** An answer beside which no figure stands. */
export const standsAlone = (answer: string) =>
  emergencyAnswer(answer) || holdsFixed(answer) || medicineWords(answer) !== answer;

/** Help numbers or a medicine line on the page itself, outside the figure's own card. */
export function helpOnPage(): boolean {
  let precaution = false;
  for (const link of document.querySelectorAll('a[href^="tel:"]')) {
    if (link.closest("[data-guide]") || !link.getClientRects().length || getComputedStyle(link).visibility === "hidden") continue;
    // The row beside a field also stands there for a moment while the word lists load. Its field decides.
    if (!link.closest("[data-writing-contacts]")) return true;
    precaution = true;
  }
  if (precaution) for (const field of document.querySelectorAll<HTMLElement>("textarea, input:not([type=password]), [contenteditable=true]")) {
    const words = (field as HTMLInputElement).value ?? field.textContent ?? "";
    if (words.trim() && !field.closest("[data-guide]") && findDanger(words)) return true;
  }
  const last = [...document.querySelectorAll(".tp-msg[data-role=assistant]")].at(-1);
  return !!last && last.getClientRects().length > 0 && holdsFixed(last.textContent ?? "");
}
