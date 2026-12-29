import { artifact, checked, type Block, type Kind, type Source } from "./definition";

export const labels: Record<Source, string> = {
  open: "Open tasks",
  today: "On today’s list",
  week: "This week’s tasks",
  late: "Tasks to revisit",
  minutes: "Focus minutes · last 7 days",
  habits: "Habits today",
  checks: "Check-ins · last 7 days",
  projects: "Projects",
  goals: "Goals",
  energy: "Energy needed",
  events: "Next 7 days",
  approvals: "Needs you",
  agents: "Agents at work",
  notes: "Latest notes",
  artifacts: "Saved chat cards",
  cards: "Study cards",
  launch: "Launch tasks",
};
export const kinds: Record<Kind, string> = {
  number: "Number",
  list: "List",
  checklist: "Checklist",
  progress: "Progress",
  chart: "Chart",
  timeline: "Timeline",
  calendar: "Calendar",
  needs: "Needs you",
  agent: "Agent",
  note: "Note",
  artifact: "Chat card",
};
export const words = {
  external: "Agent suggestion",
  title: "Dashboards",
  stats: "Other insights",
  copy: "Make a copy",
  edit: "Edit",
  undo: "Undo",
  remove: "Remove",
  up: "Move up",
  down: "Move down",
  add: "Add block",
  save: "Save dashboard",
  discard: "Cancel",
  name: "Name",
  purpose: "Purpose",
  layout: "Layout",
  stack: "One column",
  columns: "Two columns",
  choose: "Choose a dashboard",
  select: "Block",
  delete: "Delete dashboard",
  restore: "Undo delete",
  empty: "Nothing here yet.",
  allDay: "All day",
  review: "Review",
  more: "See all",
  done: "done",
  error: "Some items couldn’t load.",
  retry: "Try again",
  invalid: "Use short, plain words for the name and purpose.",
  offline: "Practice copies last until you leave this screen.",
  changed: "Dashboard saved.",
  undoSave: "Undo save",
  coach: "Ask the coach for a layout",
  suggested: "Coach suggestion",
  reject: "Decline",
  accept: "Accept and save",
  limit: "Items to show",
  preview: "Preview",
  none: "No decisions waiting.",
  undoChange: "Undo change",
  copied: (name: string) => name.slice(0, 53) + " copy",
};
export const steps: Record<Source, string> = {
  open: "Add a task",
  today: "Plan a task for today",
  week: "Plan this week",
  late: "Check your task dates",
  minutes: "Start a focus session",
  habits: "Choose a habit",
  checks: "Check in with a habit",
  projects: "Start a project",
  goals: "Set a goal",
  energy: "Give a task an energy level",
  events: "Add a calendar event",
  approvals: "Visit your rooms",
  agents: "Meet your agents",
  notes: "Write a note",
  artifacts: "Open chat",
  cards: "Make a study card",
  launch: "Add a task to a project named Launch",
};
function preset(name: string, purpose: string, ...blocks: ([Block["kind"], Source, number?] | Block)[]) {
  const d = checked({
    name,
    purpose,
    layout: "columns",
    blocks: blocks.map((entry) => {
      if (!Array.isArray(entry)) return entry;
      const [kind, source, limit = 5] = entry;
      return { kind, source, settings: { limit } };
    }),
  });
  if (!d) throw new Error(name);
  return d;
}
export const templates = [
  preset(
    "My day",
    "Pick one thing to start with.",
    ["checklist", "today"],
    ["timeline", "events"],
    ["progress", "habits"]
  ),
  preset(
    "My week",
    "See what fits around your plans.",
    ["calendar", "events"],
    ["progress", "week"],
    ["checklist", "week"]
  ),
  preset("One thing now", "Start with one open task before your next event.",
    ["checklist", "open", 1], ["timeline", "events", 1]),
  preset("Habits", "See what you’ve made time for.", ["progress", "habits"], ["chart", "checks"]),
  preset("Morning start", "Check your first appointment and choose a first task.",
    ["timeline", "events", 1], ["checklist", "today", 3], ["progress", "habits"]),
  preset("Energy and mood", "Check in, then find work that fits your energy.",
    artifact("mood"), ["list", "energy"], ["chart", "minutes"]),
  preset(
    "Agents at work",
    "Review decisions before checking in on your agents.",
    ["needs", "approvals"],
    ["agent", "agents"],
    ["artifact", "artifacts", 2]
  ),
  preset("Study week", "Review a few cards and plan the next study session.",
    ["list", "cards"], ["chart", "minutes"], ["calendar", "events"]),
  preset("Evening close", "Review today and carry unfinished work into tomorrow.",
    ["checklist", "today"], ["chart", "checks"], ["note", "notes", 1]),
  preset("Meeting preparation", "Check the agenda against your notes and goals.",
    ["timeline", "events", 3], ["note", "notes", 2], ["list", "goals"]),
  preset("Waiting for others", "Check agent updates and follow up on overdue tasks.",
    ["agent", "agents"], ["checklist", "late"], ["needs", "approvals"]),
  preset("A project", "Follow a launch from the task list to the next milestone.",
    ["progress", "launch"], ["checklist", "launch"], ["list", "projects"], ["timeline", "events"]),
];

export const accessWords = {
  title: "Outside agents",
  intro:
    "Access starts off. Choose a saved dashboard and a room agent. The token can read that layout and suggest changes. Your tasks, notes and chat stay private.",
  agent: "Room agent",
  issue: "Allow and copy token",
  revoke: "Revoke",
  copy: "Copy token",
  copied: "Token copied. Give it only to this agent.",
  unavailable: "Clipboard unavailable. Try copying again or revoke this token.",
  inactive: "Unavailable",
  empty: "No dashboard tokens are active.",
  first: "Save a copy and add an agent in Rooms to get started.",
  create: "New dashboard",
  change: "Change to",
  card: "Agent card",
  failed: "Couldn’t update access. Try again.",
  connected: "Allowed",
  review: "Review in Insights",
  pending: "Dashboard proposals",
};

export const gallery = {
  next: "Next dashboard",
  previous: "Previous dashboard",
  today: "Today",
  tomorrow: "Tomorrow",
  of: "of",
  weekProgress: "Week so far",
  launchProgress: "Launch progress",
  lateTasks: "One task to revisit",
  dailyFocus: "Minutes by day",
};
export function dayWords(d: string, today: string) {
  const away = (Date.parse(d) - Date.parse(today)) / 86400000;
  if (away === 0) return gallery.today;
  if (away === 1) return gallery.tomorrow;
  const date = new Date(d);
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    ...(away > 1 && away < 4
      ? { weekday: "long" }
      : { weekday: "short", day: "numeric", month: "long" }),
  }).format(date);
}
