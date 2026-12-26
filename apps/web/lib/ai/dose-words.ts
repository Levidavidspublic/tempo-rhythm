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
export const NOUNS = ["medication|medicine|med|pill|capsule|dose|dosage|anti biotic|pain killer|anti depressant|inhaler|insulin|chemo|chemo therapy|injection|prescription|blister|epi pen|melatonin|nasal spray|eye drop|ear drop|nose drop|nasal drop|birth control|contraceptive|steroid|statin|ointment|flu shot|allergy shot|booster shot|vitamin|multi vitamin|magnesium|calcium|potassium|probiotic|folic acid|supplement", "תרופה|גלולה|טבליה|טבלייה|קפסולה|זריקה|מינון|אנטיביוטיקה|אינסולין|משאף|משכך|מרשם|מלטונין|משחה|טיפות אף|טיפות עיניים|טיפות אוזניים|מנת יתר|מנות יתר|אנטביוטיקה|מלאטונין|אינסולן|ויטמין|מולטי ויטמין|מגנזיום|סידן|פרוביוטיקה|חומצה פולית|תוסף תזונה|תוספי תזונה"] as const;
export const DAY = "בוקר|צהריי?ם|ערב|לילה";
export const GAME = "טניס|כדור(?:סל|גל|עף|יד|מים)|פינג פונג|באולינג|גולף|ביליארד|סנוקר|סקווש|בייסבול|הוקי|רוגבי";
/** What a portion can be of. */
export const MINERAL = "ויטמי[ןנ]\\p{L}*|ברזל|סידן|מגנזיום|אבץ|אשלגן|יוד|אומגה|תוסף|תוספים|תוספי תזונה";
/** Words that ask, and words that remind. */
export const ASKING = "אפשר|מותר|צריך|צריכה|צריכים|צריכות|האם|מתי|כדאי|תזכירי?|תזכירו|להזכיר|תזכורת|הזכירי?";
/** A ball to eat. */
export const FOOD_BALLS = "כדורי (?:פלאפל|בשר|גלידה|מוצרלה|שוקולד|אורז|תמרים|ירק)";
/** Things that are counted in a portion: one, many and bound. Another one is taken for a dose, which is the safe side. */
export const FOODS = [
  FOOD_BALLS,
  "נאגטס|נאגט|נגיסים|כנפיים|כנפי|כנף|שיפודים|שיפודי|שיפוד|קציצות|קציצה|קציצת|פלאפלים|פלאפל",
  "שניצלים|שניצל|שניצלוני|שניצלונים|סטייקים|סטייק|קבבים|קבב|נקניקיות|נקניקייה|נקניקיה|המבורגרים|המבורגר|כרעיים|כרעי|שוקיים|שוקי|צלעות|צלעות טלה|צלע|פילה|נתחי|נתחים",
  "ביצים|ביצה|ביצי|ביצת|חביתות|חביתה|פנקייקים|פנקייק|ופלים|ופל|קרפים|קרפ|לביבות|לביבה|לביבת|סופגניות|סופגנייה|סופגניה|עוגיות|עוגייה|עוגיה|עוגיית|עוגות|עוגת",
  "פרוסות|פרוסת|פרוסה|חתיכות|חתיכת|חתיכה|יחידות|יחידה|משולשים|משולשי|משולש|פיצות|פיצה|פיצת|פיתות|פיתה|לחמניות|לחמנייה|לחמניה|לחמניית|טוסטים|טוסט|כריכים|כריך|כריכי|בורקסים|בורקס|מאפים|מאפה|מאפי|קרואסונים|קרואסון|בגטים|בגט|לאפות|לאפה|טורטיות|טורטייה",
  "סושי|רולים|רול|ניגירי|דים סאם|כיסונים|כיסוני|כיסון|גיוזה|אגרולים|אגרול|רביולי|ניוקי|קובות|קובה|עלי גפן|עלים|ממולאים|פלפלים ממולאים|פלפלים|תפוחי אדמה|תפוחים|תפוח|בננות|בננה|תמרים|תמר|תפוזים|תפוז|ענבים|אגסים|אבטיח|תאנים|זיתים|עגבניות|מלפפונים|תירסים|תירס",
  "קוביות|קוביות שוקולד|קוביית|סוכריות|סוכרייה|גלידות|גלידה|ארטיקים|ארטיק|פלחים|פלח|פלחי|כפות|כף|כפיות|קערות|קערה|קערת|צלחות|צלחת|אצבעות|אצבעות מוצרלה|רצועות|טבעות|טבעות בצל|מקלות|מקלות סלרי|שרימפס|חמוציות|אגוזים|שקדים|צ'יפס|ציפס",
].join("|");
/** Food syrups. */
export const SWEETS = "מייפל|שוקולד|תמרים|סוכר|אגבה|קרמל|וניל|סילאן|אגוזים|ורדים|קוקוס|פטל|לימון|רימונים";
/** Whose dose can be forgotten: my, your, his, her, our. And two pets. */
export const PEOPLE = [
  "אמא|אימא|אמי|אימי|אמך|אימך|אמו|אימו|אמה|אימה|אמנו|אימנו|אבא|אבי|אביך|אבא שלי|אביו|אביה|אבינו|הורי|הוריי|ההורים|הוריך|הורינו",
  "סבא|סבי|סבך|סבו|סבה|סבנו|סבתא|סבתי|סבתך|סבתו|סבתה|סבתנו|אח|אחי|אחיך|אחיו|אחיה|אחינו|אחות|אחותי|אחותך|אחותו|אחותה|אחותנו|אחיי|אחיותיי|האח|האחות",
  "הבן|הבת|הבנים|הבנות|בני|בנך|בנו|בנה|בננו|בתי|בתך|בתו|בתה|בתנו|הילד|הילדה|הילדים|הילדות|ילדי|ילדיי|ילדך|ילדיך|ילדייך|ילדיו|ילדיה|ילדינו|ילדתי|ילדתך|ילדתו|ילדתה|ילדתנו|התינוק|התינוקת",
  "בעלי|בעלך|בעלה|אשתי|אשתך|אשתו|בן זוגי|בת זוגי|הכלב|הכלבה|החתול|החתולה",
].join("|");
/** Iron, zinc and their like are something to take, and something that things are made of. `always`: also without a word of taking. */
export const METALS: { name: RegExp; thing: RegExp; always?: true }[] = [
  { name: /\biron (?:pill|tablet|capsule|drop|supplement|infusion)s?\b/, thing: /(?!)/, always: true },
  { name: /(?<!\b(?:the|an|a|to|and|steam|cast|curling|soldering|waffle|flat) )\biron\b/, thing: /\biron (?:the|my|your|his|her|our|their|a|it|them|shirt|clothes|man|gate|roof|door|bar|rod|pan|fence|railing|bed|stairs|board|ore|age|will|fist)\b|\biron(?:ing)? (?:board|out)\b/ },
  { name: /\bzinc\b/, thing: /\bzinc (?:roof|sheet|plate|coat|bucket|gutter|nail|pipe|alloy|metal|counter|bar|table|top|paint|tile|panel)/, always: true },
  { name: /\bomega ?-? ?3\b/, thing: /(?!)/, always: true },
  { name: /\bomega\b/, thing: /\bwatch|\bclock|\bstrap|\bseamaster|\bletter|\balpha/ },
  { name: /\bb ?-? ?12\b/, thing: /\b(?:seat|gate|row|room|bus|line|building|block|platform|table|level|floor|exit|locker|hall|stand|bay|road|route|page) b/ },
  { name: /(?<!\p{L})[והבל]{0,2}ברזל(?!\p{L})/u, thing: /(?:שער|שערי|דלת|דלתות|גדר|מוט|מוטות|סורג|סורגי|מסילת|פסל|חוט|חוטי|מדרגות|מיטת|צינור|צינורות|קורת|קורות|מחבת|כיפת|מסך|יד|עמוד|עמודי|פחי|פח|חביות|מפעל|כוח|עגלת) ה?ברזל|ברזל ל?ה?(?:בני|יצוק|חלוד|ישן|כבד|מהמוסך|מהמחסן|לגדר|לשער)/ },
  { name: /תוס(?:ף|פי) ה?ברזל(?!\p{L})/u, thing: /(?!)/, always: true },
  { name: /(?<!\p{L})[והבל]{0,2}אבץ(?!\p{L})/u, thing: /(?:גג|גגות|פח|פחי|לוח|לוחות|ציפוי|מרזב|מרזבי|דלי|צינור|צינורות|צבע|יריעת|יריעות) ה?אבץ/, always: true },
  { name: /(?<!\p{L})[והבל]{0,2}אומגה ?-? ?(?:3|שלוש)(?!\p{L})/u, thing: /(?!)/, always: true },
  { name: /(?<!\p{L})[והבל]{0,2}אומגה(?!\p{L})/u, thing: /שעון|רצועה|האות/ },
  { name: /(?<!\p{L})[והבל]{0,2}תוס(?:ף|פים)(?!\p{L})/u, thing: /דפדפן|כרום|וורדפרס|אתר|תוכנה|אקסל|מחשב|אפליקצ|משחק/ },
];
