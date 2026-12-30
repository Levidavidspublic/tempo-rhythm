import { DOSE_EN, DOSE_HE, LINES } from "../../ai/dose-lines";
import { reason } from "../../insforge/flow/contract";

export type Decision = "taken" | "later" | "skipped" | "unsure";
export type Schedule = { name: string; time: string; zone: string };
export type Slot = Schedule & {
  id: string;
  revision: number;
  day: string;
  paused: boolean;
  log: boolean;
  delay?: boolean;
  ring: boolean;
  background?: boolean;
  state: Decision | "seen" | "tomorrow" | "planned";
};
export type Entry = Schedule & { day: string; state: Decision; stamp: string; inferred: boolean };
export const occurrence = ({ id, day, revision }: Slot) => ({ id, day, revision });
export function safety(he: boolean) {
  const first = he ? DOSE_HE : DOSE_EN;
  return [first, LINES.dose[he ? 1 : 0].slice(first.length).trim()];
}
export { PUSH_LINE as neutral } from "../../reach/types";
export function problem(error: unknown) {
  switch (reason(error)) {
    case "session":
    case "approval":
    case "forbidden":
      return "You need an approved account. Sign in again.";
    case "conflict":
      return "That name and time are already saved. Check paused reminders too.";
    case "validation":
      return "Check the name and time. Later must be on the same day.";
    case "stale":
    case "missing":
      return "The record changed. Check the latest entry.";
    default:
      return "Tempo could not check the record. Connect and check again.";
  }
}

// A notification is only a neutral invitation to read the live record. No
// cached actions, medicine names, time, dose, account or deep link.
export interface Bell {
  show(): void;
}
export async function announce(
  slot: Slot,
  claim: (key: ReturnType<typeof occurrence>) => Promise<{ claimed: boolean }>,
  bell: Bell,
  current: () => boolean
) {
  if (!slot.ring || slot.paused || !["unsure", "later"].includes(slot.state)) return false;
  const { claimed } = await claim(occurrence(slot));
  if (!claimed || !current()) return false;
  bell.show();
  return true;
}
