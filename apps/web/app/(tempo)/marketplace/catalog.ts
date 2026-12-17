export const categories = [
  "All",
  "Planning",
  "Coach",
  "Learning",
  "Habits",
  "Wellbeing",
  "Other",
] as const;

// The Zen exports use sample listings; this static catalog never installs or executes software.
export const catalog = [
  {
    slug: "weekly-reset",
    name: "Weekly reset",
    description: "A Sunday pass over the week ahead.",
    category: 1,
    installs: 1204,
    recent: 1,
    permissions: [
      "Read your pages",
      "Add to your Today",
      "Schedule a repeating job",
      "Make a network request",
    ],
  },
  {
    slug: "reading-log",
    name: "Reading log",
    description: "Keep a light list of what you read.",
    category: 3,
    installs: 386,
    recent: 3,
    permissions: [],
  },
  {
    slug: "stand-up-notes",
    name: "Stand-up notes",
    description: "Three lines after each stand-up.",
    category: 6,
    installs: 92,
    recent: 2,
    permissions: [],
  },
] as const;
