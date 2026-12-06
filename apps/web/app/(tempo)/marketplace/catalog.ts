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
