import type { Resource } from "@/lib/insforge/flow/contract";
import { validId } from "@/lib/insforge/flow/contract";
import { isoMonday } from "@/lib/insforge/flow/dates";

// Standalone browser bundles can load routes without Node globals.
const tutorEnabled = typeof process !== "undefined" && process.env.NEXT_PUBLIC_TEMPO_PART_TUTOR === "1";
const lectureEnabled = typeof process !== "undefined" && process.env.NEXT_PUBLIC_TEMPO_PART_LECTURE === "1";

const stats: Resource[] = ["tasks", "habits", "habit_check_ins", "notes", "goals", "focus_blocks"];
function route(path: string, en: string, he = en, ...read: Resource[]) {
  return { path, en, he, read };
}
// Standalone browser bundles also import these routes without Next's env substitution.
const workshopEnabled = (() => {
  try {
    return process.env.NEXT_PUBLIC_TEMPO_PART_WORKSHOP === "1";
  } catch {
    return false;
  }
})();

// Keep disabled destinations out of both the catalogue and beta navigation.
function tool<K extends string>(key: K, enabled: boolean, value: ReturnType<typeof route>) {
  return (enabled ? { [key]: value } : {}) as Record<K, typeof value>;
}
const browserEnv = typeof process !== "undefined";
export const searchEnabled = browserEnv && process.env.NEXT_PUBLIC_TEMPO_PART_SEARCH === "1";
const tools = {
  ...tool("lifeRooms", browserEnv && process.env.NEXT_PUBLIC_TEMPO_PART_ROOMS === "1",
    route("/rooms?life=1", "Life rooms", "חדרים לחיים")),
  ...tool("addons", browserEnv && process.env.NEXT_PUBLIC_TEMPO_PART_ADDONS === "1",
    route("/addons", "Add-ons", "תוספים", "templates", "notes")),
  ...tool("style", browserEnv && process.env.NEXT_PUBLIC_TEMPO_PART_STYLE === "1",
    route("/style", "Writing tools", "כלי כתיבה", "notes")),
  ...tool("play", browserEnv && process.env.NEXT_PUBLIC_TEMPO_PART_PLAY === "1",
    route("/play", "Play", "משחק", "tasks", "habits", "habit_check_ins", "focus_blocks")),
  ...tool("hobby", browserEnv && process.env.NEXT_PUBLIC_TEMPO_PART_HOBBY === "1",
    route("/hobby", "Start something new", "להתחיל משהו חדש", "goals", "habits", "tasks")),
  ...tool("local", browserEnv && process.env.NEXT_PUBLIC_TEMPO_PART_LOCAL === "1"
    && (process.env.NEXT_PUBLIC_TEMPO_SELF_HOST === "1" || process.env.NEXT_PUBLIC_TEMPO_DESKTOP === "1"),
    route("/local", "On this device", "במכשיר הזה")),
};
export const toolScreens = Object.keys(tools) as (keyof typeof tools)[];

