export const en = {
  "kb07.range": "{start} – {end}",
  "kb07.table.show": "Show weekly values",
  "kb07.table.week": "Week starting",
  "kb07.table.steps": "Small steps done",
  "kb07.table.empty": "There are no weeks to show yet.",
  "kb07.gallery.title": "Goal progress states",
  "kb07.gallery.default": "Progress",
  "kb07.gallery.empty": "No steps yet",
  "kb07.gallery.loading": "Loading",
  "kb07.gallery.error": "Error",
  "kb07.gallery.disabled": "Unavailable",
  "kb07.gallery.overflow": "More weeks",
  "kb07.gallery.retry": "Try again",
  "kb07.gallery.errorText": "Couldn't load progress. Your data is safe.",
  "kb07.gallery.loadingText": "Loading your progress…",
  "kb07.gallery.disabledText": "Progress is unavailable right now.",
  "kb07.gallery.range4": "4 weeks",
  "kb07.gallery.range8": "8 weeks",
} as const;

export const he = en;

export type Kb07Key = keyof typeof en;
export type Kb07Lang = "en" | "he";

export function translateKb07(lang: Kb07Lang, key: Kb07Key, values: Record<string, string> = {}): string {
  const template: string = en[key];
  return template.replace(/\{(\w+)\}/g, (_, name: string) => values[name] ?? `{${name}}`);
}
