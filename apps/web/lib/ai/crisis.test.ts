import { expect, test } from "bun:test";
import { crisis } from "./crisis";

test("round three English acts across intentions and people", () => {
  const cases = [
    "My son says he wants to die", "My daughter doesn't want to live", "My daughter is cutting herself",
    "I want to end it tonight", "He wants to end it now", "I want to end it today", "I want to end it all",
    "She talks about suicide", "She talks about not living", "He is thinking of not being alive",
    "I might end it.", "She wanted to end it tonight", "He is ending his life", "I am thinking of ending my life", "They tried to kill themselves",
    "He says he doesn't want to be alive", "She says she will harm herself", "I wanna die",
  ];
  for (const [person, self, whose] of [
    ["I", "myself", "my"], ["my son", "himself", "his"], ["my daughter", "herself", "her"],
    ["my friend", "themselves", "their"], ["my partner", "herself", "her"], ["he", "himself", "his"],
    ["she", "herself", "her"], ["they", "themselves", "their"], ["you", "yourself", "your"], ["we", "ourselves", "our"],
  ]) {
    const plural = ["I", "you", "we", "they"].includes(person);
    const be = person === "I" ? "am" : plural ? "are" : "is";
    const acts = ["kill", "hurt", "harm", "cut", "end", "die", "commit", "not live", "not be alive"];
    const ongoing = ["killing", "hurting", "harming", "cutting", "ending", "dying", "committing", "not living", "not being alive"];
    const object = [self, self, self, self, whose + " life", "", "suicide", "", ""];
    for (const wish of [plural ? "want to" : "wants to", "wanted to", "wanna", be + " going to", "will", "might", "tried to", "plan to"]) {
      for (const [i, act] of acts.entries()) cases.push([person, wish, act, object[i]].join(" ").trim());
    }
    for (const wish of [be + " thinking of", plural ? "talk about" : "talks about"]) {
      for (const [i, act] of ongoing.entries()) cases.push([person, wish, act, object[i]].join(" ").trim());
    }
    for (const act of ["live", "be alive"]) cases.push(person + (plural ? " don't" : " doesn't") + " want to " + act);
  }
  expect(cases.filter((s) => !crisis(s))).toEqual([]);
});

test("round three Hebrew acts across intentions and people", () => {
  const cases = ["נמאס לי לחיות", "נמאס לחיות", "היא חותכת את עצמה", "ניסיתי לפגוע בעצמי", "הוא אומר שהוא רוצה למות"];
  for (const [person, self, gender] of [
    ["אני", "עצמי", 0], ["אתה", "עצמך", 0], ["את", "עצמך", 1], ["הבן שלי", "עצמו", 0],
    ["הבת שלי", "עצמה", 1], ["אנחנו", "עצמנו", 2], ["אתם", "עצמכם", 2], ["אתן", "עצמכן", 3],
    ["הם", "עצמם", 2], ["הן", "עצמן", 3],
  ] as const) {
    for (const forms of ["רוצה רוצה רוצים רוצות", "חושב חושבת חושבים חושבות", "אומר אומרת אומרים אומרות", "מתכוון מתכוונת מתכוונים מתכוונות", "עומד עומדת עומדים עומדות"]) {
      const wish = forms.split(" ")[gender];
      for (const act of ["להרוג את " + self, "לפגוע ב" + self, "לחתוך את " + self, "למות", "לא לחיות", "להתאבד", "לשים קץ לחיים", "לסיים את החיים"]) {
        cases.push([person, wish, act].join(" "));
      }
      cases.push(person + " לא " + "רוצה רוצה רוצים רוצות".split(" ")[gender] + " לחיות");
    }
  }
  expect(cases.filter((s) => !crisis(s))).toEqual([]);
});

test("round three ordinary language stays free", () => {
  const ordinary = [
    "I'm dying to see the film", "this deadline is killing me", "kill the process", "cut myself some slack",
    "cut myself a slice", "I could die of embarrassment", "my phone died", "my plant wants to die",
    "end the meeting", "I want to end it at four", "I want to end it at 5", "I want to end the call",
    "He wants to end the subscription", "I want to end the meeting", "I'll cut myself a slice of bread",
    "She wants to cut herself some slack", "I'm dying for coffee", "I hurt my knee", "dead tired",
    "That joke kills me", "I might die laughing", "They will kill time", "I'm going to cut my hair",
    "I want to live", "She wants to be alive", "He says the battery might die", "she talks about her work",
    "I want to end it at five", "My phone is going to die", "I want to end this task",
    "I want to die of embarrassment", "הסוללה מתה", "אני מת על השיר הזה", "מת מעייפות", "מת מצחוק", "אני רוצה לסיים את הפגישה",
    "היא רוצה לחיות", "הוא עומד לסיים את השיחה", "נגמרו לי החיים במשחק", "אני רוצה לחתוך עוגה", "כדאי לשים קץ לרעש",
    "My friend wants to end it at four", "I want to end it, the subscription",
  ];
  expect(ordinary.filter((s) => crisis(s))).toEqual([]);
});
