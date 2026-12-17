export const en = {
  "phrase.saving": "Saving this phrase…",
  "phrase.savingEarlier": "Finishing an earlier save. Your new words are still here.",
  "phrase.saved": "Phrase added to {label}.",
  "phrase.addedTo": "Phrase added to {label}.",
  "phrase.canEnable": "Phrase added to {label}. You can switch this nag on now.",
  "phrase.error": "That phrase did not save. Your words are still here. Try again.",
  "phrase.earlierError":
    "An earlier phrase for {label} did not save. Your newer words are still here.",
  "suggest.pending": "Looking for suggestions for {label}…",
  "gallery.title": "Phrase editing states",
  "gallery.controls": "Choose a phrase editing state",
  "gallery.default": "Ready",
  "gallery.empty": "No suggestions",
  "gallery.pending": "Pending",
  "gallery.success": "Saved",
  "gallery.error": "Error",
  "gallery.disabled": "Disabled",
  "gallery.overflow": "Long words",
} as const;

export const he = en;

export type Kb67Lang = "en" | "he";
export type Kb67Key = keyof typeof en;
export function kb67t(
  lang: Kb67Lang,
  key: Kb67Key,
  values?: Readonly<Record<string, string>>
): string {
  const message: string = en[key];
  return values ? message.replace(/\{(\w+)\}/g, (_, name: string) => values[name] ?? "") : message;
}