export const routes = {
  signIn: route("/sign-in", "Sign in", "כניסה"),
  signUp: route("/sign-up", "Create account", "יצירת חשבון"),
  verify: route("/sign-in/verify", "Check your email", "בדיקת הדואר"),
  onboarding: route("/onboarding", "Make Tempo yours", "נעים להכיר"),
  ...(workshopEnabled
    ? { workshop: route("/workshop", "Workshop", "סדנה", "tasks", "calendar_events", "goals") }
    : {} as Record<"workshop", ReturnType<typeof route>>),
  today: route(
    "/today",
    "Today",
    "היום",
    "tasks",
    "calendar_events",
    "time_blocks",
    "habits",
    "habit_check_ins",
    "day_plans",
    "nags"
  ),
  dump: route("/brain-dump", "Brain dump", "כל מה שבראש"),
  daily: route("/daily-note", "Daily note", "דף יומי", "notes"),
  weekly: route("/week", "Weekly page", "דף שבועי", "notes"),
  plan: route(
    "/plan",
    "Plan my day",
    "תכנון היום",
    "tasks",
    "habits",
    "calendar_events",
    "time_blocks",
    "day_plans"
  ),
  calendar: route("/calendar", "Calendar", "לוח שנה", "calendar_events", "time_blocks"),
  tasks: route("/tasks", "Tasks", "משימות", "tasks", "notes"),
  priority: route("/tasks/priority", "Priority", "עדיפות", "tasks"),
  energy: route("/tasks/energy", "Energy", "אנרגיה", "tasks"),
  checklists: route("/tasks/checklists", "Checklists", "רשימות בדיקה", "tasks"),
  projects: route("/projects", "Projects", "פרויקטים", "notes", "tasks"),
  project: route("/projects/:id", "Project", "פרויקט", "notes", "tasks"),
  board: route("/projects/:id/kanban", "Project board", "לוח הפרויקט", "notes", "tasks"),
  notes: route("/notes", "Notes", "דפים", "notes"),
  newPage: route("/notes/new", "New page", "דף חדש", "templates", "flow_items"),
  page: route("/notes/:id", "Page", "דף", "notes"),
  journal: route("/journal", "Journal", "יומן", "notes"),
  templates: route("/templates", "Templates", "תבניות", "templates", "flow_items"),
  builder: route("/templates/builder", "Template builder", "בניית תבנית"),
  sketch: route("/templates/sketch", "Sketch a template", "טיוטת תבנית"),
  editor: route("/templates/editor/:id", "Edit template", "עריכת תבנית", "templates"),
  run: route("/templates/run/:id", "Use a template", "שימוש בתבנית", "templates", "flow_items"),
  habits: route("/habits", "Habits", "הרגלים", "habits", "habit_check_ins"),
  habit: route("/habits/:id", "Habit details", "פרטי הרגל", "habits", "habit_check_ins"),
  routines: route("/routines", "Routines", "שגרות", "flow_items"),
  routine: route("/routines/:id", "Routine", "שגרה", "flow_items"),
  goals: route("/goals", "Goals", "מטרות", "goals"),
  goal: route("/goals/:id", "Goal", "מטרה", "goals"),
  progress: route("/goals/progress", "Goal progress", "התקדמות במטרות", "goals"),
  beside: route("/focus", "Work beside me", "לעבוד יחד", "notes"),
  tracking: route("/tracking", "Focus & time", "מיקוד וזמן", "focus_blocks", "tasks"),
  movement: route("/movement", "Movement", "תנועה"),
  breathwork: route("/breathwork", "Breathwork", "תרגול נשימה"),
  insights: route("/insights", "Insights", "תובנות", ...stats),
  activity: route("/activity", "Activity", "פעילות", ...stats),
  coach: route("/coach", "Coach", "אימון", "coach_settings"),
  chat: route("/chat", "Chat"),
  jobs: route("/jobs", "Jobs"),
  rooms: route("/rooms", "Rooms"),
  room: route("/rooms/:id", "Room"),
  needsYou: route("/needs-you", "Needs you"),
  agentMap: route("/agents", "Who is doing what"),
  guide: route("/guide", "Guide"),
  history: route("/history", "Coach history", "שיחות קודמות", "conversations", "messages"),
  memory: route("/settings/memory", "Memory", "זיכרון", "memories"),
  importMemory: route("/settings/memory/import", "Import memory", "ייבוא זיכרונות", "memories"),
  nags: route("/settings/nags", "Reminders", "תזכורות", "nags"),
  modules: route("/modules", "Modules", "מודולים", "flow_items"),
  preview: route("/modules/preview/:id", "Module preview", "תצוגה מקדימה של מודול", "flow_items"),
  marketplace: route("/marketplace", "Marketplace", "קטלוג תוספים"),
  plugin: route("/marketplace/:id", "Plugin details", "פרטי התוסף"),
  ...((tutorEnabled
    ? { tutor: route("/tutor", "Live tutor", "מורה אישי", "notes") }
    : {}) as { tutor: ReturnType<typeof route> }),
  study: route("/study", "Study", "למידה", "flow_items"),
  search: route("/search", "Search", "חיפוש", "notes", "tasks"),
  ...tools,
  command: route("/command", "All destinations", "כל היעדים"),
  empty: route("/empty-states", "Getting started", "צעדים ראשונים"),
  notifications: route("/notifications", "Notifications", "התראות", "notifications"),
  settings: route("/settings", "Settings", "הגדרות"),
  profile: route("/settings/profile", "Profile", "פרופיל"),
  preferences: route("/settings/preferences", "Preferences", "העדפות"),
  aiKeys: route("/settings/ai-keys", "Who answers?", "מי עונה?"),
  integrations: route("/settings/integrations", "Integrations", "חיבורים"),
  privacy: route("/settings/privacy", "Privacy", "פרטיות"),
  founder: route("/ask-founder", "Ask the founder", "שאלה למייסד"),
  billing: route("/billing", "Plan and billing", "מסלול וחיוב"),
  trial: route("/billing/trial-end", "Trial status", "מצב תקופת הניסיון"),
  approvals: route("/admin/approvals", "Approvals", "אישור חשבונות"),
};
export type Screen = keyof typeof routes;
// Standalone browser bundles can load this catalogue without a process global.
export const calmEnabled = typeof process !== "undefined" && process.env.NEXT_PUBLIC_TEMPO_PART_CALM === "1";
export const focusEnabled = typeof process !== "undefined" && process.env.NEXT_PUBLIC_TEMPO_PART_FOCUS === "1";

