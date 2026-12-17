export const en = {
  "task.complete": "Mark done",
  "task.reopen": "Reopen",
  "task.completeNamed": "Mark done: {title}",
  "task.reopenNamed": "Reopen {title}",
  "rename.pending": "Saving project name…",
  "rename.saved": "Project name saved.",
  "rename.error": "Couldn't save the name. Your text is still here. Try again.",
  "firstTask": "Add a first task to keep this project name.",
  "gallery.title": "Project details",
  "gallery.state": "View state",
  "gallery.default": "Tasks",
  "gallery.empty": "Empty",
  "gallery.loading": "Loading",
  "gallery.error": "Error",
  "gallery.disabled": "Disabled",
  "gallery.overflow": "Long title",
  "gallery.add": "Add task",
  "gallery.cancel": "Cancel",
  "gallery.taskLabel": "Task name",
  "gallery.projectLabel": "Project name",
  "gallery.initialProject": "Maya's project",
  "gallery.initialTask": "Plan with Dana",
  "gallery.longText": "Yoni Dana Maya ",
  "gallery.loadingText": "Loading tasks…",
  "gallery.emptyText": "No tasks yet. Add one when you're ready.",
  "gallery.errorText": "Tasks didn't load. Try again.",
  "gallery.retry": "Try again",
} as const;

export const he = en;

export type Kb09Key = keyof typeof en;
export function kb09t(lang: "en" | "he", key: Kb09Key, values?: { title?: string }): string {
  const template: string = en[key];
  const title = values?.title;
  return title === undefined ? template : template.replace("{title}", () => title);
}
