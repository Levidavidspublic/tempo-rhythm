import type { Screen } from "../../components/flow/routes";

export const catalogue = {
  today: {
    title: "Planned today",
    screen: "today",
    action: "Open Today",
    empty: "Choose a task for today.",
  },
  time: {
    title: "Time set aside",
    screen: "calendar",
    action: "Open Calendar",
    empty: "Your day has room for a focus block.",
  },
  habits: {
    title: "Habits",
    screen: "habits",
    action: "Open Habits",
    empty: "Start with one small habit.",
  },
  energy: {
    title: "Low energy tasks",
    screen: "energy",
    action: "Choose energy",
    empty: "Mark a task that feels light.",
  },
  study: {
    title: "Flashcards",
    screen: "study",
    action: "Study cards",
    empty: "Add a question to practise.",
  },
  projects: {
    title: "Projects",
    screen: "projects",
    action: "Open Projects",
    empty: "Give your first project a name.",
  },
  priority: {
    title: "High priority",
    screen: "priority",
    action: "Set priorities",
    empty: "Choose what matters most.",
  },
  jobs: {
    title: "Agent jobs",
    screen: "jobs",
    action: "Open Jobs",
    empty: "Give an agent a goal.",
  },
  review: {
    title: "Waiting for you",
    screen: "jobs",
    action: "Review jobs",
    empty: "No jobs need your answer.",
  },
} as const satisfies Record<
  string,
  { title: string; screen: Screen; action: string; empty: string }
>;

export type CardId = keyof typeof catalogue;
export const presets = {
  calm: { label: "A calm day", cards: ["today", "time", "habits"] },
  student: { label: "Student", cards: ["study", "today", "time"] },
  projects: { label: "Many projects", cards: ["projects", "priority", "today"] },
  energy: { label: "Habits and energy", cards: ["habits", "energy", "time"] },
  agents: { label: "Directing agents", cards: ["review", "jobs", "projects"] },
} as const satisfies Record<string, { label: string; cards: readonly CardId[] }>;

export type Preset = keyof typeof presets;

/** Untrusted layouts may only choose and order existing cards. */
export function parseCards(value: unknown): CardId[] | null {
  if (!Array.isArray(value) || !value.length || value.length > Object.keys(catalogue).length)
    return null;
  const cards: CardId[] = [];
  for (const id of value) {
    if (typeof id !== "string" || !Object.hasOwn(catalogue, id) || cards.includes(id as CardId))
      return null;
    cards.push(id as CardId);
  }
  return cards;
}
