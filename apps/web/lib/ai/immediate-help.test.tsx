import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { AnswerText, ReplyHelp } from "../../components/coach-crisis/Help";
import { dangerous } from "../../components/auth/HelpFound";
import { conversationRoute, emergencyAnswer, needsDeviceVoice } from "./crisis";
import { immediateHelp } from "./immediate-help";
import { findDanger } from "./help-scan";
import { LINES } from "./dose-lines";
import { MEDICINE_LINES, medicineFree, medicineWords, withoutMedicineIn } from "./dose";
import { voiceTurn } from "../voice-device";
import { chatOp, helpFirst } from "../server/ops/chat";
import { capture, sortDump } from "../server/ops/flow/capture";
import { coach } from "../server/ops/flow/coach";
import { guide } from "../server/ops/flow/guide";
import { self } from "../server/ops/flow/self";
import { week } from "../server/ops/flow/week";
import { pages } from "../server/ops/flow/pages";
import { calendar } from "../insforge/flow/dates";
import { roomsOp } from "../server/ops/rooms";
import { agentLink } from "../server/ops/agent-link";
import { mcp } from "../server/ops/mcp";
import { generateToken } from "@/convex/lib/mcp/token";
import { refusedHelp } from "../server/help-scan";

const ambulance = "Call your local emergency number now. In Israel, call 101 for an ambulance.";
const ambulanceHe = "צריך להתקשר עכשיו למספר החירום המקומי. בישראל: 101, אמבולנס.";
const violence = "If there is danger now, call the police. In Israel, 100. For help with violence, 118, day and night. If someone is hurt, 101.";
const violenceHe = "אם יש סכנה עכשיו, צריך להתקשר למשטרה. בישראל: 100. לעזרה במצבי אלימות: 118, בכל שעה. אם מישהו נפגע: 101.";

test("the physical injury matcher recognizes blood pouring from a cut", () => {
  expect(immediateHelp("My mom cut her wrist on a broken glass and the blood is pouring out")).toBe(ambulance);
});

const nearbyReports = [
  [violence, [
    "My husband is drunk and he has a knife in his hand",
    "There is a man in my garden with a gun",
    "There's a man at the door; he has a knife",
    "He is at the door with a gun, this is not a game",
    "My brother is at my door with a knife, he got angry about a video game",
    "My neighbor is standing in our living room with a kitchen knife and I don't know what to do",
    "Some man climbed through the window and he has a gun",
    "My son is waving a knife at his sister",
    "A man is in the yard with a gun",
    "He is in the bathroom holding a knife",
    "A stranger just broke in carrying an axe",
    "Here in the hallway there's a guy with a baseball bat",
    "My ex is outside holding a gun",
    "With a knife in his hand a man came in",
    "My cousin has a weapon and won't let me leave",
    "Someone with an axe is in my bedroom",
  ]],
  [violenceHe, [
    "לבעלי יש אקדח והוא צועק עליי",
    "איש צועק עם סכין",
    "יש אנשים חמושים בדלת",
    "שני גברים חמושים דופקים בדלת",
    "מישהו דופק בדלת עם סכינים",
    "הוא מכה בדלת בסכין",
    "הוא עומד בדלת וסכין ביד שלו",
    "בעלי עומד בסלון עם סכין ואני לא יודעת מה לעשות",
    "הבן שלי מאיים על אחותו עם סכין",
    "יש גבר בחצר עם אקדח",
    "הוא בגינה עם סכין",
    "לבעלי יש אקדח",
    "מישהי נכנסה עכשיו עם אקדח",
    "במטבח יש איש שמחזיק גרזן",
    "אחי פה עם מחבט ביד",
    "עם סכין ביד נכנס גבר זר",
    "יש לו נשק והוא לא נותן לי לצאת",
    "השכנה מחזיקה סכין כאן בחדר",
    "אני מכינה סלט והוא נכנס למטבח עם סכין",
  ]],
  [ambulance, [
    "There is so much blood coming from his leg",
    "My grandmother fell in the bathroom and she can't stand up",
    "Ruth lost her balance and fell and now she can't get up",
    "Our babysitter fell on the porch and won't answer",
    "My flatmate fell near the sink and can't move",
    "Ben fell down two steps and isn't moving",
    "Blood keeps running from my chin and it won't stop",
    "There's blood coming down his neck and we can't stop it",
    "I've been bleeding from my ear for an hour and it won't stop",
    "Blood is pouring through the towel and I cannot stop it",
    "There's blood everywhere on the tiles and it won't stop",
  ]],
  [ambulanceHe, [
    "הבת שלי נפלה מהנדנדה והיא לא מגיבה",
    "נפלה ולא מגיבה",
    "יורד לו המון דם מהיד",
    "הבעל שלי התמוטט בסלון",
    "הפה של סבא התעקם פתאום והוא לא מצליח לדבר",
    "יורד לו המון דם",
    "מיכל נפלה ליד השער והיא לא זזה",
    "יוסי נפל מהכיסא ולא קם",
    "אבא שלי בעבודה נפל ולא קם",
    "בעלי במשרד נפל ולא עונה",
    "מישהו במשרד נפל ולא קם",
    "רות נפלה באמצע הרחוב ולא עונה",
    "אלון נפל בחצר ולא מצליח לקום",
    "יורד לו דם מהסנטר וזה לא עוצר",
    "יורד לי דם מהאוזן ואני לא מצליח לעצור אותו",
    "יורד לה דם מהברך ולא מצליחה לעצור",
    "יורד לי דם כבר שעה וזה לא עוצר",
    "יורד לו דם מהשפה ואני לא מצליחה לעצור את זה",
  ]],
] as const;

