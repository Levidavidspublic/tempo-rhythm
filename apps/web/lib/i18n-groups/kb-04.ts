export const en = {
  "kb04.end": "You're up to date with your journal.",
  "kb04.loading": "Loading more days…",
  "kb04.more": "Load more days",
  "kb04.empty": "No earlier days yet.",
  "kb04.error": "These days couldn't load. Try again.",
  "kb04.retry": "Try again",
  "kb04.galleryTitle": "Journal reading gallery",
  "kb04.default": "Entries",
  "kb04.emptyState": "Empty",
  "kb04.loadingState": "Loading",
  "kb04.errorState": "Error",
  "kb04.disabledState": "Disabled",
  "kb04.overflowState": "Long title",
} as const;

export const he = en;

export type Kb04Key = keyof typeof en;
export function kb04t(lang: "en" | "he", key: Kb04Key): string {
  return en[key];
}
