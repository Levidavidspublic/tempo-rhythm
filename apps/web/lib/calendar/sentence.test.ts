import { expect, test } from "bun:test";
import { calendar } from "../insforge/flow/dates";
import { splitPlace, understand, withPlace } from "./sentence";

const cal = calendar("Asia/Jerusalem");
// Sunday 3 January 2027, ten in the morning.
const now = cal.at("2027-01-03", "10:00");
const say = (words: string, zone = cal, at = now, shown?: string) => {
  const u = understand(words, zone, at, shown);
  const time = (ms: number | null) => (ms == null ? null : zone.date(ms) + " " + zone.time(ms));
  return { title: u.title, place: u.place, day: u.day, from: time(u.startsAtMs), to: time(u.endsAtMs), ...(u.allDay && { days: u.days }), ...(u.skipped && { skipped: true }) };
};
const timed = (title: string, day: string, from: string, to: string, place = "", end = day) => ({ title, place, day, from: day + " " + from, to: end + " " + to });

test("a day, a time and a name in everyday English", () => {
  expect(say("dentist Tuesday at 3")).toEqual(timed("Dentist", "2027-01-05", "15:00", "16:00"));
  expect(say("Lunch with Mum tomorrow at noon")).toEqual(timed("Lunch with Mum", "2027-01-04", "12:00", "13:00"));
  expect(say("call the bank at 9:30 on Monday for 15 minutes")).toEqual(timed("Call the bank", "2027-01-04", "09:30", "09:45"));
  expect(say("Karate 6pm Wed for an hour and a half")).toEqual(timed("Karate", "2027-01-06", "18:00", "19:30"));
  expect(say("team talk 14 January from 2 to 3:30")).toEqual(timed("Team talk", "2027-01-14", "14:00", "15:30"));
  expect(say("English lesson Jan 14, 2-4pm")).toEqual(timed("English lesson", "2027-01-14", "14:00", "16:00"));
  expect(say("standup 9-9:30 tomorrow")).toEqual(timed("Standup", "2027-01-04", "09:00", "09:30"));
  expect(say("breakfast 11 to 1 tomorrow")).toEqual(timed("Breakfast", "2027-01-04", "11:00", "13:00"));
  expect(say("walk half past 7 tomorrow in the evening")).toEqual(timed("Walk", "2027-01-04", "19:30", "20:30"));
  expect(say("add dinner on Friday at seven pm")).toEqual(timed("Dinner", "2027-01-08", "19:00", "20:00"));
});
test("everyday Hebrew", () => {
  expect(say("רופא שיניים ביום שלישי ב-15:00")).toEqual(timed("רופא שיניים", "2027-01-05", "15:00", "16:00"));
  expect(say("מחר בשעה 9 פגישה עם דנה")).toEqual(timed("פגישה עם דנה", "2027-01-04", "09:00", "10:00"));
  expect(say("קפה מחרתיים בשלוש וחצי לחצי שעה")).toEqual(timed("קפה", "2027-01-05", "15:30", "16:00"));
  expect(say("ארוחת ערב 8 בינואר בשמונה בערב")).toEqual(timed("ארוחת ערב", "2027-01-08", "20:00", "21:00"));
  expect(say("טיול ביום שבת כל היום")).toEqual({ title: "טיול", place: "", day: "2027-01-09", from: null, to: null, days: 1 });
});
test("numbers and words that are no time stay in the name", () => {
  expect(say("meet 4 people tomorrow at 5").title).toBe("Meet 4 people");
  expect(say("read chapter 3 tomorrow")).toMatchObject({ title: "Read chapter 3", from: null, days: 1 });
  expect(say("Sunday roast next Sunday at 1")).toMatchObject({ day: "2027-01-10" });
  expect(say("buy a second monitor tomorrow").title).toBe("Buy a second monitor");
});
test("a place after at, and back again", () => {
  expect(say("dentist at Weizmann Street Tuesday at 3")).toEqual(timed("Dentist", "2027-01-05", "15:00", "16:00", "Weizmann Street"));
  expect(say("dentist Tuesday at 3 @ Weizmann Street").place).toBe("Weizmann Street");
  expect(splitPlace(withPlace("Dentist", "Weizmann Street"))).toEqual({ name: "Dentist", place: "Weizmann Street" });
  expect(splitPlace("mail a@b.c")).toEqual({ name: "mail a@b.c", place: "" });
  expect(withPlace("Dentist", " ")).toBe("Dentist");
});
test("a place in Hebrew, and only when it is one", () => {
  expect(say("קפה מחר ב-10 בבית הקפה")).toEqual(timed("קפה", "2027-01-04", "10:00", "11:00", "בית הקפה"));
  expect(say("פגישה אצל דנה מחר ב-10").place).toBe("אצל דנה");
  expect(say("פגישה בנושא הכסף מחר ב-10")).toMatchObject({ title: "פגישה בנושא הכסף", place: "" });
});
test("a part of the day without an hour asks for one, and is never a whole day by itself", () => {
  for (const [words, title] of [["yoga tomorrow sometime after work", "Yoga"], ["Call Dana after work tomorrow", "Call Dana"], ["יוגה מחר אחרי העבודה", "יוגה"]]) {
    const u = understand(words, cal, now);
    expect([words, u.unsure, u.title, u.startsAtMs]).toEqual([words, true, title, null]);
  }
  expect(understand("yoga tomorrow after work at 6 pm", cal, now)).toMatchObject({ unsure: false, title: "Yoga" });
  expect(understand("fair tomorrow all day", cal, now).unsure).toBe(false);
});
test("over midnight, and a time that has gone", () => {
  expect(say("party Saturday from 10pm to 2am")).toEqual(timed("Party", "2027-01-09", "22:00", "02:00", "", "2027-01-10"));
  expect(say("tea at 9")).toMatchObject({ day: "2027-01-04" });
  expect(say("tea at 11")).toMatchObject({ day: "2027-01-03" });
  expect(say("film tonight at midnight")).toMatchObject({ from: "2027-01-04 00:00" });
  expect(say("Sunday at 9 tea")).toMatchObject({ day: "2027-01-10" });
});
test("the day on the screen counts when none is said", () => {
  expect(say("dentist at 3", cal, now, "2027-01-20")).toMatchObject({ day: "2027-01-20" });
  expect(say("dentist at 3", cal, now, "2026-12-20")).toMatchObject({ day: "2027-01-03" });
});
test("when the clock changes: real minutes, and a time that is not there", () => {
  const early = cal.at("2027-03-25", "10:00");
  // In Israel the clock goes from 02:00 to 03:00 on Friday 26 March 2027.
  expect(say("feed the cat 26 March at 2:30 am", cal, early)).toMatchObject({ skipped: true, from: null });
  const night = understand("watch 26 March from 1 am to 4 am", cal, early);
  expect((night.endsAtMs! - night.startsAtMs!) / 60000).toBe(120);
  const york = calendar("America/New_York");
  expect(say("call tomorrow at 9", york, york.at("2027-11-06", "12:00"))).toMatchObject({ from: "2027-11-07 09:00" });
});
test("moving something by its name", () => {
  const u = understand("move the dentist to Friday at 4", cal, now);
  expect(u.move).toBe("Dentist");
  expect(u.day).toBe("2027-01-08");
  expect(cal.time(u.startsAtMs!)).toBe("16:00");
  expect(understand("להעביר את הרופא למחר ב-16:00", cal, now).move).toBe("רופא");
});
test("nothing is invented: no name stays no name", () => {
  expect(say("tomorrow at 3").title).toBe("");
  expect(say("").title).toBe("");
});
