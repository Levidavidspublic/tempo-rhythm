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

// The lists.
/**
 * The most used medicines here and in the US and UK, by brand and by substance, with the usual Hebrew spellings.
 * Out, because they are everyday words or names: yaz, yasmin, ella, plan b, rennie, lithium, relief, selenium; ליתיום, יסמין, יאז,
 * וליום ("and to a day"), רסיטל, פריזמה, נוקטורנו, מירו, קפרה, צפורים.
 */
export const DOSE_NAMES = "ritalin concerta adderall vyvanse elvanse strattera focalin medikinet aspirin paracetamol tylenol advil ריטלין קונצרטה ויואנס אטנט אדרל סטרטרה אקמול אדוויל נורופן prozac zoloft xanax nurofen motrin aleve benadryl zyrtec claritin allegra sudafed nyquil dayquil pepto tums imodium mucinex robitussin excedrin metformin lipitor lexapro wellbutrin cymbalta ambien ativan ozempic synthroid ventolin augmentin אופטלגין דקסמול מוקסיפן אוגמנטין ונטולין לוסק נקסיום ציפרלקס סימבלטה פרוזק בונדורמין איבופרופן אלרגיקס טלפסט לוריבן קלונקס אוזמפיק אספירין אספרין אקאמול אדביל אדויל נורופאן נורפן ריטאלין ריתלין קונצרתה קונסרטה ויוואנס וייבנס אטנת אדראל סטראטרה אופטאלגין דקסאמול מוקספן אוגמאנטין וונטולין לוסאק נקסיאום ציפראלקס סיפרלקס סימבאלטה פרוזאק בונדורמן איבופרופאן טלפאסט לוריוואן קלונאקס אוזמפק פרצטמול פאראצטמול panadol calpol acetaminophen naproxen naprosyn anadin solpadeine voltaren voltarol diclofenac celebrex celecoxib meloxicam mobic etoricoxib arcoxia toradol ketorolac tramadol ultram codeine codamol dydramol morphine oxycodone oxycontin percocet targin vicodin hydrocodone fentanyl methadone suboxone buprenorphine subutex naloxone narcan naltrexone gabapentin neurontin pregabalin lyrica baclofen flexeril cyclobenzaprine methocarbamol tizanidine sumatriptan imitrex maxalt ubrelvy nurtec aimovig lisinopril enalapril ramipril perindopril losartan valsartan candesartan diovan amlodipine norvasc nifedipine diltiazem metoprolol atenolol bisoprolol propranolol inderal carvedilol hydrochlorothiazide indapamide furosemide lasix spironolactone entresto atorvastatin rosuvastatin simvastatin pravastatin crestor zocor ezetimibe warfarin coumadin eliquis apixaban xarelto rivaroxaban pradaxa plavix clopidogrel brilinta clexane lovenox heparin digoxin amiodarone levothyroxine euthyrox eltroxin methimazole carbimazole prednisone prednisolone dexamethasone hydrocortisone medrol gliclazide glipizide glimepiride sitagliptin januvia jardiance empagliflozin farxiga dapagliflozin trulicity dulaglutide mounjaro zepbound tirzepatide wegovy semaglutide rybelsus liraglutide victoza saxenda lantus humalog novolog novorapid levemir tresiba glucophage amoxicillin amoxil amoxiclav azithromycin zithromax clarithromycin doxycycline cephalexin keflex cefuroxime ciprofloxacin cipro levofloxacin bactrim trimethoprim clindamycin metronidazole flagyl nitrofurantoin macrobid penicillin flucloxacillin valtrex valacyclovir acyclovir aciclovir zovirax tamiflu paxlovid diflucan fluconazole canesten ivermectin omeprazole lansoprazole esomeprazole nexium prilosec losec pantoprazole protonix prevacid famotidine pepcid zantac ranitidine gaviscon zofran ondansetron metoclopramide domperidone dramamine loperamide miralax dulcolax senokot laxido movicol buscopan mebeverine mesalamine loratadine desloratadine cetirizine levocetirizine fexofenadine piriton piriteze xyzal montelukast singulair flonase fluticasone nasacort nasonex beconase otrivin albuterol salbutamol symbicort advair flovent seretide pulmicort budesonide spiriva fostair epinephrine lemsip strepsils guaifenesin pseudoephedrine phenylephrine dextromethorphan diphenhydramine doxylamine unisom zzzquil celexa citalopram escitalopram cipralex paxil seroxat paroxetine sertraline lustral fluoxetine fluvoxamine luvox effexor venlafaxine pristiq duloxetine bupropion mirtazapine remeron trazodone buspirone buspar amitriptyline nortriptyline clomipramine viibryd trintellix abilify aripiprazole seroquel quetiapine risperdal risperidone zyprexa olanzapine latuda haldol haloperidol clozapine lamictal lamotrigine depakote valproate tegretol carbamazepine keppra levetiracetam topamax topiramate valium diazepam klonopin clonazepam rivotril lorazepam alprazolam restoril temazepam zolpidem zopiclone lunesta stilnox hydroxyzine atarax promethazine modafinil provigil armodafinil atomoxetine intuniv guanfacine clonidine qelbree dexedrine dexamphetamine evekeo azstarys methylphenidate allopurinol colchicine methotrexate hydroxychloroquine plaquenil humira adalimumab enbrel alendronate fosamax finasteride propecia tamsulosin flomax viagra sildenafil cialis tadalafil levitra estradiol estrogen progesterone provera norethisterone microgynon cerazette clomid letrozole tamoxifen accutane roaccutane isotretinoin tretinoin nicorette chantix champix antabuse lidocaine neosporin fucidin betadine donepezil aricept memantine ropinirole levodopa sinemet ashwagandha creatine biotin iodine folate glucosamine collagen curcumin echinacea multivitamin אקמולי נובימול אופטלגן דיפירון פרמול איבופן ארטופן אטופן אתופן נקסין נפרוקסן וולטרן ארקוקסיה סלקוקסיב מובלוק טרמדקס טרמדול פרקוסט אוקסיקונטין אוקסיקודון קודאין מורפיום טרגין זלדיאר ליריקה גבפנטין נוירונטין קרטיה מיקרופירין קומדין אליקוויס אליקוס קסרלטו פרדקסה פלביקס קלקסן ליפיטור קרסטור סימבסטטין אטורבסטטין סימוביל ליפידל נורבסק נורווסק אמלודיפין אנלפריל אנלדקס רמיפריל טריטייס לוסרטן אוקסר ולסרטן דיובאן קונברטין דיסוטיאזיד פוסיד פורוסמיד אטנולול נורמיטן ביסופרולול קונקור קרדילוק דרלין פרופרנולול לופרסור אלדקטון פרוקור אלטרוקסין אלתרוקסין יוטירוקס אוטירוקס אותירוקס מרקפטיזול פרדניזון פרדניזולון דקסמתזון הידרוקורטיזון גלוקופאג' גלוקופאז' גלוקומין מטפורמין ג'נוביה ג'אנוביה ג'ארדיאנס גארדיאנס ג'רדיאנס פורקסיגה טרוליסיטי ויקטוזה סקסנדה מונג'רו מאונג'רו ווגובי רייבלסוס לנטוס טוג'או נובורפיד הומלוג אמוקסיצילין מוקסיויט צפורל צפלקסין אזניל אזיתרומיצין זיתרומקס זינט צינט קלריתרומיצין רספרים ציפרוקסין ציפרודקס דוקסילין דוקסיציקלין פניצילין רפאפן פלג'יל דלצין מקרודנטין ואלטרקס זובירקס טמיפלו פקסלוביד דיפלוקן פלוקונזול פוסידין פנגימון אומפרדקס אומפרזול קונטרולוק פמוטידין גביסקון זופרן פרמין מוטיליום אימודיום לופרמיד סטופאן לקסעדין נורמלקס אבילק מובידיפ פפאברין זירטק צטיריזין לורטדין לורסטין קלריטין אריוס אלרג'יקס פניסטיל סינגולייר מונטלוקסט סימביקורט סרטייד פליקסוטייד בריקלין ספיריבה אוטריווין נזונקס פליקסונז אלרין רינוקלין סינופד מוקוליט אבליזר דקסמולקולד פלוטין פלוקסטין לוסטרל סרטרלין זולופט ציטלופרם רצימט אסציטלופרם סרוקסט פאקסט פרוקסטין פאבוקסיל ויאפקס ונלפקסין וולבוטרין וולבטרין מירטזפין דולוקסטין אלטרול אלטרולט אנפרניל טרזודיל טרזודון אביליפיי אריפליי סרוקוול סרוקואל ריספרדל ריספונד זיפרקסה למיקטל לאמיקטל למוטריג'ין דפלפט טגרטול טופמקס טופירמט ואליום דיאזפם אסיוול לורזפם קסאנקס קסנקס קסנגיס אלפרליד קלונזפם סטילנוקס זולפידם זודורם אימובן מתילפנידט ויוונס ויאונס ויוונסה אטומוקסטין מודפיניל פוקלין קולכיצין אלופורינול זילוריק מתוטרקסט פלקווניל הומירה אנברל פוסלן פוסלמקס אומניק ויאגרה סיאליס רואקוטן רואקוטאן קוראטן איקקלומין פמוסטון אסטרופם מרסילון מינסטרין פוסטינור נובארינג קריאטין ביוטין אשווגנדה כורכומין אכינצאה מולטיויטמין גלוקוזאמין".split(" ");
/** A space stands for any way to join two parts. */
export const NOUNS = ["medication|medicine|med|pill|capsule|dose|dosage|anti biotic|pain killer|anti depressant|inhaler|insulin|chemo|chemo therapy|injection|prescription|blister|epi pen|melatonin|nasal spray|eye drop|ear drop|nose drop|nasal drop|birth control|contraceptive|steroid|statin|ointment|flu shot|allergy shot|booster shot|vitamin|multi vitamin|probiotic|folic acid|fish oil|cod liver oil|st john's wort", "תרופה|גלולה|קפסולה|זריקה|מינון|אנטיביוטיקה|אינסולין|משאף|משכך|מרשם|מלטונין|משחה|טיפות אף|טיפות עיניים|טיפות אוזניים|מנת יתר|מנות יתר|אנטביוטיקה|מלאטונין|אינסולן|ויטמין|מולטי ויטמין|פרוביוטיקה|חומצה פולית|תוסף תזונה|תוספי תזונה|שמן דגים"] as const;
const GAME = "טניס|כדור(?:סל|גל|עף|יד|מים)|פינג פונג|באולינג|גולף|ביליארד|סנוקר|סקווש|בייסבול|הוקי|רוגבי";
/** A ball to eat. */
const FOOD_BALLS = "כדורי? (?:פלאפל|בשר|גלידה|מוצרלה|שוקולד|אורז|תמרים|ירק)";
/** Food, a meal, a place to eat and a delivery: beside one of these a portion is no dose. */
const FOODS = [
  FOOD_BALLS,
  "אורז|פסטה|פתיתים|קוסקוס|חומוס|טחינה|סלט|סלטים|מרק|מרקים|דג|דגים|עוף|בשר|הודו|סלמון|טונה|שווארמה|שניצלון|מוקפץ|קארי|לזניה|פשטידה|קיש|טופו|ירקות|פירות|תפוצ'יפס|לחם|חלה|גבינה|גבינות|קינוח|קינוחים|עוגה|שוקולד|פודינג|דייסה|קורנפלקס|יוגורט|אבוקדו|שקשוקה|ג'חנון|מלאווח|סביח|מעורב|אסאדו|ראמן|נודלס|פאד תאי|מנגו|פופקורן|חטיפים|חטיף|תבשיל|קדרה|חמין|צ'ולנט|גולאש|פירה|תוספות|קרח",
  "נאגטס|נאגט|נגיסים|כנפיים|כנפי|כנף|שיפודים|שיפודי|שיפוד|קציצות|קציצה|קציצת|פלאפלים|פלאפל",
  "שניצלים|שניצל|שניצלוני|שניצלונים|סטייקים|סטייק|קבבים|קבב|נקניקיות|נקניקייה|נקניקיה|המבורגרים|המבורגר|כרעיים|כרעי|שוקיים|שוקי|צלעות|צלע|פילה|נתחי|נתחים",
  "ביצים|ביצה|ביצי|ביצת|חביתות|חביתה|פנקייקים|פנקייק|ופלים|ופל|קרפים|קרפ|לביבות|לביבה|לביבת|סופגניות|סופגנייה|סופגניה|עוגיות|עוגייה|עוגיה|עוגיית|עוגות|עוגת",
  "פרוסות|פרוסת|פרוסה|חתיכות|חתיכת|חתיכה|משולשים|משולשי|משולש|פיצות|פיצה|פיצת|פיתות|פיתה|לחמניות|לחמנייה|לחמניה|לחמניית|טוסטים|טוסט|כריכים|כריך|כריכי|בורקסים|בורקס|מאפים|מאפה|מאפי|קרואסונים|קרואסון|בגטים|בגט|לאפות|לאפה|טורטיות|טורטייה",
  "סושי|רולים|רול|ניגירי|דים סאם|כיסונים|כיסוני|כיסון|גיוזה|אגרולים|אגרול|רביולי|ניוקי|קובות|קובה|עלי גפן|ממולאים|פלפלים|תפוחי אדמה|תפוחים|תפוח|בננות|בננה|תמרים|תפוזים|תפוז|ענבים|אגסים|אבטיח|תאנים|זיתים|עגבניות|מלפפונים|תירסים|תירס",
  "קוביות שוקולד|סוכריות|סוכרייה|גלידות|גלידה|ארטיקים|ארטיק|פלחים|פלח|פלחי|קערות|קערה|קערת|צלחות|צלחת|אצבעות מוצרלה|טבעות בצל|מקלות סלרי|שרימפס|חמוציות|אגוזים|שקדים|צ'יפס|ציפס",
  "ארוחה|ארוחת|ארוחות|משלוח|משלוחים|הזמנה|מסעדה|מסעדת|קייטרינג|וולט|תן ביס|סיבוס|טייק אוויי|מטבח|תפריט|שף|טבח|מלצר|מלצרית|פאב|מסיבה|חתונה|פיקניק|מנגל|על האש|מכולת|מאפייה|פיצרייה",
  "מתכון|להזמין|הזמנתי|הזמנו|תזמיני?|אכל\\p{L}*|לאכול|טעימ\\p{L}*|טעים|לבשל|בישל\\p{L}*|לחמם|גדולות|ראשונ(?:ה|ות)|עיקריו?ת|אחרונה לתפריט|חמה|קרב|שארית|חילוק",
].join("|");
/** Food syrups. */
const SWEETS = "מייפל|שוקולד|תמרים|סוכר|אגבה|קרמל|וניל|סילאן|אגוזים|ורדים|קוקוס|פטל|לימון|רימונים";

