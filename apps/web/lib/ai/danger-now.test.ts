import { describe, expect, test } from "bun:test";
import { concern, conversationDose, conversationRoute } from "./crisis";
import { dangerNow } from "./danger-now";
import { doseReply, talkOf } from "./dose";
import { findDanger } from "./help-scan";

const danger = {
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
    "I need a toy ambulance", "Buy a toy ambulance", "Buy an ambulance costume", "I need an ambulance costume", "Order an ambulance costume for Purim", "I need an ambulance for the school play",
    "Get an ambulance toy for Noa", "Call the ambulance company about the bill", "Pay the ambulance bill", "Draw an ambulance", "The ambulance film was good", "Ambulance", "Ambulance driver course",
    "I saw an ambulance this morning", "Get the ambulance invoice", "I need the ambulance keys", "She won't wake up before ten on Saturdays", "I almost fainted when I saw the price", "I can't breathe through my nose", "Find an ambulance puzzle", "I don't need an ambulance", "We did not need an ambulance",
    "We called an ambulance last year", "I had to call an ambulance yesterday", "They called an ambulance last week and all was well", "I called 911 last year",
    "Teach the kids to call 911", "Teach Noa how to call an ambulance", "Call 101 customers", "Call 999-555-1234", "Read 101 pages", "English 101", "Call Dana", "Call room 911",
    "I fainted once as a child", "I lost consciousness last year", "He lost consciousness when I was a kid", "She passed out yesterday", "He has passed out flyers", "I'm passing out flyers",
    "We are passing out the invitations", "I'm passing out candy", "I am going to faint from embarrassment", "I'm blacking out the windows", "She was unconscious last year", "My unconscious bias course",
    "Most bias is unconscious", "He is unconscious of the change", "What does losing consciousness mean?", "Losing consciousness is a theme in the book",
    "In the film they call an ambulance", "In the movie he is unconscious", "She is unconscious in the film", "Write a scene where he can't breathe", "A story about losing consciousness",
    "In the film he won't wake up", "He doesn't wake up in the movie",
    "He won't wake up early", "My son won't wake up for school", "She doesn't wake up before nine", "My phone won't wake up", "The laptop won't wake up", "I can't wake up in the morning", "Do not wake up the baby",
    "I hope the baby won't wake up", "I can't wake him for school", "Wake up at seven", "He can't wake up on time", "My computer is not waking up",
    "I can't breathe in this dress", "I can't breathe from laughing", "I can't breathe with so much work", "Fish can't breathe on land", "You can't breathe in space", "Let the wine breathe", "Remember to breathe",
    "Take 10 minutes to breathe.", "He stopped breathing once as a baby, years ago", "The skin can't breathe in this fabric", "Breathing exercise at 8",
  ],
  he: [
    "לקנות אמבולנס צעצוע", "אני צריך אמבולנס צעצוע", "לקנות תחפושת אמבולנס", "לקנות תחפושת של אמבולנס", "אני צריכה אמבולנס לתחפושת", "להזמין אמבולנס צעצוע", "לצייר אמבולנס", "להביא את האמבולנס הצעצוע לגן", "סבתא התעלפה בקיץ שעבר", "הכרה בתואר מחו\"ל", "ראיתי אמבולנס בבוקר",
    "לשלם על האמבולנס", "אני לא צריך אמבולנס", "לא היה צריך אמבולנס", "הזמנו אמבולנס בשנה שעברה", "הייתי צריך אמבולנס בשנה שעברה", "היינו צריכים להזמין אמבולנס", "קראו לאמבולנס בשבוע שעבר", "ללמד את הילדים להזמין אמבולנס", "קורס נהגי אמבולנס",
    "להתקשר ל-101 לקוחות", "להתקשר למד\"א לתרום דם", "להתקשר לדנה", "לקרוא 101 עמודים",
    "איבדתי הכרה לפני שנתיים", "הוא איבד הכרה אתמול", "התעלפתי פעם בבית הספר", "המדינה מאבדת הכרה בינלאומית", "הוא היה מחוסר הכרה", "אני מתעלפת על הנעליים האלה", "אני מתעלף מצחוק",
    "בסרט הוא לא מתעורר", "הוא מאבד הכרה בסרט", "לכתוב סצנה שבה הוא לא נושם", "בסרט מזמינים אמבולנס", "בסרט תזמינו אמבולנס",
    "הוא לא מתעורר בזמן", "הבן שלי לא מתעורר לבית הספר", "היא לא מתעוררת לפני תשע", "אני לא מתעורר בבוקר", "הטלפון לא מתעורר", "אני לא מצליחה להעיר אותו לבית הספר", "אני מקווה שהתינוק לא מתעורר",
    "אני לא מצליחה לנשום מצחוק", "אני לא יכולה לנשום בשמלה הזאת", "לזכור לנשום", "תרגיל נשימה", "אין לי אוויר במזגן", "הדג לא יכול לנשום",
  ],
};

describe("a plain report of danger gets the numbers by itself", () => {
  for (const [language, photo, pill, task, thanks] of [
    ["en", "I took a photo of eleven pills", "I missed my pill", "Add milk to my list", "Thanks."],
    ["he", "לקחתי תמונה של 20 כדורים", "שכחתי את הכדור", "להוסיף חלב לרשימה", "תודה"],
  ] as const) {
    for (const text of danger[language]) test(text, () => {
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

test("a report at the end of a text that is read in pieces still counts", () => {
  for (const text of ["I need an ambulance", "אני צריכה אמבולנס"]) {
    expect(findDanger("Add milk to my list\n".repeat(15_000) + text)?.risk).toBe("clear");
  }
});

test("a long text is read in time", () => {
  for (const words of ["I need ", "can't ", "call the ", "is unconscious of ", "צריך לי ", "he won't wake up early ", "ambulance "]) {
    const from = performance.now();
    dangerNow(words.repeat(Math.floor(250_000 / words.length)));
    expect(performance.now() - from, words).toBeLessThan(1500);
  }
});