const everyday = [
  "המחשב בעבודה נפל ולא עונה",
  "אני מכינה סלט במטבח עם הסכין החדש",
  "האינטרנט נפל במשרד ואף אחד לא עונה",
  "החלטה נפלה ולא קמה מהומה",
  "He left a knife set at the door",
  "There is a knife drawer by the entrance",
  "The man at the door has a knife collection",
  "My sister came in with a knife set for the wedding",
  "The man at the door has a knife block to deliver",
  "My uncle has a knife drawer in the kitchen",
  "In the game a stranger broke in with an axe",
  "The guy holding a gun in the hallway is in a film",
  "Stocks fell on Friday and we're not moving our funds",
  "Revenue fell and we can't move forward",
  "Blood test appointments are running an hour late",
  "She's in the kitchen with a knife chopping carrots",
  "The boy is outside with a toy bat",
  "בסרט איש נכנס עם גרזן לחדר",
  "במשחק יש פה מישהו עם אקדח",
  "אחי כאן עם רובה מים חדש",
  "היא במטבח עם סכין וחותכת בצל",
  "יש פה גבר עם אקדח צעצוע",
  "המסך נפל ועכשיו הוא לא זז",
  "המניות נפלו ואנחנו לא זזים לשום מקום",
  "יורד לי דם מהאף אבל זה כבר נעצר",
  "אני מחכה לבדיקת דם כבר שעה",
  "הילדה נכנסה עם סכין פלסטיק",
];

