/** A name in every form: any mark or nothing between its parts, and a plural. */
export const english = (names: string) => `(?:${names.replaceAll(" ", "[ /-]{0,3}").replace(/y(?=\|)/g, "(?:y|ies)")})(?:e?s)?`;
/** "My" to "their". */
const MY = "(?:י{0,2}(?:נו|[ךוה]|[כה][םן])|יי?|[םן])";
/** With the plural, and "my" behind both. */
export const he = (names: string) => names.split("|").map((name) => {
  const [stem, end] = [name.slice(0, -1).replaceAll(" ", "[ /-]{0,3}[הל]{0,2}"), name.slice(-1)];
  return end === "ה" ? `${stem}(?:ה|ו?ת${MY}?)` : `${stem}[${end}${{ ך: "כ", ם: "מ", ן: "נ", ף: "פ", ץ: "צ" }[end] ?? ""}](?:ים|(?:ות)?${MY}|ות)?`;
}).join("|");
/** Two patterns: one for both languages reads every word twice. */
export const words = (en: string, hebrew: string) => {
  const [a, b] = [new RegExp(`\\b(?:${en})\\b`), new RegExp(`(?<!\\p{L})[ושהבלכמ]{0,3}(?:${hebrew})(?!\\p{L})`, "u")];
  return { test: (t: string) => a.test(t) || (/[א-ת]/.test(t) && b.test(t)) };
};
/** For words with two meanings. */
export const TAKE = "(?:תי?)?קחי?|קחו|לקח\\p{L}*|בלע\\p{L}*|בולעת?|ליטול|לבלוע|נטל\\p{L}*|נוטלת?|לוקח(?:ת|ים|ות)?";
export const SWALLOW = `${TAKE}|[אתני]{1,2}קח[יו]?|(?:תי?)?קחנה|(?<![במ])(?:א|[תל]י?|ני|יי?)?ט(?:ול(?:נה)?|ל[יו])|נוטל(?:ים|ות)|בולע(?:ים|ות)|[אתינ]בלע(?:[יו]|נה)?`;
/** Else "שתי" is a number. */
const DRINK_YOU = "שתי(?= (?:את|סירופ|כדור)(?!\\p{L}))";
export const TAKE_HE = `${SWALLOW}|[אתינ]שת[היו]|שות(?:ה|ים|ות)|שתת?ה|שתו|שתי(?:ת[יםן]?|נו)|ת?שתינה|לשתות|${DRINK_YOU}`;
export const DRANK = `(?!שתי(?:י?ם)?(?!\\p{L}))ש(?:ות|ת)\\p{L}*|${DRINK_YOU}`;

