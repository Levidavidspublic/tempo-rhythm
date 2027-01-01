const words = (english: string, hebrew: string) =>
  new RegExp(`(?<![\\p{L}\\p{N}])(?:(?:${english})|[הבלומש]?(?:${hebrew}))(?![\\p{L}\\p{N}])`, "u");
/** The first list that holds a word of the title wins. */
export const kindLists = {
  health: words(
    "dentist|doctor|dr|clinic|hospital|therapy|therapist|physio|physiotherapy|check-?up|blood test|eye test|optician|vaccine|gym|run|running|jog|walk|yoga|pilates|karate|judo|swim|swimming|football|tennis|workout|training|massage|meditation|sleep|nap",
    "רופא|רופאה|רופא שיניים|מרפאה|בית חולים|טיפול|פיזיותרפיה|בדיקה|בדיקת דם|חיסון|חדר כושר|ריצה|הליכה|יוגה|פילאטיס|קראטה|ג׳ודו|שחייה|אימון|עיסוי|מנוחה"
  ),
  learn: words(
    "lesson|class|course|school|homework|study|studying|exam|test|lecture|tutor|tutorial|maths?|english|hebrew|history|piano|guitar|book club|reading|library|workshop|university|college",
    "שיעור|כיתה|קורס|בית ספר|שיעורי בית|לימודים|ללמוד|מבחן|הרצאה|מתמטיקה|אנגלית|היסטוריה|פסנתר|גיטרה|ספרייה|סדנה|אוניברסיטה"
  ),
  work: words(
    "work|meeting|meet|team|stand-?up|call with|calls|client|customer|boss|office|interview|deadline|launch|review|report|presentation|project|sprint|demo|testers?|invoice|shift|planning|guide",
    "עבודה|פגישה|ישיבה|צוות|לקוח|לקוחות|משרד|ראיון|דדליין|השקה|דוח|מצגת|פרויקט|משמרת|חשבונית"
  ),
  home: words(
    "lunch|dinner|breakfast|brunch|groceries|shopping|laundry|cleaning|clean|cook|cooking|bake|baking|bank|mum|mom|dad|mother|father|grandma|grandpa|family|kids|birthday|party|plumber|garden|vet|dog|cat|home|house|rent|post office|parcel",
    "ארוחת צהריים|ארוחת ערב|ארוחת בוקר|קניות|סופר|כביסה|ניקיון|בישול|בנק|אמא|אבא|סבתא|סבא|משפחה|ילדים|יום הולדת|מסיבה|אינסטלטור|גינה|וטרינר|כלב|חתול|בית|דואר"
  ),
};