/** A word of the body beats the ordinary life of a word, wherever it stands. */
const BODY = words(
  "tak(?:e|es|en|ing)|took|swallow\\w*|giv(?:e|es|en|ing)|gave|doses?|dosage|mg|m?cg|doctor|nurse|pharmacy|pharmacist|baby|infant|toddler|son|daughter|child|ears?|eyes?|nose|nostril|tongue|arm|pregnan\\w*|blood|stomach|an? day|per day|daily|before bed|bedtime|empty stomach|with (?:food|water|meals?|breakfast|lunch|dinner)|after (?:food|meals?|breakfast|lunch|dinner)|dizzy|sleepy|nauseous|nausea|noon|too many|halve|untouched|skip\\w*|miss(?:ed)?|forg[eo]t\\w*|ate|prescri\\w*",
  `${TAKE_HE}|לתת|נתתי?|נתת|נתנו|נותנ\\p{L}*|נותן|תני?|מינון|כמות|מ"ג|רופאה?|אחות|תינוק\\p{L}*|הריון|דם|בטן|קיבה|סחרחורת|בחילה|מרשם|פעמיים ביום|כל יום|לפני השינה|(?:עם|אחרי|לפני) ה?(?:אוכל|ארוח\\p{L}*)`,
);
const all = (...parts: string[]) => new RegExp(parts.join("|"), "gu");
const NOT_HE = "(?<!\\p{L})[ושהבלכמ]{0,3}";
const heSign = (list: string) => new RegExp(`${NOT_HE}(?:${list})(?!\\p{L})`, "u");
const enSign = (list: string) => new RegExp(`\\b(?:${list})\\b`);
const name = (en: string, hebrew = "(?!)") => words(en, hebrew);
const CLOTHES = "(?:shirt|blouse|dress|cloth(?:es|ing)?|trouser|pant|jean|skirt|suit|uniform|curtain|sheet|napkin|tablecloth|laundry|linen|fabric|collar|sleeve|crease|patch|apron|tie|scarf|jacket|costume|things)(?:e?s)?";
const PLACE = "(?:shop|store|repair|service|room|closet|cupboard|shelf|drawer|box|bag|suitcase|car|hotel|office|basement|kitchen|neighbou?r|counter|table|socket|garage)";
const BUILD = "בני(?:יה|ה|ין|ינים)|בטון|יסודות|קבלן|מסגר|מסגרייה|ריתוך|שיפוץ|פיגום|גדר|שער|שערים|מוט|מוטות|גג|מדרגות|סורגים|מעקה";
const WET = "קומקום|ברז|ברזים|צינור|צינורות|מקלחת|דוד|מיחם|אבנית";
/**
 * Words with two lives. Each one is a medicine, unless the sentence holds a sign of its ordinary life.
 * `thing`: words right beside it that make it the ordinary thing ("iron gate", "turn the iron off"). They are taken out first.
 * `sign`: a word anywhere in the sentence. A word of `BODY` beats it.
 */
