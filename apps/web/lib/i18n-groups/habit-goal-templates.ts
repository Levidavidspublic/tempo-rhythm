export const en = {
  title: "Start with a habit or goal",
  hint: "Preview an outline, then choose it for an untouched draft. Edit anything before saving your own template.",
  preview: "Preview",
  cancel: "Close preview",
  choose: "Choose outline",
  locked: "Keep editing this draft. Outlines can only fill an untouched blank template.",
  pending: "Saving this draft. Outline selection is unavailable.",
  "habit.name": "Habit reflection",
  "habit.description": "A flexible outline for a small step, helpful support and reflection.",
  "habit.body": "## Intention\nWhat would make this habit useful?\n\n## Small step\n- [ ] Choose one manageable step.\n\n## Useful cue\nWhat moment could help you remember?\n\n## Support\nWhat could make starting easier?\n\n## Reflection\nWhat helped, and what would you adjust?",
  "goal.name": "Goal outline",
  "goal.description": "An editable outline for an outcome, next steps and a review.",
  "goal.body": "## Outcome\nWhat would you like to work toward?\n\n## Reason\nWhy does this matter to you?\n\n## Next step\n- [ ] Choose one manageable next step.\n\n## Milestones\nWhat small signs would show progress?\n\n## Review\nWhen would you like to reflect and adjust?",
} as const;

export const he = en;

export type HabitGoalLang = "en" | "he";
export type HabitGoalKey = keyof typeof en;
export type HabitGoalOutline = "habit" | "goal";
export type HabitGoalDraft = { name: string; description: string; body: string; periodType: "none" };
export const HABIT_GOAL_OUTLINES = ["habit", "goal"] as const;

export function habitGoalText(lang: HabitGoalLang, key: HabitGoalKey): string {
  return en[key];
}

export function habitGoalDraft(lang: HabitGoalLang, outline: HabitGoalOutline): HabitGoalDraft {
  return {
    name: habitGoalText(lang, `${outline}.name`),
    description: habitGoalText(lang, `${outline}.description`),
    body: habitGoalText(lang, `${outline}.body`),
    periodType: "none",
  };
}
