import type { Lang } from "./i18n";
import { splitTempoFences } from "./markdown";

export const titles = {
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
  ["Focused"]: "זמן מיקוד",
  "Updated event": "האירוע עודכן",
  "Completed goal": "המטרה הושלמה",
  "Updated goal": "המטרה עודכנה",
};

type ActivityRow = { kind: string; action: string; title: string };

export function activityText({ kind, action, title }: ActivityRow, lang: Lang) {
  if (lang === "en") return { action, title };
  // Fallback strings are specific to the originating record type.
  if (kind === "note" && title === "Untitled note") title = "דף ללא שם";
  if (kind === "habit" && title === "Habit check-in") title = "תיעוד הרגל";
  if (kind === "focus" && title === "Focus session") title = "זמן מיקוד";
  return { action: activityLabels[action] ?? action, title };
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
