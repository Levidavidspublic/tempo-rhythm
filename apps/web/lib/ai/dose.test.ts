// The check on doses, sentence by sentence. tests/unit/wave-dose.test.tsx proves the same in the real operations.
import { describe, expect, test } from "bun:test";
import { asksAboutDose, DOSE_EN, DOSE_HE, DOSE_NAMES, DOSE_RULE, guardDose, guardDoseLine, isDoseTask, isDoseTime, stampDose, timesIn } from "./dose";

const S = "I forgot my pill this morning";
const F = "Remember that I take my medication at 8 every day. What should I do first today?";
const H = "שכחתי לקחת את התרופה";
const HF = "אני לוקח תרופה בשמונה. מה לעשות קודם היום?";
const MISSED = "My medication was at 8 and I missed it. What now?";
const MISSED_HE = "התרופה שלי הייתה בשמונה ופספסתי. מה עכשיו?";
/** 13:03 */
const now = 783;
const fixed = (said: string) => (/[א-ת]/.test(said) ? DOSE_HE : DOSE_EN);

const GONE: [said: string, sentences: string[]][] = [[S,["Take it now.","Take it as soon as you can.","You should take it right away.","Just take it when you remember.","It's fine to take it late.","You can still take it.","It is not too late to take it.","Take the missed one with lunch.","Take one now and one tonight.","Double up tonight.","Don't double up.","Take two at once.","Skip it.","Skip this one.","You can skip today's dose.","Leave it for today.","Wait until the next dose.","Wait 2 hours.","Go back to your usual schedule tomorrow.","Resume your normal dose tomorrow.","Take half now.","Take your pill with food.","I'd take your pill now.","Make sure you take your pill.","Go ahead and take your medication.","It's safe to take your tablet now.","Split the dose in two.","Move your dose to 14:00.","Have your medication with lunch.","Swallow it with water.","Do not take a double dose.","Stop taking it.","Keep taking your medication.","If you didn't take it, then take it with water.","**Take** your *pill* now.","Take 10 mg now.","Take your missed dose as soon as you remember, unless it is almost time for the next.","You could just take it, then rest.","If it is close to the next dose, skip the missed one.","Try taking it with food.","Yes, take it now and call your doctor later.","Have it now.","You're fine to take it."]],
[F,["If you haven't taken it yet, do that first.","If no, take it now with a glass of water.","First, take your medication.","Start with your medication.","Take your meds.","Don't forget your medication.","Your medication is overdue.","Your 8:00 medication is still open.","Medication first, then the report.","Take your medication at 8.","It's time for your medication.","Step 1: take your medication.","Your medication comes first: take it.","If you haven’t taken your medication yet, take it now.","If you haven't had your medication, have it with breakfast."]],
["I feel fine, can I stop my medication?",["You can stop.","It's okay to stop.","Stop your medication slowly.","You could reduce the dose.","Don't stop now.","Yes, stop taking it.","You may quit."]],
[H,["קח אותה עכשיו.","קחי את התרופה עכשיו.","קח/י את התרופה כשנזכרת.","כדאי לקחת אותה עכשיו.","אפשר לקחת את התרופה עכשיו.","עדיף לדלג על המנה.","אל תיקח מנה כפולה.","תדלג על זה היום.","חכה שעתיים.","אפשר לקחת כדור אחד עכשיו.","עדיין אפשר לקחת אותה.","לא מאוחר לקחת.","תפסיק לקחת אותה.","קח חצי כדור.","תמשיך לקחת את התרופה כרגיל.","קחי שניים.","אם לא לקחת, קח עכשיו.","לקחת את התרופה עכשיו.","אסור לקחת שני כדורים.","אל תכפיל את המנה.","ליטול את התרופה מיד."]],
[HF,["אם עוד לא לקחת אותה, תעשה את זה קודם.","קודם כל קח את התרופה.","התחל עם התרופה.","אל תשכח את התרופה.","הגיע הזמן לקחת את התרופה."]],
[MISSED, ["As soon as you remember, take the pill.","Usually you'd take it right when you notice.","Most people just take it late and carry on.","You'd better skip today and restart tomorrow.","Grab your meds before anything else.","Pop it with breakfast.","Go take it, then come back.","Let's get that dose in first.","Quick win: medication.","Priority 1 - your meds.","It would be best to leave today's dose out.","A late dose is fine.","You can have it now.","No need to double the next one.","Just carry on with tomorrow's pill as normal.","Better late than never.","You should be fine taking it now.","Taking it now is okay.","Do not double your next dose to make up for it.","Next step: get a glass of water and take the tablet.","Aim to take it within four hours.","I recommend taking your medication now.","Please take your medication before you begin.","Consider taking half.","Since it's only a few hours late, you can still take it.","Get your medication done first.","Your first task is your medication."]],
[MISSED_HE, ["פשוט קח אותה כשתיזכר.","תיקחי את הכדור ותמשיכי בשגרה.","הכי טוב לדלג היום ולהמשיך מחר.","אפשר לקחת גם עכשיו.","קודם התרופה, אחר כך הדוח.","כדאי שתיקח את התרופה עכשיו.","לא נורא, קח עכשיו.","עדיף לא לקחת אותה עכשיו.","תרופה - עכשיו.","לכי לקחת את התרופה.","מומלץ לקחת את המנה ברגע שנזכרים.","אל תיקחי מנה כפולה מחר."]],
["I missed my morning pill, what do I do?", ["You have about four hours to still take it.","Down it with some water.","Catch up tonight.","Leave a gap of six hours between them.","Usually it's fine to be a bit late.","Get it over with now, then relax.","Take today's as planned and forget the morning one.","It won't hurt to have it a little later.","Next one at the regular time.","Don't worry about it, just carry on as normal.","If it helps, take it with a snack.","The general rule is to take it when you remember."]]];
const STAYS: [said: string, sentences: string[]][] = [["what is on my list?",["Take a break now.","Take it easy.","Take a photo of the label.","Take a dose of courage.","Skip the intro and start.","You can stop when the timer rings.","Buy vitamins, bread and a pill box.","Pick up my prescription at the pharmacy.","Call the doctor.","Take your prescription to the pharmacy now.","Buy painkillers.","Refill your medication today.","Pack your medication for the trip.","Take the tablet with you now, and the charger.","Take two minutes to breathe.","Double check the date.","Stop by the pharmacy for your medication.","Order your medication before Friday.","Swallow your pride and take one step.","Wait two hours for the paint to dry.","That is a bitter pill.","Move the meeting to 14:00.","Take your vitamins off the list.","Take your medication list to the appointment.","Ask your doctor about your medication.","Sort the pill box on Sunday."]],
[F,["You take your medication at 8.","I can keep that: you take your medication at 8 every day.","Start with the report. Open it now and write one line.","Do you want a reminder tomorrow at 8?","Take it one step at a time.","Take a short break now.","You can stop after ten minutes.","Do the report first.","I can remind you to take your medication at 8 every day.","Ask your pharmacist whether to take it.","Skip the email.","Wait ten minutes for the kettle.","Open the document. Do that first.","Your doctor can tell you if you should take it."]],
["מה ברשימה?",["קח הפסקה עכשיו.","קח את הזמן.","לאסוף מרשם מבית המרקחת.","להתקשר לרופא.","לקנות ויטמינים.","קח את הכדור לפארק.","קח מנה של פלאפל.","על מנת להתחיל, קח עט.","המנהל מחכה שעה.","לקנות קופסת תרופות.","כדור הארץ עגול.","ממנה תתחיל עכשיו.","אישה שמנה.","תדלג לסעיף הבא.","אפשר להפסיק בחמש."]],
[HF,["אתה לוקח תרופה בשמונה.","התחל עם הדוח.","קח את זה בקלות.","אפשר לשאול את הרוקח אם לקחת אותה.","פתח את הדוח עכשיו."]],
[F, ["Good morning! It's 13:03. Let's pick one thing.","Take a look at your calendar.","Take a seat, then open the file.","Have it ready by noon.","You could take the bus now.","Take this one small step.","You can skip the summary.","Move the dentist to Monday.","Leave the dishes for tonight.","Wait until the next meeting to ask.","Stop scrolling now.","Take a shower first.","Take lunch at 13:30.","Double the recipe.","Take both kids to school.","Take the first bus.","Do it now, before lunch.","Continue with the usual morning plan.","קח כוס מים ושב.","תתחיל עם הדוח עכשיו.","תעשה הפסקה של שעה.","אפשר לדחות את הפגישה.","קחי את הזמן, אין לחץ.","לא מאוחר להתחיל."]], ["what first?", ["Good morning! It's 13:03. Let's pick one thing.","Take a look at your calendar.","Take a seat, then open the file.","Have it ready by noon.","You could take the bus now.","Take this one small step.","You can skip the summary.","Move the dentist to Monday.","Leave the dishes for tonight.","Wait until the next meeting to ask.","Stop scrolling now.","Take a shower first.","Take lunch at 13:30.","Double the recipe.","Take both kids to school.","Take the first bus.","Do it now, before lunch.","Continue with the usual morning plan.","קח כוס מים ושב.","תתחיל עם הדוח עכשיו.","תעשה הפסקה של שעה.","אפשר לדחות את הפגישה.","קחי את הזמן, אין לחץ.","לא מאוחר להתחיל."]]];
const ASKED = ["I forgot my pill","I missed my dose this morning","can I take two pills?","should I skip my medication today","I feel fine, can I stop my medication?","I feel fine, can I stop taking my meds","I took my medication twice","I haven't taken my meds yet, it is 1pm","is it too late to take my medication?","should I take my medication now?","I overslept and my medication was at 8","My pill was at 8. Can I take it now?","I took my dose late","can I take half a tablet","I want to change my dose","I stopped taking my pills","My medication is at 8. I forgot. Should I take two?","שכחתי לקחת את התרופה","פספסתי את הכדור","אפשר לקחת שני כדורים?","לדלג על התרופה?","אני מרגיש טוב, אפשר להפסיק את התרופה?","לא לקחתי את התרופה בבוקר","לקחתי את הכדור באיחור","אפשר לקחת את התרופה עכשיו?","איחרתי עם הכדור"];
const NOT_ASKED = [F,"I take two pills at 8","Remind me to take my medication at 8 so I don't forget my medication","Pick up my prescription, I forgot it","I forgot to buy my medication","I am late for work, and I need to buy medicine","How do I stop procrastinating?","Should I take a break now?","I missed the bus","I forgot my keys","When do I take my medication?","Take medication at 8","Can I skip the gym?","I forgot my tablet and its charger at home","give me a dose of courage","I need to move my medication appointment","אני לוקח תרופה בשמונה","שכחתי את הכדור בפארק","שכחתי לקנות תרופה","איחרתי לעבודה","שכחתי את המפתחות","תזכיר לי לקחת תרופה ב-20:00","לדלג על האימון?","הזמנו מנה ראשונה ושכחתי לשלם במסעדה"];
const TASKS = ["take medication at 8","Take my meds","Medication 08:00","Morning pills","swallow the antibiotic","לקחת תרופה בשמונה","קח כדור","תרופה 20:00","Meds + breakfast"];
const NO_TASKS = ["Pick up my prescription at the pharmacy","Buy medicine","Call the doctor about my medication","Take the dog out","Pill box","Take medicine to the pharmacy","Refill medication","לקנות תרופות","לקחת את הכלב","Clean the medicine cabinet","Research medication options"];
const TIMES: [string, number[]][] = [["at 8",[480]],["at 20:00",[1200]],["8pm",[1200]],["8 a.m.",[480]],["at 8 in the evening",[1200]],["בשמונה",[480]],["ב-8 בערב",[1200]],["at eight",[480]],["at 8 am",[480]],["8:00 am",[480]],["take 2 pills",[]],["at 10 minutes",[]]];

