import type { Lang } from "@/lib/i18n";

export const en = {
  showing: "Showing",
  of: "of",
  more: "Show older",
  end: "All currently available activity is shown.",
  galleryControls: "Activity examples",
  galleryItems: "items",
  galleryInsert: "New activity arrived",
  galleryError: "Error example",
  galleryErrorBody: "Activity is unavailable right now.",
  galleryEmpty: "No recent activity",
  galleryEmptyBody: "Recent changes will appear here.",
  galleryRegion: "Recent activity",
} as const;

export const he = en;

export const activityCopy: Record<Lang, Record<keyof typeof en, string>> = { en, he };