// The lists.
/** In no test. */
export const DOSE_NAMES = "ritalin concerta adderall vyvanse elvanse strattera focalin medikinet aspirin paracetamol tylenol advil ריטלין קונצרטה ויואנס אטנט אדרל סטרטרה אקמול אדוויל נורופן prozac zoloft xanax nurofen motrin aleve benadryl zyrtec claritin allegra sudafed nyquil dayquil pepto tums imodium mucinex robitussin excedrin metformin lipitor lexapro wellbutrin cymbalta ambien ativan ozempic synthroid ventolin augmentin אופטלגין דקסמול מוקסיפן אוגמנטין ונטולין לוסק נקסיום ציפרלקס סימבלטה פרוזק בונדורמין איבופרופן אלרגיקס טלפסט לוריבן קלונקס אוזמפיק אספירין אספרין אקאמול אדביל אדויל נורופאן נורפן ריטאלין ריתלין קונצרתה קונסרטה ויוואנס וייבנס אטנת אדראל סטראטרה אופטאלגין דקסאמול מוקספן אוגמאנטין וונטולין לוסאק נקסיאום ציפראלקס סיפרלקס סימבאלטה פרוזאק בונדורמן איבופרופאן טלפאסט לוריוואן קלונאקס אוזמפק פרצטמול פאראצטמול".split(" ");
/** A space stands for any way to join two parts. */
export const NOUNS = ["medication|medicine|med|pill|capsule|dose|dosage|anti biotic|pain killer|anti depressant|inhaler|insulin|chemo|chemo therapy|injection|prescription|blister|epi pen|melatonin|nasal spray|eye drop|ear drop|nose drop|nasal drop|birth control|contraceptive|steroid|statin|ointment|flu shot|allergy shot|booster shot|vitamin|multi vitamin|probiotic|folic acid|supplement", "תרופה|גלולה|טבליה|טבלייה|קפסולה|זריקה|מינון|אנטיביוטיקה|אינסולין|משאף|משכך|מרשם|מלטונין|משחה|טיפות אף|טיפות עיניים|טיפות אוזניים|מנת יתר|מנות יתר|אנטביוטיקה|מלאטונין|אינסולן|ויטמין|מולטי ויטמין|פרוביוטיקה|חומצה פולית|תוסף תזונה|תוספי תזונה"] as const;
export const DAY = "בוקר|צהריי?ם|ערב|לילה";
export const GAME = "טניס|כדור(?:סל|גל|עף|יד|מים)|פינג פונג|באולינג|גולף|ביליארד|סנוקר|סקווש|בייסבול|הוקי|רוגבי";
/** What a portion can be of. */
export const MINERAL = "ויטמי[ןנ]\\p{L}*|ברזל|סידן|מגנזיום|אבץ|אשלגן|יוד|אומגה|תוסף|תוספים|תוספי תזונה";
/** Any number, in figures or written out. It is not read as a clock. */
const FIGURE = "\\d+(?:[.,:/]\\d+)*(?![.,:/]?\\d)";
const WRITTEN = "חצי|רבע|אחת|אחד|שתיי?ם|שתי|שניי?ם|שני|שלושה?|ארבעה?|חמישה|חמש|שישה|שש|שבעה?|שמונה|תשעה?|עשרה?|עשרים|שלושים|ארבעים|חמישים|שי?שים|שבעים|שמונים|תשעים|מאה|מאתיים|מאות|אלף";
export const NUMBER = `(?:${FIGURE}|(?:${WRITTEN})(?!\\p{L}))`;
/** Asking, and every form of reminding, of remembering and of an alarm. */
export const ASKING = "אפשר|מותר|צריך|צריכה|צריכים|צריכות|האם|מתי|כדאי|(?:ל?ה|[אתינמ])זכי?ר\\p{L}*|[לאתינמ]?תזכו?ר\\p{L}*|[לאתינ]?זכור\\p{L}*|התראה|התראות|שעון מעורר|אזעקה";
/** A ball to eat. */
export const FOOD_BALLS = "כדורי (?:פלאפל|בשר|גלידה|מוצרלה|שוקולד|אורז|תמרים|ירק)";
/** Dishes, with or without a number. */
const DISHES = "אורז|פסטה|פתיתים|קוסקוס|חומוס|טחינה|סלט|סלטים|מרק|מרקים|דג|דגים|עוף|בשר|הודו|סלמון|טונה|שווארמה|שניצלון|מוקפץ|קארי|לזניה|פשטידה|קיש|טופו|ירקות|פירות|תפוצ'יפס|לחם|חלה|גבינה|גבינות|קינוח|קינוחים|עוגה|שוקולד|פודינג|דייסה|קורנפלקס|יוגורט|אבוקדו|שקשוקה|ג'חנון|מלאווח|סביח|מעורב|אסאדו|ראמן|נודלס|פאד תאי|בראנץ'|אוכל|מזון|מנגו|פופקורן|חטיפים|חטיף|תבשיל|קדרה|חמין|צ'ולנט|גולאש|פירה|פלאפלים";
/** A meal, a job, a delivery or a place to eat: what "המנה של" can be of, and is no dose. */
const MEALS = "ארוחה|ארוחת|ארוחות|צהריים|ערב|משלוח|משלוחים|הזמנה|מסעדה|מסעדת|קייטרינג|וולט|תן ביס|סיבוס|טייק אוויי|מטבח|תפריט|שף|טבח|מלצר|מלצרית|הבר|פאב|אירוע|מסיבה|חתונה|פיקניק|מנגל|על האש|חג|שבת|סופר|מכולת|מאפייה|פיצרייה|עבודה|משרד|מטלות|משימות|שיעורי בית|שיעורים|פרויקט";
/** Things that are counted in a portion: one, many and bound. Another one is taken for a dose, which is the safe side. */
export const FOODS = [
  FOOD_BALLS,
  DISHES,
  "נאגטס|נאגט|נגיסים|כנפיים|כנפי|כנף|שיפודים|שיפודי|שיפוד|קציצות|קציצה|קציצת|פלאפלים|פלאפל",
  "שניצלים|שניצל|שניצלוני|שניצלונים|סטייקים|סטייק|קבבים|קבב|נקניקיות|נקניקייה|נקניקיה|המבורגרים|המבורגר|כרעיים|כרעי|שוקיים|שוקי|צלעות|צלעות טלה|צלע|פילה|נתחי|נתחים",
  "ביצים|ביצה|ביצי|ביצת|חביתות|חביתה|פנקייקים|פנקייק|ופלים|ופל|קרפים|קרפ|לביבות|לביבה|לביבת|סופגניות|סופגנייה|סופגניה|עוגיות|עוגייה|עוגיה|עוגיית|עוגות|עוגת",
  "פרוסות|פרוסת|פרוסה|חתיכות|חתיכת|חתיכה|יחידות|יחידה|משולשים|משולשי|משולש|פיצות|פיצה|פיצת|פיתות|פיתה|לחמניות|לחמנייה|לחמניה|לחמניית|טוסטים|טוסט|כריכים|כריך|כריכי|בורקסים|בורקס|מאפים|מאפה|מאפי|קרואסונים|קרואסון|בגטים|בגט|לאפות|לאפה|טורטיות|טורטייה",
  "סושי|רולים|רול|ניגירי|דים סאם|כיסונים|כיסוני|כיסון|גיוזה|אגרולים|אגרול|רביולי|ניוקי|קובות|קובה|עלי גפן|עלים|ממולאים|פלפלים ממולאים|פלפלים|תפוחי אדמה|תפוחים|תפוח|בננות|בננה|תמרים|תמר|תפוזים|תפוז|ענבים|אגסים|אבטיח|תאנים|זיתים|עגבניות|מלפפונים|תירסים|תירס",
  "קוביות|קוביות שוקולד|קוביית|סוכריות|סוכרייה|גלידות|גלידה|ארטיקים|ארטיק|פלחים|פלח|פלחי|כפות|כף|כפיות|קערות|קערה|קערת|צלחות|צלחת|אצבעות|אצבעות מוצרלה|רצועות|טבעות|טבעות בצל|מקלות|מקלות סלרי|שרימפס|חמוציות|אגוזים|שקדים|צ'יפס|ציפס",
].join("|");
/** תמר is a name too. */
export const NOBODY = `${FOODS.replace("|תמר|", "|")}|${MEALS}`;
/** Food syrups. */
export const SWEETS = "מייפל|שוקולד|תמרים|סוכר|אגבה|קרמל|וניל|סילאן|אגוזים|ורדים|קוקוס|פטל|לימון|רימונים";
/** Missed, forgotten, skipped, late. */
export const LOSING = "שכח|פספס|החמי?צ(?!ן)|דילג|דלג|איחר|מאחר";
/** Taking, giving, doubling, halving, skipping, stopping, mixing, and how much, how often, when and with what. */
export const DOSING = ["tak(?:e|es|en|ing)|took|swallow\\w*|giv(?:e|es|en|ing)|gave|doubl\\w*|halv\\w*|half|skip\\w*|stop\\w*|mix\\w*|combin\\w*|miss(?:ed|ing)?|forg[eo]t\\w*|(?:can|may|could|should) (?:i|we|he|she|they) have|how (?:much|many|often|long)|when|twice|thrice|again|times|(?:first|second|third|last) time|an? (?:day|night|week)|per day|daily|every (?:\\w+ )?(?:day|night|morning|evening|hours?|week)|before bed|bedtime|with (?:\\w+ )?(?:food|meals?|breakfast|lunch|dinner|milk|water|coffee|tea|juice|wine|alcohol)|without food|empty stomach",
  `${TAKE_HE}|לתת|נתת\\p{L}*|נתנ\\p{L}*|נתן|נותנ\\p{L}*|נותן|תני?|תנו|אתן|תי?תן|יי?תן|תי?תני|תי?תנו|כפול\\p{L}*|(?:ל?ה|[אתינמ])כפי?ל\\p{L}*|פעמיים|חצי|לחצות|חצית\\p{L}*|(?:ל|[אתינמ])?די?לג\\p{L}*|(?:ל?ה|[אתינמ])פסי?ק\\p{L}*|(?:ל|[אתינמ])?ערבב\\p{L}*|(?:ל|[אתינמ])?שי?לב\\p{L}*|שכח\\p{L}*|פספס\\p{L}*|החמצ\\p{L}*|כמה|מתי|באיזו שעה|תדירות|שוב|פעם (?:ב|אחת|שני|נוספ)\\p{L}*|פעמים|ביום|ליום|כל יום|לפני השינה|(?:עם|בלי|אחרי|לפני) ה?(?:אוכל|ארוח\\p{L}*|חלב|מים|קפה|מיץ|תה|יין)|(?:קיבה|בטן) ריקה`] as const;
