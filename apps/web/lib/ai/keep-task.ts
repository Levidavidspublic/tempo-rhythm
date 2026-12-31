import type { calendar } from "../insforge/flow/dates";
import { clock, shift } from "../insforge/flow/dates";
import { namesMedicine } from "./dose";

/** Match the request, never rewrite the words sent to the draft. */
export function keepTaskLabel(text: string) {
  const request = text.trim().toLowerCase().replace(/\s+/g, " ");
  const english = request
    .replace(/^(?:hi|hey|ok|okay|tomorrow at \d{1,2}(?::\d\d)?(?: ?[ap]m)?)[, ]+/, "")
    .replace(/^(?:please|pls)[, ]+/, "")
    .replace(/^(?:can|could|would|will) you (?:please )?/, "");
  if (/^(?:remind me (?:what|why|how|who|where|when)\b|add (?:more detail|a joke)|put it simply|note that\b|schedule feels\b)/.test(english))
    return null;
  if (/^(?:remind me|set (?:a reminder|an alarm|reminder)|i need a reminder|don['’]t let me forget|create a task|add|put|schedule|note)(?: |: ?)\S/.test(english))
    return "Keep as a task";

  const hebrew = request.replace(/^(?:היי|בבקשה)[, ]+/, "");
  if (/^(?:שימי לב|שים לב|רשמי וברור|(?:(?:אפשר|תוכל|תוכלי) להזכיר|תזכירי?) לי (?:מה|למה|איך|מי|איפה|מתי) )/.test(hebrew))
    return null;
  if (/^(?:(?:אפשר|תוכל|תוכלי) (?:להזכיר לי|להוסיף)|תזכירי? לי|הזכר לי|הזכירי לי|תוסיפי|תוסיף|הוסף|הוסיפי|שים|שימי|ת?קבעי?|תזמן|תזמני|ת?רשמי|ת?רשום) \S/.test(hebrew))
    return "לשמור כמשימה";
  return null;
}

const weekdays = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const weekdayWord = `(?:${weekdays.join("|")})`;
// "on Friday" is explicit. A bare weekday may instead modify a noun.
const dateWords = new RegExp(
  String.raw`\b(?:tomm?orr?ow|(?<!USA )today|tonight|on ${weekdayWord}|(?<!about )${weekdayWord}(?=\s*(?:$|[,.!?]|(?:at|to|morning|afternoon|evening)\b|\d)))\b(?!['’])|(?<!\S)מחר(?=\s|[,.!?]|$)`,
  "gi",
);
// Without a marker like "pm", require "at" and a time boundary, not a quantity.
const hourWords = /\b(at )?(\d{1,2})(?::(\d\d))?(?: *([ap])\.?m\b\.?)?(?!\w)(?=\.?(?:\s|[,!?]|$))/gi;

/** Read the deadline at review time. Never modify the source message or a medicine instruction. */
export function taskDeadline(source: string, today: string, cal: ReturnType<typeof calendar>) {
  const plain = { title: source, day: today, time: "", question: "" };
  if (source.includes("\n") || namesMedicine(source)) return plain;
  const dates = source.match(dateWords) ?? [];
  const hours = [...source.matchAll(hourWords)].filter((hit) => {
    const [match, at, , minutes, period] = hit;
    if (period) return true;
    if (!at) return false;
    const rest = source.slice(hit.index + match.length);
    const before = source.slice(0, hit.index).replace(dateWords, "").trim();
    return minutes || !before || /^(?:please )?remind me$/i.test(before)
      || dates.some(date => rest.trimStart().startsWith(date))
      || /^\s*(?:$|[,.!?]|(?:to|about|for|with)\b)/i.test(rest);
  });
  const uncertain = { ...plain, question: "Which day and time did you mean?" };
  if (dates.some(date => /^\s+(?:morning|afternoon|evening)\b/i.test(source.slice(source.indexOf(date) + date.length)))) return uncertain;
  if (/\bat \d{1,2}(?::\d\d)? (?:or|and) (?:at )?\d/i.test(source)) return uncertain;
  if (dates.length > 1 || hours.length > 1 || /\b(?:next (?:week|month|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|this weekend|yesterday|at noon|at midnight)\b|\b(?:on )?\d+\/\d+(?!\s+of\b)\b|\d{4}-\d\d-\d\d/i.test(source))
    return uncertain;
  if (!dates.length && !hours.length) return plain;
  const word = dates[0]?.toLowerCase().replace(/^on /, "");
  const weekday = weekdays.indexOf(word ?? "");
  const offset = weekday >= 0
    ? (weekday - new Date(today).getUTCDay() + 7) % 7
    : word === "מחר" || word?.startsWith("tom") ? 1 : 0;
  const day = shift(today, offset);
  let time = word === "tonight" ? "20:00" : "";
  let question = "";
  if (hours.length) {
    const [, , h, m, suffix] = hours[0];
    const hour = Number(h), minute = Number(m ?? 0);
    if (hour > 23 || minute > 59 || (suffix && (hour > 12 || !hour))) return uncertain;
    if (word === "tonight" && (suffix?.toLowerCase() === "a" || hour === 0 || hour === 12)) return uncertain;
    if (!suffix && word !== "tonight" && hour >= 1 && hour <= 12)
      question = "AM or PM?";
    const pm = suffix ? suffix.toLowerCase() === "p" : word === "tonight" && hour < 12;
    time = clock(((suffix ? hour % 12 : hour) + (pm ? 12 : 0)) * 60 + minute);
  }
  if (time) {
    try { cal.at(day, time); } catch { return uncertain; }
  }
  const hit = hours[0];
  const withoutTime = hit ? source.slice(0, hit.index) + source.slice(hit.index + hit[0].length) : source;
  const title = withoutTime
    .replace(dateWords, "")
    .replace(/^\s*(?:please\s+)?remind me\b[\s,:]*(?:to\s+)?/i, "")
    .replace(/ {2,}/g, " ").trim().replace(/^[, ]+|[, ]+$/g, "");
  return title ? { title, day, time, question } : uncertain;
}
