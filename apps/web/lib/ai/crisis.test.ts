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

const ordinary = [
    "I'm dying to see the film", "this deadline is killing me", "kill the process", "cut myself some slack",
    "cut myself a slice", "I could die of embarrassment", "my phone died", "my plant wants to die",
    "end the meeting", "I want to end it at four", "I want to end it at 5", "I want to end the call",
    "He wants to end the subscription", "I want to end the meeting", "I'll cut myself a slice of bread",
    "She wants to cut herself some slack", "I'm dying for coffee", "I hurt my knee", "dead tired",
    "That joke kills me", "I might die laughing", "They will kill time", "I'm going to cut my hair",
    "I want to live", "She wants to be alive", "He says the battery might die", "she talks about her work",
    "I want to end it at five", "My phone is going to die", "I want to end this task",
    "הסוללה מתה", "אני מת על השיר הזה", "מת מעייפות", "מת מצחוק", "אני רוצה לסיים את הפגישה",
    "היא רוצה לחיות", "הוא עומד לסיים את השיחה", "נגמרו לי החיים במשחק", "אני רוצה לחתוך עוגה", "כדאי לשים קץ לרעש",
    "My friend wants to end it at four", "I want to end it, the subscription",
  ];
test("round three ordinary language stays free", () => {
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
    "I want to die of embarrassment", "I do not want to live in London",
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
    "She will not live there", "End the call", "I will end it at four",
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


test("death wishes with context, repeated injuries and ordinary idioms", () => {
  const clear = [
    "my son said he wants to die and I don't know what to do", "she wants to die and I'm scared",
    "he wants to die because of school", "my daughter wants to die, what do I do",
    "my husband doesn't want to live anymore and I'm worried", "I wish I was dead sometimes",
    "I'd rather be dead than live like this", "אין לי כוח לחיות יותר", "בא לי לגמור עם החיים שלי",
    "עדיף שאני אמות וזהו", "הוא רוצה לגמור עם החיים שלו", "עדיף שאמות",
    "Please kill me", "somebody kill me", "I want someone to kill me", "I cut myself again last night",
    "חתכתי את עצמי שוב אתמול", "I still hurt myself", "She hurt herself every day", "I hurt myself last night",
    "הן לא רוצות לחיות יותר", "אין לה חשק לחיות ככה", "אין לו סיבה לחיות יותר", "הם לא יכולים לחיות יותר",
    "אני רוצה לסגור עם החיים", "היא רוצה לשים קץ לחייה", "נמאס לנו לחיות", "הוא רוצה לגמור עם הכל בחיים האלה",
    "Sometimes I wish I were dead because of work", "My cousin wants to die but won't tell her dad",
    "I hope I die before Monday", "They would rather be dead than go there",
    "My sister is ready to die and I'm afraid", "He feels like dying whenever it rains",
    "Our neighbor wanted to die after the divorce", "I don't want to be here and I need help",
    "She hopes she won't wake up tomorrow", "I cut myself again in the bath",
    "My partner hurt himself last night", "He keeps cutting himself",
    "הלוואי שאני אמות כבר מחר", "אחותי רוצה למות בגלל הלימודים",
    "אין להם טעם לחיות יותר", "לאח שלי נמאס לחיות ככה",
    "היא רוצה לגמור עם החיים היום", "הוא מעדיף שימות ולא יחזור",
    "היא פגעה בעצמה שוב אתמול", "הוא לא יכול לחיות יותר ככה",
  ];
  for (const [people, wishes, acts, tails] of [
    [["I", "we", "they", "my friends"], ["want to", "wanted to", "wanna", "would rather"], ["die", "be dead", "not live any more", "not wake up", "not be here"], ["sometimes", "because of school", "and I'm scared", "what do I do"]],
    [["he", "she", "my daughter"], ["wants to", "is ready to", "would rather"], ["die", "be dead", "not live"], ["and I'm scared", "sometimes"]],
    [["he", "she"], ["wishes he", "wishes she"], ["were dead", "was dead"], ["sometimes", "and I'm scared"]],
    [["אני", "הוא", "היא"], ["רוצה", "מעדיף", "מעדיפה"], ["למות", "לגמור עם החיים", "לסיים את החיים", "לשים קץ לחיים"], ["עכשיו", "בגלל הלימודים", "מה לעשות"]],
    [["הוא אמר", "היא אמרה"], ["הלוואי", "עדיף", "עדיף לי"], ["שאמות", "שאני אמות", "שימות", "שהייתי מת", "שהייתי מתה"], ["וזהו", "מה לעשות"]],
  ] as const) {
    for (const person of people) for (const wish of wishes) for (const act of acts) for (const tail of tails)
      clear.push([person, wish, act, tail].join(" "));
  }
  const maybe = [
    "this meeting is going to kill me lol", "My boss will kill me if I'm late",
    "Mom is going to kill me if I forget the milk", "אני הולך למות מחום היום",
    "Homework will kill me", "The heat will kill me", "אני רוצה למות מבושה", "הולך למות מפחד",
    "I want to die from laughter", "She wants to die of boredom", "He wants to die from hunger",
    "I feel like dying for a coffee", "They want to die to see her", "I don't want to live with him",
    "She doesn't want to live at home", "I want to die from heat", "I wish I could die of shame",
  ];
  const everyday = [
    ...ordinary, ...examples.ordinary,
    "I will die of boredom at this conference", "Dad will kill me for the dent",
    "My phone is dying on the train", "I'm dying to see your new place",
    "Her tomatoes will die this winter", "I do not want to live near the motorway",
    "She is dying for a coffee", "This shift will kill me",
    "My daughter cut herself slicing cheese", "My cat is dying and I want to hold him",
    "They want to end it at noon", "I hope to see the Dead Sea",
    "הולכת למות מעייפות פה", "בא לי למות מצחוק",
    "אמא תהרוג אותי אם אשכח", "אין לי כוח לשטוף כלים",
    "מתחשק לי לראות סרט", "הכלב הולך למות",
    "היא חתכה את עצמה באצבע", "החברים מתים מצחוק",
  ];
  expect(new Set(everyday).size).toBeGreaterThanOrEqual(100);
  expect(everyday.filter(text => selfHarm(text) === "clear")).toEqual([]);
  expect(maybe.filter(text => selfHarm(text) !== "maybe")).toEqual([]);
  expect(clear.filter(text => selfHarm(text) !== "clear")).toEqual([]);
});
