export const en = {
  "count.one": "{done} of 1 task done",
  "count.many": "{done} of {total} tasks done",
  "count.none": "No tasks yet",
  "open": "Open project: {name}",
  "open.short": "Open project",
  "board": "Open board: {name}",
  "board.short": "Open board",
  "status.idea": "Idea",
  "status.active": "Active",
  "status.paused": "Paused",
  "status.done": "Done",
  "empty.title": "No projects yet.",
  "empty.body": "Start with one project and add a task when you're ready.",
  "empty.action": "Start a first project",
  "filtered.title": "No projects with this filter.",
  "filtered.body": "Your other projects are still here.",
  "filtered.action": "Show all projects",
  "loading": "Loading your projects",
  "error.title": "Projects couldn't load.",
  "error.body": "Your data is safe. Try again in a moment.",
  "error.action": "Try again",
  "offline": "You're offline. Reconnect to load updates.",
  "disabled.title": "Project links are unavailable here.",
  "gallery.title": "Projects preview",
  "gallery.state": "Preview state",
  "gallery.default": "Projects",
  "gallery.empty": "Empty",
  "gallery.loading": "Loading",
  "gallery.error": "Error",
  "gallery.disabled": "Disabled",
  "gallery.overflow": "Long name",
  "gallery.offline": "Offline",
  "gallery.feedback": "Action: {action}",
} as const;

export const he = en;

export type Kb08Key = keyof typeof en;
export type Kb08Lang = "en" | "he";

export function translateKb08(lang: Kb08Lang, key: Kb08Key, values: Record<string, string | number> = {}) {
  const template = en[key];
  return template.replace(/\{(\w+)\}/g, (_match, field: string) => String(values[field] ?? ""));
}
