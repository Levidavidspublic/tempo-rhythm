export const en = {
  removed: "Note removed.",
  undo: "Undo",
  pending: "Undoing…",
  error: "That couldn't be undone. Try again before the Undo window ends.",
  retry: "Try Undo again",
  galleryTitle: "Note Undo",
  galleryNote: "Maya’s reading list: a few pages to read with Dana and Yoni.",
  removeNote: "Remove Maya’s note",
  endWindow: "End the Undo window",
} as const;

export const he = en;

export function kb64t(lang: "en" | "he", key: keyof typeof en): string {
  return en[key];
}
