export const en = {
  switchDark: "Switch to dark mode",
  switchLight: "Switch to light mode",
  galleryTitle: "Landing theme control",
  galleryPreference: "Theme preference",
  galleryResolved: "Appearance",
  system: "System",
  light: "Light",
  dark: "Dark",
} as const;

export const he = en;

export type Kb73Key = keyof typeof en;
export function tKb73(lang: "en" | "he", key: Kb73Key): string {
  return en[key];
}
