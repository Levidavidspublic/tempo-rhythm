// "Start something new": a subject or a syllabus becomes a small path. Everything here is pure, for screen and server.
// The path is kept as a goal path of the roadmap part (stations), with the week and the practice beside it in `hobby`.
import { z } from "zod";
import { shift, validDay } from "../../insforge/flow/dates";

export const MAX_SUBJECT = 300;
export const MAX_ANSWER = 500;
export const MAX_SYLLABUS = 20_000;
export const examples = ["Sourdough", "Fermented vegetables", "Home brewing", "HEMA (historical fencing)", "Drawing"] as const;
export const amounts = [5, 15, 30] as const;

export type Ask = {
  subject: string;
  /** What "I can do this" looks like. */
  can: string;
  minutes: (typeof amounts)[number] | null;
  /** What is there already, and what it may cost. */
  have: string;
  syllabus: string;
};
export const noAsk: Ask = { subject: "", can: "", minutes: null, have: "", syllabus: "" };

const words = (max: number) => z.string().trim().min(1).max(max).refine((s) => !s.includes("\0"));
const minutes = (max: number) => z.number().int().min(1).max(max);
const day = z.string().refine((s) => /^\d{4}-\d\d-\d\d$/.test(s) && validDay(s));
const practice = z.object({ text: words(200), minutes: minutes(60), small: words(200) });
const small = z.object({ text: words(240), minutes: minutes(60) });
const stage = z.object({
  title: words(100),
  make: words(200),
  moveOn: words(160),
  /** Words of the person's own syllabus. Null: Tempo added it, or there is no syllabus. */
  from: words(200).nullable(),
});
export const planData = z.object({
  /** One sentence when the subject was too wide and the path starts with one small part of it. */
  narrowed: words(240).nullable(),
  goal: words(160),
  today: z.object({ text: words(240), minutes: minutes(15) }),
  practice,
  week: z.array(small).min(3).max(5),
  stages: z.array(stage).min(3).max(5),
  later: z.array(words(160)).max(5),
  buy: z.array(z.object({ item: words(100), first: words(160) })).max(5),
});
export type Plan = z.infer<typeof planData>;
export type Small = z.infer<typeof small>;

export const answers = { easy: "Too easy", right: "Just right", much: "Too much" } as const;
export type WeekAnswer = keyof typeof answers;

const made = z.object({ goal: z.string().uuid(), habit: z.string().uuid(), task: z.string().uuid() });
export const hobbyData = z.object({
  v: z.literal(1),
  subject: words(MAX_SUBJECT),
  sourced: z.boolean(),
  general: z.boolean(),
  narrowed: planData.shape.narrowed,
  practice,
  later: planData.shape.later,
  buy: planData.shape.buy,
  today: planData.shape.today,
  made,
  began: day,
  week: z.object({ n: z.number().int().min(1).max(5000), start: day, items: z.array(small.extend({ done: z.boolean() })).min(1).max(5) }),
});
export const savedData = z.object({
  start: words(500),
  goal: words(240),
  stations: z.array(z.object({ title: words(240), step: words(500), done: z.boolean(), day: z.string().max(10) })).min(1).max(20),
  hobby: hobbyData,
});
export type Saved = z.infer<typeof savedData>;
export type Entry = { id: string; revision: string; content: Saved };

/** Only the saved paths that were made here. An older or hand-made goal path stays with the roadmap. */
export function hobbies(items: unknown): Entry[] {
  return (Array.isArray(items) ? items : []).flatMap((item) => {
    const content = savedData.safeParse(item?.content);
    return content.success ? [{ id: String(item.id), revision: String(item.revision), content: content.data }] : [];
  });
}

export const dayLimit = (ask: Pick<Ask, "minutes">) => ask.minutes ?? 30;

// ---- The model's answer ----

const object = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const tidy = (v: unknown) =>
  typeof v === "string" ? v.replace(/\0|[\uD800-\uDFFF]/gu, " ").replace(/\s+/g, " ").trim() : v;
