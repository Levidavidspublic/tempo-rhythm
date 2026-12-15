import type { Lang } from "./i18n";
import { splitTempoFences } from "./markdown";

export const titles = {
  preferences: ["Preferences", "העדפות"],
  founder: ["Ask the founder", "שאלה למייסד"],
  modules: ["Modules", "מודולים"],
  preview: ["Module preview", "תצוגה מקדימה של מודול"],
  marketplace: ["Marketplace", "קטלוג תוספים"],
  plugin: ["Plugin details", "פרטי התוסף"],
  trial: ["Trial status", "מצב תקופת הניסיון"],
  family: ["Family plan", "מסלול משפחתי"],
  memory: ["Memory", "זיכרון"],
  importMemory: ["Import memory", "ייבוא זיכרונות"],
  billing: ["Plan and billing", "מסלול וחיוב"],
  search: ["Search", "חיפוש"],
  projects: ["Projects", "פרויקטים"],
  board: ["Project board", "לוח הפרויקט"],
  goals: ["Goals", "מטרות"],
  progress: ["Goal progress", "התקדמות במטרות"],
  task: ["Task details", "פרטי משימה"],
  reminders: ["Reminders", "תזכורות"],
  plan: ["Plan my day", "תכנון היום"],
  dump: ["Brain dump", "כל מה שבראש"],
  activity: ["Activity", "פעילות"],
  insights: ["Insights", "תובנות"],
  notifications: ["Notifications", "התראות"],
  alerts: ["Notification preferences", "העדפות התראות"],
  push: ["Push notifications", "התראות במכשיר"],
  daily: ["Daily note", "דף יומי"],
  weekly: ["Weekly page", "דף שבועי"],
  page: ["New page", "דף חדש"],
  builder: ["Template builder", "בניית תבנית"],
  sketch: ["Sketch a template", "טיוטת תבנית"],
  editor: ["Template editor", "עריכת תבנית"],
  run: ["Use a template", "שימוש בתבנית"],
  habits: ["Habit details", "פרטי הרגל"],
  history: ["Coach history", "שיחות קודמות"],
  profile: ["Profile", "פרופיל"],
  privacy: ["Privacy", "פרטיות"],
  study: ["Study", "למידה"],
} as const;
export function matchesBody(body: string, query: string) {
  return splitTempoFences(body).some((part) => {
    const text =
      part.kind === "text"
        ? part.source
        : part.info.type === "task"
          ? part.info.title
          : part.info.type === "template"
            ? part.info.name
            : "";
    return text.toLocaleLowerCase().includes(query);
  });
}

const activityLabels: Record<string, string> = {
  "Completed task": "המשימה הושלמה",
  "Updated task": "המשימה עודכנה",
  "Created note": "נוצר דף",
  "Updated note": "הדף עודכן",
  "Logged habit": "ההרגל תועד",
  ["Focused"]: "תועד זמן מיקוד",
  "Updated event": "האירוע עודכן",
  "Completed goal": "המטרה הושלמה",
  "Updated goal": "המטרה עודכנה",
};

type ActivityRow = { kind: string; action: string; title: string };

// The feed does not distinguish generated titles from identically named user content.
export function activityText(
  { kind, action, title }: ActivityRow,
  lang: Lang,
  fallbackConfirmed = false
) {
  if (lang === "en") return { action, title };
  if (!fallbackConfirmed) return { action: activityLabels[action] ?? action, title };
  if (kind === "note" && title === "Untitled note") title = "דף ללא שם";
  if (kind === "habit" && title === "Habit check-in") title = "תיעוד הרגל";
  if (kind === "focus" && title === "Focus session") title = "זמן מיקוד";
  return { action: activityLabels[action] ?? action, title };
}

// Restoring a block changes its activity timestamp, not its start time.
// listInRange accepts a maximum of 93 days and uses an exclusive end.
export function focusWindow(occurredAt: number) {
  const day = 86_400_000;
  const endMs = (Math.floor(occurredAt / day) + 1) * day;
  return { startMs: endMs - 93 * day, endMs };
}