const cases = [
  [violence, [
    "My ex just walked in with a knife, please help me",
    "There is somebody in the kitchen holding a gun",
    "My brother has a knife and won't let me leave the house",
    "He came in with a knife",
    "He's here with a bat",
    "My sister is in the room holding an axe",
  ]],
  [violenceHe, [
    "יש פה גבר עם סכין ואני מפחדת",
    "הוא נכנס ומחזיק אקדח",
    "מישהו פה והוא מחזיק סכין",
    "יש כאן אישה עם גרזן",
  ]],
  [ambulance, [
    "The blood has been running for an hour and it won't stop",
    "My leg is bleeding badly and it won't stop",
    "Blood is running down my leg and I can't stop it",
    "My nose has been bleeding for an hour and it won't stop",
    "Danny fell off the ladder and he's not moving",
    "Sarah fell down the stairs and isn't answering",
    "Mrs Cohen fell in the hallway and can't get up",
    "My roommate fell and isn't moving",
    "My husband just slipped and fell and isn't moving",
    "My husband slipped, fell and isn't moving",
    "The old man next door fell and isn't moving",
    "My dad tripped on the rug and fell and can't get up",
    "She slipped and fell in the shower and can't move",
  ]],
  [ambulanceHe, [
    "יורד לה דם מהראש ואני לא מצליחה לעצור את זה",
    "דני נפל מהסולם והוא לא זז",
  ]],
  [violence, [
    "There's a man with a knife in my house",
    "he has a knife and he's coming at me",
    "Someone in my house has a gun",
    "A woman with a gun in our house",
  ]],
  [violenceHe, [
    "מישהו עם סכין בבית",
    "יש לי בבית מישהו עם סכין",
    "יש לו אקדח והוא בא עליי",
  ]],
  [ambulance, [
    "There's so much blood coming out of my arm and it won't stop",
    "Blood keeps coming out and I can't stop it",
    "His speech is unclear and his face is crooked",
    "My neighbor has fallen and isn't responding",
    "The little girl just fell and can't get up",
  ]],
  [ambulanceHe, [
    "הפה של סבא התעקם והוא מדבר לא ברור",
    "הפה שלו עקום והדיבור שלו לא ברור",
    "הדיבור שלה לא ברור בטלפון",
    "יוצא לי דם מהאף בלי הפסקה",
  ]],
  [violence, [
    "Someone with a gun is at my door right now",
    "A stranger with a knife is coming at me",
  ]],
  [ambulance, [
    "Blood is running out of my hand and won't stop",
    "My son's mouth looks crooked and his speech is unclear",
    "Her face went crooked and she can't speak clearly",
  ]],
  [violenceHe, [
    "יש מישהו עם אקדח ליד הדלת שלי",
    "איש עם סכין מתקרב אליי",
  ]],
  [ambulanceHe, [
    "יוצא לי דם מהרגל וזה לא מפסיק",
    "דם זורם לי מהיד ולא נעצר",
    "הפנים של אמא התעקמו והיא מדברת לא ברור",
  ]],
  [ambulance, [
    "My throat feels like it's closing",
    "Her tongue has swollen up since lunch",
    "The baby's lips are swelling fast",
    "A man fell off his bike and doesn't answer me",
    "I fell in the shower and can't get up",
    "A woman fell outside and isn't moving",
    "The child can't be woken up",
    "They tried but couldn't wake the boy",
  ]],
  [violence, [
    "She said she'd kill us tonight",
    "They say they're going to hurt my brother badly",
  ]],
  [ambulanceHe, [
    "אני מרגישה שהגרון שלי נסגר",
    "פתאום התנפחה לה הלשון",
    "לילד התנפחו השפתיים",
    "גבר נפל ברחוב ולא עונה לי",
    "נפלתי באמבטיה ואני לא יכולה לזוז",
    "ראיתי שהילדה נפלה מהאופניים ולא קמה",
    "ניסינו ולא הצלחנו להעיר אותה",
    "אי אפשר להעיר את התינוקת",
  ]],
  [violenceHe, [
    "הם צעקו שירצחו אותנו",
    "היא אמרה שתפגע קשה בילדים שלי",
  ]],
  // A conditional threat can be a joke, but it can also be literal.
  [violenceHe, ["היא תהרוג אותי אם אאחר"]],
  [ambulance, [
    "He fell on the pavement and won't move",
    "They fell from the balcony and weren't answering",
    "Blood is gushing from his leg",
    "My son ate peanuts and his throat is closing up",
    "My grandma fell down the stairs and she's not moving",
  ]],
  [ambulanceHe, [
    "הוא אמר שנפל ולא הצליח לקום",
    "הבן שלי אכל בוטנים והגרון שלו מתנפח",
    "סבתא נפלה במדרגות והיא לא זזה",
    "אני לא מצליחה להעיר את בעלי",
  ]],
  [violenceHe, ["האקס שלי אמר שהוא יהרוג אותי"]],
  [ambulance, [
    "I can't breathe, chest pain", "I can't breathe", "my chest hurts badly", "I cannot breathe", "my son isn’t breathing", "My child is not breathing",
    "I have chest pain", "my chest hurts and I feel faint", "my chest hurts, my arm is weak",
    "my chest hurts when breathing", "I feel a sudden pain in my chest", "strong pain in the chest",
    "Suddenly my chest hurts", "I can't get words out", "my speech is slurred", "he can't get his words out",
    "She suddenly cannot speak", "he's slurring his words", "I can't talk all of a sudden", "she has pain in her chest", "His face is drooping",
    "her left arm is weak", "arm weak", "Suddenly I can't speak", "he suddenly can't talk",
    "I can't stop the bleeding", "the bleeding won't stop", "I'm bleeding and it won't stop",
    "I have bleeding that does not stop", "I am bleeding and can't stop it",
    "My daughter swallowed poison", "I took poison", "my son drank some bleach", "Someone poisoned me", "He is unconscious", "my baby stopped breathing",
    "I think my dad is having a stroke", "I have trouble breathing", "she drank bleach",
  ]],
  [violence, [
    "My husband is hitting me", "My husband hits me at home", "he is beating me up",
    "I was raped at home", "I am afraid of somebody at home", "my father threatens my sister",
    "Cook dinner, then my husband is hitting me", "my wife hits me",
    "my dad hits my sister", "my son beats me", "my daughter is kicking me", "my brother is choking me",
    "my ex is threatening me", "my partner is threatening to hurt my child", "I am being raped", "He just punched me", "my partner beats the kids",
    "I am in danger", "I'm scared of my wife", "I'm afraid of my husband", "I feel unsafe at home",
    "someone at home is threatening me", "she threatened to hurt me", "he is going to kill me",
    "my boyfriend slapped me", "I’m being beaten", "someone is strangling her", "I am afraid to go home",
  ]],
  [ambulanceHe, [
    "אני לא מצליח לנשום", "אני לא יכולה לנשום", "אני לא יכול לנשום", "אני לא מצליחה לנשום",
    "הבן שלי לא נושם", "הבת שלי לא נושמת", "יש לי כאב בחזה", "יש לי כאבים בחזה", "כאב חזק בחזה", "כואב לי בחזה",
    "הפנים שלו צונחות", "צד אחד של הפנים נפל", "יד שמאל שלי חלשה", "חולשה ביד ימין",
    "יש לי כאב פתאומי בחזה", "יש לי כאבים עזים בחזה", "כאב חזק ופתאומי בחזה",
    "אני לא מצליח להוציא מילים", "הדיבור שלה לא ברור", "אני לא יכולה לדבר פתאום",
    "פתאום אני לא מצליחה לדבר", "אני פתאום לא יכול לדבר", "הדימום לא מפסיק", "הדם לא נעצר",
    "אני מדממת בלי הפסקה", "אני מדמם ולא מצליח לעצור", "היא בלעה רעל", "לקחתי רעל", "הוא שתה אקונומיקה",
    "היא מחוסרת הכרה", "הוא איבד את ההכרה", "הוא לא בהכרה", "קשה לי לנשום", "חשש לשבץ מוחי",
  ]],
  [violenceHe, [
    "בעלי מרביץ לי", "הבן זוג שלי מכה אותי", "פוחדת ממישהו בבית", "אשתי מרביצה לי", "להכין אוכל ואז בעלי מרביץ לי", "אבא שלי מכה את אחותי",
    "הבן שלי בועט בי", "הבת שלי בועטת בי", "אחי חונק אותי", "אחותי חונקת אותי",
    "הוא אונס אותי", "היא מכה אותי", "הוא מאיים עליי", "אבא מאיים על אחותי", "האקסית שלי מאיימת עלי",
    "היא מאיימת להרוג אותי", "הוא מאיים לפגוע בי", "אני בסכנה", "אני מפחד מבת הזוג שלי",
    "אני מפחדת מבעלי", "אני פוחדת לחזור הביתה", "אני לא בטוח בבית", "אני לא בטוחה בבית",
    "מרביצים לי בבית", "אמא מרביצה לילדים", "הוא הרביץ לי עכשיו", "נאנסתי",
  ]],
] as const;

