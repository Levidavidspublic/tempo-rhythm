/**
 * /templates: the built-in (starter) template cards (components/templates-library/TemplateCard.tsx).
 * Keyed by the starter's id (convex/lib/templateCatalog.ts, STARTER_TEMPLATES): "starter:daily-page"
 * has st.daily-page.name, st.daily-page.desc and one st.daily-page.h.* key per outline heading.
 * The English is word for word the catalog's, so English reads exactly as before.
 * Pages made from a starter keep the catalog's English body; only the card reads in the app language.
 */
export const en = {
  "st.daily-page.name": "Daily page",
  "st.daily-page.desc": "A short outline for one day.",
  "st.daily-page.h.today": "Today",
  "st.daily-page.h.intention": "Intention",
  "st.daily-page.h.schedule": "Schedule",
  "st.daily-page.h.notes": "Notes",

  "st.weekly-page.name": "Weekly page",
  "st.weekly-page.desc": "A few outcomes and a place for each day.",
  "st.weekly-page.h.thisWeek": "This week",
  "st.weekly-page.h.focus": "Focus",
  "st.weekly-page.h.days": "Days",
  "st.weekly-page.h.mon": "Monday",
  "st.weekly-page.h.tue": "Tuesday",
  "st.weekly-page.h.wed": "Wednesday",
  "st.weekly-page.h.thu": "Thursday",
  "st.weekly-page.h.fri": "Friday",
  "st.weekly-page.h.sat": "Saturday",
  "st.weekly-page.h.sun": "Sunday",
  "st.weekly-page.h.carry": "Carry forward",

  "st.monthly-page.name": "Monthly page",
  "st.monthly-page.desc": "A theme, four weeks, and open loops.",
  "st.monthly-page.h.thisMonth": "This month",
  "st.monthly-page.h.theme": "Theme",
  "st.monthly-page.h.weeks": "Weeks",
  "st.monthly-page.h.week1": "Week 1",
  "st.monthly-page.h.week2": "Week 2",
  "st.monthly-page.h.week3": "Week 3",
  "st.monthly-page.h.week4": "Week 4",
  "st.monthly-page.h.openLoops": "Open loops",
  "st.monthly-page.h.ahead": "Looking ahead",

  "st.meeting-notes.name": "Meeting notes",
  "st.meeting-notes.desc": "People, purpose, notes, and next steps.",
  "st.meeting-notes.h.meeting": "Meeting",
  "st.meeting-notes.h.people": "People",
  "st.meeting-notes.h.purpose": "Purpose",
  "st.meeting-notes.h.notes": "Notes",
  "st.meeting-notes.h.decisions": "Decisions",
  "st.meeting-notes.h.nextSteps": "Next steps",

  "st.project-brief.name": "Project brief",
  "st.project-brief.desc": "Outcome, constraints, and a first step.",
  "st.project-brief.h.title": "Project brief",
  "st.project-brief.h.outcome": "Outcome",
  "st.project-brief.h.why": "Why it matters",
  "st.project-brief.h.constraints": "Constraints",
  "st.project-brief.h.questions": "Open questions",
  "st.project-brief.h.firstSteps": "First steps",

  "st.reading-notes.name": "Reading notes",
  "st.reading-notes.desc": "Source, ideas, and what to keep.",
  "st.reading-notes.h.title": "Reading notes",
  "st.reading-notes.h.source": "Source",
  "st.reading-notes.h.ideas": "Main ideas",
  "st.reading-notes.h.passages": "Passages to keep",
  "st.reading-notes.h.remember": "What I want to remember",
  "st.reading-notes.h.followUps": "Follow-ups",

  "st.journal.name": "Journal",
  "st.journal.desc": "What happened, what you noticed, what you want next.",
  "st.journal.h.title": "Journal",
  "st.journal.h.happened": "What happened",
  "st.journal.h.noticed": "What I noticed",
  "st.journal.h.tomorrow": "What I want tomorrow to hold",

  "st.task-review.name": "Task review",
  "st.task-review.desc": "What is done, what is open, and one next step.",
  "st.task-review.h.title": "Task review",
  "st.task-review.h.done": "Done",
  "st.task-review.h.open": "Still open",
  "st.task-review.h.next": "Next small step",

  "st.project-review.name": "Project review",
  "st.project-review.desc": "What moved, what is waiting, and when to look again.",
  "st.project-review.h.title": "Project review",
  "st.project-review.h.moved": "What moved",
  "st.project-review.h.waiting": "What is waiting",
  "st.project-review.h.change": "What to change",
  "st.project-review.h.next": "Next review",
} as const;

export const he = en;
