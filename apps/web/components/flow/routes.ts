import type { Resource } from "@/lib/insforge/flow/contract";
import { validId } from "@/lib/insforge/flow/contract";
import { isoMonday } from "@/lib/insforge/flow/dates";

const stats: Resource[] = ["tasks", "habits", "habit_check_ins", "notes", "goals", "focus_blocks"];
function route(path: string, en: string, ...read: Resource[]) {
  return { path, en, read };
}
export const routes = {
  signIn: route("/sign-in", "Sign in"),
  signUp: route("/sign-up", "Create account"),
  verify: route("/sign-in/verify", "Check your email"),
  onboarding: route("/onboarding", "Make Tempo yours"),
  today: route("/today", "Today", "tasks", "calendar_events", "time_blocks", "habits", "habit_check_ins", "day_plans", "nags"),
  dump: route("/brain-dump", "Brain dump"),
  daily: route("/daily-note", "Daily note", "notes"),
  weekly: route("/week", "Weekly page", "notes"),
  plan: route("/plan", "Plan my day", "tasks", "habits", "calendar_events", "time_blocks", "day_plans"),
  calendar: route("/calendar", "Calendar", "calendar_events", "time_blocks"),
  tasks: route("/tasks", "Tasks", "tasks", "notes"),
  priority: route("/tasks/priority", "Priority", "tasks"),
  energy: route("/tasks/energy", "Energy", "tasks"),
  checklists: route("/tasks/checklists", "Checklists", "tasks"),
  projects: route("/projects", "Projects", "notes", "tasks"),
  project: route("/projects/:id", "Project", "notes", "tasks"),
  board: route("/projects/:id/kanban", "Project board", "notes", "tasks"),
  notes: route("/notes", "Notes", "notes"),
  newPage: route("/notes/new", "New page", "templates", "flow_items"),
  page: route("/notes/:id", "Page", "notes"),
  journal: route("/journal", "Journal", "notes"),
  templates: route("/templates", "Templates", "templates", "flow_items"),
  builder: route("/templates/builder", "Template builder"),
  sketch: route("/templates/sketch", "Sketch a template"),
  editor: route("/templates/editor/:id", "Edit template", "templates"),
  run: route("/templates/run/:id", "Use a template", "templates", "flow_items"),
  habits: route("/habits", "Habits", "habits", "habit_check_ins"),
  habit: route("/habits/:id", "Habit details", "habits", "habit_check_ins"),
  routines: route("/routines", "Routines", "flow_items"),
  routine: route("/routines/:id", "Routine", "flow_items"),
  goals: route("/goals", "Goals", "goals"),
  goal: route("/goals/:id", "Goal", "goals"),
  progress: route("/goals/progress", "Goal progress", "goals"),
  tracking: route("/tracking", "Focus & time", "focus_blocks", "tasks"),
  movement: route("/movement", "Movement"),
  breathwork: route("/breathwork", "Breathwork"),
  insights: route("/insights", "Insights", ...stats),
  activity: route("/activity", "Activity", ...stats),
  coach: route("/coach", "Coach", "coach_settings"),
  history: route("/history", "Coach history", "conversations", "messages"),
  memory: route("/settings/memory", "Memory", "memories"),
  importMemory: route("/settings/memory/import", "Import memory", "memories"),
  nags: route("/settings/nags", "Reminders", "nags"),
  modules: route("/modules", "Modules", "flow_items"),
  preview: route("/modules/preview/:id", "Module preview", "flow_items"),
  marketplace: route("/marketplace", "Marketplace"),
  plugin: route("/marketplace/:id", "Plugin details"),
  study: route("/study", "Study", "flow_items"),
  search: route("/search", "Search", "notes", "tasks"),
  command: route("/command", "All destinations"),
  empty: route("/empty-states", "Getting started"),
  notifications: route("/notifications", "Notifications", "notifications"),
  settings: route("/settings", "Settings"),
  profile: route("/settings/profile", "Profile"),
  preferences: route("/settings/preferences", "Preferences"),
  integrations: route("/settings/integrations", "Integrations"),
  privacy: route("/settings/privacy", "Privacy"),
  founder: route("/ask-founder", "Ask the founder"),
  billing: route("/billing", "Plan and billing"),
  trial: route("/billing/trial-end", "Trial status"),
  approvals: route("/admin/approvals", "Approvals"),
};
export type Screen = keyof typeof routes;
export const screens = Object.keys(routes) as Screen[];
export const isAuth = (s: Screen) => s === "signIn" || s === "signUp" || s === "verify";
export function resolve(path: string) {
  const normalized = path.replace(/^\/p\//, "/notes/");
  if (normalized.startsWith("/week/")) {
    const id = normalized.slice(6);
    return { screen: "weekly" as Screen, id, valid: !!isoMonday(id) };
  }
  const exact = screens.find((key) => routes[key].path === path && !path.includes(":"));
  if (exact) return { screen: exact, id: "", valid: true };
  for (const screen of screens) {
    const pattern = routes[screen].path;
    if (!pattern.includes(":")) continue;
    const id = new RegExp(`^${pattern.replace(":id", "([^/]+)")}$`).exec(normalized)?.[1];
    if (id)
      return {
        screen,
        id,
        valid:
          validId(id) ||
          (screen === "plugin" && /^[a-z-]+$/.test(id)) ||
          (screen === "run" && ["daily", "weekly", "reflection"].includes(id)),
      };
  }
  return null;
}
export function destination(path: string | null, admin = false) {
  if (!path) return "/today";
  const match = resolve(path);
  return match?.valid &&
    !isAuth(match.screen) &&
    match.screen !== "onboarding" &&
    (admin || match.screen !== "approvals")
    ? path
    : "/today";
}

// Opt in by screen so future app routes stay closed until reviewed for beta.
export const betaScreens = new Set<Screen>([
  "onboarding",
  "today",
  "dump",
  "daily",
  "weekly",
  "calendar",
  "tasks",
  "priority",
  "energy",
  "checklists",
  "projects",
  "project",
  "board",
  "notes",
  "newPage",
  "page",
  "journal",
  "templates",
  "builder",
  "sketch",
  "editor",
  "run",
  "habits",
  "habit",
  "routines",
  "routine",
  "goals",
  "goal",
  "progress",
  "tracking",
  "movement",
  "breathwork",
  "insights",
  "activity",
  "coach",
  "history",
  "memory",
  "importMemory",
  "nags",
  "modules",
  "preview",
  "marketplace",
  "plugin",
  "study",
  "search",
  "command",
  "empty",
  "notifications",
  "settings",
  "profile",
  "preferences",
  "integrations",
  "privacy",
  "founder",
]);

export function betaRoute(path: string) {
  const match = resolve(path);
  if (!match?.valid || !betaScreens.has(match.screen)) return null;
  const canonical = routes[match.screen].path.replace(":id", match.id);
  if (
    path === canonical ||
    (match.screen === "page" && path === `/p/${match.id}`) ||
    (match.screen === "weekly" && path === `/week/${match.id}`)
  )
    return match;
  return null;
}
