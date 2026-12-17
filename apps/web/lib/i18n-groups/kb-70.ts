export const en = {
  pending: "Marking notifications as read…",
  "gallery.title": "Notification action preview",
  "gallery.states": "Preview state",
  "gallery.default": "Default",
  "gallery.pending": "Pending",
  "gallery.success": "Success",
  "gallery.error": "Error",
  "gallery.disabled": "Disabled",
  "gallery.empty": "Empty",
  "gallery.overflow": "Long title",
  "gallery.maya": "Maya shared an update",
  "gallery.mayaBody": "A short fictional notification for the preview.",
  "gallery.dana": "Dana has a reminder",
  "gallery.danaBody": "There is time to look at this later.",
  "gallery.yoni": "Yoni's account note",
  "gallery.yoniBody": "A fictional account message.",
  "gallery.longTitle": "Maya, Dana and Yoni shared a very long fictional notification title that needs to wrap on a narrow phone screen without hiding the action or pushing the page sideways",
} as const;

export const he = en;

export type Kb70Lang = "en" | "he";
export type Kb70Key = keyof typeof en;
export function translateKb70(lang: Kb70Lang, key: Kb70Key): string {
  return en[key];
}
