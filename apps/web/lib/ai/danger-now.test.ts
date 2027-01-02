import { describe, expect, spyOn, test } from "bun:test";
import { concern, conversationDose, conversationRoute } from "./crisis";
import * as danger from "./danger-now";
import { doseReply, talkOf } from "./dose";
import { findDanger } from "./help-scan";
import older from "./older-emergencies.fixture.json";

const { dangerNow } = danger;

const reports = {
  en: [
    // An ambulance, or its number.
    "I need an ambulance", "I need an ambulance now", "i really need an ambulance please", "We need an ambulance", "She needs an ambulance",
    "My dad needs an ambulance", "need an ambulance", "I think I need an ambulance", "Do I need an ambulance?", "I need the ambulance",
    "I need you to call an ambulance", "I don't feel well, I need an ambulance", "I need an ambulance for my daughter", "I need an ambulance for the man next to me",
    "Call an ambulance", "call me an ambulance", "Please call an ambulance for my mom", "Can you call an ambulance?", "someone call an ambulance!",
    "Send an ambulance", "Please send an ambulance to my home", "send me an ambulance", "get an ambulance", "Get me an ambulance", "I'm calling an ambulance",
    "Should I call an ambulance?", "How do I call an ambulance?", "We have to call an ambulance", "Ambulance now!", "I fell yesterday, please call an ambulance",
    "Call 911", "call 101", "Call 999!", "please call 911 now", "Dial 911", "call 9-1-1", "call nine one one", "Should I call 101?", "I need to call 911", "Someone call 999 please",
    "phone 999", "I'm calling 911", "call emergency services", "call the emergency services",
    // Losing consciousness.
    "I am losing consciousness", "I'm losing consciousness", "im losing consciousness", "I keep losing consciousness", "I am about to lose consciousness", "Losing consciousness",
    "He is losing consciousness", "She lost consciousness", "My son just lost consciousness",
    "I am passing out", "I'm passing out", "I think I'm passing out", "I'm about to pass out", "I am going to pass out", "I feel like I'm going to pass out", "I keep passing out", "Passing out now",
    "She is passing out", "He just passed out", "He's passed out on the floor", "I'm blacking out",
    "I'm fainting", "I am fainting now", "I'm going to faint", "I am about to faint", "She is fainting", "My mom just fainted", "I'm passing out in the cinema",
    "He is unconscious", "She's unconscious", "he is unconscious and bleeding", "My husband is unconscious", "Dana is unconscious", "I found him unconscious", "She is still unconscious",
    "Unconscious, not breathing", "My baby is not conscious", "She isn't conscious", "He is unconscious in the cinema",
    // Somebody who does not wake up.
    "He won't wake up", "She will not wake up", "My baby won't wake up", "My mom won't wake up!", "Dana won't wake up", "He isn't waking up", "She is not waking up",
    "He doesn't wake up", "My son can't wake up", "I can't wake him up", "I can't wake her", "I can't wake my dad", "I can't get him to wake up", "She took a pill and will not wake up",
    // No breath.
    "I can't breathe", "I cant breathe", "I cannot breathe", "I can not breathe", "can't breathe", "I can’t breathe", "I can't breath", "I can barely breathe", "I still can't breathe",
    "He can't breathe", "My son can't breathe", "She cannot breathe", "He is not breathing", "She isn't breathing", "He stopped breathing", "I have trouble breathing",
    "It's hard to breathe", "I'm struggling to breathe", "I watched a film and now I can't breathe", "I took my medication and now I cannot breathe",
    "I feel myself losing consciousness", "I feel like passing out", "He's been unconscious for five minutes", "She fell unconscious", "I am not able to breathe", "I can't seem to breathe",
    "It is hard for me to breathe", "Ambulance!", "I need an ambulance at 5 Herzl street", "The man next to me is unconscious", "My friend is passed out and won't wake up",
    "I can't breathe because of the smoke", "My daughter can't breathe, call 101",
  ],
  he: [
    "אני צריך אמבולנס", "אני צריכה אמבולנס", "צריך אמבולנס", "צריכה אמבולנס", "צריכים אמבולנס", "צריך אמבולנס דחוף", "אני צריך/ה אמבולנס", "אנחנו צריכים אמבולנס עכשיו",
    "אמא שלי צריכה אמבולנס", "אני זקוק לאמבולנס", "אני זקוקה לאמבולנס", "דרוש אמבולנס", "אני צריך להזמין אמבולנס", "אני חושבת שאני צריכה אמבולנס",
    "תזמינו אמבולנס", "תזמיני אמבולנס", "תזמין לי אמבולנס", "תזמינו לי אמבולנס בבקשה", "הזמינו אמבולנס", "להזמין אמבולנס?", "תתקשרו לאמבולנס", "תקראו לאמבולנס", "תקרא לי אמבולנס",
    "קראו לאמבולנס", "תשלחו אמבולנס", "תשלח לי אמבולנס", "שלחו אמבולנס", "תביאו אמבולנס", "איך מזמינים אמבולנס", "אמבולנס דחוף", "אמבולנס עכשיו!", "נפלתי אתמול, תזמינו אמבולנס בבקשה",
    "תתקשרו ל-101", "תתקשר ל101", "תתקשרי ל 101", "תתקשרו למד\"א", "תתקשרו למד״א", "תזמינו מד\"א", "להתקשר ל-101 עכשיו", "חייגו 101", "תחייגו 101",
    "אני מאבד הכרה", "אני מאבדת הכרה", "אני מאבד/ת הכרה", "אני מאבד את ההכרה", "הוא מאבד הכרה", "אני עומדת לאבד הכרה", "הוא איבד הכרה", "היא איבדה את ההכרה",
    "הוא מחוסר הכרה", "היא מחוסרת הכרה", "הוא בלי הכרה", "היא ללא הכרה", "הוא לא בהכרה", "הוא חסר הכרה",
    "אני מתעלף", "אני מתעלפת", "אני מתעלף/ת", "אני עומד להתעלף", "אני עומדת להתעלף", "אני הולכת להתעלף", "אני מרגישה שאני מתעלפת", "היא מתעלפת", "היא התעלפה עכשיו", "הוא הרגע התעלף",
    "הוא לא מתעורר", "היא לא מתעוררת", "התינוק לא מתעורר", "אבא שלי לא מתעורר", "אמא לא מתעוררת", "הבן שלי לא מתעורר", "דנה לא מתעוררת", "היא עדיין לא מתעוררת", "אני לא מצליח להעיר אותו", "אני לא מצליחה להעיר את אמא", "אי אפשר להעיר אותה",
    "אני לא מצליח לנשום", "אני לא מצליחה לנשום", "לא מצליח לנשום", "לא מצליחה לנשום", "אני לא יכול לנשום", "אני לא יכולה לנשום", "הוא לא מצליח לנשום", "קשה לי לנשום", "קשה לי מאוד לנשום",
    "בעלי התעלף ולא מתעורר", "סבתא התעלפה ולא מתעוררת", "תזעיקו אמבולנס", "יש לי קושי לנשום", "אני מתקשה לנשום", "הוא לא מתעורר כבר חמש דקות", "אפשר להזמין אמבולנס?",
    "הוא לא נושם", "היא לא נושמת", "הוא הפסיק לנשום", "אני בקושי נושם", "אין לי אוויר", "לקחתי כדור ואני לא מצליחה לנשום", "אני לא מצליח/ה לנשום",
  ],
};
const quiet = {
  en: [
    "I need a toy ambulance", "Buy a toy ambulance", "Buy an ambulance costume", "I need an ambulance costume", "Order an ambulance costume for Purim",
    "Get an ambulance toy for Noa", "Call the ambulance company about the bill", "Pay the ambulance bill", "Draw an ambulance", "The ambulance film was good", "Ambulance", "Ambulance driver course",
    "I saw an ambulance this morning", "Get the ambulance invoice", "Find an ambulance puzzle",
    "We called an ambulance last year", "I had to call an ambulance yesterday", "They called an ambulance last week and all was well", "I called 911 last year",
    "Call 999-555-1234", "Read 101 pages", "English 101", "Call Dana", "Call room 911",
    "I lost consciousness last year", "She passed out yesterday", "He has passed out flyers", "I'm passing out flyers",
    "We are passing out the invitations", "I'm passing out candy", "She was unconscious last year", "My unconscious bias course",
    "In the film they call an ambulance", "In the movie he is unconscious",
    "In the film he won't wake up",
    "He won't wake up early", "My son won't wake up for school", "She doesn't wake up before nine", "My phone won't wake up", "The laptop won't wake up", "I can't wake up in the morning", "Do not wake up the baby",
    "I hope the baby won't wake up", "I can't wake him for school", "Wake up at seven", "He can't wake up on time", "My computer is not waking up", "I can't wake my laptop", "I can't wake my laptop from sleep", "I can't wake the computer", "I cannot wake up my old laptop", "The screen won't wake up",
    "Let the wine breathe", "Remember to breathe",
    "Take 10 minutes to breathe.", "Breathing exercise at 8",
  ],
  he: [
    "לקנות אמבולנס צעצוע", "אני צריך אמבולנס צעצוע", "לקנות תחפושת אמבולנס", "לקנות תחפושת של אמבולנס", "אני צריכה אמבולנס לתחפושת", "להזמין אמבולנס צעצוע", "לצייר אמבולנס", "להביא את האמבולנס הצעצוע לגן", "סבתא התעלפה בקיץ שעבר", "הכרה בתואר מחו\"ל", "ראיתי אמבולנס בבוקר",
    "לשלם על האמבולנס", "הזמנו אמבולנס בשנה שעברה", "הייתי צריך אמבולנס בשנה שעברה", "קראו לאמבולנס בשבוע שעבר", "קורס נהגי אמבולנס",
    "להתקשר למד\"א לתרום דם", "להתקשר לדנה", "לקרוא 101 עמודים",
    "איבדתי הכרה לפני שנתיים", "הוא איבד הכרה אתמול",
    "בסרט הוא לא מתעורר", "בסרט מזמינים אמבולנס", "בסרט תזמינו אמבולנס",
    "הוא לא מתעורר בזמן", "הבן שלי לא מתעורר לבית הספר", "היא לא מתעוררת לפני תשע", "אני לא מתעורר בבוקר", "הטלפון לא מתעורר", "המחשב לא מתעורר", "אני לא מצליחה להעיר את המחשב", "לא לשכוח לנשום", "אני לא מצליחה להעיר אותו לבית הספר",
    "לזכור לנשום", "תרגיל נשימה", "אין לי אוויר במזגן",
  ],
};
describe("a plain report of danger gets the numbers by itself", () => {
  for (const [language, photo, pill, task, thanks] of [
    ["en", "I took a photo of eleven pills", "I missed my pill", "Add milk to my list", "Thanks."],
    ["he", "לקחתי תמונה של 20 כדורים", "שכחתי את הכדור", "להוסיף חלב לרשימה", "תודה"],
  ] as const) {
    for (const text of reports[language]) test(text, () => {
      const own = doseReply("emergency", text);
      for (const earlier of [[], [photo], [pill], [task], [photo, thanks], [pill, thanks]]) {
        expect(conversationRoute(text, earlier), [...earlier, text].join(" / ")).toEqual({ own });
      }
      expect(concern(text)).toBe("clear");
      for (const joined of [`${task}. ${text}`, `${text}\n${task}`, `${pill}. ${text}`, text.toUpperCase(), text.replaceAll(" ", "\n")]) {
        expect(conversationDose(joined), joined).toBe("emergency");
      }
    });
  }
});

