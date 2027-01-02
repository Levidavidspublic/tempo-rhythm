import { expect, test } from "bun:test";
import { keepTaskLabel } from "../../apps/web/lib/ai/keep-task";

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
