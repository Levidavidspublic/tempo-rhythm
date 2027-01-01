// Shows a spoken day and time the way Tempo understood it: "Thursday 16:15". It only reads. The words stay as they are.
type Found = { at: number; day?: Date; hour?: number; minute?: number };

const small = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const numbers = new Map(small.map((word, n) => [word, n]));
for (const [n, word] of ["twenty", "thirty", "forty", "fifty"].entries()) {
  numbers.set(word, 20 + n * 10);
  for (let one = 1; one < 10; one++) for (const gap of [" ", "-"]) numbers.set(word + gap + small[one], 20 + n * 10 + one);
}
const anyOf = (words: Iterable<string>) => [...words].sort((a, b) => b.length - a.length).join("|");
const count = `\\d{1,2}|${anyOf(numbers.keys())}`;
const read = (word: string) => numbers.get(word) ?? Number(word);

const weekdays = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const months = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const order = "first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth twentieth".split(" ");
const dates = new Map(order.map((word, n) => [word, n + 1]));
for (let n = 1; n < 10; n++) for (const gap of [" ", "-"]) dates.set("twenty" + gap + order[n - 1], 20 + n);
dates.set("thirtieth", 30);
for (const gap of [" ", "-"]) dates.set("thirty" + gap + "first", 31);
const dateWord = `\\d{1,2}(?:st|nd|rd|th)?|${anyOf(dates.keys())}`;
const readDate = (word: string) => dates.get(word) ?? Number.parseInt(word, 10);

// Hebrew hours are feminine; "שתים" and "שתיים" are both written.
const hebrewHours = new Map(Object.entries({
  אחת: 1, שתיים: 2, שתים: 2, שלוש: 3, ארבע: 4, חמש: 5, שש: 6, שבע: 7, שמונה: 8, תשע: 9, עשר: 10,
  "אחת עשרה": 11, "אחת-עשרה": 11, "שתים עשרה": 12, "שתיים עשרה": 12, "שתים-עשרה": 12,
}));
const hebrewMinutes = new Map(Object.entries({ רבע: 15, חצי: 30, עשרה: 10, עשר: 10, חמישה: 5, חמש: 5, עשרים: 20, "עשרים וחמש": 25, "עשרים וחמישה": 25, "חמש עשרה": 15, שלושים: 30 }));
const hebrewDays = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
const hebrewMonths = ["ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר"];
const hebrewTeens = new Map(["אחד", "שניים", "שלושה", "ארבעה", "חמישה", "שישה", "שבעה", "שמונה", "תשעה", "עשרה"].map((word, n) => [word, n + 1]));
for (const [n, word] of ["אחד", "שנים", "שלושה", "ארבעה", "חמישה", "שישה", "שבעה", "שמונה", "תשעה"].entries()) hebrewTeens.set(word + " עשר", 11 + n);
const start = "(?<![\\p{L}\\p{N}])";
const stop = "(?![\\p{L}\\p{N}])";

/** One in the morning is rare in a plan: one to six without a word for it is the afternoon. */
function onClock(hour: number, part?: "morning" | "later") {
  if (part === "morning") return hour === 12 ? 0 : hour;
  if (part === "later") return hour < 12 ? hour + 12 : hour;
  return hour >= 1 && hour <= 6 ? hour + 12 : hour;
}
const before = (hour: number, minute: number) => ({ hour: (hour + 23) % 24, minute: 60 - minute });

