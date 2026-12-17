type Kb59Copy = {
  saving: string;
  error: string;
  galleryTitle: string;
  galleryBody: string;
  nextSave: string;
  success: string;
  showError: string;
  stored: string;
};

export const kb59Copy: Record<"en" | "he", Kb59Copy> = {
  en: {
    saving: "Saving this choice… You can change it again.",
    error:
      "This choice could not be saved. The stored choice is shown. Change the switch to try again.",
    galleryTitle: "Coach web search",
    galleryBody: "Choose how the next save responds, then change the switch.",
    nextSave: "Next save",
    success: "Save succeeds",
    showError: "Show save error",
    stored: "Stored choice:",
  },
  get he() { return this.en; },
};