// Keep the route catalogue and its old search terms stable across menu renames.
const names: Partial<Record<Screen, string>> = {
  notifications: "Inbox",
  notes: "Pages",
  rooms: "Agent rooms",
  needsYou: "Needs your yes",
  command: "More",
  ...(calmEnabled ? { breathwork: "Calm and breathing" } : {}),
};
export const screenName = (key: Screen) => names[key] ?? routes[key].en;
export const screens = (Object.keys(routes) as Screen[]).filter(key => key !== "beside" || focusEnabled);
export const isAuth = (s: Screen) => s === "signIn" || s === "signUp" || s === "verify";
export function resolve(path: string) {
  if (typeof process !== "undefined" && process.env.NEXT_PUBLIC_TEMPO_PART_GAMES === "1" && path === "/study/games")
    return { screen: "study" as Screen, id: "games", valid: true };
  if (lectureEnabled && path === "/study/lecture")
    return { screen: "study" as Screen, id: "lecture", valid: true };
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
  ...(workshopEnabled ? ["workshop" as const] : []),
  "onboarding",
  "today",
  "dump",
  "daily",
  "weekly",
  "plan",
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
  ...(focusEnabled ? ["beside" as const] : []),
  "tracking",
  "movement",
  "breathwork",
  "insights",
  "activity",
  "coach",
  "chat",
  "jobs",
  "rooms",
  "room",
  "needsYou",
  "agentMap",
  "guide",
  "history",
  "memory",
  "importMemory",
  "nags",
  "modules",
  "preview",
  "marketplace",
  "plugin",
  ...(tutorEnabled ? ["tutor" as Screen] : []),
  "study",
  "search",
  ...toolScreens,
  "command",
  "empty",
  "notifications",
  "settings",
  "profile",
  "preferences",
  "aiKeys",
  "integrations",
  "privacy",
  "founder",
]);

export function betaRoute(path: string) {
  const match = resolve(path);
  // The admin's screen is not a beta screen: the proxy asks for a proven admin first.
  if (!match?.valid || !(betaScreens.has(match.screen) || match.screen === "approvals")) return null;
  const canonical = routes[match.screen].path.replace(":id", match.id);
  if (
    path === canonical ||
    (match.screen === "study" && match.id === "games") ||
    (match.screen === "study" && match.id === "lecture" && path === "/study/lecture") ||
    (match.screen === "page" && path === `/p/${match.id}`) ||
    (match.screen === "weekly" && path === `/week/${match.id}`)
  )
    return match;
  return null;
}
