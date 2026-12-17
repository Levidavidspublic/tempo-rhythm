type Kb61Copy = {
  saving: string;
  closing: string;
  error: string;
  retry: string;
  galleryTitle: string;
  galleryOpen: string;
  galleryNext: string;
  gallerySuccess: string;
  galleryError: string;
  gallerySaved: string;
};

export const kb61Copy: Record<"en" | "he", Kb61Copy> = {
  en: {
    saving: "Saving habit…",
    closing: "Closing this sheet does not cancel the save.",
    error: "Could not save the habit. Your draft is still here. Try saving again.",
    retry: "Try saving again",
    galleryTitle: "Habit sheet",
    galleryOpen: "Open habit sheet",
    galleryNext: "Next save",
    gallerySuccess: "Save succeeds",
    galleryError: "Show save error",
    gallerySaved: "Habits saved",
  },
  get he() { return this.en; },
};
