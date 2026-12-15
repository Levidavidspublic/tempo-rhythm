// Zen sample data mirrors the web marketplace. The Expo bundle cannot import web routes.
export const categories = [
  ['All', 'הכול'],
  ['Planning', 'תכנון'],
  ['Coach', 'אימון'],
  ['Learning', 'למידה'],
  ['Habits', 'הרגלים'],
  ['Wellbeing', 'רווחה'],
  ['Other', 'אחר'],
] as const;

// The Zen exports use sample listings; this static catalog never installs or executes software.
export const catalog = [
  {
    slug: 'weekly-reset',
    name: ['Weekly reset', 'פתיחת שבוע'],
    description: [
      'A Sunday pass over the week ahead.',
      'סקירה קצרה ביום ראשון לקראת השבוע הקרוב.',
    ],
    category: 1,
    installs: 1204,
    recent: 1,
    permissions: [
      ['Read your pages', 'קריאת הדפים שלך'],
      ['Add to your Today', 'הוספה לדף היום'],
      ['Schedule a repeating job', 'תזמון פעולה חוזרת'],
      ['Make a network request', 'שליחת בקשת רשת'],
    ],
  },
  {
    slug: 'reading-log',
    name: ['Reading log', 'יומן קריאה'],
    description: [
      'Keep a light list of what you read.',
      'רשימה קצרה של מה שקראתם.',
    ],
    category: 3,
    installs: 386,
    recent: 3,
    permissions: [],
  },
  {
    slug: 'stand-up-notes',
    name: ['Stand-up notes', 'סיכומי פגישה'],
    description: [
      'Three lines after each stand-up.',
      'שלוש שורות אחרי כל פגישת צוות.',
    ],
    category: 6,
    installs: 92,
    recent: 2,
    permissions: [],
  },
] as const;

export function listings(category: number, sort: 'popular' | 'recent') {
  return catalog
    .filter((item) => !category || item.category === category)
    .sort((a, b) =>
      sort === 'popular' ? b.installs - a.installs : b.recent - a.recent
    );
}

export const founderEmail = 'amit@tempoflow.app';

export function founderDraft(
  subject: string,
  message: string,
  priority: string
) {
  const title = subject.replace(/[\r\n]+/g, ' ').trim();
  if (!title || !message.trim() || title.length > 120) return null;
  return `mailto:${founderEmail}?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(message.trim() + '\r\n\r\n' + priority)}`;
}