const ANY_TWO = /iron|zinc|omega|12|calcium|magnesium|potassium|supplement|tablet|drops|patch|syrup|refill|ברזל|אב[ץצ]|אומג|סיד[ןנ]|מגנזיו|אשלג|תוס[ףפ]|טבלי|טיפות|סירופ/;
const TWO_LIVES: { name: { test: (t: string) => boolean }; thing?: RegExp; sign: RegExp }[] = [
  {
    name: name("irons?"),
    thing: all(
      "\\b(?:steam|cast|curling|soldering|waffle|flat|wrought|corrugated|travel) irons?\\b",
      "\\b(?:i|we|they) iron\\b",
      `\\biron (?:(?:the|my|your|his|her|our|their|this|these|those|all|some|a|an|two|three|\\d+) )?(?:\\w+ )?${CLOTHES}\\b`,
      "\\biron (?:man|maiden|gate|roof|door|bar|rod|pan|fence|railing|bed|stair|board|ore|age|will|fist|curtain|bridge|table|chair|work|ladder|frame|handrail|hook|grate|stove|pot)s?\\b",
      "\\b(?:turn|switch)\\w* (?:off|on) (?:\\w+ )?iron\\b", "\\b(?:turn|switch)\\w* (?:\\w+ )?iron (?:off|on)\\b", "\\b(?:un)?plug\\w* (?:in )?(?:\\w+ )?iron\\b", "\\biron-on\\b", "\\bleft (?:\\w+ )?iron on\\b", "\\b(?:forgot|left) (?:\\w+ )?iron at home\\b",
      `\\biron (?:out|away|back|(?:to|into|from|in|on|at) (?:the|my|a|an|our|his|her) (?:\\w+ )?${PLACE})\\b`,
    ),
    sign: enSign(`${CLOTHES}|board|ironing|steam|hot|cool|burn\\w*|gates?|bars?|fences?|weld\\w*|metal|repair\\w*|broken?|broke|fix\\w*|(?:un)?plug\\w*|(?:is|are|was)(?: still)? (?:on|off)|iron (?:on|off)(?=[?.! ]*$)|at home|new one|socket|cord|rust\\w*`),
  },
  { name: name("zincs?"), thing: /\bzinc (?:sheet|plate|coat|bucket|nail|pipe|alloy|metal|counter|bar|table|top|paint|tile|panel|roof|gutter)\w*/g, sign: enSign("roof\\w*|gutters?|galvani\\w+|metal") },
  { name: name("omegas?(?: ?-? ?3s?)?"), sign: enSign("watch(?:es)?|clock|strap|seamaster|speedmaster|alpha|letter|jeweler|jeweller") },
  { name: name("b ?-? ?12s?"), thing: /\b(?:seat|gate|row|room|bus|line|building|block|platform|table|level|floor|exit|locker|hall|stand|bay|road|route|page) b ?-? ?12\b/g, sign: enSign("seats?|gate|parking|bus|platform") },
  { name: name("(?:calcium|magnesium|potassium)s?"), thing: /\b(?:calcium|magnesium) (?:(?:in|on|from|off|out of|inside) (?:the|my|a|our) (?:\w+ )?(?:kettle|faucet|taps?|shower|pipes?|sink|glass|tiles)|deposits?|stains?|build-?up|wheels?|rims?|alloy)\b/g, sign: enSign("kettle|faucet|shower|pipes?|limescale|descal\\w*|wheels?|rims?|alloy|chemistry|periodic|elements?") },
  { name: name("supplements?"), sign: enSign("newspaper|magazine|sunday paper|weekend paper|insurance|rulebook") },
  { name: name("tablets?"), thing: /\bcharg\w* (?:(?:the|my|your|our|his|her|both|all|two) ){0,2}tablets?\b|\btablet time\b/g, sign: /android|ipad|samsung|wi-?fi|bluetooth|laptop|computer|equipment|inventory|graphics|keyboard|stylus|\b(?:draws?|drawing|read|books?|watch|shows?|games?|play|in bed)\b|\b(?:screen|app|pen|device|photo|case|cover|battery|dishwasher|movie|video|e-?book|email|stone)s?\b|\b(?:charg|reboot|restart|updat|download|install|stream|reading)/ },
  { name: name("drops"), thing: /\bdrops (?:off|by|below|the|my|his|her|our|to \d+|dead|hints?)\b|\b(?:he|she|it|who|that|price|cost|temperature|signal|call|battery|rain|water|tea|ink|paint|sound|chocolate|lemon|gum|cough|album|song|episode|season|trailer|connection|wifi) drops\b/g, sign: enSign("price|prices|temperature|degrees|rain\\w*|water|ink|paint|lemon|vanilla|oil|sauce|recipe|soup|album|episode|season|sneakers?|trailer|signal|internet|call|calls|percent|leak\\w*|bass|beat") },
  { name: name("patch(?:es)?"), thing: /\bpatch (?:the|a|my|up|our|this) (?!on\b)|\b(?:software|security|pumpkin|garden|elbow|knee|vegetable|bald|grass|rough|iron-on|leather|cabbage|strawberry) patch(?:es)?\b/g, sign: enSign("software|update|code|server|security|bug|bugs|release|version|deploy\\w*|jeans|jacket|elbow|sew\\w*|garden|grass|pumpkins?|holes?|tires?|tyres?|wall|roof|bike|road|notes|cable|quilt|leather|ice|fabric|tent|lawn|game") },
  { name: name("syrups?"), thing: /\b(?:maple|golden|corn|chocolate|vanilla|caramel|sugar|simple|strawberry|fruit|date) syrups?\b/g, sign: enSign("maple|golden|corn|chocolate|vanilla|caramel|sugar|simple|strawberry|fruit|date|pancakes?|waffles?|coffee|latte|cocktails?|cakes?|recipe|soda|farm|dessert|ice cream|bak(?:e|ing)") },
  { name: name("refills?"), sign: /\b(?:water|bottle|coffee|cup|glass|printer|ink|soap|gas|fuel|bird|feeder|popcorn|pen|stapler|salt|pepper)(?:e?s)?\b/ },
  { name: name("(?!)", he("ברזל")), thing: all(`(?:שער|שערי|דלת|דלתות|גדר|מוט|מוטות|סורג|סורגי|מסילת|פסל|חוט|חוטי|מדרגות|מיטת|צינור|צינורות|קורת|קורות|מחבת|כיפת|מסך|יד|עמוד|עמודי|פחי|פח|חביות|מפעל|כוח|עגלת|פרופיל|פרופילי|רשת|טון|מגהץ|מחיר) ה?ברזל`, `ברזל (?:[למב]?ה?(?:${BUILD})|יצוק|חלוד|מהמוסך|מהמחסן)(?!\\p{L})`), sign: heSign(`${BUILD}|מחיר|פלדה|מתכת|מגהץ|חלודה|לרתך`) },
  { name: name("(?!)", he("אבץ")), thing: /(?:גג|גגות|פח|פחי|לוח|לוחות|ציפוי|מרזב|מרזבי|דלי|צינור|צינורות|צבע|יריעת|יריעות) ה?אבץ/g, sign: heSign("גג|גגות|מרזב|מתכת|פח") },
  { name: name("(?!)", he("סידן|מגנזיום|אשלגן")), thing: all(`סידן (?:\\p{L}+ )?[במ]ה?(?:${WET})(?!\\p{L})`, "(?:כתמי|משקעי|אבנית) ה?סידן", "חישוקי ה?מגנזיום"), sign: heSign(`${WET}|חישוקי|חישוקים|כימיה`) },
  { name: name("(?!)", he("אומגה")), thing: /שעו(?:ן|ני) ה?אומגה/g, sign: heSign("שעון(?! מעורר)|שעוני|רצועה|האות") },
  { name: name("(?!)", he("תוסף")), thing: /תוספות(?! (?:ה?מזון|ה?תזונה))|תוס(?:ף|פים) (?:(?:\p{L}+ )?[לב]|של )?ה?(?:דפדפן|כרום|וורדפרס|אתר|תוכנה|אקסל|מחשב|אפליקציה|משחק|פיירפוקס)(?!\p{L})/gu, sign: heSign("דפדפן|כרום|וורדפרס|אתר|תוכנה|אקסל|מחשב|אפליקציה|פיירפוקס|להתקין|עיתון") },
  { name: name("(?!)", he("טבליה|טבלייה")), sign: heSign("מדיח|כלור|בריכה|שוקולד") },
  { name: name("(?!)", "טיפות"), sign: heSign(`גשם|מים|צבע|שמן|לימון|דיו|חלב|קפה|רוטב|מרק|טל|זיעה|${SWEETS}`) },
  { name: name("(?!)", he("סירופ")), thing: all(`סירופ(?:ים|י)? ה?(?:${SWEETS})(?!\\p{L})`, "(?:עם|בלי) ה?סירופ(?! (?:ל|נגד))"), sign: heSign(`${SWEETS}|תות|תפוחים|פנקייק|פנקייקים|וופל|וופלים|קפה|עוגה|עוגות|קוקטייל|קוקטיילים|מתכון|גלידה`) },
];

