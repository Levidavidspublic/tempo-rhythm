/**
 * /coach: the "Today's plan" card (components/coach-proposal/CoachProposalCard.tsx).
 * The tasks' own titles are the person's words and are never translated.
 */
export const en = {
  "cp.title": "Today’s plan",
  "cp.heading": "Your plan for today",
  "cp.loading": "Loading your plan.",
  "cp.plan": "Plan my day",
  "cp.retry": "Try again",
  "cp.accept": "Accept",
  "cp.notToday": "Not today",
  "cp.accepted": "Plan accepted. You can start with the first one.",
  "cp.rejected": "No problem. We can try again whenever.",
  "cp.empty": "Nothing to plan yet. Add a task or do a brain dump.",
  "cp.error": "That didn't work. Try again?",
  "cp.badDay": "Rough day? Keeping it light.",
  "cp.realism.ok": "This fits the time you have.",
  "cp.realism.tooMuch": "This is a lot for the time you have. Want fewer?",
  "cp.firstAction": "First, a 10-second action",
  // Counts: ".one" for exactly 1, ".many" ({n}) for every other number.
  "cp.today.one": "Today: 1 task",
  "cp.today.many": "Today: {n} tasks",
  "cp.lighter.one": "Lighter day: 1 task",
  "cp.lighter.many": "Lighter day: {n} tasks",
  "cp.next.one": "Next time: 1 task",
  "cp.next.many": "Next time: {n} tasks",
  // After a task's title; one form for every number.
  "cp.minutes": "({n} min)",
  // The 10-second actions, word for word as convex/lib/coachLoad.ts (TEN_SECOND_ACTIONS) stores them.
  "cp.action.breath": "Take one slow breath, then put your hand on the first thing you need.",
  "cp.action.water": "Stand up and drink a sip of water.",
  "cp.action.title": "Open the first task and read just its title.",
  "cp.action.jaw": "Unclench your jaw and drop your shoulders once.",
  "cp.action.desk": "Put one thing you do not need away from your desk.",
} as const;

export const he = en;