const whole = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.ceil(v) : v);
const maybe = (v: unknown) => tidy(v) || null;
const list = (v: unknown) => (Array.isArray(v) ? v : []);
const PRICE = /\s*\(?(?:about|around|roughly|approx\.?|~|כ-?)?\s*(?:(?:[$€£₪]|(?:USD|EUR|GBP|NIS|ILS)\b)\s?\d[\d.,]*(?:\s?[-–]\s?[$€£₪]?\d[\d.,]*)?|\d[\d.,]*(?:\s?[-–]\s?\d[\d.,]*)?\s?(?:[$€£₪]|(?:USD|EUR|GBP|NIS|ILS|dollars?|euros?|pounds sterling|shekels?)\b|ש["״]ח|שקל(?:ים)?))\)?/giu;
/** Nobody checked a price, so none is shown. */
const noPrice = (v: unknown) => {
  const text = tidy(v);
  return typeof text === "string" ? text.replace(PRICE, "").trim() : text;
};

const plain = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** First steps that are never first steps, whatever the model says. "No sparring" is fine. */
const UNSAFE = /\b(?:distil\w*|moonshine|spar|sparring|pressure[- ]can\w*|water[- ]bath can\w*|home[- ]can\w*|canning)\b|זיקוק|לזקק|קרב חופשי/giu;
const DENIED = /(?:\b(?:no|not|never|without|don['’]?t|avoid|skip|before|instead of|until)\b|בלי|ללא|אין|לא)[^.!?]{0,40}$/iu;
export function unsafeStep(text: string) {
  return [...text.matchAll(UNSAFE)].some((hit) => !DENIED.test(text.slice(0, hit.index)));
}

/** Null when the answer cannot be shown. Nothing is repaired that would change what a step means. */
export function readPlan(answer: unknown, ask: Ask): Plan | null {
  const raw = object(answer);
  const today = object(raw.today);
  const daily = object(raw.practice);
  const source = plain(ask.syllabus);
  const places: number[] = [];
  const parsed = planData.safeParse({
    narrowed: maybe(raw.narrowed),
    goal: tidy(raw.goal),
    today: { text: tidy(today.text), minutes: whole(today.minutes) },
    practice: { text: tidy(daily.text), minutes: whole(daily.minutes), small: tidy(daily.small) },
    week: list(raw.week).map(object).map((s) => ({ text: tidy(s.text), minutes: whole(s.minutes) })),
    stages: list(raw.stages).map(object).map((s) => {
      const quote = plain(String(tidy(s.from) ?? ""));
      const at = quote && source ? ` ${source} `.indexOf(` ${quote} `) : -1;
      if (at >= 0) places.push(at);
      return { title: tidy(s.title), make: tidy(s.make), moveOn: tidy(s.moveOn), from: at >= 0 ? tidy(s.from) : null };
    }),
    later: list(raw.later).map(noPrice).filter(Boolean),
    buy: list(raw.buy).map(object).map((b) => ({ item: noPrice(b.item), first: noPrice(b.first) })),
  });
  if (!parsed.success) return null;
  const plan = parsed.data;
  const limit = dayLimit(ask);
  if (plan.practice.minutes > limit || plan.week.some((s) => s.minutes > Math.max(30, limit))) return null;
  // With a syllabus the stages come from it, in its order.
  if (source && (!places.length || places.some((at, i) => i > 0 && at < places[i - 1]))) return null;
  if ([plan.today, plan.practice, ...plan.week].some((s) => unsafeStep(s.text)) || plan.stages.some((s) => unsafeStep(s.make))) return null;
  return plan;
}

export function readWeek(answer: unknown, limit: number): Small[] | null {
  const parsed = z.array(small).min(3).max(5).safeParse(
    list(object(answer).week).map(object).map((s) => ({ text: tidy(s.text), minutes: whole(s.minutes) })));
  return parsed.success && !parsed.data.some((s) => s.minutes > Math.max(30, limit) || unsafeStep(s.text)) ? parsed.data : null;
}

// ---- The plain path, from our own words. It works for any subject, and with no model at all. ----

const cut = (text: string, max: number) => {
  if (text.length <= max) return text;
  const at = text.lastIndexOf(" ", max - 1);
  return text.slice(0, at > max / 2 ? at : max - 1).trim() + "…";
};

/** The headings of a syllabus, or its lines when there are none, in at most five groups and in its order. */
function groups(syllabus: string) {
  const lines = syllabus.split(/\r?\n/).map((l) => l.replace(/\s+/g, " ").trim()).filter((l) => /\p{L}/u.test(l));
  const heads = lines.filter((l) => /^(?:#+ |(?:week|unit|module|chapter|part|lesson|stage|level|grade|שבוע|פרק|יחידה|שיעור|דרגה)\b|\d+(?:st|nd|rd|th)?[.):\s])/iu.test(l));
  const rows = heads.length >= 3 ? heads : lines;
  if (rows.length < 3) return null;
  const n = Math.min(5, rows.length);
  return Array.from({ length: n }, (_, i) => rows[Math.floor((i * rows.length) / n)]);
}

export function generalPlan(ask: Ask): Plan {
  const name = cut(ask.subject.trim() || "this", 80);
  const limit = dayLimit(ask);
  const source = ask.syllabus.trim() ? groups(ask.syllabus) : null;
  const hebrew = /[א-ת]/.test(ask.subject.trim() || ask.syllabus);
  const first = hebrew ? "הראו את החלק הקטן שחיקיתם" : "Show the one small part you copied";
  return {
    narrowed: null,
    goal: cut(ask.can.trim() || `I have made or done one small real thing with ${name}`, 160),
    today: {
      text: hebrew
        ? "נסו לחקות חלק קטן מדוגמה אמיתית בעזרת מה שיש בבית. העתיקו צורה אחת, צליל אחד או תנועה אחת שאפשר לעשות בבטחה. עצרו אחרי ניסיון אחד."
        : "Try copying one small part of a real example with what you have at home. Match one shape, sound or safe movement. Stop after one try.",
      minutes: Math.min(10, limit),
    },
    practice: {
      text: `Spend a little time with ${name}: do, copy or repeat one small part`,
      minutes: limit,
      small: "Look at your last try and name one thing you see",
    },
    week: [
      { text: "Repeat the part you copied today. Notice one detail you missed", minutes: Math.min(15, limit) },
      { text: "Try that part again with the detail you noticed", minutes: limit },
      { text: "Do it once more and change one small thing", minutes: limit },
      { text: "Find one person, club, class or library book for this", minutes: Math.min(10, limit) },
    ],
    stages: source
      ? source.map((line, i) => ({
          title: cut(line.replace(/^#+\s*/, ""), 100),
          make: i ? "Show one page, photo or try from this part" : first,
          moveOn: "You can explain the main idea of this part to somebody, without looking",
          from: cut(line.replace(/^#+\s*/, ""), 200),
        }))
      : [
          { title: "Copy one part", make: first, moveOn: "You can repeat it once without looking", from: null },
          { title: "The smallest real try", make: "One small finished thing. It may be bad", moveOn: "You have done it once from start to end", from: null },
          { title: "Do it again, a little better", make: "A second and a third one, each with one change", moveOn: "You know what you would change next time", from: null },
          { title: "Show it", make: "One thing you show to a friend, a teacher or a club", moveOn: "You heard one tip and tried it", from: null },
        ],
    later: ["You don’t need special gear, a full course or the best method to begin", "Theory, tools and style can wait until you have tried it a few times"],
    buy: [],
  };
}

/** Next week without a model: the same things, smaller, as they are, or a little longer. What was not done comes first. */
export function nextSmall(items: Saved["hobby"]["week"]["items"], answer: WeekAnswer, limit: number): Small[] {
  const rest = [...items.filter((s) => !s.done), ...items.filter((s) => s.done)];
  const most = Math.max(30, limit);
  const sized = (n: number) =>
    answer === "much" ? Math.max(2, Math.round(n / 2)) : answer === "easy" ? Math.min(most, Math.max(n, Math.ceil(n * 1.5))) : n;
  return rest.slice(0, answer === "much" ? 3 : 5).map(({ text, minutes: n }) => ({ text, minutes: sized(n) }));
}

// ---- Safety: always our own words, whatever the model wrote ----

type Line = { test: RegExp; en: string; he: string };
const lines: Line[] = [
  {
    test: /ferment|kimchi|sauerkraut|pickl|kombucha|kefir|lacto|kraut|miso\b|tempeh|תסיס|התסס|מותסס|כבוש|חמוצים|קימצ|קפיר/iu,
    en: "Weigh the salt, don’t guess it. If it smells rotten or you see mould: when in doubt, throw it out. Don’t start with home canning.",
    he: "שוקלים את המלח, לא מנחשים. ריח רקוב או עובש: אם יש ספק, זורקים. לא מתחילים בשימורים ביתיים.",
  },
  {
    test: /sourdough|starter\b|מחמצת/iu,
    en: "Pink or orange streaks or mould in the starter: throw it out. Don’t eat raw dough.",
    he: "פסים ורודים או כתומים או עובש במחמצת: זורקים. לא אוכלים בצק לא אפוי.",
  },
  {
    test: /\b(?:home ?)?brew|\bbeers?\b|\bcider\b|\bmead\b|wine ?making|make wine|בירה|בירות|יין ביתי|סיידר|לבשל בירה/iu,
    en: "For adults. Clean everything first. Bottles can burst: bottle only when fermenting has stopped. No distilling.",
    he: "למבוגרים בלבד. קודם מנקים הכול. בקבוקים יכולים להתפוצץ: ממלאים רק כשהתסיסה נגמרה. בלי זיקוק.",
  },
  {
    test: /\bhema\b|longsword|\bswords?\b|fencing|rapier|sabre|\bsaber\b|sword ?fight|סיוף|סייף|חרב/iu,
    en: "Learn this with a club and a teacher. No sparring without mask, gloves and jacket. Footwork and cutting the air alone need free space around and above you.",
    he: "לומדים במועדון ועם מורה. אין קרב בלי מסכה, כפפות ומעיל מגן. עבודת רגליים וחיתוך באוויר לבד רק כשיש מקום פנוי מסביב ומעל.",
  },
  {
    test: /karate|judo|boxing|\bmma\b|martial art|taekwondo|aikido|krav maga|jiu.?jitsu|muay thai|קראטה|ג.?ודו|אגרוף|אומנויות לחימה|אמנויות לחימה|קרב מגע/iu,
    en: "Practise with a partner only in class, with your teacher. Alone: slow, with free space around you.",
    he: "מתרגלים עם בן או בת זוג רק בשיעור ועם מורה. לבד: לאט, ועם מקום פנוי מסביב.",
  },
  {
    test: /climb|diving|freediv|parkour|forag|mushroom|chainsaw|welding|electric(?:al|ity)|blacksmith|archery|sailing|surf|ski\b|skiing|טיפוס|צלילה|ליקוט|פטריות|ריתוך|חשמל|גלישה/iu,
    en: "People get hurt here when they start alone. Take the first real steps beside a teacher or a club.",
    he: "כאן נפצעים כשמתחילים לבד. את הצעדים הראשונים עושים ליד מורה או מועדון.",
  },
];
/** The lines for a subject. They also look at the path, so a wide subject that became brewing gets the line for brewing. */
export function safety(subject: string, plan?: Pick<Plan, "goal" | "stages" | "today" | "practice" | "week"> | null, syllabus = "") {
  const path = plan
    ? [plan.goal, plan.today.text, plan.practice.text, ...plan.week.map((s) => s.text), ...plan.stages.flatMap((s) => [s.title, s.make])].join("\n")
    : "";
  const all = [subject, syllabus, path].join("\n");
  const hebrew = /[א-ת]/.test(subject + path);
  const hits = lines.filter((line) => line.test.test(all));
  return hits.map((line) => (hebrew ? line.he : line.en));
}
export const GENERAL = "A general path. Check it with a teacher or a club.";

// ---- From a path on the screen to what is saved ----

export const stepText = (s: Plan["stages"][number], sourced: boolean) =>
  [`Make or show: ${s.make}`, `You can move on when: ${s.moveOn}`, ...(sourced ? [s.from ? `From your list: ${cut(s.from, 90)}` : "Added by Tempo"] : [])].join("\n");

export function toSaved(ask: Ask, plan: Plan, general: boolean, ids: Saved["hobby"]["made"], today: string): Saved {
  const sourced = !!ask.syllabus.trim();
  const subject = cut(ask.subject.trim() || plan.goal, MAX_SUBJECT);
  return {
    start: cut(ask.have.trim() || "Just starting", 500),
    goal: plan.goal,
    stations: plan.stages.map((s) => ({ title: s.title, step: stepText(s, sourced), done: false, day: "" })),
    hobby: {
      v: 1, subject, sourced, general, narrowed: plan.narrowed, practice: plan.practice, later: plan.later, buy: plan.buy,
      today: plan.today, made: ids, began: today,
      week: { n: 1, start: today, items: plan.week.map((s) => ({ ...s, done: false })) },
    },
  };
}
export const habitName = (plan: Pick<Plan, "practice">) =>
  cut(`${cut(plan.practice.text, 120)} (${plan.practice.minutes} min. Bad day: 2 min)`, 200);
/** A week is over after seven days. Nobody is late: however long it was, there is one question and one next week. */
export const weekOver = (week: Saved["hobby"]["week"], today: string) => today >= shift(week.start, 7);
export const nextItem = (saved: Saved) => saved.hobby.week.items.find((s) => !s.done);
