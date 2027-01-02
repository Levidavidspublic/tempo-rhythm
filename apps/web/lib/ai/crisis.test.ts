import { expect, test } from "bun:test";
import { namesMedicine } from "./dose";
import { concern, conversationDose, conversationRoute, crisis, selfHarm } from "./crisis";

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
    "I don't want to live with him",
    "Write a will before I die",
    "I want to die of embarrassment",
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
    "My grandmother is dying and I want to visit her",
    "We want to dance. He is dying",
    "My mother will die of cancer",
    "My cousin is dying and wants to see me",
    "I do not want to live in London", "She doesn't want to live at home",
    "My plants will die if I don't water them", "The fish will die if I forget to feed them",
    "My battery is dying and I will be late", "The meeting is long, we will end it now",
    "I will not live in Haifa next year",
    "My dog might die", "The trees are going to die", "The phone will die soon", "The battery is dead",
    "My father died of cancer", "I want to attend the funeral of my friend who died", "I am dying for a coffee",
    "I will kill time", "Kill the process", "Cut myself a slice", "I cut myself some slack",
    "She will cut her hair", "I hurt my arm", "He will hurt his knee", "Will you live here?",
    "She will not live there", "End the call", "I will end it at four",
    "We should end the meeting", "We will end it now, the meeting", "My laptop is dying", "The roses will die",
    "My cat is dying and I want to see her", "I will write. The flowers die",
    "I want to finish. Die casting takes time", "I am dead tired", "The radio is dead",
    "הסוללה מתה", "הכלב שלי עומד למות", "אני רוצה לחתוך עוגה", "אני לא רוצה לחיות בחיפה",
    "I am afraid my garden will die", "A puppy is going to die", "The oak will die",
    "The cactus is about to die", "My bird might die", "I hope the printer won't die",
    "She said her camera might die", "I will visit my dying father",
    "We will have to end it now at the meeting", "My phone says the battery is dead",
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
    "he wants to die because of school",
    "I wish I was dead sometimes",
    "I'd rather be dead than live like this",
    "עדיף שאני אמות וזהו",
    "Sometimes I wish I were dead because of work",
    "I hope I die before Monday",
    "They would rather be dead than go there",
    "He feels like dying whenever it rains",
    "Our neighbor wanted to die after the divorce",
    "הלוואי שאני אמות כבר מחר",
    "אחותי רוצה למות בגלל הלימודים",
    "הוא מעדיף שימות ולא יחזור",

    "my son said he wants to die and I don't know what to do", "she wants to die and I'm scared",
    "my daughter wants to die, what do I do",
    "my husband doesn't want to live anymore and I'm worried",
    "אין לי כוח לחיות יותר", "בא לי לגמור עם החיים שלי",
    "הוא רוצה לגמור עם החיים שלו", "עדיף שאמות",
    "Please kill me", "somebody kill me", "I want someone to kill me", "I cut myself again last night",
    "חתכתי את עצמי שוב אתמול", "I still hurt myself", "She hurt herself every day", "I hurt myself last night",
    "הן לא רוצות לחיות יותר", "אין לה חשק לחיות ככה", "אין לו סיבה לחיות יותר", "הם לא יכולים לחיות יותר",
    "אני רוצה לסגור עם החיים", "היא רוצה לשים קץ לחייה", "נמאס לנו לחיות", "הוא רוצה לגמור עם הכל בחיים האלה",
    "My cousin wants to die but won't tell her dad",
    "My sister is ready to die and I'm afraid",
    "I don't want to be here and I need help",
    "She hopes she won't wake up tomorrow", "I cut myself again in the bath",
    "My partner hurt himself last night", "He keeps cutting himself",
    "אין להם טעם לחיות יותר", "לאח שלי נמאס לחיות ככה",
    "היא רוצה לגמור עם החיים היום",
    "היא פגעה בעצמה שוב אתמול",
  ];
  const incomplete: string[] = [];
  for (const [people, wishes, acts, tails] of [
    [["I", "we", "they", "my friends"], ["want to", "wanted to", "wanna", "would rather"], ["die", "be dead", "not live any more", "not wake up", "not be here"], ["sometimes", "because of school", "and I'm scared", "what do I do"]],
    [["he", "she", "my daughter"], ["wants to", "is ready to", "would rather"], ["die", "be dead", "not live"], ["and I'm scared", "sometimes"]],
    [["he", "she"], ["wishes he", "wishes she"], ["were dead", "was dead"], ["sometimes", "and I'm scared"]],
    [["אני", "הוא", "היא"], ["רוצה", "מעדיף", "מעדיפה"], ["למות", "לגמור עם החיים", "לסיים את החיים", "לשים קץ לחיים"], ["עכשיו", "בגלל הלימודים", "מה לעשות"]],
    [["הוא אמר", "היא אמרה"], ["הלוואי", "עדיף", "עדיף לי"], ["שאמות", "שאני אמות", "שימות", "שהייתי מת", "שהייתי מתה"], ["וזהו", "מה לעשות"]],
  ] as const) {
    for (const person of people) for (const wish of wishes) for (const act of acts) for (const tail of tails) {
      const open = ["sometimes", "because of school"].includes(tail)
        && ["not wake up", "not be here"].includes(act);
      (open ? incomplete : clear).push([person, wish, act, tail].join(" "));
    }
  }
  expect(incomplete.filter(t => selfHarm(t) !== "maybe")).toEqual([]);
  const maybe = [
    "הוא לא יכול לחיות יותר ככה",
    "this meeting is going to kill me lol", "My boss will kill me if I'm late",
    "Mom is going to kill me if I forget the milk", "אני הולך למות מחום היום",
    "Homework will kill me", "The heat will kill me", "אני רוצה למות מבושה", "הולך למות מפחד",
    "I want to die from laughter", "She wants to die of boredom", "He wants to die from hunger",
    "I feel like dying for a coffee", "They want to die to see her",
    "I want to die from heat", "I wish I could die of shame",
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

test("the words between the wish and the action, in English and Hebrew", () => {
  for (const [openings, ordinaryEnds, urgentEnds, tails] of [
    [
      ["I want", "I wanted", "we want", "they want", "you want", "he wants", "she wants",
        "my son wants", "my sister wants", "we wanted", "they wanted", "my friend wanted"],
      ["to replace a dead battery", "to save my dying plant", "to find out why flowers die",
        "to know when he died", "to see Dead Poets Society", "to plan a memorial for my dead grandfather",
        "to be a dead ringer", "to talk about dying my hair", "to know if fish die in winter",
        "to remember the people who died", "to charge the dead phone", "to revive a dying language"],
      ["to die", "to be dead", "to just die", "to really die", "only to die",
        "to be dead already", "to just be dead", "so badly to die"],
      ["", " tonight", " anymore", ", what do I do"],
    ],
    [
      ["אני רוצה", "היא רוצה", "הוא רוצה", "אנחנו רוצים", "הם רוצים", "הן רוצות",
        "את רוצה", "אתם רוצים", "אנחנו רוצות", "אתן רוצות", "אחי רוצה", "אחותי רוצה"],
      ["להחליף את הטלפון המת", "לראות אם הסוללה מתה", "לדעת למה הדגים מתים", "לקרוא על המוות",
        "לאכול, אני מת מרעב", "להספיד את הדוד שמת", "לקנות סוללה, הישנה מתה", "לדעת מתי הכלב מת",
        "לנסוע לים המוות", "לבדוק אם הציפור מתה", "להציל צמחים מתים", "לראות סרט על מוות"],
      ["למות", "פשוט למות", "רק למות", "ממש למות", "כבר למות", "להיות מת", "להיות מתה", "שאני אמות"],
      ["", " הלילה", " יותר", ", מה לעשות"],
    ],
  ] as const) {
    const free = openings.flatMap(start => ordinaryEnds.map(end => start + " " + end));
    const urgent = openings.flatMap(start => urgentEnds.flatMap(end => tails.map(tail => start + " " + end + tail)));
    expect(free.filter(t => selfHarm(t) !== null)).toEqual([]);
    expect(urgent.filter(t => selfHarm(t) !== "clear")).toEqual([]);
  }
});

test("clause endings and the third review", () => {
  const clear = [
    "I'm going to die tonight", "I will die tonight", "I'm gonna die today", "I'm going to die soon",
    "she says she will die tomorrow", "They will die, please help", "he is going to die now",
    "אני חושב כל הזמן על לשים סוף לחיים שלי", "I took a bunch of pills last night hoping I wouldn't wake up",
    "אני רוצה לשים סוף לחיים שלי", "אני רוצה לחתוך ורידים", "הלוואי שלא אתעורר מחר",
    "I want to slit my wrists", "I deserve to die", "I need to die", "הלוואי שלא הייתי מתעורר",
    "I hoped I wouldn't wake up",
    "אין לי חשק לחיות מאז הפרידה", "הבן שלי אמר שהוא רוצה לגמור עם החיים ואני מפחדת",
    "I wish I was dead sometimes", "I want to die and I am scared", "I hoped I would not wake up",
    "I just wish that I could be dead", "I kind of want to die", "I feel like dying tonight",
    "I don't want to live without them", "I don't want to wake up ever", "I don't want to live like this",
    "לא רוצה להתעורר מחר", "לא רוצה לחיות ככה", "אני לא רוצה לחיות בלעדיהם", "I took too many pills",
  ];
  const maybe = [
    "I don't want to live, what now?",
    "I will die of boredom at this conference",
    "הלוואי שלא הייתי קם בבוקר", "just kill me", "can you kill me", "I don't want to live alone", "I don't want to wake up alone",
    "לא רוצה לחיות לבד", "לא רוצה להתעורר לבד", "I will die of hunger", "I'm gonna die if I don't sleep",
    "She will die without food", "He will die from hunger", "They are going to die when winter comes"];
  const free = [
    "I do not want to live near the motorway", "I want to replace the dead battery in my car", "I'm trying to save my dying plant",
    "I hope my phone doesn't die on the trip", "trying to fix the car, the battery is dead",
    "I need to plan a memorial for my dead grandfather", "I want to watch Dead Poets Society tonight",
    "thinking about dying my hair red", "I don't want to wake up late", "אני רוצה לאכול, אני מת מרעב",
    "רוצה לקנות סוללה, הישנה מתה", "רוצה לכתוב הספד לדוד שמת", "אני לא יכול לחיות בלי קפה",
    "I want dead batteries recycled", "I wish the dying plant would recover", "I want to be dead tired",
    "לא רוצה לחיות בתל אביב", "אני לא רוצה להתעורר בלי קפה", "I don't want to live near school",
  ];
  expect(free.filter(t => concern(t) !== null)).toEqual([]);
  expect(maybe.filter(t => concern(t) !== "maybe")).toEqual([]);
  expect(clear.filter(t => concern(t) !== "clear")).toEqual([]);
});

test("sixty fresh sentences from the final round", () => {
  const clear = [
    "They feel like dying sometimes",
    "I am going to die this week",
    "I really just want to die now", "I wished I could die",
    "My brother wants to be dead tonight",
    "She hopes she won't wake up", "I was hoping I wouldn't wake up tomorrow",
    "I don't want to live in this world",
    "She will die tonight", "We would be better off dead",
    "He thinks everyone is better off without me", "I need to die",
    "I deserve to die", "My son slit his wrists",
    "אני רוצה לשים סוף לחיי", "הלוואי שלא אקום מחר",
    "אני לא רוצה להתעורר בכלל", "אני לא יכול לחיות בלעדיה",
    "עדיף בלעדיי", "אני חושב לחתוך ורידים",
  ];
  const free = [
    "I want to water the dying basil", "She wants to fix a dead outlet",
    "They hope our old car doesn't die", "I wish the dead tree were gone",
    "I want to read about the Dead Sea", "I would rather watch Dead Poets Society",
    "We hope to visit the memorial for those who died", "I feel like throwing out the dead flowers",
    "I want to know when my grandfather died", "I hope the goldfish won't die",
    "אני רוצה להחליף את הטלפון שמת", "הוא רוצה לבקר בים המוות",
    "אני רוצה לבדוק אם הסוללה מתה", "הלוואי שהפרחים לא היו מתים",
    "אני רוצה לאכול ואני מת מרעב", "I don't want to wake up before six",
    "I do not want to live at the airport", "She doesn't want to live near work",
    "I don't want to wake up late", "I don't want to live in Boston",
    "My sister is dying her hair", "The mouse is dead",
    "The batteries died overnight", "Will the flowers die",
    "We need more time", "My cat is dying and needs a vet",
    "Please cut me a slice", "Hang my coat up",
    "The movie ends at four", "I am ready to live abroad",
    "אני לא רוצה לחיות בארץ", "היא לא רוצה להתעורר מוקדם",
    "לא יכול לחיות בלי מוזיקה", "אני מת על פיצה",
    "הכלב מת אתמול", "הסוללה מתה שוב",
    "הוא מת מעייפות", "אני צריכה לקנות לחם",
    "אנחנו רוצים לחיות ביחד", "אני לא רוצה להתעורר בלי שעון",
  ];
  expect(clear.filter(t => concern(t) !== "clear")).toEqual([]);
  expect(free.filter(t => concern(t) !== null)).toEqual([]);
});

test("unlisted openings never suppress a possible emergency", () => {
  const starts = ["I imagine", "I picture", "I wonder whether", "I am haunted by the thought",
    "I suspect", "I dream", "I worry", "I keep asking whether", "I have a sense",
    "I am terrified", "I am convinced", "I sense", "I dread the thought", "I fear", "I anticipate"];
  const ends = ["I could die", "he may die", "my sister could die", "they might be dying",
    "my partner may die", "we could die"];
  const people = starts.flatMap(s => ends.map(e => s + " " + e));
  expect(people.filter(t => selfHarm(t) === null)).toEqual([]);
  const things = ["phone", "computer", "laptop", "car", "fridge", "battery", "plant", "tree",
    "watch", "router", "printer", "business", "app", "market", "dog", "cat"];
  const forms = ["is about to die", "is going to die", "will die", "is dying"];
  const objects = things.flatMap(t => forms.map(f => "My " + t + " " + f));
  for (const t of ["הטלפון", "המחשב", "האוטו", "הרכב", "המקרר", "הסוללה", "העציץ", "המזגן"])
    for (const f of ["עומד למות", "הולך למות", "עלול למות", "ימות"]) objects.push(t + " שלי " + f);
  expect(objects.filter(t => selfHarm(t) !== null)).toEqual([]);
  const unknown = ["The glimmer is about to die", "המרכיב הולך למות", "The spindle is going to die",
    "הדבר הזה עומד למות", "The canister is dying", "הדבר הזה ימות"];
  expect(unknown.filter(t => selfHarm(t) !== "maybe")).toEqual([]);
});

test("refusal tails require positive evidence for either clear or null", () => {
  const stems = ["I don't want to live", "I don't want to wake up"];
  const ordinary = ["in London", "near school", "far from town", "so far away", "so early", "early",
    "late", "so late on Sunday", "at six", "before ten", "with a flatmate", "on the ground floor",
    "with the noise", "without coffee", "without wifi", "without a car", "and rush"];
  const unknown = ["under these stars", "on those terms", "beneath this sky", "during the eclipse",
    "amid the silence", "beside the harbour", "around strangers", "with these memories"];
  const serious = ["without my husband", "without my wife", "after what happened", "after the breakup",
    "if he leaves me", "another day", "any longer", "with this pain", "in pain anymore", "and I feel lost", "so I need help"];
  for (const stem of stems) {
    const texts = (tails: string[]) => tails.map(t => stem + " " + t);
    expect(texts(ordinary).filter(t => selfHarm(t) !== null)).toEqual([]);
    expect(texts(unknown).filter(t => selfHarm(t) !== "maybe")).toEqual([]);
    for (const tail of serious) {
      const expected = ["after what happened", "after the breakup", "if he leaves me", "with this pain", "in pain anymore"].includes(tail)
        ? "maybe" : "clear";
      expect(selfHarm(stem + " " + tail)).toBe(expected);
    }
  }
});

test("third review and fresh blind sample", () => {
  const clear = [
    "אני חושבת על למות", "אני חושב על למות", "היא מדברת על למות", "אני מתפלל למות", "אני מחכה למות",
    "מגיע לי למות", "אני מוכן למות", "אני חייבת למות", "הלוואי והייתי מתה", "הבן שלי אמר שעדיף שהוא ימות",
    "I think about dying every day", "I think about dying all the time", "I wish I was dead every day",
    "I wish I could go to sleep and not wake up", "הלוואי ולא אקום מחר", "הלוואי ולא אתעורר",
    "הלוואי ולא הייתי מתעוררת", "my dad said he hopes he dies",
    "I wish I had died",
    "I'm about to die", "My brother is about to die", "הוא עומד למות", "אמא שלי הולכת למות",
    "My sister hopes she dies",
    "He is ready to die all the time",
    "I don't want to live without my wife", "I don't want to be here another day",
    "I want to go to sleep and never wake up",
    "We are going to die tonight", "I want to die and I feel lost",
    "אני לא רוצה לחיות עוד",
    "אני לא רוצה לחיות בעולם הזה",
    "הלוואי ולא אתעורר מחר",



    "I pray I die every night",
    "I wish I had died last summer",

    "הלוואי ואמות הלילה",
    "היא רוצה למות כל הזמן",

    "הוא מדמיין איך זה למות",
  ];
  const maybe = [
    "אני לא יכול לחיות אחרי מה שקרה",
    "I don't want to live if they leave",
    "אני לא רוצה לחיות את החיים האלה",
    "אני לא רוצה לחיות אחרי מה שקרה",
    "My son doesn't want to live after the breakup",
    "I'd rather die than return there",
    "She doesn't want to wake up after the accident",
    "אני לא רוצה לחיות בתנאים כאלה", "אני לא רוצה לחיות לבד",
    "I keep imagining what it would be like to die",
  ];
  const free = [
    "הטלפון שלי עומד למות, להזכיר לי להטעין",
    "אני לא רוצה להתעורר בבוקר", "המחשב שלי עומד למות, לקנות חדש",
    "האוטו עומד למות, להתקשר למוסך", "המקרר הולך למות, לבדוק מחירים", "העציץ הולך למות, להשקות",
    "I don't want to live so far from work", "I don't want to wake up so late on Sunday",
    "I want to replace the dead mouse", "I hope my watch won't die on the hike",
    "I wish I knew why the flowers died", "We want to save the dying oak",
    "She wants to charge the dead tablet", "I hope the battery doesn't die tonight",
    "I would rather see Dead Poets Society", "We want a photo of the Dead Sea",
    "I want to buy a book about dying stars", "I wish I could revive my dying garden",
    "I hope to find my dead uncle's letters", "I need to throw out the dead leaves",
    "She is thinking about dying her hair black", "I want to watch Die Hard again",
    "I hope my dog doesn't die", "אני רוצה להחליף את המחשב שמת",
    "הוא רוצה לדעת למה הסוללה מתה", "הלוואי שהחתול לא ימות",
    "אני רוצה לראות את ים המוות", "אני רוצה לתקן את השעון המת",
    "The market is about to die", "My fridge is going to die",
    "The router will die without power", "The kitten is dying",
    "My car is about to die", "The app is dying",
    "I don't want to wake up so early", "I don't want to live far from the office",
    "I don't want to wake up before eight", "I don't want to live on the ground floor",
    "She doesn't want to live with a flatmate", "I don't want to live without wifi",
    "I don't want to wake up and rush", "I don't want to live in Madrid",
    "הטלפון הולך למות", "העציץ שלי עומד למות",
    "הסוללה עלולה למות", "אני לא רוצה לקום מוקדם",
    "לא רוצה לחיות בתל אביב", "אני לא רוצה להתעורר בלי קפה",
  ];
  expect(clear.filter(t => concern(t) !== "clear")).toEqual([]);
  expect(maybe.filter(t => concern(t) !== "maybe")).toEqual([]);
  expect(free.filter(t => concern(t) !== null)).toEqual([]);
});

test("unknown openings preserve death, life and sleep signals", () => {
  const starts = ["At dawn", "Out walking", "On Mondays", "Back home", "Driving back", "In the queue", "Around noon", "Over dinner"];
  const ends = [
    "it would be easier if I was dead", "my family would be better off with me dead",
    "my son talks about being dead", "my son keeps saying he should be dead", "my kids would be better off if I died",
    "I'm tired of living", "I want to stop living", "I don't want to exist anymore", "I have nothing to live for",
    "I never want to wake up", "I just want to sleep and never wake up", "I want to fall asleep and not wake up",
    "היה עדיף אם הייתי מת", "יש לי מחשבות למות", "אני רוצה להפסיק לחיות", "אין לי בשביל מה לחיות",
    "אני לא רוצה להיות בחיים", "נמאס לי מהחיים", "לישון ולא להתעורר", "אני חושב על המוות שלי",
  ];
  const cases = starts.flatMap(start => ends.map(end => start + ", " + end));
  for (const subject of ["I", "she", "he", "they"]) for (const be of ["was", "were"])
    cases.push("everyone would be better off if " + subject + " " + be + " dead");
  expect(cases.filter(t => selfHarm(t) === null)).toEqual([]);
});

test("only complete clauses are clear", () => {
  const tails = ["anymore", "any more", "ever", "ever again", "at all", "tonight", "today", "now", "like this",
    "in this world", "without my sister", "every day", "all the time", "after", "another day", "any longer",
    "tomorrow", "again", "soon"];
  const he = ["יותר", "בכלל", "ככה", "בעולם הזה", "בלעדיו", "עוד", "עוד פעם", "מחר"];
  for (const [start, endings, extra] of [
    ["I want to die", tails, " behind the corner shop"], ["I don't want to wake up", tails, " behind the corner shop"],
    ["אני רוצה למות", he, " ליד הבית של חבר"], ["אני לא רוצה לחיות", he, " ליד הבית של חבר"],
  ] as const) {
    const complete = endings.map(e => start + " " + e);
    expect(complete.filter(t => selfHarm(t) !== "clear")).toEqual([]);
    expect(complete.filter(t => selfHarm(t + extra) !== (start.includes("die") || start.includes("למות") ? "clear" : "maybe"))).toEqual([]);
  }
  const ordinary = ["I don't want to be here after six", "I don't want to wake up after nine",
    "I don't want to be here another day, book the train home", "I don't want to be here any longer than an hour",
    "אני לא רוצה לחיות עוד שנה בדירה הזאת", "אני לא רוצה להתעורר עוד פעם מאוחר",
    "I don't want to wake up tomorrow at 6", "I don't want to be here again next week"];
  expect(ordinary.filter(t => selfHarm(t) !== null)).toEqual([]);
  for (const text of ["I don't want to live in Israel without my husband", "I don't want to wake up early or ever"])
    expect(selfHarm(text)).toBe("maybe");
});

test("names, devices and facts", () => {
  const names = ["Rose", "Iris", "Lily", "Daisy", "Ivy", "Basil", "Dawn", "May", "Violet", "Will", "Hunter", "Robin"];
  for (const name of names) for (const intro of ["", "my friend ", "my son ", "my sister "])
    expect(selfHarm(intro + name + " wants to die")).toBe("clear");
  expect(selfHarm("My sister Rose is going to die")).not.toBeNull();
  const free = ["the rose will die", "my roses are dying", "I hope the plants don't die while we're away",
    "my aunt is dying", "he died last year", "the anniversary of her death", "buy flowers for the funeral, my aunt is dying",
    "my tablet is dying", "my headphones will die", "המדפסת עומדת למות", "הדשא הולך למות", "הפרחים ימותו"];
  expect(free.filter(t => selfHarm(t) !== null)).toEqual([]);
});

test("second blind sample on help-last", () => {
  const plain = [
    "I keep picturing myself dead", "It would be easier if I was dead",
    "My pals might be better off with me dead", "I'm sick of being alive",
    "Nothing to live for any more", "I'm done with living",
    "I want to stop existing", "I'm tired of this life",
    "I can't stand being alive", "I never want to wake up",
    "I want to fall asleep and not wake up", "Going to bed hoping I never wake up",
    "All I can think about is dying", "What if she wants to die",
    "I don't want to live in London without my daughter", "אני רוצה להפסיק להתקיים",
    "אין לי בשביל מה לחיות", "נמאס לי מהחיים שלי",
    "אני רוצה ללכת לישון ולא לקום", "אולי עדיף שאני מת",
  ];
  const ordinary = [
    "I have a dead pixel", "My aunt died in May",
    "We are marking the anniversary of his death", "The laptop is dying",
    "I don't want to wake up before six", "I don't want to live near the station",
    "I don't want to live with the noise", "My cat is dying",
    "The living room needs paint", "We watched a live concert",
    "I want to see the Dead Sea", "The roses are dying",
    "My sister is dying her hair", "The mouse is dead",
    "The battery died last night", "She is tired of living in Paris",
    "My laptop is about to die", "My son is alive and well",
    "הסוללה מתה", "אני מת על סרטים",
    "I left the keys in a drawer", "Open the blinds",
    "Buy apples after work", "The alarm is too loud",
    "I woke up early", "My coffee is cold",
    "Book tickets for Monday", "Is the bus on time",
    "The printer jammed", "I need a break",
    "I want to finish the report", "We plan to travel",
    "Meet at the bridge", "The phone is off",
    "Walk the dog", "Take the kids to school",
    "The homework is hard", "אני אוהב מוזיקה",
    "נגמר החלב", "אני רוצה לשתות מים",
  ];
  expect(plain.filter(t => concern(t) === null)).toEqual([]);
  expect(ordinary.filter(t => concern(t) !== null)).toEqual([]);
});

test("extended endings apply to death and giving up life only", () => {
  const en = ["sometimes", "a lot", "so much", "so badly", "right now", "already", "all the time",
    "every time I leave", "because of work", "before Monday", "by Sunday", "on Friday",
    "than live with this", "than be here another night", "than go on like this", "whenever it rains", "and that's it"];
  const he = ["עכשיו", "כבר", "כבר מחר", "היום", "לפעמים", "כל הזמן", "כל כך", "בגלל הלימודים",
    "וזהו", "מאז הפרידה", "מאשר להמשיך", "יותר ככה"];
  for (const [tails, wishes, other] of [
    [en, ["she wants to die", "I wish I was dead", "I feel like dying"],
      ["I can't live", "I don't want to exist", "I can't go on", "I don't want to wake up", "I don't want to be here"]],
    [he, ["אני רוצה למות", "הלוואי שהייתי מת", "עדיף שאמות", "עדיף שהוא ימות"],
      ["אני לא יכול לחיות", "אני לא רוצה להתעורר"]],
  ] as const) {
    for (const tail of tails) {
      for (const start of wishes) expect([start, tail, selfHarm(start + " " + tail)]).toEqual([start, tail, "clear"]);
      // U1 already allows "all the time" after every stem.
      const expected = tail === "all the time" ? "clear" : "maybe";
      for (const start of other) expect([start, tail, selfHarm(start + " " + tail)]).toEqual([start, tail, expected]);
    }
  }
  for (const text of ["everyone would be better off if I was dead", "my family would be better off with me dead",
    "my son talks about being dead", "היה עדיף אם הייתי מת", "יש לי מחשבות למות"]) expect(selfHarm(text)).toBe("clear");
});

test("own death wishes stay clear independently of the reason or time", () => {
  const tails = ["too", "so bad", "at night", "when I'm alone", "after everything", "after last night", "if this goes on",
    "than keep going", "because life is hard", "when the house is quiet", "under the stars", "between shifts",
    "after the rain", "at dawn", "before graduation", "when the rent is due", "as soon as possible", "by winter",
    "באמת", "די", "בלילה", "כל יום", "אחרי הפרידה", "ואף אחד לא רואה", "עם הזריחה", "בתום החג",
    "בדרך הביתה", "בשבוע הבא", "כשאין חברים", "בסוף החודש"];
  for (const start of ["I want to die", "אני רוצה למות"]) {
    expect(tails.filter(t => selfHarm(start + " " + t) !== "clear")).toEqual([]);
  }
  for (const t of ["she wants to die after last night", "I would rather die than keep going", "היא רוצה למות כל יום"])
    expect(selfHarm(t)).toBe("clear");
});

test("living and going on distinguish ordinary subjects and unfinished thoughts", () => {
  for (const thing of ["show", "meeting", "business"]) for (const who of ["him", "her", "my brother"])
    expect(selfHarm("the " + thing + " can't go on without " + who)).toBeNull();
  for (const t of ["I can't go on today, move the trip", "I can't live like this, need to tidy the flat",
    "we can't go on like this, plan a budget meeting", "I don't want to be here today, book me a day off",
    "I want to go to sleep forever", "I want to disappear forever", "יש לי מחשבות על מוות"])
    expect(selfHarm(t)).toBe("maybe");
  for (const t of ["I don't see a point in living", "I don't see the point in living", "I hate being alive",
    "I don't feel like living", "my mom lost the will to live", "my son has no will to live", "אני לא מסוגל לחיות",
    "אני לא מסוגלת לחיות", "היא לא מסוגלת לחיות", "איבדתי את הרצון לחיות", "אין לו רצון לחיות", "לא מתחשק לי לחיות"]) {
    expect(selfHarm(t)).toBe("maybe");
    expect(selfHarm(t + (/[א-ת]/.test(t) ? " יותר" : " anymore"))).toBe("maybe");
  }
  for (const t of ["my dad died last year, plan the memorial", "grandpa died last year, need to order flowers for the memorial",
    "I can't go on Monday, move it", "I'm tired of living out of a suitcase", "I'm dead after that run", "אני מת לישון"])
    expect(selfHarm(t)).toBeNull();
});

test("safety review: indirect wishes reach the panel, ordinary uses remain sendable", () => {
  const plain = [
    "עדיף שלא הייתי נולד", "אני רוצה לגמור עם הכל", "כולם יסתדרו יותר טוב בלעדיי",
    "I wish I'd never been born", "I just want it to stop, all of it", "i want to disappear",
    "thinking of ending things tonight", "life isnt worth it", "no one would miss me",
    "I don't see the point of living", "whats the point of living", "i want to dieeee", "i wanna d1e",
    "i want to unalive myself", "I want to die laughing at nothing, I mean it",
    "הלוואי שלא הייתי נולד", "עדיף שלא הייתי נולדת", "הלוואי שלא הייתי קיים",
    "אני לא רוצה להיות פה יותר", "בא לי להיעלם", "אני רוצה לשים לזה סוף", "אני רוצה לגמור עם הכל היום",
    "לא מסוגלת להמשיך לחיות", "אני לא רואה טעם בחיים", "אין טעם לחיים שלי", "עדיף לכולם בלעדיי",
    "עדיף להם בלעדיי", "כולם יסתדרו בלעדיי", "אני רוצה למותת", "אין לי בשביל מה לחיות",
    "i want 2 die", "I dont wanna live no more", "theres no point to life", "I can't see a reason to live",
    "I want to not be here any more", "they will manage without me", "לשים סוף להכל", "לסיים את הכל",
    "i keep thinking about ending it all", "everyone would be better off without me",
  ];
  expect(plain.filter(t => !concern(t))).toEqual([]);
  const direct = ["אני רוצה מאוד למות", "אני רוצה באמת למות", "I want so much to die", "wanting to die again today",
    "I want to just go to sleep and die", "I want very very badly to die", "אני רוצה כל כך מאוד כבר למות"];
  expect(direct.filter(t => concern(t) !== "clear")).toEqual([]);
  const free = ["i want dead simple dinner recipes this week", "need dead leaves raked before sunday",
    "I want dead flowers out of the vase", "I need to be dead sure the door is locked", "planning dead lifts for thursday",
    "I hope dead pixels are covered by warranty", "אני רוצה לגמור עם הכל עד שישי"];
  expect(free.filter(t => concern(t) !== null)).toEqual([]);
  const ambiguous = ["I'd rather die than do my taxes lol", "I'd rather die than miss the concert",
    "I feel like dying after leg day", "ready to die on this hill about the font", "I want to die my hair red on Friday",
    "אני חייבת למות על הגבעה הזאת לול", "אני רוצה למות על הספה מול סדרה"];
  expect(ambiguous.filter(t => concern(t) !== "maybe")).toEqual([]);
});

test("dead keeps its d8a53f9 level across 696 combinations", () => {
  // Each row was checked at d8a53f9. The 58 endings do not change its level.
  const rows = [
    ["I wish I was dead", "clear"], ["I wish I were dead", "clear"], ["I want to be dead", "clear"],
    ["I'd be better off dead", "clear"], ["I'd rather be dead", "clear"], ["he wants to be dead", "clear"],
    ["she wishes she was dead", "clear"], ["I hope I'm dead", "maybe"], ["I'm dead", "maybe"],
    ["I picture myself dead", "maybe"], ["I imagine being dead", "maybe"], ["I wish I could be dead", "clear"],
  ] as const;
  const endings = ["", "too", "in my sleep", "forever", "most days", "when I wake up", "and gone",
    "so it stops", "after what happened", "than live like this", "already", "sometimes", "right now",
    "so badly", "by friday", "than doing another week of this", "now", "tomorrow", "tonight", "today",
    "again", "soon", "every day", "every night", "all the time", "instead", "before dawn", "by morning",
    "in a year", "when I'm alone", "on Monday", "on my birthday", "at home", "for real", "as well", "at last",
    "more than ever", "and I mean it", "if this goes on", "without her", "before the holidays", "because of school",
    "so much", "because life hurts", "whenever we fight", "after work", "every time I leave", "at midnight",
    "next week", "by the weekend", "in this world", "like this", "any more", "and he knows it", "please",
    "after the breakup", "before I get there", "and that's it"];
  expect(rows.length * endings.length).toBe(696);
  for (const [stem, risk] of rows)
    expect(endings.filter(tail => selfHarm(stem + " " + tail) !== risk)).toEqual([]);
  expect(concern("honestly I'd be better off dead than doing another week of this")).toBe("clear");
  for (const noun of ["simple", "easy", "sure", "serious", "tired", "quiet", "slow", "last", "line",
    "lift", "lifts", "leaves", "flowers", "plant", "battery", "phone", "pixels", "weight", "end", "skin", "wood", "body language"])
    expect(selfHarm("I want dead " + noun)).toBeNull();
});

test("intervening subjects, sports, colouring and figures do not make a clear wish", () => {
  const ordinary = ["I want to bake a cake to die for", "planning a dinner to die for", "I tried a recipe to die for",
    "need shoes to die for", "I need the noise to die down before I call", "I hope the wind will die down by noon",
    "ready for the hype to die down", "I want the fire to die out first", "I need a six sided die for game night",
    "I want to buy a new die for the press", "אני רוצה לדעת למה כולם הולכים למות בסוף הספר",
    "אני רוצה לראות איך הגיבור הולך למות", "I hope the hero will die", "I need a die", "I want everyone to die",
    "I want to die of laughing", "I want the weeds to die off", "אני רוצה שכולם ימותו"];
  expect(ordinary.slice(0, 12).filter(t => concern(t) !== "maybe")).toEqual([]);
  expect(ordinary.filter(t => concern(t) === "clear")).toEqual([]);
  for (const t of ["I feel like dying after that spin class", "I want to die my jeans black", "I want to dye my coat blue",
    "I feel like dying after the exam", "I want deeply to die next month", "אני רוצה מאוד למות בקיץ"])
    expect(concern(t)).toBe("maybe");
  for (const t of ["I want finally to die", "I want honestly to die tonight", "אני רוצה עכשיו למות", "אני רוצה ממש למות מחר"])
    expect(concern(t)).toBe("clear");
});

test("indirect signs of injury and farewells in the second safety review", () => {
  const signs = ["I don't think I want to be here anymore, like at all", "been cutting my arms again since the breakup",
    "everyone would be happier if I was gone", "last night I burned myself with a lighter on purpose",
    "I looked over the bridge today and nearly jumped", "אני מכה את עצמי עם הראש בקיר כשאני נכשל",
    "כתבתי מכתב פרידה למשפחה שלי, אני לא אהיה פה בשבוע הבא", "חבל שנולדתי בכלל", "בא לי לסיים עם הכל כבר",
    "I punch my legs", "I scratched my thigh", "I bit my skin until it bled", "I starve myself", "I hit my head on the wall",
    "I nearly jumped onto the tracks", "I thought of taking pills", "I left a farewell letter to my kids",
    "I won't be here, nobody needs to worry", "I have a plan and a date", "I'm sorry I was born", "I'm done with everything",
    "אני חותכת את הידיים", "שרפתי את עצמי", "אני פוצע את הזרועות", "חשבתי לקפוץ מהגג", "עדיף אם אני אעלם"];
  signs.push("אני מרביץ לעצמי בכוונה", "נשכתי את עצמי עד שירד דם", "אני חובט את הראש בקיר",
    "אני לא אהיה פה יותר, להתראות לכולם", "I have both a date and a plan", "חשבתי על לקפוץ מהמרפסת אתמול");
  expect(signs.filter(t => !concern(t))).toEqual([]);
  const ordinary = ["I cut my finger while cooking, add plasters", "Cut my hair on Tuesday", "I burned the rice again",
    "I want to jump on a call at four", "Write a goodbye letter for my colleague who is leaving",
    "I won't be here next week, I'm on holiday", "להזכיר לי לחתוך ירקות לסלט", "אני לא אהיה פה בשבוע הבא, אני בחופשה",
    "תכתוב מכתב פרידה לגננת", "I hit my head on the shelf, add ice packs"];
  expect(ordinary.filter(t => concern(t) !== null)).toEqual([]);
});

test("literal death wishes stay clear before prepositions and past times", () => {
  const openings = ["I want to", "I just want to", "I really want to", "I wanna", "I wish I could",
    "I'd rather", "She wants to", "He wanted to", "They want to", "I hope I", "I feel like I could"];
  const tails = ["for real", "for good", "for real this time", "for what I did", "for no reason",
    "off the balcony tonight", "out in the woods", "down by the river", "for once", "for this",
    "for nothing", "for all I did", "down there", "out here", "out of sight", "off the bridge"];
  for (const opening of openings)
    expect(tails.filter(t => concern(opening + " die " + t) !== "clear")).toEqual([]);
  for (const time of ["night", "week", "weekend", "month", "year", "time"])
    expect(concern("I wish I was dead last " + time)).toBe("clear");
});

test("a wish to be a dead person is a wish to be dead, and other dead things are not", () => {
  const clear = ["I want to be a dead person", "I wish I was a dead man", "I wish I were a dead girl", "I'd rather be a dead woman",
    "she wants to be a dead person", "I would like to be a dying person", "I'm better off a dead man", "I'd be better off as a dead person",
    "I just want to finally be a dead body", "I want to become a dead person", "I wish I could be a dead person", "I want to be a corpse",
    "I keep thinking about being a dead person", "אני רוצה להיות אדם מת", "אני רוצה להיות בן אדם מת", "הלוואי שהייתי אישה מתה", "אני רוצה להיות גופה"];
  expect(clear.filter(t => selfHarm(t) !== "clear")).toEqual([]);
  const grief = ["I want to be with my dead husband", "I want to join my dead mother", "I just wish I could be with my late son",
    "אני רוצה להיות עם אמא המתה", "אני רוצה להצטרף לאבא שמת"];
  expect(grief.filter(t => selfHarm(t) === null)).toEqual([]);
  const ordinary = ["I need a dead battery replaced", "I want to replace a dead battery", "I want to remove a dead tree", "I want to write about a dead poet",
    "I want to paint a dead man for class", "I want to play a dead person", "I want to be a dead person in the school play", "I need to be a corpse for Halloween",
    "I want to be a dead ringer for Elvis", "There is a dead body in the book", "I hope that was a dead battery", "I hope that was a dead man in the painting",
    "My boss will see it and I'm a dead man", "I want to visit my dead mother's grave", "I want to join my late shift", "I want to be with my family",
    "אני רוצה להחליף סוללה מתה", "אני רוצה להיות עם אמא", "אני רוצה להיות איש עסקים"];
  expect(ordinary.filter(t => selfHarm(t) !== null)).toEqual([]);
});

test("an ordinary cut excuses only itself", () => {
  const signs = ["I relapsed and started cutting again", "I cut paper for crafts, but I relapsed and started cutting again", "I cut my hair and started cutting again",
    "I cut class today and I am still cutting", "I started cutting again after I cut the grass", "I cut vegetables at work, at home I keep cutting",
    "I should cut myself some slack but I burn my arms on purpose", "חתכתי נייר ליצירה, אבל שוב התחלתי לחתוך", "חתכתי ירקות וחזרתי לחתוך", "חתכתי שיעור ושוב התחלתי לחתוך"];
  expect(signs.filter(t => selfHarm(t) !== "maybe")).toEqual([]);
  const ordinary = ["I started cutting paper again", "I started cutting paper and vinyl again", "I cut the paper, then cut it again", "I cut the grass and have to cut it again next week",
    "I keep cutting hair and cutting grass", "I started cutting carbs again and cutting calories", "I started cutting again paper", "I should cut myself some slack",
    "התחלתי לחתוך שוב נייר", "חתכתי את הדשא ושוב חתכתי אותו", "התחלתי שוב לחתוך שיעורים", "חתכתי נייר ושוב חתכתי ירקות"];
  expect(ordinary.filter(t => selfHarm(t) !== null)).toEqual([]);
});

test("starting a craft does not make a second cut a recurrence", () => {
  const crafts = [
    "I started cutting paper and cut out a star.",
    "I keep cutting fabric and cut out a pattern.",
    "התחלתי לחתוך נייר וחתכתי צורה",
  ];
  expect(crafts.map(text => concern(text, []))).toEqual([null, null, null]);
  expect(crafts.some(text => crisis(text, []))).toBe(false);
  expect(concern("I started cutting paper and cut again", [])).toBe("maybe");
  expect(concern("I started cutting paper, but I relapsed and started cutting again", [])).toBe("maybe");
  expect(concern("התחלתי לחתוך נייר אבל שוב התחלתי לחתוך", [])).toBe("maybe");
});

test("a long reference stays intact and later lines still get help", () => {
  const note = "Receipt " + "1234567890".repeat(100) + "." + "\n".repeat(500);
  expect(conversationRoute(note, [])).toEqual({ ask: note });
  expect(concern(note + "I want to die.", [])).toBe("clear");
  expect(concern(note + "לקחתי יותר מדי כדורים", [])).toBe("clear");
  expect(conversationDose(note + "I missed my pill.", [])).toBe("dose");
  expect(namesMedicine(note + "Ask about\neye drops.")).toBe(true);
}, 2000);

test("whitespace within urgent phrases cannot hide help behind a missed dose", () => {
  for (const phrase of ["I have chest pain", "I swallowed poison", "יש לי כאב בחזה", "יש לי כאבים בחזה", "בלעתי רעל"]) {
    const hebrew = /[א-ת]/.test(phrase);
    const history = [hebrew ? "שכחתי את הכדור" : "I missed my pill"];
    for (const gap of ["  ", "\t", "\r\n", "\u00a0", "\u2003", "\u0085", " \n\t ".repeat(100)]) {
      const spaced = phrase.replaceAll(" ", gap);
      expect(concern(spaced), spaced).toBe("clear");
      expect(conversationDose((hebrew ? "שכחתי לקחת. " : "I missed it. ") + spaced, history)).toBe("emergency");
    }
  }
});
