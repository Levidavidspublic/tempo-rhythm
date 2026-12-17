export const en = {
  "kb74.closeNavigation": "Close navigation",
  "kb74.galleryTitle": "Navigation and focus",
  "kb74.galleryHint": "Use the menu button, Ctrl K, or Ctrl J to open the real shell controls.",
  "kb74.switchLanguage": "Switch language",
  "kb74.switchTheme": "Switch theme",
} as const;

export const he = en;

export function kb74t(lang: "en" | "he", key: keyof typeof en): string {
  return en[key];
}