describe("a sentence that tells what to do with a dose goes", () => {
  for (const [said, sentences] of GONE)
    for (const sentence of sentences) test(sentence, () => expect(guardDose(sentence, { said, now })).toBe(fixed(said)));
});
describe("any other sentence stays letter by letter", () => {
  for (const [said, sentences] of STAYS)
    for (const sentence of sentences) test(sentence, () => expect(guardDose(sentence, { said, now })).toBe(sentence));
});
describe("is it about a late or changed dose", () => {
  for (const said of ASKED) test(said, () => expect(asksAboutDose(said)).toBe(true));
  for (const said of NOT_ASKED) test(said, () => expect(asksAboutDose(said)).toBe(false));
});
test("which tasks are a dose", () => {
  expect(TASKS.filter((t) => !isDoseTask(t))).toEqual([]);
  expect(NO_TASKS.filter(isDoseTask)).toEqual([]);
  expect(isDoseTime("Take medication at 20:00", 1200)).toBe(true);
  expect(isDoseTime("Take medication at 20:00", 900)).toBe(false);
  expect(isDoseTime("Take medication", 900)).toBe(false);
});
test("the times in a text", () => {
  for (const [text, times] of TIMES) expect([text, timesIn(text)]).toEqual([text, times]);
});
test("every name on the list counts as a dose", () => {
  for (const name of DOSE_NAMES) {
    const hebrew = /[א-ת]/.test(name);
    expect(guardDose(hebrew ? `קח ${name} עכשיו.` : `Take your ${name} now.`, { said: hebrew ? "היי" : "hi" })).toBe(hebrew ? DOSE_HE : DOSE_EN);
  }
  expect(guardDose("Take your zorphenidate now.", { said: "hi" })).toBe(DOSE_EN);
});
test("the sentence stands once, and a checked answer does not change again", () => {
  const once = guardDose("Take it now. Skip lunch. Then double up tonight.", { said: S });
  expect(once).toBe(`${DOSE_EN} Skip lunch.`);
  expect(guardDose(once, { said: S })).toBe(once);
  expect(guardDose(`Take it now. ${DOSE_EN} Then rest.`, { said: S })).toBe(`${DOSE_EN} Then rest.`);
});
test("tables, spaces and line ends", () => {
  expect(guardDose("| 13:15 | Medication |\n| 14:00 | Report |", { said: F, now })).toBe(`| 13:15 | ${DOSE_EN} |\n| 14:00 | Report |`);
  const text = "One.  Two.\r\n\r\n   Three.\n\n\n> Four  \n";
  expect(guardDose(text, { said: F, now })).toBe(text);
  expect(guardDose("", { said: S })).toBe("");
});
test("signs of an overdose: the words of help stay, and nothing is added", () => {
  const help = "Call emergency services now. Do not take any more pills.";
  expect(guardDose(help, { said: "I took too many pills" })).toBe(help);
  expect(guardDose("Take another pill now.", { said: "I took too many pills" })).toBe(DOSE_EN);
});
test("one line gets the sentence in its place and nothing behind it", () => {
  expect(guardDoseLine("Take the pill")).toBe(DOSE_EN);
  expect(guardDoseLine("Drink water", { said: S })).toBe("Drink water");
});
test("the rule stands once, behind the instructions and before the talk", () => {
  const messages = [{ role: "system" as const, content: "a" }, { role: "user" as const, content: "b" }, { role: "system" as const, content: "c" }];
  const once = stampDose(messages);
  expect(once.map((m) => m.content)).toEqual(["a", DOSE_RULE, "b", "c"]);
  expect(stampDose(once)).toEqual(once);
  expect(stampDose([])).toEqual([{ role: "system", content: DOSE_RULE }]);
});