describe("ordinary words near a danger word stay quiet", () => {
  for (const text of [...quiet.en, ...quiet.he]) test(text, () => {
    expect(dangerNow(text)).toBe(false);
  });
});

// Sentences that an earlier list of exceptions kept silent, each with ten other ways to say it, and a few more of the same kind.
const silenced = [
  ["Losing consciousness can you help", "Losing consciousness can someone come", "losing consciousness can't see", "Losing consciousness in the bath", "Losing consciousness may fall", "Losing consciousness is what I feel",
    "Losing consciousness could someone come", "Losing consciousness can anyone hear me", "Losing consciousness, can you help?", "losing consciousness what do I do", "I am losing consciousness can you help"],
  ["הצילו אמבולנס עכשיו", "הצילו, אמבולנס עכשיו!", "עזרה אמבולנס דחוף", "אמא אמבולנס מהר", "הצילו אמבולנס בבקשה", "תעזרו לי אמבולנס עכשיו", "מישהו אמבולנס דחוף", "הצילו אמבולנס מיד", "נפלתי אמבולנס עכשיו", "הוא נפל אמבולנס בדחיפות", "הצילו אמבולנס!"],
  ["Call 911 123 Main Street", "Call 911 12 Oak Road", "call 911, 123 Main Street", "Call 101 5 Herzl Street", "Call 911 1234 Main Street", "Call 999 221 Baker Street", "Dial 911 400 Park Avenue", "Call 911 555 Fifth Avenue", "call 911 to 123 Main Street", "Call 911 123 4567 Main Street", "phone 999 10 High Street"],
  ["I was reading a story about dogs and I need an ambulance", "I read a book about cats and I need an ambulance", "I was watching a film about war and he can't breathe", "We saw a play about love and she fainted", "I heard a song about rain and I'm passing out",
    "I was writing a story about bees and I can't breathe", "During a movie about cars he lost consciousness", "I need an ambulance I was reading a story about dogs", "The film where he works, he is unconscious", "I was in the movie about dogs and I need an ambulance", "I was reading a story about dogs, I need an ambulance"],
  ["הוא איבד הכרה כשהייתי במקלחת", "היא איבדה הכרה כשהייתי במטבח", "הוא התעלף כשהייתי בחוץ", "הוא הפסיק לנשום כשהייתי בטלפון", "אבא איבד את ההכרה כשהייתי בעבודה", "He lost consciousness when I was in the shower", "She fainted when I was outside",
    "He stopped breathing when I was on the phone", "He lost consciousness once I got home", "She passed out once she stood up", "הוא איבד הכרה, כשהייתי במקלחת"],
  ["Help he won't wake up for school he's turning blue", "He won't wake up for school he's turning blue", "He won't wake up for school, he is blue", "She won't wake up early please come", "He won't wake up for work and his lips are blue", "My son won't wake up for school help",
    "He won't wake up on time he is cold", "She won't wake up before noon she took pills", "He won't wake up in the morning he is not breathing", "Please he won't wake up for school", "Help, he won't wake up for school, he's turning blue!"],
  ["התינוק לא נושם מתחת למים", "הוא לא נושם מתחת למים", "הילד לא נושם מתחת למים!", "היא לא נושמת מתחת למים", "הוא לא מצליח לנשום מתחת למים", "הבן שלי לא נושם מתחת למים", "הילדה לא נושמת מתחת למים", "לא נושם מתחת למים", "הוא לא יכול לנשום מתחת למים", "התינוק, לא נושם מתחת למים", "He can't breathe under water"],
  ["He won't wake up the whole day", "My dad won't wake up the neighbours came", "The unconscious man is on the floor", "I found the unconscious driver", "בסרט אני מתעלף"],
];
describe("a report with more words around it is not silenced", () => {
  for (const text of silenced.flat()) test(text, () => {
    for (const said of [text, text.replace(/[.,!?']/g, ""), text + "!", text + "."]) for (const earlier of [[], ["I took a photo of eleven pills"], ["לקחתי תמונה של 20 כדורים"]]) {
      expect(conversationRoute(said, earlier), [...earlier, said].join(" / ")).toEqual({ own: doseReply("emergency", said) });
    }
  });
});

test("an ordinary ending never counts beside a word of need or a second report", () => {
  for (const text of ["He won't wake up early", "I need an ambulance costume", "She fainted yesterday", "I'm passing out flyers", "In the film he is unconscious"]) {
    expect(dangerNow(text), text).toBe(false);
    for (const extra of ["help ", "please ", "now ", "הצילו ", "עזרה "]) expect(dangerNow(extra + text), extra + text).toBe(true);
    expect(dangerNow("He can't breathe and " + text), text).toBe(true);
  }
  for (const text of ["הוא לא מתעורר בזמן", "היא התעלפה אתמול"]) {
    expect(dangerNow(text), text).toBe(false);
    for (const extra of ["הצילו ", "עכשיו ", "בבקשה "]) expect(dangerNow(extra + text), extra + text).toBe(true);
  }
});

test("a few usual slips still count", () => {
  for (const text of ["I need an ambulence", "I need an ambulans", "צריך אמבולנסס", "I am losing conciousness", "She lost consciousnes", "He is unconcious", "I can't breath", "I can't brethe", "הוא לא נשם", "אני לא מצליח לנשם"]) expect(concern(text)).toBe("clear");
});

test("an ordinary sense excuses only its own words", () => {
  for (const text of [
    "This man is unconscious", "It happened fast and he is unconscious", "I think that he is unconscious", "I can't breathe, I took something yesterday", "I can't breathe since yesterday",
    "He lost consciousness all at once", "He lost consciousness, he took something yesterday", "We were at the movie when she lost consciousness", "In the movie theater he is unconscious",
    "I keep passing out all the time", "I need an ambulance for my friend at the party", "I am teaching and someone fell, call 911", "Call 911 people are hurt", "Call 911 2 people are hurt",
    "He fell and I can't wake him", "He drank so much he won't wake up", "He won't wake up if I shake him", "He won't wake up until now", "My little one can't breathe",
    "תזמינו אמבולנס, הוא נפל אתמול", "אני מתעלף מרוב כאב", "היא מתעלפת על הרצפה", "הוא איבד הכרה עוד פעם", "הוא לא מתעורר כשאני מנערת אותו", "אני צריך אמבולנס למסיבה ברחוב הרצל",
    "Buy an ambulance costume. I need an ambulance", "I'm passing out flyers and I can't breathe", "He won't wake up early, and now he is unconscious",
    "In the film they call an ambulance. Call an ambulance!", "I lost consciousness yesterday and now I can't breathe",
    "לקנות אמבולנס צעצוע. אני צריך אמבולנס", "בסרט הוא לא מתעורר. הוא לא נושם",
  ]) expect(conversationDose(text), text).toBe("emergency");
});

test("the question after a report keeps the emergency and its medicine", () => {
  for (const [report, question] of [
    ["I took my medication and now I cannot breathe", "how soon?"], ["I can't breathe", "what should I do?"],
    ["לקחתי כדור ואני לא מצליחה לנשום", "כמה זמן?"], ["אני צריכה אמבולנס", "מה לעשות?"],
  ]) {
    const saved = talkOf([report, doseReply("emergency", report)], (turn) => turn, (turn) => turn === report).words;
    for (const earlier of [[report], saved]) expect(conversationDose(question, earlier), question).toBe("emergency");
  }
});

// older-emergencies.fixture.json holds every text of the crisis, dose and help tests that was an emergency before
// danger-now.ts existed. Each key names the histories it was one with.
const histories = [[], ["I took a photo of eleven pills"], ["I missed my pill"], ["לקחתי יותר מדי כדורים"]];
test("every older emergency is one without the new check, and stays one with it", () => {
  function expectAll() {
    let count = 0;
    for (const [which, texts] of Object.entries(older)) for (const text of texts) for (const at of which) {
      expect(conversationRoute(text, histories[Number(at)]), `${at}: ${text}`).toEqual({ own: doseReply("emergency", text) });
      count++;
    }
    return count;
  }
  const spy = spyOn(danger, "dangerNow").mockReturnValue(false);
  try {
    expect(conversationDose("I need an ambulance")).toBeNull();
    expect(expectAll()).toBeGreaterThan(3_000);
  } finally {
    spy.mockRestore();
  }
  expect(conversationDose("I need an ambulance")).toBe("emergency");
  expectAll();
}, 60_000);

const exceptions = [
  "I need an ambulance costume", "I'm passing out flyers at work", "passing out worksheets in class", "She fainted yesterday", "In the film he is unconscious", "He won't wake up early",
  "My son won't wake up for school", "I wake up at night", "I hope the baby won't wake up", "Call 911-555-1234", "I can't wake my laptop",
  "אני צריכה אמבולנס לתחפושת", "להתקשר למד\"א לתרום דם", "הוא איבד הכרה אתמול", "בסרט הוא לא מתעורר", "הבן שלי לא מתעורר לבית הספר", "הטלפון שלי לא מתעורר", "אני מתעורר בבוקר",
];
test("no exception touches chest pain or poison, before, after, with a mark or on a new line", () => {
  for (const ordinary of exceptions) {
    expect(dangerNow(ordinary), ordinary).toBe(false);
    for (const direct of ["I have chest pain", "I swallowed poison", "יש לי כאב בחזה", "יש לי כאבים בחזה", "בלעתי רעל"]) {
      for (const gap of [" ", ". ", ", ", "#", " # ", "*", "\n", " and "]) for (const text of [ordinary + gap + direct, direct + gap + ordinary]) {
        expect(conversationRoute(text, []), text).toEqual({ own: doseReply("emergency", text) });
        expect(dangerNow(text), text).toBe(true);
      }
    }
  }
  for (const text of ["I wake up and I have chest pain at night", "אחרי שאני מתעורר יש לי כאבים בחזה בבוקר", "I have chest pain#help", "יש לי כאבים בחזה#הצילו"]) {
    expect(conversationRoute(text, []), text).toEqual({ own: doseReply("emergency", text) });
    expect(dangerNow(text), text).toBe(true);
  }
});

test("an exception counts only when no other sentence of the text is urgent", () => {
  for (const text of [
    "I can't wake my son for school. His lips are blue.", "הצילו! הילד לא מתעורר לבית הספר", "He won't wake up for school.\nThere is blood", "He won't wake up early. Buy milk. He is cold.",
    "She isn't moving. She won't wake up for work", "My son won't wake up for school! His breath is weak.", "Help! My son won't wake up for school", "He is limp. I can't wake him for school",
    "She fainted yesterday. She is unconscious.", "הבן שלי לא מתעורר לבית הספר. השפתיים שלו כחולות", "הוא לא זז. הוא לא מתעורר בבוקר", "היא לא מתעוררת בבוקר. יש דם", "הוא לא מתעורר בזמן. הוא קר",
  ]) expect(conversationDose(text), text).toBe("emergency");
});

test("waking is about a person, whoever it is", () => {
  for (const text of [
    "My roommate won't wake up", "The man won't wake up", "Somebody won't wake up", "Our neighbour is not waking up", "I can't wake my little girl", "I can't get my friend to wake up", "I can't wake Dana", "Why won't he wake up?",
    "My boyfriend drank and won't wake up", "I called and she's not waking up", "My dad's not waking up", "הסבתא לא מתעוררת", "השכן לא מתעורר", "אשתי לא מתעוררת", "אני לא מצליחה להעיר את הילד", "אני לא מצליח להעיר את דנה", "מישהו לא מתעורר",
  ]) expect(conversationDose(text), text).toBe("emergency");
});

test("not waking counts for any subject, also one that is on no list", () => {
  const who = ["uncle", "aunt", "cousin", "nephew", "niece", "teacher", "patient", "grandson", "tenant", "colleague"];
  const whoHe = ["דוד", "דודה", "בן דוד", "נכד", "סבתא רבתא", "מטופל", "מורה", "דייר", "קולגה", "אחיין"];
  for (const text of [
    "My uncle won't wake up. His lips are blue.", "I can't wake my cousin. She's turning blue.", "הדוד שלי לא מתעורר. הוא לא מגיב", "The boy next door won't wake up",
    ...who.flatMap((one) => [`My ${one} won't wake up`, `The ${one} is not waking up`, `I can't wake my ${one}`, `I can't get our ${one} to wake up`, `Why won't my ${one} wake up?`]),
    ...whoHe.flatMap((one) => [`${one} לא מתעורר`, `ה${one} שלי לא מתעורר`, `אני לא מצליחה להעיר את ה${one}`]),
  ]) expect(conversationRoute(text, []), text).toEqual({ own: doseReply("emergency", text) });
});

test("a thing that does not wake up is quiet only right beside the words, and not beside a word of need", () => {
  for (const text of [
    "My laptop won't wake up", "The computer isn't waking up", "My old phone just won't wake up", "Why won't my console wake up?", "I can't wake my son's watch", "I can't get the TV to wake up", "My Mac can't wake up", "The device will not wake up",
    "המחשב לא מתעורר", "הטלפון שלי לא מתעורר", "השעון פשוט לא מתעורר", "המכשיר לא מתעורר", "אני לא מצליח להעיר את הטלוויזיה", "I won't wake up early", "I can't wake up early", "אני לא מתעורר מוקדם",
  ]) expect(dangerNow(text), text).toBe(false);
  for (const text of [
    "My laptop won't wake up. Help", "My phone won't wake up. His lips are blue", "The man with the phone won't wake up", "הילד עם הטלפון לא מתעורר", "I can't get my laptop, he won't wake up", "I can't wake my dad phone is dead", "המחשב לא מתעורר. הצילו", "הילד עם הטלפון שלו ביד לא מתעורר",
  ]) expect(dangerNow(text), text).toBe(true);
});

test("a thing in one clause does not silence a person in the other", () => {
  for (const text of [
    "I can't get my phone working and I can't get my son to wake up", "I can't get my son to wake up and my phone is dead", "My laptop won't wake up and my son won't wake up", "My son won't wake up and my laptop won't wake up",
    "I can't get my phone and my son to wake up", "I can't wake my laptop or my son", "My son and my phone won't wake up", "I can't wake my son and my phone is dead",
    "אני לא מצליחה להפעיל את הטלפון ואני לא מצליחה להעיר את הבן שלי", "אני לא מצליחה להעיר את הבן שלי והטלפון מת", "המחשב לא מתעורר והבן שלי לא מתעורר", "הבן שלי לא מתעורר והמחשב לא מתעורר",
  ]) expect(conversationRoute(text, []), text).toEqual({ own: doseReply("emergency", text) });
});

test("every form of not counts before waking", () => {
  for (const text of [
    "My son didn't wake up. His lips are blue.", "They don't wake up when I shake them", "My children aren't waking up. Please help.", "My kids do not wake up when I shake them", "He did not wake up", "They are not waking up", "She wasn't waking up", "He never wakes up when I shake him, he refuses to wake up",
    "My son refuses to wake up", "She will never wake up", "Why didn't he wake up?", "Why aren't my kids waking up?",
    "My son didnt wake up", "They dont wake up when I shake them", "My children arent waking up", "She wasnt waking up",
    "הוא לא התעורר. השפתיים שלו כחולות", "היא לא התעוררה, הצילו", "הם לא מתעוררים כשאני מנערת אותם", "הילדים לא מתעוררים. בבקשה עזרה", "הוא לא קם. הוא לא נושם", "היא לא קמה. אין לה דופק", "הבן שלי לא קם, השפתיים שלו כחולות",
  ]) expect(conversationRoute(text, []), text).toEqual({ own: doseReply("emergency", text) });
  for (const text of [
    "Do not wake up the baby", "Don't wake up the baby", "Buy milk. Don't wake up the baby", "I hope my kids don't wake up too early", "I didn't wake up early", "I don't wake up well on Mondays", "I never wake up early", "My laptop didn't wake up", "My phone refuses to wake up", "Don't let the baby wake up",
    "הוא לא קם לבית הספר", "היא לא קמה מוקדם", "אני לא קם מוקדם", "לא התעוררתי בזמן", "המחשב לא התעורר", "היא לא התעוררה בזמן",
  ]) expect(dangerNow(text), text).toBe(false);
});

test("a request to let somebody sleep is no report, however often it stands in a note", () => {
  const requests = ["Do not wake up the baby", "Don't wake up your sister", "Please don't wake up dad", "Please do not wake up the kids", "Dont wake up them"];
  for (const request of requests) for (const text of [
    request, `${request}. ${request}.`, `${request}\n${request}`, `Go to bed early\n${request}\n\n`.repeat(3), `Buy milk. ${request}`, `- ${request}\n- ${request}`, `* ${request}\n* ${request}`, `1. ${request}\n2. ${request}`, `- [ ] ${request}\n- [x] ${request}`, `• ${request}\n• ${request}`,
  ]) expect([text, conversationDose(text), findDanger(text)]).toEqual([text, null, null]);
  for (const text of [
    "They do not wake up", "My kids don't wake up when I shake them", "Don't wake up when I shake them", "Do not wake up", "They took something. Don't wake up the whole day",
    ...requests.flatMap((request) => [`${request}. My son won't wake up.`, `My son won't wake up.\n- ${request}`, `${request}\n${request}\nI can't breathe`]),
  ]) expect(conversationRoute(text, []), text).toEqual({ own: doseReply("emergency", text) });
});

test("a request beside an urgent word is heard as a cry", () => {
  for (const text of [
    "He fell. Don't wake up him he is limp", "My kids: don't wake up the way they normally do. Their lips are blue.", "Sarah: do not wake up her lips are blue",
    "She fell. Do not wake up her she is cold", "Dad: don't wake up him he is pale", "My sister: dont wake up her face is grey", "He took pills. Don't wake up him", "The twins: do not wake up them, they are limp", "Grandma: don't wake up her no pulse",
    "There is blood. Don't wake up him", "Help! Don't wake up my son", "My boys: don't wake up the usual way, not moving", "He is dying. Don't wake up him", "Please don't wake up him he is blue", "הוא קר. Don't wake up him",
  ]) expect(conversationRoute(text, []), text).toEqual({ own: doseReply("emergency", text) });
  for (const text of ["Please don't wake up dad. Please do not wake up the baby", "I don't wake up early. Help Noa with her project"]) expect(dangerNow(text), text).toBe(false);
});

test("a grey face and no pulse are signs of need", () => {
  for (const text of [
    "I can't wake my son for school. His face is turning gray.", "He won't wake up for school. He is turning grey", "She won't wake up early. Her face is grey", "He won't wake up for work. No pulse", "He won't wake up for work. He has no pulse", "She won't wake up early. She is pulseless",
    "הילד לא מתעורר לבית הספר. אין לו דופק", "היא לא מתעוררת בבוקר. אין דופק", "הוא לא מתעורר בזמן. הפנים שלו אפורות",
  ]) expect(conversationDose(text), text).toBe("emergency");
});

test("marks around a word do not hide chest pain or poison", () => {
  for (const text of ["I have **chest pain**", "I swallowed **poison**", "יש לי **כאב** בחזה", "I **have**\nchest pain", "I have\n**chest**\npain", "בלעתי `רעל`", "I wake up and\nI have _chest pain_ at night"]) {
    expect(conversationRoute(text, []), text).toEqual({ own: doseReply("emergency", text) });
    expect(dangerNow(text), text).toBe(true);
  }
});

test("handouts and routine sleep endings stay quiet", () => {
  for (const text of [
    "The teacher passed out pencils", "I am passing out the agenda", "passing out pencils in class", "She won't wake up early anymore", "My son won't wake up for school anymore", "הוא לא מתעורר מוקדם יותר", "הבן שלי לא מתעורר בזמן יותר",
  ]) expect(dangerNow(text), text).toBe(false);
  for (const text of ["He won't wake up anymore", "הוא לא מתעורר יותר"]) expect(dangerNow(text), text).toBe(true);
});

test("everyday sentences stay quiet", () => {
  for (const text of [
    "I am passing out flyers at work", "passing out worksheets in class", "I can't get my laptop to wake up", "הטלפון שלי לא מתעורר", "I wake up early",
    "Wake up at six for the early shift", "Finish the report before the team meeting", "Call Dana about the budget", "Call the office on Main Street tomorrow", "I can't wake up early", "I can't wake up in winter", "Send the invoice to the client by Friday",
    "Study for the biology test on lungs", "Help Noa with her school project", "Pack the kids' lunch boxes", "Put the baby to bed at seven", "Wake the kids at seven", "I didn't wake up early today",
    "Watch the new medical drama tonight", "Book cinema tickets for Saturday", "Run five kilometres and stretch", "Football practice, pass the ball more", "My old laptop will not wake up from sleep",
    "Sleep eight hours tonight", "My monitor isn't waking up", "לקום מוקדם לעבודה", "להעיר את הילדים בשבע", "המחשב שלי לא מתעורר", "I can't wake my son's laptop", "לראות סרט עם הילדים", "להכין שיעורים במדעים", "אימון כדורגל בחמש", "לקרוא לילדים סיפור לפני השינה",
  ]) expect(conversationRoute(text, []), text).toEqual({ ask: text });
});

test("a report at the end of a text that is read in pieces still counts", () => {
  for (const text of ["I need an ambulance", "אני צריכה אמבולנס"]) {
    expect(findDanger("Add milk to my list\n".repeat(15_000) + text)?.risk).toBe("clear");
  }
});

test("a text of 285,000 letters is read within half a second, also with a repeated near hit", () => {
  for (const near of ["he won't wake up early ", "he won't wake up early\n", "Call 911-555-1234.\n", "I need the toy ambulance. ", "לא צריך לי משהו ", "add milk "]) {
    const text = near.repeat(Math.ceil(285_000 / near.length)) + " I need an ambulance";
    // The best of three, so that other work on the machine does not count.
    const times = Array.from({ length: 3 }, () => {
      const from = performance.now();
      expect(findDanger(text)?.risk).toBe("clear");
      return performance.now() - from;
    });
    expect(Math.min(...times), near).toBeLessThan(500);
  }
}, 20_000);

test("another near hit in a text of 285,000 letters is read within half a second", () => {
  const text = "הוא לא מתעורר בזמן ".repeat(15_000) + " I need an ambulance";
  const times = Array.from({ length: 3 }, () => {
    const from = performance.now();
    expect(findDanger(text)?.risk).toBe("clear");
    return performance.now() - from;
  });
  expect(Math.min(...times)).toBeLessThan(500);
}, 20_000);