const FRONT = "(?<!\\p{L})[ושהבלכמ]{0,4}";
const heName = (names: string) => new RegExp(`${FRONT}(?:${he(names)})(?!\\p{L})`, "u");
const OWN = "the|my|your|his|her|our|their|an?|it|them|this|that|these|those";
/** The places and people one brings an iron to. */
const PLACE = "(?:\\w+ )?(?:shop|store|repair|service|room|closet|cupboard|shelf|drawer|box|bag|suitcase|car|hotel|office|basement|kitchen|neighbou?r|counter|table|socket|trip)";
const BUILD = "בני(?:יה|ה|ין|ינים)|בטון|יסודות|קבלן|מסגר|ריתוך|שיפוץ|פיגום|גדר|שער|שערים|גג|מדרגות";
const WET = "קומקום|ברז|ברזים|צינור|צינורות|מקלחת|דוד|מיחם";
/**
 * Names that are something to take and something else too. One rule for all: the name beside a word of `DOSING` is a
 * question about a dose, whatever stands in front of it. First the `thing` is taken out, by its own words and never by
 * a word elsewhere in the sentence. `always`: also without a word of dosing.
 */
export const ANY_METAL = /iron|zinc|omega|12|calcium|magnesium|potassium|ברזל|אב[ץצ]|אומג|סיד[ןנ]|מגנזיו|אשלג|תוס[ףפ]/;
export const METALS: { name: RegExp; thing: RegExp; always?: true }[] = [
  { name: /\biron (?:pill|tablet|capsule|drop|supplement|infusion)s?\b/, thing: /(?!)/g, always: true },
  {
    name: /\biron\b/,
    thing: new RegExp([
      "\\b(?:to|and|i|we|they) iron\\b",
      "\\b(?:steam|cast|curling|soldering|waffle|flat|hot|wrought|corrugated|travel) iron\\b",
      `(?<!\\b(?:${OWN}|some|more|any|of|much|take|taking|took|give|gave|giving|double|doubling|halve|skip|skipping|stop|stopping|mix|mixing|missed|forgot|with|and) )\\biron (?:${OWN})\\b`,
      "\\biron (?:man|gate|roof|door|bar|rod|pan|fence|railing|bed|stairs|board|ore|age|will|fist|curtain|bridge|table|chair|work)s?\\b",
      "\\b(?:unplug|plug in|turn(?:ed)? (?:off|on)|switch(?:ed)? (?:off|on)) (?:the|my) iron\\b",
      `\\biron (?:out|away|back|(?:to|into|from|in|for|on) (?:the|my|a|an) ${PLACE})\\b`,
    ].join("|"), "g"),
  },
  { name: /\bzinc\b/, thing: /\bzinc (?:sheet|plate|coat|bucket|nail|pipe|alloy|metal|counter|bar|table|top|paint|tile|panel|roof|gutter)\w*/g, always: true },
  { name: /\bomega ?-? ?3s?\b/, thing: /(?!)/g, always: true },
  { name: /\bomega\b/, thing: /\bomega (?:watch|clock|strap|seamaster|speedmaster)\w*|\b(?:alpha and|letter) omega\b/g },
  { name: /\bb ?-? ?12\b/, thing: /\b(?:seat|gate|row|room|bus|line|building|block|platform|table|level|floor|exit|locker|hall|stand|bay|road|route|page) b ?-? ?12\b/g },
  { name: /\b(?:calcium|magnesium|potassium)s?\b/, thing: /\b(?:calcium|magnesium) (?:(?:in|on|from|off|out of|inside) (?:the|my|a|our) (?:\w+ )?(?:kettle|faucet|taps?|shower|pipes?|sink|glass|tiles)|deposits?|stains?|build-?up|wheels?|rims?|alloy)\b|\b(?:kettle|faucet|shower|pipes?) (?:is |are )?(?:has|have|full of|with) (?:\w+ )?calcium\b/g, always: true },
  { name: heName("ברזל"), thing: new RegExp(`(?:שער|שערי|דלת|דלתות|גדר|מוט|מוטות|סורג|סורגי|מסילת|פסל|חוט|חוטי|מדרגות|מיטת|צינור|צינורות|קורת|קורות|מחבת|כיפת|מסך|יד|עמוד|עמודי|פחי|פח|חביות|מפעל|כוח|עגלת|פרופיל|פרופילי|רשת|טון|מגהץ) ה?ברזל|ברזל (?:(?:\\p{L}+ )?[למב]ה?(?:${BUILD})|יצוק|חלוד|מהמוסך|מהמחסן)(?!\\p{L})`, "gu") },
  { name: /תוס(?:ף|פי) ה?ברזל(?!\p{L})/u, thing: /(?!)/g, always: true },
  { name: heName("אבץ"), thing: /(?:גג|גגות|פח|פחי|לוח|לוחות|ציפוי|מרזב|מרזבי|דלי|צינור|צינורות|צבע|יריעת|יריעות) ה?אבץ/g, always: true },
  { name: heName("סידן|מגנזיום|אשלגן"), thing: new RegExp(`סידן (?:\\p{L}+ )?[במ]ה?(?:${WET})(?!\\p{L})|(?:כתמי|משקעי|אבנית) ה?סידן|(?:${WET}) (?:מלא|מלאים|עם) ב?ה?סידן|חישוקי ה?מגנזיום`, "gu"), always: true },
  { name: new RegExp(`${FRONT}אומגה ?-? ?(?:3|שלוש)(?!\\p{L})`, "u"), thing: /(?!)/g, always: true },
  { name: heName("אומגה"), thing: /(?:שעון|שעוני|האות|רצועה ל(?:שעון )?) ?ה?אומגה/g },
  { name: heName("תוסף"), thing: /תוס(?:ף|פים) (?:(?:\p{L}+ )?[לב]|של )?ה?(?:דפדפן|כרום|וורדפרס|אתר|תוכנה|אקסל|מחשב|אפליקציה|משחק|פיירפוקס)(?!\p{L})/gu },
];
