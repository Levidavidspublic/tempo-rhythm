/**
 * v3 screens: Goals, goal detail, goals progress, projects, project detail and the project board (docs/design/v3/screen-map.md).
 * English comes from each screen's markup and TP_STRINGS.en.
 * Keys marked "new" are not in the design; they were written for the live screens.
 */
export const en = {
  // Shared by the six screens
  "gx.offline": "You're offline. Changes save when you're back.",
  "gx.safe": "Your data is safe.",
  "gx.retry": "Retry",
  "gx.of": "of",
  "gx.min": "min",
  "gx.today": "Today",
  "gx.toast.sub": "You can undo for",
  "gx.toast.undo": "Undo",
  "gx.toast.dismiss": "Dismiss",
  "gx.toast.undoError": "That didn't undo. Try again in a moment.", // new
  "gx.saveError": "That didn't go through. Try again in a moment.", // new
  "gx.signedOut": "Sign in to see this page.", // new
  "gx.add": "Add", // new
  "gx.cancel": "Cancel", // new
  "gx.taskPlaceholder": "One small next step",

  // Goals
  "gl.title": "Goals",
  "gl.sub": "What you'd like to be true, and the projects that carry it. No scores, just where things are.",
  "gl.progress": "See progress",
  "gl.new": "New goal",
  "gl.filter": "Show",
  "gl.all": "All",
  "gl.status.active": "Active",
  "gl.status.resting": "Resting",
  "gl.status.done": "Done",
  "gl.showing": "Showing",
  "gl.goals": "goals",
  "gl.resting": "Resting for now. Pick it up when it feels right.",
  "gl.none.title": "Nothing here with this filter.",
  "gl.none.body": "Your other goals are still safe. Show them all again?",
  "gl.showall": "Show all",
  "gl.empty.title": "No goals yet. That's okay.",
  "gl.empty.body":
    "A goal is just something you'd like to be true. Write one in your own words, and link a project later if you want.",
  "gl.empty.add": "Write a first goal",
  "gl.loading": "Loading your goals",
  "gl.error": "Couldn't load your goals.",
  "gl.draft": "New goal",
  "gl.added": "Goal added",
  "gl.draftwhy": "Write why it matters, when you're ready.",
  "gl.name.label": "Goal name", // new
  "gl.name.placeholder": "Something you'd like to be true", // new
  "gl.name.empty": "Give it a name first. A few words is enough.", // new
  "gl.count.one": "Showing {n} goal", // new
  "gl.count.many": "Showing {n} goals", // new

  // Goal detail
  "gd.back": "All goals",
  "gd.titleLabel": "Goal", // new
  "gd.status": "Status", // new
  "gd.why.h": "Why this matters",
  "gd.empty.title": "This goal has no steps yet.",
  "gd.empty.body": "That's fine. Link a project you already have, or add one small task that points this way.",
  "gd.loading": "Loading this goal",
  "gd.error": "Couldn't open this goal.",

  // Goals progress
  "gp.title": "How your goals are going",
  "gp.sub": "A quiet look back. Small steps count, and resting is allowed.",
  "gp.offline": "You're offline. These charts are from your last visit.",
  "gp.range": "Weekly chart",
  "gp.weeks": "weeks",
  "gp.line.t": "Small steps done, by week",
  "gp.wk": "Wk {n}",
  "gp.line.range": "Between {min} and {max} small steps each week.",
  "gp.line.rangeWeeks": "Between {min} and {max} small steps each week over {weeks} weeks.", // new
  "gp.line.same": "{n} small steps each week.", // new
  "gp.line.none": "No small steps marked done in these weeks. Resting counts too.", // new
  "gp.words.h": "In words",
  "gp.resting": "Resting for now. Nothing is waiting on you.",
  "gp.empty.title": "Nothing to chart yet.",
  "gp.empty.body": "Once a goal has a task or two linked to it, you'll see a quiet picture of it here.",
  "gp.empty.go": "Go to goals",
  "gp.loading": "Loading your progress",
  "gp.error": "Couldn't load your progress.",

  // Projects
  "pj.title": "Projects",
  "pj.sub":
    "Bigger things, broken into tasks. Each one is a page you can write in, and a board you can move cards on.",
  "pj.new": "New project",
  "pj.filter": "Show",
  "pj.all": "All",
  "pj.status.idea": "Idea",
  "pj.status.active": "Active",
  "pj.status.paused": "Paused",
  "pj.status.done": "Done",
  "pj.showing": "Showing",
  "pj.projects": "projects",
  "pj.tasksdone": "tasks done",
  "pj.open": "Open",
  "pj.board": "Board",
  "pj.none.title": "No projects with this filter.",
  "pj.none.body": "Your other projects are still here. Show them all again?",
  "pj.showall": "Show all",
  "pj.empty.title": "No projects yet.",
  "pj.empty.body": "A project is just a name and a few tasks. Start with one thing that's been on your mind.",
  "pj.empty.add": "Start a first project",
  "pj.loading": "Loading your projects",
  "pj.error": "Couldn't load your projects.",
  "pj.draft": "New project",

  // Project page
  "pd.titleLabel": "Project name", // new
  "pd.board": "Open board",
  "pd.tasks.h": "Tasks",
  "pd.tasks.open": "open",
  "pd.tasks.add": "Add a task",
  "pd.task.label": "New task", // new
  "pd.task.added": "Task added", // new
  "pd.task.done": "Task done", // new
  "pd.task.reopened": "Task is open again", // new
  "pd.empty.title": "This project is just a name for now.",
  "pd.empty.body": "That's a fine start. Add one first task, or write a line about why it matters.",
  "pd.empty.add": "Add a first task",
  "pd.keptHint": "This project is kept once it has its first task.", // new
  "pd.loading": "Loading this project",
  "pd.error": "Couldn't open this project.",

  // Project board
  "kb.back": "Back to the project page",
  "kb.hint": "Move cards with the buttons on each card. Dragging works too, if you like it.",
  "kb.add": "Add a card",
  "kb.board": "{name} board",
  "kb.cards": "cards",
  "kb.todo": "To do",
  "kb.doing": "Doing",
  "kb.done": "Done",
  "kb.prev": "Move left",
  "kb.next": "Move right",
  "kb.noday": "No day yet",
  "kb.doneToday": "Done today", // new
  "kb.empty.todo": "Nothing waiting here.",
  "kb.empty.doing": "Nothing in progress. That's allowed.",
  "kb.empty.done": "Finished cards land here.",
  "kb.empty.title": "This board is empty for now.",
  "kb.empty.body": "Add one card to To do. You can move it along whenever you're ready.",
  "kb.empty.add": "Add a first card",
  "kb.loading": "Loading this board",
  "kb.error": "Couldn't load this board.",
  "kb.newcard": "New card",
  "kb.added": "Card added to To do",
  "kb.moved": "Card moved to {column}", // new
} as const;

export const he = en;