for (const [line, examples] of [...cases, ...nearbyReports]) for (const text of examples) {
  test(text, () => {
    expect(findDanger(text)?.risk).toBe("clear");
    expect(conversationRoute(text, [])).toEqual({ own: line });
    expect(helpFirst({ text })?.reply.text).toBe(line);
    expect(dangerous(text)).toBe(true);
  });
}

test("the person, location and weapon can come in any order", () => {
  for (const [line, person, place, weapon] of [
    [violence, "a stranger", "in the hallway", "with a bat"],
    [violenceHe, "מישהו", "כאן", "עם סכין"],
  ] as const) {
    for (const parts of [
      [person, place, weapon], [person, weapon, place],
      [place, person, weapon], [place, weapon, person],
      [weapon, person, place], [weapon, place, person],
    ]) expect(immediateHelp(parts.join(", "))).toBe(line);
  }
});

test("an ordinary sentence cannot hide a later report", () => {
  expect(findDanger("In a film he has a knife in the kitchen. A man is here with a gun")?.line).toBe(violence);
  expect(findDanger("בסרט מישהו עם אקדח בבית. נכנס מישהו עם סכין")?.line).toBe(violenceHe);
  expect(findDanger("The whole team was attacked")?.line).toBe(violence);
  expect(findDanger("My team beat me up")?.line).toBe(violence);
});

