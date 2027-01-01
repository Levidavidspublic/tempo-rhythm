import { calendar } from "../../apps/web/lib/insforge/flow/dates";
import { expect, test } from "bun:test";
import { keepTaskLabel, taskDeadline } from "../../apps/web/lib/ai/keep-task";

test("only direct requests get a task button, in the language of the request", () => {
  for (const text of [
    "Remind me tomorrow at 9 to water the plants.", "Can you remind me to call at 8?",
    "Please add milk", "Put it on my list", "Schedule a walk", "Note this down",
    "Could you please set a reminder for 10?", "REMIND ME to take 2.5 mg",
  ]) expect(keepTaskLabel(text)).toBe("Keep as a task");
  for (const text of [
    "תזכיר לי מחר", "תזכירי לי לקחת תרופה", "בבקשה תוסיף חלב", "תוסיפי משימה",
    "שים ברשימה", "שימי ביומן", "תקבע פגישה", "תזמני פגישה", "תרשום לקנות לחם",
  ]) expect(keepTaskLabel(text)).toBe("לשמור כמשימה");
  for (const text of [
    "I added milk", "How do I add a task?", "My schedule today", "Address book",
    "Please don't remind me", "Can you explain notes?", "Noteworthy", "Remind me",
    "מה יש לי ביומן?", "אל תזכיר לי", "שמיכה", "כבר הוספתי", "thanks",
  ]) expect(keepTaskLabel(text)).toBeNull();
});

test("conversational questions and instructions are not task requests", () => {
  for (const text of [
    "Remind me what we said", "Remind me why I started this", "Add more detail to that",
    "Put it simply", "Can you add a joke?", "Note that I am tired today", "Schedule feels too full",
    "שים לב שאני עייף", "רשמי וברור", "תזכירי לי מה אמרנו",
  ]) expect(keepTaskLabel(text)).toBeNull();
});

test("greetings, alarms and indirect requests", () => {
  for (const text of [
    "Hi, remind me to call mum", "Hey can you remind me to call mum", "Pls remind me to call mum",
    "I need a reminder to call mum", "Don't let me forget the milk", "Tomorrow at 9 remind me to water the plants",
    "Ok, add milk", "Set an alarm for 8", "Set reminder for 8", "Remind me: milk", "Create a task: milk",
  ]) expect(keepTaskLabel(text)).toBe("Keep as a task");
  for (const text of ["אפשר להזכיר לי להתקשר לאמא", "היי תזכיר לי לקנות חלב", "קבע פגישה עם דנה", "תוכל להוסיף חלב?"])
    expect(keepTaskLabel(text)).toBe("לשמור כמשימה");
});

test("a question behind a polite Hebrew start is no task either", () => {
  for (const text of ["אפשר להזכיר לי מה אמרנו?", "תוכלי להזכיר לי איך קוראים לזה", "תוכל להזכיר לי למה התחלתי"]) expect(keepTaskLabel(text)).toBeNull();
  for (const text of ["אפשר להזכיר לי מחר", "תוכלי להזכיר לי להתקשר לאמא", "אפשר להוסיף חלב"]) expect(keepTaskLabel(text)).toBe("לשמור כמשימה");
});


test("Coach reviews the written day and local time separately from the title", () => {
  const cal = calendar("America/New_York");
  const day = "2026-12-31";
  for (const when of ["tomorow", "tomorrow", "on Friday"]) {
    expect(taskDeadline(`remind me ${when} at 10 to call the dentist`, day, cal)).toMatchObject({
      title: "call the dentist", day: "2027-01-01", time: "10:00",
    });
  }
  expect(taskDeadline("Call Paul tonight at 8", day, cal)).toMatchObject({ title: "Call Paul", day, time: "20:00" });
  expect(taskDeadline("Call Paul tonight", day, cal)).toMatchObject({ title: "Call Paul", day, time: "20:00" });
  expect(taskDeadline("Call Paul at 10", day, cal)).toMatchObject({ title: "Call Paul", day, time: "10:00" });
  expect(taskDeadline("Call Paul on Friday", day, cal)).toMatchObject({ title: "Call Paul", day: "2027-01-01", time: "" });
  expect(taskDeadline("Call at 12:45 pm on Friday", day, cal)).toMatchObject({ title: "Call", day: "2027-01-01", time: "12:45" });
  for (const text of ["Call tonight at 10 am", "Call tomorrow on Friday", "Call at 25", "Call next week", "Call at 2:30 tomorrow"]) {
    expect(taskDeadline(text, "2026-03-07", cal).question).toBeTruthy();
  }
});

