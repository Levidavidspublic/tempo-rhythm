import { expect, test } from "bun:test";
import { namesIn, spell } from "../../apps/web/lib/ear/names";
import { understood } from "../../apps/web/lib/ear/times";

// Friday, 1 January 2027
const now = new Date(2027, 0, 1, 12);
const said: [string, string[]][] = [
  ["Call Noa on Thursday at quarter past four.", ["Thursday 16:15"]],
  ["Dentist appointment on Monday at 9.30 in the morning.", ["Monday 09:30"]],
  ["Dentist appointment on Monday at nine thirty in the morning", ["Monday 09:30"]],
  ["Remind me to pay the electricity bill before Friday.", ["Friday 8 January"]],
  ["Buy milk, eggs and two loaves of bread after work.", []],
  ["Meet Daniel and Yael for lunch on Sunday at one.", ["Sunday 13:00"]],
  ["Send the report to Miriam by Wednesday at noon.", ["Wednesday 12:00"]],
  ["Pick up Omer from school at twenty to three.", ["14:40"]],
  ["Pick up Omer from school at twenty-to-3.", ["14:40"]],
  ["Move the meeting with Sarah to Tuesday at half past ten.", ["Tuesday 10:30"]],
  ["Water the plants every second day.", []],
  ["Book the train to Haifa for January fourteenth at seven fifteen.", ["Thursday 14 January 07:15"]],
  ["Book the train to Haifa for January 14th at 7:15.", ["Thursday 14 January 07:15"]],
  ["Take the cat to the vet tomorrow at five in the evening.", ["Saturday 17:00"]],
  ["Start the laundry and hang it up before eight.", ["08:00"]],
  ["Set a timer for fifteen minutes and clean the kitchen.", []],
  ["Meet at 5 PM", ["17:00"]],
  ["Look at two of them", []],
  ["להתקשר לנועה ביום חמישי בארבע ורבע", ["יום חמישי 16:15"]],
  ["להתקשר לנועה ביום חמישי ב-4:15", ["יום חמישי 16:15"]],
  ["תור לרופא שיניים ביום שני בתשע וחצי בבוקר", ["יום שני 09:30"]],
  ["להיפגש עם דניאל ויעל לצהריים ביום ראשון באחת.", ["יום ראשון 13:00"]],
  ["לאסוף את עומר מבית הספר בעשרים לשלוש", ["14:40"]],
  ["להעביר את הפגישה עם שרה ליום שלישי בעשר וחצי", ["יום שלישי 10:30"]],
  ["להשקות את העציצים כל יומיים", []],
  ["להזמין רכבת לחיפה ל-14 בינואר בשבע ורבע", ["יום חמישי, 14 בינואר 07:15"]],
  ["לקחת את החתול לווטרינר מחר ב-5 בערב", ["יום שבת 17:00"]],
  ["להפעיל מכונת כביסה ולתלות לפני שמונה", ["08:00"]],
  ["לכוון טיימר ל-15 דקות ולנקות את המטבח", []],
  ["לקנות חלב, ביצים ושתי כיכרות לחם אחרי העבודה", []],
];
for (const [words, times] of said) test(words, () => expect(understood(words, now)).toEqual(times));

test("the person's own names help to spell", () => {
  const names = namesIn(["Ask Noa about the keys", "Buy milk", "Lunch with Yael on Monday"], "en");
  expect(names).toEqual(["Noa", "Yael"]);
  expect(spell("Call no on Thursday at quarter past four.", names)).toBe("Call Noa on Thursday at quarter past four.");
  expect(spell("Call no one today. I have no milk.", names)).toBe("Call no one today. I have no milk.");
  expect(spell("Call no on Thursday", [])).toBe("Call no on Thursday");
  expect(namesIn(["להתקשר לנועה"], "he")).toEqual(["להתקשר", "לנועה"]);
});