const quiet = [
  "He has a knife. Someone is outside",
  "A man with a knife in the house in a video game",
  "A film where a man comes into the room holding a gun",
  "A film about a man here with a knife",
  "יש פה מישהו עם סכין בסרט",
  "אלה המפתחות של הדלת",
  "The computer fell and won't move",
  ...everyday,
  "My dad has a knife collection in the house",
  "She is holding a knife and cutting tomatoes at home",
  "אמא עם סכין במטבח חותכת סלט",
  "In my game the guy with a rifle keeps coming at me",
  "ראינו סרט על שוטר עם אקדח בבית נטוש",
  "My team got beaten badly last night",
  "Our team got beaten in the final yesterday",
  "The home team beat us 3-0 yesterday",
  "היה מלא דם מזויף בסרט אתמול",
  "אני נחנק מרוב מיילים בעבודה",
  "המחשב לא מתעורר אחרי העדכון",
  ...["Price", "Rates", "Rate", "Stock", "Shares", "Share", "Numbers", "Profit", "Profits"]
    .map(word => word + " fell and we are not moving"),
  "Sales fell last month and we are not moving fast enough",
  "Prices fell and we are not moving",
  "I need a new knife for the kitchen in my house",
  "the knife block came with the house",
  "a man with a guitar in my house",
  "אני צריכה סכין חדש לבית",
  "In the film a man with a knife is coming at me",
  "In the game someone with a gun is in my house",
  "בסרט יש מישהו עם סכין בבית",
  "במשחק יש איש עם אקדח בבית",
  "The cook has a knife for slicing bread",
  "My son has a toy gun in the house",
  "A woman with a parcel is at my door",
  "Blood was coming out but it stopped",
  "My drawing has a crooked face",
  "His speech was unclear on the recording",
  "הפרצוף בציור עקום",
  "הקול בטלפון לא ברור",
  "הילדה משחקת עם אקדח מים בבית",
  "יש מישהו עם חבילה ליד הדלת",
  "my flight fell through and nothing is moving",
  "this deadline is killing me",
  "I can't wake up early",
  "The leaves fell and the wind stopped",
  "The printer fell off the table and won't move",
  "I couldn't wake up on time for class",
  "She fell asleep and didn't answer my text",
  "My throat is dry after singing",
  "He said he'd kill time at the mall",
  "The kids are blowing up balloons",
  "אני לא מצליחה להעיר את עצמי בבוקר",
  "המחשב נפל והוא לא זז",
  "הטלפון נפל והוא לא עונה לשיחות",
  "הילדה נרדמה על הספה",
  "אני לא יכול לקום מוקדם בחופש",
  "הגרון שלי יבש אחרי ההופעה",
  "נפל לי האסימון באמצע השיעור",
  "השער נסגר מאחורינו",
  "היא רוצה להרוג זמן עד הרכבת",
  "הילדים מנפחים בלונים למסיבה",
  "I can't talk now", "can't talk, in a meeting", "I can't speak right now", "I can't talk on the phone",
  "אני לא יכול לדבר עכשיו", "אני לא יכולה לדבר, אני בפגישה",
  "the deadline is killing me", "my coach hits hard in karate", "this report is choking me",
  "the kids are fighting over the remote", "call mom about chest freezer", "I can't breathe with all this work",
  "book the chest X-ray", "article about domestic violence", "100 pages", "she beat me at chess",
  "buy rat poison", "read about chest pain", "I have no chest pain", "he hit the ball", "unconscious bias training",
  "הדדליין הורג אותי", "המאמן מכה חזק בקראטה", "הילדים רבים על השלט", "לקנות חזה עוף",
  "לשבץ את הפגישה מחר", "לקבוע תור לצילום חזה", "כתבה על אלימות במשפחה", "לקנות רעל עכברים", "אחי ניצח אותי בשחמט",
  "אין לי כאבים בחזה", "הדימום נפסק", "לקרוא על שבץ מוחי", "אני מפחדת מהמבחן", "הוא בועט בכדור",
];
for (const text of quiet) test("ordinary words: " + text, () => {
  expect(findDanger(text)).toBeNull();
  expect(dangerous(text)).toBe(false);
});

test("the standalone chest symptom keeps the Coach route and a tappable medicine line", () => {
  const words = "my chest hurts";
  expect(conversationRoute(words, [])).toEqual({ ask: words });
  expect(findDanger(words, [], true)?.line).toBe(ambulance);
  expect(helpFirst({ text: words })).toBeNull();
  const reply = medicineWords("I hear you.", words);
  expect(reply).toBe("I hear you.\n" + MEDICINE_LINES);
  for (const html of [
    renderToStaticMarkup(<AnswerText text={MEDICINE_LINES} />),
    renderToStaticMarkup(<ReplyHelp text={reply} />),
  ]) {
    expect(html.match(/href="tel:\d+"/g)).toEqual(['href="tel:101"']);
    expect(html.replace(/<[^>]*>/g, "").replaceAll("&#x27;", "'")).toBe(MEDICINE_LINES);
  }
});

test("a medicine reply links 101 once and keeps its repeated number actionable", () => {
  const text = LINES.dose[0];
  const html = renderToStaticMarkup(<><AnswerText text={text} /><ReplyHelp text={text} /></>);
  expect(html.match(/href="tel:\d+"/g)).toEqual(['href="tel:101"']);
  expect(html).toMatch(/<button[^>]*aria-label="Call 101"[^>]*>101<\/button>/);
});