// What the lists decide.
/** Every form of every name, looked up word by word: hundreds of names in a pattern are slow. */
const ENDS = ["ים", "ות", "י", "ך", "ו", "ה", "ם", "ן", "נו", "כם", "כן", "יי", "יך", "יו", "יה", "ינו", "יהם", "יהן", "יכם", "יכן", "ייך"];
const MIDDLE: Record<string, string> = { ך: "כ", ם: "מ", ן: "נ", ף: "פ", ץ: "צ" };
const NAMES = new Set(DOSE_NAMES.flatMap((name) => {
  if (/[a-z]/.test(name)) return [name, `${name}s`, `${name}es`];
  const [stem, end] = [name.slice(0, -1), name.slice(-1)];
  return end === "ה" ? [name, `${stem}ת`, ...["ות", "תי", "תך", "תו", "תה", "תנו", "ותי", "ותיי", "ותיך", "ותיו", "ותיה", "ותינו"].map((one) => stem + one)] : [name, ...ENDS.map((one) => stem + (MIDDLE[end] ?? end) + one)];
}));
const isName = (word: string) => {
  for (let i = 0; i < 4; i++) {
    if (NAMES.has(word.slice(i))) return true;
    if (!/[ושהבלכמ]/.test(word[i] ?? "")) return false;
  }
  return false;
};
/** A name reads as "pills". */
export const asPills = (t: string) => t.replace(/[a-z]{4,}|[א-ת][א-ת']{3,}/g, (word) => (isName(word) ? (/[a-z]/.test(word) ? "pills" : "כדורים") : word));
export const BOX = /\b(?:pill|medicine|tablet)[ -]?(?:box|organi[sz]er|case)(?:es|s)?\b|(?<!\p{L})ה?קופס(?:ה|ת|אות) (?:ל|ה)?(?:תרופות|כדורים)(?!\p{L})|(?<!\p{L})ה?משח(?:ת|ות) (?:ה?שיניים|נעליים|גילוח)|\bbitter pill\b|\bdose of (?:courage|reality|humou?r|luck|fun)\b/gu;
const BALL = new RegExp(`(?<!\\p{L})[ושהבלכמ]{0,3}(?:${FOOD_BALLS}|כדור(?:ים|י)? (?:ל?ה?(?:${GAME})|לה?(?:מגרש|פארק)(?:ים|י)?|ל(?:משחק(?:ים|י)?|אימו(?:ן|ני|נים)) \\p{L}+))(?!\\p{L})`, "gu");
/** Never a ball. */
const NO_BALL = /(?<!\p{L})[ושהבלכמ]{0,3}(?:שכח(?!\p{L}* (?:את )?ה?כדור(?:ים)? ב(?:מגרש|פארק))|נגד|כאב|לחץ|שינה|לישון|כדור(?:ים)? (?:לפני|אחרי))|של ה?(?:ארוח[הת]|בוקר|צהריי?ם|ערב|לילה)(?!\p{L})/u;
/** ש only before ה: שמנת is cream. ממנה is "from it", למנות is "to appoint". "על מנת", "מנת חלקו" and their like are no portion. */
const DISH = /(?<!\p{L})(?!(?<=על )מנת(?!\p{L})(?! ה?(?:בוקר|צהריי?ם|ערב|לילה)))(?:ו?ש(?=ה))?[והבלכמ]{0,2}(?<!(?<!\p{L})[ולבה]?מ(?=מנה))(?<!(?<!\p{L})ו?ל(?=מנות))מנ(?:ה|ו?ת(?:יי?ך?|ך)?)(?!\p{L})(?! (?:כבוד|חלק\p{L}*|משכל|אהבה)(?!\p{L}))/u;
const FOOD = new RegExp(`(?<!\\p{L})[ושהבלכמ]{0,4}(?:${FOODS})(?!\\p{L})`, "u");
/** Right behind the portion, however it is counted: it is one of food, whatever the verb. */
const OF_FOOD = new RegExp(`${DISH.source}(?: של)?(?: (?!אחרי|לפני|עם|בלי|במקום|בזמן)[^ ]+)?(?: \\S*\\d\\S*| ק"ג| גרם)* ה?(?:אוכל|${FOODS})(?!\\p{L})`, "gu");
/** Forgotten, these are a meal, when the sentence neither asks nor takes. */
const MEAL = /המנה של ה(?:צהריי?ם|ערב)(?!\p{L})/gu;
/** What stands behind these is when or with what, and not what the portion is of. */
const WITH = /(?<!\p{L})(?:עם|בלי) \p{L}+/gu;
const BESIDE = /(?<!\p{L})(?:(?:עם|בלי) ה?(?:אוכל|ארוח\p{L}*|מים|חלב|מיץ)|(?:אחרי|לפני) \p{L}+)( ה?(?:בוקר|צהריי?ם|ערב))?/gu;
const PILL_HE = words("(?!)", he("כדור"));
const SWALLOWS = words("(?!)", SWALLOW);
const SPORT = /כדור(?:סל|גל|עף|יד)|מגרש|פארק(?!ינ)|משחק|לשחק|טניס|הארץ|עגול|לנפח|לבעוט|להקפיץ/;
/** A portion is a dose, unless its own clause holds a food. */
export const isPortion = (t: string, asks: boolean, taken: boolean) => {
  const kept = asks ? t : t.replace(MEAL, "box");
  return kept.split(/[,;:.!?](?!\d)| ואז | ואחר כך /).some((one) => ((clause) => DISH.test(clause) && (/(?<!\p{L})(?:ליטול|לבלוע|נטל|נוטל|בלע)/u.test(clause) || !FOOD.test((taken ? clause.replace(WITH, " ") : clause).replace(BESIDE, " "))))(one.replace(OF_FOOD, "box")));
};
export const isTwoLives = (t: string) => ANY_TWO.test(t) && TWO_LIVES.some(({ name, thing, sign }) => {
  if (!name.test(t)) return false;
  const rest = thing ? t.replace(thing, "box") : t;
  return name.test(rest) && (!sign.test(rest) || BODY.test(rest));
});
export const isPill = (t: string, ball: boolean, taken: boolean, near: boolean) => PILL_HE.test(t.replace(BALL, "box")) && (!(ball || SPORT.test(t)) || taken || NO_BALL.test(t) || SWALLOWS.test(t) || (/(?:לפני|אחרי)(?!\p{L})/u.test(t) && near));