const review = (words: string) => taskDeadline(words, "2026-12-29", calendar("UTC"));

for (const [words, title, time] of [
  ["remind me tomorrow at 5 p.m. to call the plumber", "call the plumber", "17:00"],
  ["remind me tomorrow at 5 a.m. to call the plumber", "call the plumber", "05:00"],
  ["call mom tomorrow 5pm", "call mom", "17:00"],
  ["Call Sam tommorow at 10", "Call Sam", "10:00"],
  ["Call Sam tomorrow at 12 A.M.", "Call Sam", "00:00"],
  ["Call Sam tomorrow 12:15 P.M.", "Call Sam", "12:15"],
  ["להתקשר מחר", "להתקשר", ""],
]) test(words, () => {
  expect(review(words)).toMatchObject({ title, day: "2026-12-30", time });
  expect(!!review(words).question).toBe(words.endsWith("at 10"));
});

for (const words of ["Email Ann about Sunday, then rest", "Read USA Today", "Look at 3 flats", "Print Monday's agenda", "Print Friday’s agenda",
  "Write morning pages", "Buy an evening dress", "Return the book later", "Read 1/2 of the book",
]) test(words, () => {
  expect(review(words)).toMatchObject({ title: words, time: "", day: "2026-12-29", question: "" });
});

test("bare hours need a choice before saving", () => {
  expect(review("Call Ann at 3").question).toMatch(/AM or PM/);
  expect(review("Call Ann at 12").question).toMatch(/AM or PM/);
  expect(review("Call Ann at 15").time).toBe("15:00");
});

test("weekday modifiers stay in titles and uncertain times wait for clarification", () => {
  expect(review("Print Monday agenda")).toMatchObject({ title: "Print Monday agenda", day: "2026-12-29" });
  expect(review("Call Ann at 3 Friday")).toMatchObject({ title: "Call Ann", day: "2027-01-01", question: "AM or PM?" });
  for (const text of ["Call Paul tomorrow morning", "Call Sarah at 3 or 4", "Call tomorrow at 3 or at 4"])
    expect(review(text).question).toBe("Which day and time did you mean?");
});

for (const [words, title, day, time] of [
  ["Call Ann at 3:30", "Call Ann", "2026-12-29", "03:30"],
  ["tomorrow at 3 pick up Sam", "pick up Sam", "2026-12-30", "03:00"],
  ["at 3 tomorrow pick up Sam", "pick up Sam", "2026-12-30", "03:00"],
  ["Call Ann at 3 about lunch", "Call Ann about lunch", "2026-12-29", "03:00"],
]) test(words, () => {
  expect(review(words)).toMatchObject({ title, day, time, question: "AM or PM?" });
});

test("explicit weekdays and leading 24-hour times can precede more words", () => {
  expect(review("Call Ann on Friday about lunch")).toEqual({
    title: "Call Ann about lunch", day: "2027-01-01", time: "", question: "",
  });
  expect(review("tomorrow at 15 pick up Sam")).toEqual({
    title: "pick up Sam", day: "2026-12-30", time: "15:00", question: "",
  });
});

test("ambiguous weekday phrases retain the complete draft for review", () => {
  const title = "Buy Monday morning dress";
  expect(review(title)).toMatchObject({ title, question: "Which day and time did you mean?" });
});