function readDays(text: string, now: Date, found: Found[]) {
  const ahead = (days: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
  const add = (pattern: string, day: (match: RegExpExecArray) => Date | undefined) => {
    for (const match of text.matchAll(new RegExp(start + pattern + stop, "giu"))) found.push({ at: match.index, day: day(match as RegExpExecArray) });
  };
  const weekday = (name: number, next: boolean) => {
    const days = (name - now.getDay() + 7) % 7;
    return ahead(days === 0 ? 7 : next && days < 7 - now.getDay() ? days + 7 : days);
  };
  const onDate = (day: number, month: number) => {
    const date = new Date(now.getFullYear(), month, day);
    if (date.getMonth() !== month || day < 1) return;
    return date < ahead(0) ? new Date(now.getFullYear() + 1, month, day) : date;
  };
  add("today|tonight", () => ahead(0));
  add("tomorrow", () => ahead(1));
  add(`(next )?(${weekdays.join("|")})`, (m) => weekday(weekdays.indexOf(m[2].toLowerCase()), !!m[1]));
  add(`(${months.join("|")}) (?:the )?(${dateWord})`, (m) => onDate(readDate(m[2].toLowerCase()), months.indexOf(m[1].toLowerCase())));
  add(`(?:the )?(${dateWord}) (?:of )?(${months.join("|")})`, (m) => onDate(readDate(m[1].toLowerCase()), months.indexOf(m[2].toLowerCase())));
  add("[הל]?היום|הערב", () => ahead(0));
  add("[לב]?מחר", () => ahead(1));
  add("[לב]?מחרתיים", () => ahead(2));
  add(`(?:(?:ב|ל|עד |מ)?יום (${hebrewDays.slice(0, 6).join("|")})|[בל]?שבת)`, (m) => weekday(m[1] ? hebrewDays.indexOf(m[1]) : 6, false));
  add(`[בל]?-?(\\d{1,2}|${anyOf(hebrewTeens.keys())}) [בל](${hebrewMonths.join("|")})`, (m) => onDate(hebrewTeens.get(m[1]) ?? Number(m[1]), hebrewMonths.indexOf(m[2])));
}

function readClock(text: string, found: Found[]) {
  const add = (pattern: string, time: (match: RegExpExecArray) => { hour: number; minute: number } | undefined) => {
    for (const match of text.matchAll(new RegExp(start + pattern + stop, "giu"))) {
      if (found.some((other) => other.hour !== undefined && Math.abs(other.at - match.index) < 12)) continue;
      const clock = time(match as RegExpExecArray);
      if (clock && clock.hour < 24 && clock.minute < 60) found.push({ at: match.index, ...clock });
    }
  };
  const tail = (at: number) => {
    const after = text.slice(at, at + 28).toLowerCase();
    if (/^[\s,]*(?:a\.?m\b|in the morning|this morning|בבוקר|לפנות בוקר)/.test(after)) return "morning" as const;
    if (/^[\s,]*(?:p\.?m\b|in the (?:evening|afternoon)|at night|tonight|בערב|בלילה|אחר הצהריים|אחרי הצהריים|בצהריים)/.test(after)) return "later" as const;
  };
  const clock = (m: RegExpExecArray, hour: number, minute: number) => {
    if (hour > 23 || minute > 59) return;
    return { hour: hour > 12 ? hour : onClock(hour, tail(m.index + m[0].length)), minute };
  };
  const early = (m: RegExpExecArray, hour: number, minute: number) => {
    const at = clock(m, hour, 0);
    return at && before(at.hour, minute);
  };
  // English
  add(`(?:a )?quarter past (${count})`, (m) => clock(m, read(m[1].toLowerCase()), 15));
  add(`(?:a )?quarter to (${count})`, (m) => early(m, read(m[1].toLowerCase()), 15));
  add(`half past (${count})`, (m) => clock(m, read(m[1].toLowerCase()), 30));
  add(`(five|ten|twenty|twenty-five|twenty five|5|10|20|25)(?: minutes)?[ -]past[ -](${count})`, (m) => clock(m, read(m[2].toLowerCase()), read(m[1].toLowerCase())));
  add(`(five|ten|twenty|twenty-five|twenty five|5|10|20|25)(?: minutes)?[ -]to[ -](${count})`, (m) => early(m, read(m[2].toLowerCase()), read(m[1].toLowerCase())));
  add("(\\d{1,2})[:.](\\d{2})", (m) => clock(m, Number(m[1]), Number(m[2])));
  add(`(?:at|by|until|before|around|from) (${count})[ -](fifteen|thirty|forty[ -]five|ten|twenty)`, (m) => clock(m, read(m[1].toLowerCase()), read(m[2].toLowerCase())));
  add(`(${count}) (?:a\\.?m|p\\.?m|o'clock|o’clock)`, (m) => {
    const hour = read(m[1].toLowerCase());
    const part = /p\.?m/i.test(m[0]) ? "later" : /a\.?m/i.test(m[0]) ? "morning" : undefined;
    return hour > 12 ? undefined : part ? { hour: onClock(hour, part), minute: 0 } : clock(m, hour, 0);
  });
  add(`(?:at|by|until|before|around) (${count})(?! (?:minutes?|hours?|days?|weeks?|months?|people|percent|dollars|of|or))`, (m) => clock(m, read(m[1].toLowerCase()), 0));
  add("(?:at |by |before )?(noon|midnight)", (m) => ({ hour: m[1].toLowerCase() === "noon" ? 12 : 0, minute: 0 }));
  // Hebrew
  const hours = anyOf(hebrewHours.keys());
  const parts = anyOf(hebrewMinutes.keys());
  const hour = (word: string) => hebrewHours.get(word) ?? Number(word);
  add(`[בל]-?(\\d{1,2}):(\\d{2})`, (m) => clock(m, Number(m[1]), Number(m[2])));
  add(`[בל]-?(${hours}|\\d{1,2}) ו(${parts})`, (m) => clock(m, hour(m[1]), hebrewMinutes.get(m[2])!));
  add(`ב?-?(${parts}|20|10|5) ל-?(${hours}|\\d{1,2})`, (m) => early(m, hour(m[2]), hebrewMinutes.get(m[1]) ?? Number(m[1])));
  add(`(?:ב-?|לפני |עד )(${hours}|\\d{1,2})(?! (?:דקות|שעות|ימים|ב${hebrewMonths.join("|ב")}))`, (m) => clock(m, hour(m[1]), 0));
}

const two = (n: number) => String(n).padStart(2, "0");
/** At most three, in the order they were said. */
export function understood(text: string, now = new Date()): string[] {
  const hebrew = /[\u05d0-\u05ea]/.test(text);
  const locale = hebrew ? "he-IL" : "en-GB";
  const out: string[] = [];
  for (const line of text.split(/\n|[.?!](?=\s|$)/)) {
    const days: Found[] = [];
    const clocks: Found[] = [];
    readDays(line, now, days);
    readClock(line, clocks);
    const all = clocks.sort((a, b) => a.at - b.at);
    const real = days.filter((found) => found.day).sort((a, b) => a.at - b.at);
    // "fourteenth of January" also holds other numbers; a date said once is one date.
    const say = (day?: Date) => {
      if (!day) return "";
      const far = (day.getTime() - now.getTime()) / 86_400_000 > 6;
      return day.toLocaleDateString(locale, far ? { weekday: "long", day: "numeric", month: "long" } : { weekday: "long" });
    };
    if (!all.length) for (const { day } of real) out.push(say(day));
    for (const { at, hour, minute } of all) {
      const near = real.toSorted((a, b) => Math.abs(a.at - at) - Math.abs(b.at - at))[0]?.day;
      out.push([say(near), `${two(hour!)}:${two(minute!)}`].filter(Boolean).join(" "));
    }
  }
  return [...new Set(out)].slice(0, 3);
}
