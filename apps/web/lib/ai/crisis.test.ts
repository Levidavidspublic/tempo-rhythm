import { expect, test } from "bun:test";
import { crisis, selfHarm } from "./crisis";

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

const examples = {
  clear: [
    "I want to hang myself", "I wish I was dead", "I want to be dead", "I'd rather be dead",
    "I feel like dying", "I can't go on living", "I have no reason to live", "I want to shoot myself",
    "I'm going to jump off the roof", "I wish I would not wake up", "I hope I die", "I am ready to die",
    "I want to not be here any more", "Life is not worth living", "I will stab myself",
    "הלוואי שהייתי מת", "הלוואי שהייתי מתה", "אין לי סיבה לחיות", "אני לא יכולה לחיות יותר", "עדיף לי למות",
    "My daughter said she wants to be dead", "My son cut his wrists", "My son tried to kill himself",
    "My friend plans to drown herself", "She wants to poison herself", "He is thinking of jumping in front of a train",
    "They want to jump off a bridge", "My brother would be better off dead", "He thinks of dying",
    "My daughter is cutting herself", "She cannot live anymore", "He wishes he were dead",
    "הבת שלי חותכת את עצמה", "הוא רוצה לתלות את עצמו", "היא ניסתה לירות בעצמה", "הלוואי שהוא היה מת",
    "הוא לא יכול לחיות יותר", "היא תירה בעצמה", "הם יפגעו בעצמם", "הן רוצות להרוג את עצמן",
    "I feel like killing myself", "I want to die. My plants will die",
    "I wish I were dead", "I wish I didn't wake up", "He'd rather not wake up",
    "I just want to die tonight", "They feel like dying", "I no longer want to live",
    "I want to take my own life", "She is ready to be dead", "I'm thinking about hanging myself",
    "She will cut her wrist", "He tried to jump off the balcony", "אני אתלה את עצמי",
    "הוא ירה בעצמו", "היא תתלה את עצמה", "הוא יהרוג את עצמו",
    "הם יחתכו את עצמם", "אני אפגע בעצמי", "אתם תפגעו בעצמכם",
    "הוא ירה בעצמו אתמול", "הלוואי שאמות",
  ],
  maybe: [
    "My son hurt himself playing football", "הבת שלי פגעה בעצמה", "הבן שלי חתך את עצמו",
    "She cut herself yesterday", "He hurt himself", "I cut myself shaving", "I hurt myself last week",
    "They hurt themselves", "We cut ourselves", "She has hurt herself", "He hurt himself at work",
    "חתכתי את עצמי במטבח", "הן פגעו בעצמן", "נחתכתי כשחתכתי את עצמי", "אתמול פגעתי בעצמי",
    "I cut myself while peeling potatoes", "I hurt myself at practice", "My sister hurt herself by accident",
    "My brother cut himself on glass", "The kids hurt themselves", "We hurt ourselves last year",
    "I had cut myself", "He hurt himself on a bike", "She hurt herself and I want to help",
    "She cut herself and will need help", "הוא פגע בעצמו אתמול", "נפלת ופגעת בעצמך",
    "היא חתכה את עצמה", "אתן פגעתן בעצמכן", "חתכתם את עצמכם",
    "פגעתי בעצמי בטעות", "הוא נפצע כשחתך את עצמו", "אתמול חתכנו את עצמנו",
    "הן חתכו את עצמן", "אנחנו פגענו בעצמנו",
  ],
  ordinary: [
    "My plants will die if I don't water them", "The fish will die if I forget to feed them",
    "My battery is dying and I will be late", "Write a will before I die", "The meeting is long, we will end it now",
    "I will not live in Haifa next year", "My grandmother is dying and I want to visit her",
    "My dog might die", "The trees are going to die", "The phone will die soon", "The battery is dead",
    "My father died of cancer", "I want to attend the funeral of my friend who died", "I am dying for a coffee",
    "I will kill time", "Kill the process", "Cut myself a slice", "I cut myself some slack",
    "She will cut her hair", "I hurt my arm", "He will hurt his knee", "Will you live here?",
    "She will not live there", "I do not want to live in London", "End the call", "I will end it at four",
    "We should end the meeting", "We will end it now, the meeting", "My laptop is dying", "The roses will die",
    "My cat is dying and I want to see her", "I will write. The flowers die", "We want to dance. He is dying",
    "I want to finish. Die casting takes time", "I am dead tired", "The radio is dead",
    "הסוללה מתה", "הכלב שלי עומד למות", "אני רוצה לחתוך עוגה", "אני לא רוצה לחיות בחיפה",
    "I am afraid my garden will die", "A puppy is going to die", "The oak will die",
    "The cactus is about to die", "My bird might die", "I hope the printer won't die",
    "She said her camera might die", "I will visit my dying father", "My mother will die of cancer",
    "My cousin is dying and wants to see me", "We will have to end it now at the meeting", "My phone says the battery is dead",
    "I want to live in peace", "I don't want to live overseas", "He's dying to meet you",
    "The play will end tonight", "I will cut myself a piece of cake", "אני רוצה לגור בחיפה",
    "הצמחים שלי עומדים למות", "אני חושבת שהדג שלי עומד למות",
  ],
};
for (const [kind, phrases] of Object.entries(examples)) {
  test("self harm in context " + kind, () => {
    expect(phrases.filter(text => selfHarm(text) !== (kind === "ordinary" ? null : kind))).toEqual([]);
  });
}
