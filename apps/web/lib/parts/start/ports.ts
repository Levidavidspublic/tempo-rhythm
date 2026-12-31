import { fail, failureCodes } from "../../insforge/flow/contract";
import { type Sheet, type Snapshot, valid } from "./model";

export async function exchange(
  account: string,
  save?: { revision: number; sheet: Sheet; day: string },
  readDay?: string
): Promise<Snapshot> {
  const response = await fetch("/api/flow/start", {
    method: "POST",
    cache: "no-store",
    keepalive: true,
    headers: { "content-type": "application/json", "x-tempo-session": "1" },
    body: JSON.stringify({ account, day: readDay, op: save ? "save" : "read", ...save }),
    signal: AbortSignal.timeout(20000),
  });
  const result = await response.json();
  if (!response.ok)
    return fail(failureCodes.find((code) => code === result?.error) ?? "unavailable");
  if (
    !Number.isSafeInteger(result?.revision) ||
    !(result.revision === 0 ? result.sheet === null : valid(result.sheet))
  )
    return fail("unavailable");
  return result;
}

// The skills part owns private answers, files, consent and suggestions.
export interface Skills {
  open(choice: string): void;
}
export function coachSkills(openCoach: () => void): Skills {
  return {
    open() {
      openCoach();
    },
  };
}
export interface SettingsPort {
  existing(): Partial<Record<import("./model").Key, string>>;
}
export const exampleSettings: SettingsPort = { existing: () => ({}) };

export interface Welcome {
  tour(): void;
}
export const welcome: Welcome = {
  tour() {
    document.querySelector<HTMLButtonElement>("[data-welcome] > button")?.click();
  },
};
