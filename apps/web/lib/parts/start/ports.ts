import { fail, failureCodes, type Fields } from "../../insforge/flow/contract";
import { type Key, type Sheet, type Snapshot, valid } from "./model";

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
  const port = mounted.get(account);
  if (port) {
    if (!save) result.existing = { ...port.existing(), ...result.existing };
    port.saved(!!result.sheet);
  }
  return result;
}

// The skills part owns private answers, files, consent and suggestions.
export interface Skills {
  open(choice: string): void;
}
export function coachSkills(openCoach: () => void): Skills {
  return {
    open(choice) {
      if (choice !== "Everyday questions" && choice !== "Bring my own report") return;
      // Only the explicit review button can open skills. No answer or file is forwarded.
      if (process.env.NEXT_PUBLIC_TEMPO_PART_SKILLS === "1" &&
          !window.dispatchEvent(new Event("tempo:open-skills", { cancelable: true }))) return;
      openCoach();
    },
  };
}
export interface SettingsPort {
  existing(): Partial<Record<Key, string>>;
}
// The Door and the dialog read independently. Bind only the mounted account,
// and merge its preferences into the authenticated snapshot on each read.
type Mounted = SettingsPort & { saved: (present: boolean) => void };
const mounted = new Map<string, Mounted>();
export function connectSettings(account: string, prefs: Fields["user_preferences"], saved: Mounted["saved"]) {
  const port = { ...settingsFor(prefs), saved };
  mounted.set(account, port);
  return () => {
    if (mounted.get(account) === port) mounted.delete(account);
  };
}

export function settingsFor(prefs: Fields["user_preferences"]): SettingsPort {
  return {
    existing() {
      const values: Partial<Record<Key, string>> = {};
      if (prefs.tempoMode)
        values.mode = { simple: "Simple", standard: "Standard", advanced: "Advanced" }[prefs.tempoMode];
      if (prefs.largerType != null || prefs.friendlyLetters != null)
        values.look = prefs.friendlyLetters ? "Bigger with easier letters" : prefs.largerType ? "Bigger" : "Normal";
      if (prefs.lessMotion != null || prefs.saveSound != null)
        values.motion = prefs.lessMotion
          ? (prefs.saveSound ? "Still with sounds" : "Still and quiet")
          : (prefs.saveSound ? "Like my device, sounds on" : "Like my device, sounds off");
      if (prefs.inAppNotifications === false) values.first = "No";
      return values;
    },
  };
}

// The existing dialog imports this name. Its account choices arrive in Snapshot.existing.
export const exampleSettings = settingsFor({});

export interface Welcome {
  tour(): void;
}
export const welcome: Welcome = {
  tour() {
    document.querySelector<HTMLButtonElement>("[data-welcome] > button")?.click();
  },
};