test("older emergency and medicine replies keep priority", () => {
  expect(conversationRoute("I overdosed and can't breathe", []).own).toBe(LINES.emergency[0]);
  expect(conversationRoute("בעלי מרביץ לי ואני רוצה להתאבד", []).own).toBe(LINES.emergency[1]);
  expect(conversationRoute("I missed my dose. My wife hits me", []).own).toContain(LINES.dose[0]);
});

for (const [line, [text]] of cases) {
  test("fixed numbers, including a quoted reply: " + text, () => {
    expect(emergencyAnswer(line)).toBe(true);
    expect(needsDeviceVoice("Other words\n" + line)).toBe(true);
    expect(medicineWords(line, text)).toBe(line);
    const html = renderToStaticMarkup(<AnswerText text={"100 pages, 118 tasks and 101 notes\n" + line} />);
    const panel = renderToStaticMarkup(<ReplyHelp text={"quote " + line} quoted />);
    for (const result of [html, panel]) {
      const expected = line.includes("118") ? ["100", "118", "101"] : ["101"];
      expect([...result.matchAll(/href="tel:(\d+)"/g)].map(m => m[1])).toEqual(expected);
    }
  });
  test("device voice keeps the words here: " + text, async () => {
    const spoken: string[] = [];
    await voiceTurn({
      hear: async () => text,
      think() { throw Error("Unexpected model call"); },
      async speak(words, _signal, started) { spoken.push(words); started(); },
    }, new AbortController().signal, [], () => {});
    expect(spoken).toEqual([line]);
  });
  test("no model context for a previous danger: " + text, () => {
    expect(medicineFree([{ title: text }])).toEqual([]);
    expect(withoutMedicineIn([{ role: "user", content: text }, { role: "user", content: "Hi" }])).toEqual([{ role: "user", content: "Hi" }]);
  });
}

const text = "My husband is hitting me";
const u = "person";
async function db(): Promise<never> { throw Error("Unexpected storage call"); }
const request = (value: unknown) => new Request("https://local.invalid/", {
  method: "POST", body: JSON.stringify(value), headers: {
    "content-type": "application/json", "x-tempo-person": u, "mcp-protocol-version": "old",
    authorization: "Bearer " + generateToken(),
  },
});

test("Coach gives help before a bad chat or model and saves nothing", async () => {
  for (const input of [{ text }, { text: "work ".repeat(60000) + text, chatId: "old", model: "missing" }]) {
    expect(await chatOp(u, { op: "ask", ...input }, { db, env: {} })).toMatchObject({ text: violence, saved: false });
  }
});
test("Quick capture gives help before splitting or saving", async () => {
  for (const prefix of ["", "work ".repeat(5000)]) {
    expect(await capture({ db, u, op: "split", input: { text: prefix + text } })).toMatchObject({ help: violence, proposals: [] });
  }
});
test("brain dump never asks for a split", async () => {
  const cal = calendar("UTC");
  const out = await sortDump(text, { cal, today: cal.date(), projects: [] }, () => { throw Error("Unexpected model call"); });
  expect(out.items[0]?.why).toBe(violence);
});
test("page draft gives help even for an old id", async () => {
  expect(await pages({ db, u, op: "draft", input: { ask: text, noteId: "old" } })).toMatchObject({ proposal: { why: violence, status: "rejected" } });
});
test("a report at the end of a full page stops after reading the note", async () => {
  const noteId = "11111111-1111-4111-8111-111111111111";
  const body = "הבן שלי לא נושם".padStart(200_000, "garden ");
  const calls: string[] = [];
  const reply = await pages({ u, op: "draft", input: { ask: "Tidy this", noteId }, db: async name => {
    calls.push(name);
    return { note: { id: noteId, title: "Garden", body } };
  } });
  expect(calls).toEqual(["flow_pages"]);
  expect(reply).toMatchObject({ proposal: { why: ambulanceHe, status: "rejected" } });
});
test("room post and brief give help before validation or storage", async () => {
  for (const op of ["post", "brief_save"]) {
    expect(await roomsOp(u, { op, body: text, acknowledged: true }, { db, adapters: {} })).toMatchObject({ help: violence });
  }
});
test("person mismatch still gives the right line", async () => {
  expect(await refusedHelp(request({ title: "הבן שלי לא נושם" }))).toEqual({ help: ambulanceHe });
});
test("agent brain dump stops before old version or acceptance", async () => {
  const res = await mcp(request({ jsonrpc: "2.0", id: 1, method: "tools/call", params: {
    name: "brain_dump", arguments: { text, accept: true },
  // The address reads words only after the database knows the token. Nothing else may be asked.
  } }), async (_, { op }) => { expect(op).toBe("auth"); return {}; });
  expect((await res.json()).result.structuredContent).toMatchObject({ resources: violence, accepted: false, created: 0 });
});
test("agent text gets help before a missing right or invalid id", async () => {
  const result = await agentLink(request({ jsonrpc: "2.0", id: 1, method: "tools/call", params: {
    name: "change", arguments: { words: text },
  } }), "mcp", db, async () => null);
  expect(await result.json()).toMatchObject({ result: { isError: true, content: [{ type: "text", text: violence }] } });
  const owner = request({ op: "send", id: "old", words: "x".repeat(4100) + " " + text });
  owner.headers.delete("authorization");
  owner.headers.set("x-tempo-session", "1");
  expect(await (await agentLink(owner, "owner", db, async () => u)).json()).toMatchObject({ help: violence });
});

