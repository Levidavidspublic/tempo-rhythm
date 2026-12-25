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
