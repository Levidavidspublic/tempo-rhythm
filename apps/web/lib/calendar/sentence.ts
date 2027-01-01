// One sentence becomes a day, a time and a name: "dentist Tuesday at 3", "רופא שיניים מחר ב-15:00".
// Only reads. Nothing is sent and nothing is written: the screen shows what was understood and asks first.
import { shift, validDay } from "../insforge/flow/dates";
import type { Clock } from "./schedule";

export type Understood = {
  /** Empty when the sentence had no name in it. */
  title: string;
  place: string;
  day: string;
  allDay: boolean;
  /** How many whole days, for all day. */
  days: number;
  startsAtMs: number | null;
  endsAtMs: number | null;
  /** The clock of that day has no such time. */
  skipped: boolean;
  /** "Sometime after work": a part of the day that is no hour yet. The screen asks for one. */
  unsure: boolean;
  /** "move the dentist to Friday": the name of what should move. */
  move: string;
  said: { day: boolean; time: boolean; length: boolean };
};

const B = "(?<![\\p{L}\\p{N}])";
const E = "(?![\\p{L}\\p{N}])";
const weekdays = ["sun(?:day)?", "mon(?:day)?", "tue(?:s|sday)?", "wed(?:nesday)?", "thu(?:rs?|rsday)?", "fri(?:day)?", "sat(?:urday)?"];
const hebrewDays = ["ראשון|א['׳]", "שני|ב['׳]", "שלישי|ג['׳]", "רביעי|ד['׳]", "חמישי|ה['׳]", "שישי|ו['׳]", "שבת|ש['׳]"];
const months = ["jan(?:uary)?", "feb(?:ruary)?", "mar(?:ch)?", "apr(?:il)?", "may", "june?", "july?", "aug(?:ust)?", "sep(?:t|tember)?", "oct(?:ober)?", "nov(?:ember)?", "dec(?:ember)?"];
const hebrewMonths = ["ינואר", "פברואר", "מרץ|מרס", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר"];
const numbers = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const hebrewHours = ["אחת", "שתיים", "שלוש", "ארבע", "חמש", "שש", "שבע", "שמונה", "תשע", "עשר", "אחת עשרה", "שתים עשרה"];
const any = (list: string[]) => "(?:" + list.join("|") + ")";
const find = (list: string[], word: string) => list.findIndex((one) => new RegExp("^(?:" + one + ")$", "iu").test(word));
const pad = (n: number) => String(n).padStart(2, "0");

export function understand(sentence: string, cal: Clock, now: number, shown?: string): Understood {
  let rest = " " + sentence.normalize("NFC").replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").replace(/\s+/g, " ").trim() + " ";
  const today = cal.date(now);
  const said = { day: false, time: false, length: false };
  /** What the last successful `take` found. */
  let found: RegExpMatchArray = [""];
  /** Takes the words out of the sentence, so what is left is the name. */
  function take(pattern: string) {
    const hit = rest.match(new RegExp(pattern, "iu"));
    if (!hit) return false;
    found = hit;
    rest = rest.slice(0, hit.index) + "  " + rest.slice((hit.index ?? 0) + hit[0].length);
    return true;
  }
  const moving = take("^\\s*(?:please )?(?:move|shift|push|reschedule)\\s+(?:the |my )?") ||
    take("^\\s*(?:בבקשה )?(?:להעביר|תעבירי?|העבר|להזיז|תזיזי?|הזז)\\s+(?:את )?ה?");
  if (!moving) take("^\\s*(?:please )?(?:add|schedule|put in|new event:?|תוסיפי?|להוסיף|הוסף)\\s+");

  let day: string | undefined;
  let later = 0;
  const number = (words: string) => (/^\d+$/.test(words) ? Number(words) : find(numbers, words) + 1 || (/^an?$/i.test(words) ? 1 : 0));

  // Before the day, because "כל היום" holds the word for today.
  let allDay = !!(take(B + "all day(?: long)?" + E) || take(B + "כל היום" + E));

  // A part of the day that nobody can put on a clock. It is taken out of the name, and a time is asked for.
  const unsure = !allDay && !!(take(B + "(?:some ?time|at some point)(?: (?:before|after|during) (?:work|school|lunch|dinner|class))?" + E) ||
    take(B + "(?:before|after) (?:work|school|class)" + E) || take(B + "(?:מתישהו )?(?:אחרי|לפני) (?:העבודה|הלימודים|בית הספר)" + E) || take(B + "מתישהו" + E));

  /* ---- The part of the day ---- */
  let part: "morning" | "noon" | "afternoon" | "evening" | "night" | undefined;
  if (take(B + "tonight" + E) || take(B + "הלילה" + E)) { part = "night"; day = today; }
  else if (take(B + "(?:this evening|הערב)" + E)) { part = "evening"; day = today; }
  else if (take(B + "(?:this afternoon)" + E)) { part = "afternoon"; day = today; }
  else if (take(B + "(?:this morning|הבוקר)" + E)) { part = "morning"; day = today; }
  else if (take(B + "(?:in the morning|morning(?= at| on|\\s*$)|בבוקר)" + E)) part = "morning";
  else if (take(B + "(?:in the afternoon|afternoon(?= at| on|\\s*$)|אחר הצהריי?ם|אחה[\"״]צ)" + E)) part = "afternoon";
  else if (take(B + "(?:in the evening|evening(?= at| on|\\s*$)|בערב)" + E)) part = "evening";
  else if (take(B + "(?:at night|בלילה)" + E)) part = "night";
  else if (take(B + "(?:בצהריי?ם)" + E)) part = "noon";

  /* ---- The day ---- */
  const date = (d: number, m: number, y?: number) => {
    const year = y ? (y < 100 ? 2000 + y : y) : Number(today.slice(0, 4));
    const wanted = `${year}-${pad(m)}-${pad(d)}`;
    if (!validDay(wanted)) return;
    // Without a year, a day that is long gone means the next one.
    return !y && wanted < shift(today, -7) ? `${year + 1}-${pad(m)}-${pad(d)}` : wanted;
  };
  const month = any([...months, ...hebrewMonths]);
  const which = (word: string) => Math.max(find(months, word), find(hebrewMonths, word)) + 1;
  if (take(B + "(?:on )?(?:the )?(\\d{4})-(\\d{2})-(\\d{2})" + E)) day = date(Number(found[3]), Number(found[2]), Number(found[1]));
  else if (take(B + `(?:on )?(?:the )?ב?-?(\\d{1,2})(?:st|nd|rd|th)?(?: of)? (?:ב|ל)?(${month})(?:,? (\\d{4}))?` + E)) day = date(Number(found[1]), which(found[2]), Number(found[3] ?? 0));
  else if (take(B + `(?:on )?(${month}) (?:the )?(\\d{1,2})(?:st|nd|rd|th)?(?![:\\d]| ?[ap]\\.?m)(?:,? (\\d{4}))?` + E)) day = date(Number(found[2]), which(found[1]), Number(found[3] ?? 0));
  else if (take(B + "(?:on )?ב?-?(\\d{1,2})[/.](\\d{1,2})(?:[/.](\\d{4}|\\d{2}))?" + E + "(?! ?[ap]\\.?m)")) {
    const [a, b, y] = [Number(found[1]), Number(found[2]), Number(found[3] ?? 0)];
    day = b > 12 ? date(b, a, y) : date(a, b, y);
  } else if (take(B + "(?:the )?day after tomorrow" + E) || take(B + "ל?מחרתיים" + E)) day = shift(today, 2);
  else if (take(B + "(?:tomorrow|ל?מחר)" + E)) day = shift(today, 1);
  else if (take(B + "(?:today|היום)" + E)) day = today;
  else if (take(B + `in (\\d+|an?|${numbers.join("|")}) (day|week)s?` + E)) day = shift(today, number(found[1]) * (/week/i.test(found[2]) ? 7 : 1));
  else if (take(B + "בעוד שבוע" + E) || take(B + "next week" + E)) day = shift(today, 7);
  else if (take(B + "בעוד (\\d+) ימים" + E)) day = shift(today, Number(found[1]));
  // A weekday is taken last: its hour decides whether today still counts.
  let weekday = -1;
  let next = false;
  if (!day) {
    // "Sunday roast next Sunday": the day with a small word before it is the day, the other one is the name.
    if (take(B + `(?:on |by )?(next |this |on )(${any(weekdays)})` + E) || take(B + `()(${any(weekdays)})` + E)) { weekday = find(weekdays, found[2]); next = /next/i.test(found[1] ?? ""); }
    else if (take(B + `(?:[בל]?יום |ב)(${any(hebrewDays)})( הבא)?` + E) || take(B + "(שבת)( הבאה)?" + E)) {
      weekday = find(hebrewDays, found[1]);
      next = !!found[2];
    }
  }

  /* ---- How long ---- */
  let length = 0;
  let days = 1;
  if (take(B + `(?:for |ל-?)(\\d+|${numbers.slice(1).join("|")}) (?:days|ימים)` + E)) { allDay = true; days = Math.min(60, number(found[1])); said.length = true; }
  else if (take(B + "for an hour and a half" + E) || take(B + "לשעה וחצי" + E)) length = 90;
  else if (take(B + "for half an hour" + E) || take(B + "לחצי שעה" + E)) length = 30;
  else if (take(B + "לשעתיים" + E)) length = 120;
  else if (take(B + "for an hour" + E) || take(B + "לשעה" + E)) length = 60;
  else if (take(B + `(?:for |ל-?)(\\d+(?:[.,]5)?|${numbers.join("|")}) ?(?:hours?|hrs?|h|שעות)(?: and a half| וחצי)?` + E))
    length = (Number(found[1].replace(",", ".")) || number(found[1])) * 60 + (/half|וחצי/i.test(found[0]) ? 30 : 0);
  else if (take(B + "(?:for |ל-?)(\\d+) ?(?:minutes?|mins?|m|דקות|דק['׳])" + E)) length = Number(found[1]);
  if (length) said.length = true;

  /* ---- The time ---- */
  type Time = { h: number; m: number; half?: string; exact: boolean };
  const clock = "(\\d{1,2})(?:[:.](\\d{2}))?(?: ?([ap])\\.?m\\.?)?";
  const read = (h?: string, m?: string, half?: string): Time | undefined => {
    const time = { h: Number(h), m: Number(m ?? 0), half: half?.toLowerCase(), exact: !!half || Number(h) > 12 || h === "0" || h === "00" || (!!h && h.length === 2 && h[0] === "0") };
    return time.h > 23 || time.m > 59 || (half && (time.h > 12 || time.h < 1)) ? undefined : time;
  };
  let from: Time | undefined;
  let until: Time | undefined;
  const range = (pattern: string) => {
    const was = rest;
    if (!take(pattern)) return false;
    const [a, b] = [read(found[1], found[2], found[3]), read(found[4], found[5], found[6])];
    if (!a || !b) { rest = was; return false; }
    from = a;
    until = b;
    return true;
  };
  const last = E + "(?! ?(?:days?|weeks?|minutes?|mins?|hours?|people|ימים|דקות|שעות|אנשים))";
  if (!allDay) {
    void (range(B + "(?:from |between )" + clock + " ?(?:to|till?|until|and|-|–) ?" + clock + last) ||
      range(B + "(?:at )?" + clock + " (?:to|till?|until) " + clock + last) ||
      range(B + "(?:at )?" + clock + " ?(?:-|–) ?" + clock + last + "(?<=[:\\d](?:\\d|[ap]\\.?m\\.?))") ||
      range(B + "(?:מ-?|בין )" + clock + " ?(?:עד|ל|-|–|ו)-? ?" + clock + last));
    if (!from) {
      if (take(B + "(?:at )?(?:noon|midday)" + E)) from = { h: 12, m: 0, exact: true };
      else if (take(B + "(?:at )?midnight" + E) || take(B + "בחצות" + E)) from = { h: 0, m: 0, exact: true };
      else if (take(B + `(?:at )?(half past|quarter past|quarter to) (\\d{1,2}|${numbers.join("|")})(?: ?([ap])\\.?m\\.?)?` + E)) {
        const h = number(found[2]);
        const to = /to$/i.test(found[1]);
        from = read(String(to ? (h === 1 ? 12 : h - 1) : h), to ? "45" : /half/i.test(found[1]) ? "30" : "15", found[3]);
      } else if (take(B + `at (${[...numbers].reverse().join("|")})(?: o['’]?clock)?(?: ?([ap])\\.?m\\.?)?` + E)) from = read(String(number(found[1])), undefined, found[2]);
      else if (take(B + `(?:בשעה |ב)(${[...hebrewHours].reverse().join("|")})( וחצי| ורבע)?` + E)) from = read(String(find(hebrewHours, found[1]) + 1), found[2] ? (/חצי/.test(found[2]) ? "30" : "15") : undefined);
      else {
        // A bare number is only a time after "at", with minutes, or with am and pm. "4 people" stays a name.
        for (const pattern of ["at " + clock + "(?: ?o['’]?clock)?", "(?:בשעה |ב-?)" + clock, "(\\d{1,2})[:](\\d{2})(?: ?([ap])\\.?m\\.?)?", "(\\d{1,2})()(?: ?([ap])\\.?m\\.?)"]) {
          const was = rest;
          if (!take(B + pattern + last)) continue;
          from = read(found[1], found[2] || undefined, found[3]);
          if (from) {
            if (/ וחצי/.test(rest.slice(found.index, (found.index ?? 0) + 9))) { take(" וחצי" + E); from.m = 30; }
            break;
          }
          rest = was;
        }
      }
    }
  }
  const settle = (time: Time, like?: string) => {
    const half = time.half ?? like;
    if (half) return (time.h % 12) + (half === "p" ? 12 : 0);
    if (time.exact) return time.h;
    if (part === "morning") return time.h % 12;
    if (part === "noon") return time.h < 6 ? time.h + 12 : time.h;
    if (part === "afternoon" || part === "evening") return (time.h % 12) + 12;
    if (part === "night") return time.h === 12 ? 24 : time.h < 6 ? time.h + 24 : time.h + 12;
    // Nobody said morning or evening. From one to six the day is meant, not the night.
    return time.h < 7 ? time.h + 12 : time.h;
  };
  let hour: number | undefined;
  let minutesPast = 0;
  let untilHour = 0;
  if (from) {
    said.time = true;
    hour = settle(from, until?.half && !from.half && from.h % 12 <= until.h % 12 ? until.half : undefined);
    if (part === "night" && from.exact && !from.half && from.h === 0) hour = 24;
    minutesPast = from.m;
  } else if (part && !allDay) {
    said.time = true;
    hour = { morning: 9, noon: 12, afternoon: 14, evening: 19, night: 21 }[part];
  }

  if (weekday >= 0) {
    const ahead = (weekday - new Date(today).getUTCDay() + 7) % 7;
    const gone = hour !== undefined && cal.time(now) >= pad(Math.min(23, hour)) + ":" + pad(minutesPast);
    day = shift(today, ahead || (next || gone ? 7 : 0));
  }
  said.day = !!day;
  if (!day) {
    day = shown && shown > today ? shown : today;
    // A time that has passed today means tomorrow.
    if (day === today && hour !== undefined && cal.time(now) >= pad(Math.min(23, hour)) + ":" + pad(minutesPast)) day = shift(today, 1);
  }
  if (hour !== undefined && hour >= 24) { hour -= 24; later = 1; }
  day = shift(day, later);

  let startsAtMs: number | null = null;
  let endsAtMs: number | null = null;
  let skipped = false;
  if (hour === undefined) allDay = true;
  else {
    try {
      startsAtMs = cal.at(day, pad(hour) + ":" + pad(minutesPast));
      const end = until;
      if (end) {
        const start = hour * 60 + minutesPast;
        // "9 to 9:30" and "11 to 1": the first such time after the start.
        untilHour = end.half || end.exact ? settle(end) : [0, 12, 24].map((more) => (end.h % 12) + more).find((h) => h * 60 + end.m > start) ?? end.h;
        const over = untilHour >= 24 || untilHour * 60 + end.m <= hour * 60 + minutesPast;
        endsAtMs = cal.at(over ? shift(day, 1) : day, pad(untilHour % 24) + ":" + pad(end.m));
        said.length = true;
      } else endsAtMs = startsAtMs + (length || 60) * 60000;
    } catch {
      skipped = true;
      startsAtMs = endsAtMs = null;
    }
  }

  /* ---- What is left is the name, and a place after "at" or "@" ---- */
  const tidy = (words: string) => {
    let text = words.replace(/\s+/g, " ").trim();
    for (let i = 0; i < 4; i++) text = text.replace(/^(?:[,.;:\-–]|(?:on|at|from|for|by|to)(?= |$))\s*/iu, "").replace(/\s*(?:[,.;:\-–]| (?:on|at|from|for|by|to|the)| [בלמה]-?)$/iu, "").trim();
    return text;
  };
  let place = "";
  const split = rest.match(/\s(?:@|at)\s+(?=\S)(.+)$/iu);
  if (split && tidy(rest.slice(0, split.index))) {
    place = tidy(split[1]);
    rest = rest.slice(0, split.index);
  }
  // In Hebrew the place hangs on a letter: "קפה בבית הקפה". Only words that are places, so "פגישה בנושא הכסף" stays a name.
  const spot = place ? null : rest.match(new RegExp("\\s(?:ב-?(?=ה?(?:בית|משרד|מסעד|רחוב|רח['׳]|פארק|מרפא|סניף|תחנ|קניון|ספרי|בריכ|חדר|אולם|מרכז|קליניק|אוניברסיט|מוזיאון|תיאטרון|קולנוע|חוף|שוק|כיכר|גינ))|(?=אצל ))(.+)$", "u"));
  if (spot && tidy(rest.slice(0, spot.index))) {
    place = tidy(spot[1]);
    rest = rest.slice(0, spot.index);
  }
  let title = tidy(rest);
  if (/^\p{Ll}/u.test(title)) title = title[0].toUpperCase() + title.slice(1);
  return { title, place, day, allDay, days, startsAtMs, endsAtMs, skipped, unsure: unsure && hour === undefined, move: moving ? title : "", said };
}

/** An event only has a name. Its place stands behind the name, so every other screen shows it too. */
export const withPlace = (name: string, place: string) => name.trim() + (place.trim() ? " @ " + place.trim() : "");
export function splitPlace(title: string) {
  const at = title.lastIndexOf(" @ ");
  return at > 0 && title.slice(at + 3).trim() ? { name: title.slice(0, at).trim(), place: title.slice(at + 3).trim() } : { name: title, place: "" };
}