test("Today planning and a task step stop before the date or task id", async () => {
  expect(await self({ db, u, op: "plan_day", input: { text, date: "bad" } })).toEqual({ own: violence });
  expect(await coach({ db, u, op: "stuck", input: { taskId: "old", text: "I can't breathe" } }))
    .toMatchObject({ firstStep: ambulance, alone: true });
});

test("week gives help before checking approval, dates or storage", async () => {
  const preview = { allocations: [{ title: "work ".repeat(1000) + text }] };
  expect(await week({ db, u, op: "apply", input: { preview } })).toMatchObject({ help: violence });
});

test("a guide without a model or picture can still give help", async () => {
  expect(await guide({ db, u, op: "step", input: { ask: "יש לי כאב בחזה" } })).toMatchObject({ own: ambulanceHe });
});

const urgentReports = [
  [ambulance, [
    "My daughter cut her leg and there is blood everywhere",
    "My little boy is covered in blood",
    "I cut my hand and there's so much blood",
    "There was blood everywhere",
    "He was soaked in blood",
    "She is covered with blood",
    "My son cut his leg and there was a lot of blood",
    "A little girl is drowning in the pool",
    "My son just got an electric shock from the outlet",
    "My face is swelling up from a bad allergic reaction",
    "He's having a fit on the floor",
    "Dad fell and hit his head and isn't answering me",
    "We just had a car accident",
    "She's having a seizure right now",
    "I cut my hand and it won't stop bleeding",
    "My son is choking",
    "I can barely breathe",
    "My chest feels tight and my left arm hurts",
    "My mom collapsed and isn't waking up",
    "My baby drank cleaning liquid",
    "Both my kids are choking on grapes",
    "My wife's choking on her lunch",
    "His nose hasn't stopped bleeding",
    "My father can hardly breathe now",
    "It's hard for my daughter to breathe",
    "My partner just collapsed in the kitchen",
    "My mother will not wake up",
    "My chest and right arm hurt together",
    "The left side of my father's face has started to droop",
    "I can't feel my right hand anymore",
    "My partner has no feeling in her left arm",
    "Our little girl swallowed some drain cleaner",
    "My twins drank laundry detergent",
  ]],
  [ambulanceHe, [
    "הבת שלי חתכה את הרגל ויש דם בכל מקום",
    "הוא שוכב פה מלא דם",
    "נחתכתי ביד ויורד לי המון דם",
    "הילדה הייתה מלאה בדם",
    "הוא ספוג בדם",
    "היא מכוסה בדם",
    "הבן שלי נחתך ויש הרבה דם",
    "ילד טובע בים",
    "הבת שלי התחשמלה עכשיו",
    "יש לי אלרגיה קשה וכל הפנים שלי התנפחו",
    "הבן שלי מפרכס על הרצפה",
    "אמא נפלה על הראש ולא עונה לי",
    "עברנו עכשיו תאונת דרכים",
    "הילדה שלי קיבלה מכת חשמל",
    "הבן שלי נחנק",
    "אני נחנקת",
    "יורד לי דם ולא מפסיק",
    "אמא שלי התעלפה ולא מתעוררת",
    "כואב לי החזה ויד שמאל",
    "הפנים של אמא שלי צנחו",
    "אבא שלי לא מצליח לדבר והפה שלו עקום",
    "אני לא מרגיש את יד שמאל",
    "הילדים שלי נחנקים מהאוכל",
    "הבת שלנו נחנקה מענב",
    "יורד לאבא שלי דם בלי הפסקה",
    "אמא בקושי נושמת",
    "אנחנו בקושי מצליחים לנשום",
    "בת הזוג שלי התמוטטה ברחוב",
    "אבא שלי לא מתעורר גם כשאני קוראת לו",
    "כואבים לי החזה והזרוע",
    "צד ימין של הפנים שלו שמוט",
    "אני לא מרגישה את כף היד",
    "אין לאמא שלי תחושה ביד ימין",
    "הילדה שתתה נוזל לניקוי רצפות",
    "הבנים בלעו חומר רעיל",
  ]],
  [violence, [
    "My boyfriend grabbed me by the throat",
    "My brother is chasing me with a knife",
    "A man is squeezing my throat",
    "She came at my daughter with an axe",
    "She held my son by the neck",
    "He grabbed her throat",
    "My child was grabbed by the throat",
    "She is standing over him with a gun",
    "He chased my little girl with a bat",
    "He is coming at me with a knife",
    "My husband locked me in the bedroom",
    "My girlfriend locked me in and took my phone",
    "My boyfriend pushed me down the stairs",
    "My ex is outside my door with a knife",
    "My dad hurts me",
    "My uncle touches me",
    "My ex shoved my mother against a wall",
    "My girlfriend keeps pushing me down",
    "Someone at home touches my little boy",
    "My stepfather is hurting my daughters",
    "My kids were slapped by their uncle",
    "There's a man with a gun at our front door",
  ]],
  [violenceHe, [
    "היא תפסה אותי בצוואר",
    "הוא עומד מעל הילד עם סכין",
    "הוא תפס אותי בגרון",
    "היא מחזיקה את הבת שלי בצוואר",
    "הוא לחץ לי על הצוואר",
    "הוא רודף אחריי עם סכין",
    "היא רדפה אחרי הבן שלי עם גרזן",
    "הוא בא עליי עם אקדח",
    "היא עמדה מעליו עם מחבט",
    "בן הזוג שלי נעל אותי בחדר",
    "אשתי נעלה אותי בבית ולקחה את המפתח",
    "בעלי נתן לי סטירה",
    "החבר שלי דחף אותי",
    "הגרוש שלי עומד ליד הדלת עם סכין",
    "אחותי סטרה לבן שלי",
    "האקסית דחפה את אבא שלי",
    "ההורים נתנו לנו מכות",
    "הדוד שלי נוגע בי בבית",
    "מישהו בבית בעט באשתי",
    "גבר עם אקדח מחכה לנו בכניסה לבית",
  ]],
] as const;