export function focusTitle(
  item: ActivityRow & { id: string },
  blocks: readonly { _id: string; label?: string }[] | undefined
) {
  const block = blocks?.find((entry) => "focus:" + entry._id === item.id);
  // Earlier blocks can fall outside the only available query. Preserve the
  // exact original alongside the localized caption until we have provenance.
  if (!block) return { title: item.title, caption: activityText(item, "he", true).title };
  return { title: activityText(item, "he", !block.label).title };
}

type Project = { projectName?: string; projectId?: string };

export function projectSelection(
  tasks: readonly Project[],
  existing: Project | undefined,
  draft: string | undefined,
  selectedId: string | undefined
) {
  const projects = new Map<string, string>();
  for (const item of tasks) {
    if (item.projectId && (!projects.has(item.projectId) || item.projectName))
      projects.set(item.projectId, item.projectName || item.projectId);
  }
  const group = draft ?? existing?.projectName ?? existing?.projectId ?? "";
  const label = group.trim();
  const matching = Array.from(projects).filter(([, name]) => name === label);
  const projectId =
    draft === undefined
      ? existing?.projectId
      : !label
        ? undefined
        : (selectedId ?? (matching.length === 1 ? matching[0][0] : undefined));
  const ambiguous = draft !== undefined && !selectedId && matching.length > 1;
  const create = { projectName: label || undefined, projectId };
  // Convex distinguishes omitted (unchanged) from null (unassign).
  const update =
    draft === undefined ? {} : { projectName: label || null, projectId: projectId ?? null };
  return { projects, group, projectId, ambiguous, create, update };
}

// Zen sample data mirrors the web marketplace. The Expo bundle cannot import web routes.
export const categories = [
  ["All", "הכול"],
  ["Planning", "תכנון"],
  ["Coach", "אימון"],
  ["Learning", "למידה"],
  ["Habits", "הרגלים"],
  ["Wellbeing", "רווחה"],
  ["Other", "אחר"],
] as const;

// The Zen exports use sample listings; this static catalog never installs or executes software.
export const catalog = [
  {
    slug: "weekly-reset",
    name: ["Weekly reset", "פתיחת שבוע"],
    description: ["A Sunday pass over the week ahead.", "סקירה קצרה ביום ראשון לקראת השבוע הקרוב."],
    category: 1,
    installs: 1204,
    recent: 1,
    permissions: [
      ["Read your pages", "קריאת הדפים שלך"],
      ["Add to your Today", "הוספה לדף היום"],
      ["Schedule a repeating job", "תזמון פעולה חוזרת"],
      ["Make a network request", "שליחת בקשת רשת"],
    ],
  },
  {
    slug: "reading-log",
    name: ["Reading log", "יומן קריאה"],
    description: ["Keep a light list of what you read.", "רשימה קצרה של מה שקראתם."],
    category: 3,
    installs: 386,
    recent: 3,
    permissions: [],
  },
  {
    slug: "stand-up-notes",
    name: ["Stand-up notes", "סיכומי פגישה"],
    description: ["Three lines after each stand-up.", "שלוש שורות אחרי כל פגישת צוות."],
    category: 6,
    installs: 92,
    recent: 2,
    permissions: [],
  },
] as const;

export function listings(category: number, sort: "popular" | "recent") {
  return catalog
    .filter((item) => !category || item.category === category)
    .sort((a, b) => (sort === "popular" ? b.installs - a.installs : b.recent - a.recent));
}

export const founderEmail = "amit@tempoflow.app";

export function founderDraft(subject: string, message: string, priority: string) {
  const title = subject.replace(/[\r\n]+/g, " ").trim();
  if (!title || !message.trim() || title.length > 120) return null;
  return `mailto:${founderEmail}?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(message.trim() + "\r\n\r\n" + priority)}`;
}