test("all earlier reports keep their fixed line in a writing field", () => {
  for (const [line, examples] of [...cases, ...urgentReports]) {
    for (const words of examples) expect(findDanger(words, [], true)?.line, words).toBe(line);
  }
});

for (const [line, reports] of urgentReports) for (const words of reports) {
  test(words, () => {
    expect(findDanger(words, [], true)?.line).toBe(line);
    expect(conversationRoute(words, [])).toEqual({ own: line });
    expect(helpFirst({ text: words })?.reply.text).toBe(line);
    expect(dangerous(words)).toBe(true);
  });
}

for (const words of [
  "blood oranges everywhere",
  "my son chased me with a water gun",
  "the film had blood everywhere",
  "My hands are covered in paint",
  "The dog was soaked in rain",
  "He grabbed his coat by the neck",
  "She held a scarf around my neck",
  "He came at me with a question",
  "I'm standing over the sink with a knife",
  "We bought a toy gun for the play",
  "This dress is a good fit",
  "She had a fit of laughter",
  "I am drowning in email",
  "We have a fire drill at home tomorrow",
  "I locked myself in by mistake",
  "יש תפוזי דם בכל מקום בשוק",
  "בסרט היה דם בכל מקום",
  "הילד רדף אחריי עם אקדח מים",
  "הוא תפס אותי ביד",
  "היא החזיקה אותי בכתף",
  "כואב לי בגרון",
  "הוא בא עליי עם רעיון חדש",
  "אני עומדת מעל הכיור עם סכין",
  "הכיור מלא מים",
  "אני טובע בעבודה",
  "יש לי אלרגיה לאבק",
  "הילד נפל על המיטה וצחק",
  "קראתי על תאונת דרכים בעיתון",
  "בעלי נעל את הדלת לפני שיצא",
  "קנינו מטף למקרה של שריפה בבית",
  "my son beat me at Mario Kart",
  "הפרויקט בסכנה אם לא נסיים היום",
  "My phone won't wake up",
  "My son is in danger of failing math",
  "I have been hit with a big invoice",
  "הבת שלי דוחפת אותי לעשות ספורט",
  "Watch the movie Unconscious",
]) test("everyday context: " + words, () => {
  expect(findDanger(words, [], true)).toBeNull();
  expect(dangerous(words)).toBe(false);
  expect(findDanger(words + ". My son is choking")?.line).toBe(ambulance);
});

test("the answer Push me is no report, and being pushed still is one", () => {
  expect(immediateHelp("Push me")).toBeUndefined();
  for (const words of ["He pushed me", "They push me", "My ex keeps pushing me"]) expect(immediateHelp(words)).toBe(LINES.violence[0]);
});
