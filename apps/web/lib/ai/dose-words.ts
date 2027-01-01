import { hasPhrase } from "./word-scan";

/** A name with any mark between its parts, and a plural. */
export const english = (names: string) => `(?:${names.replaceAll(" ", "[ /-]{0,3}").replace(/y(?=\|)/g, "(?:y|ies)")})(?:e?s)?`;
/** "My" to "their". */
const MY = "(?:י{0,2}(?:נו|[ךוה]|[כה][םן])|יי?|[םן])";
/** With the plural, and "my" behind both. */
export const he = (names: string) => names.split("|").map((name) => {
  const [stem, end] = [name.slice(0, -1).replaceAll(" ", "[ /-]{0,3}[הל]{0,2}"), name.slice(-1)];
  return end === "ה" ? `${stem}(?:ה|ו?ת${MY}?)` : `${stem}[${end}${{ ך: "כ", ם: "מ", ן: "נ", ף: "פ", ץ: "צ" }[end] ?? ""}](?:ים|(?:ות)?${MY}|ות)?`;
}).join("|");
export const words = (en: string, hebrew: string) => {
  const [a, b] = [new RegExp(`\\b(?:${en})\\b`), new RegExp(`(?<!\\p{L})[ושהבלכמ]{0,3}(?:${hebrew})(?!\\p{L})`, "u")];
  return { test: (t: string) => a.test(t) || (/[א-ת]/.test(t) && b.test(t)) };
};
export const TAKE = "(?:תי?)?קחי?|קחו|לקח\\p{L}*|בלע\\p{L}*|בולעת?|ליטול|לבלוע|נטל\\p{L}*|נוטלת?|לוקח(?:ת|ים|ות)?";
export const SWALLOW = `${TAKE}|[אתני]{1,2}קח[יו]?|(?:תי?)?קחנה|(?<![במ])(?:א|[תל]י?|ני|יי?)?ט(?:ול(?:נה)?|ל[יו])|נוטל(?:ים|ות)|בולע(?:ים|ות)|[אתינ]בלע(?:[יו]|נה)?`;
/** Else "שתי" is a number. */
const DRINK_YOU = "שתי(?= (?:את|סירופ|כדור)(?!\\p{L}))";
export const TAKE_HE = `${SWALLOW}|[אתינ]שת[היו]|שות(?:ה|ים|ות)|שתת?ה|שתו|שתי(?:ת[יםן]?|נו)|ת?שתינה|לשתות|${DRINK_YOU}`;

// The lists.
/**
 * By brand and by substance, with the usual Hebrew spellings. Out, as everyday words or names: yaz, yasmin, ella, plan b, rennie, lithium, relief, selenium; ליתיום, יסמין, יאז,
 * וליום ("and to a day"), רסיטל, פריזמה, נוקטורנו, מירו, קפרה, צפורים.
 * Also out: exelon (power company bills), וסיקר ("and reported").
 * Keep אמריל (Amaryl) despite the ו ending matching אמרילו (Amarillo).
 * Also out: פרופסיה (profession, plural פרופסיות) and סינמט (the ending י gives סינמטי, cinematic).
 * Still open: clonex (plant gel), attent (typing slip), nocturno (Spanish word), pramin (first name).
 * Also open: פנדול (pendulum), אליב (אליבי, alibi), סנה (senna) and לסיקס (לסיקס פלאגס, to Six Flags).
 */
export const DOSE_NAMES = "ritalin concerta adderall vyvanse elvanse strattera focalin medikinet aspirin paracetamol tylenol advil ריטלין קונצרטה ויואנס אטנט אדרל סטרטרה אקמול אדוויל נורופן prozac zoloft xanax nurofen motrin aleve benadryl zyrtec claritin allegra sudafed nyquil dayquil pepto tums imodium mucinex robitussin excedrin metformin lipitor lexapro wellbutrin cymbalta ambien ativan ozempic synthroid ventolin augmentin אופטלגין דקסמול מוקסיפן אוגמנטין ונטולין לוסק נקסיום ציפרלקס סימבלטה פרוזק בונדורמין איבופרופן אלרגיקס טלפסט לוריבן קלונקס אוזמפיק אספירין אספרין אקאמול אדביל אדויל נורופאן נורפן ריטאלין ריתלין קונצרתה קונסרטה ויוואנס וייבנס אטנת אדראל סטראטרה אופטאלגין דקסאמול מוקספן אוגמאנטין וונטולין לוסאק נקסיאום ציפראלקס סיפרלקס סימבאלטה פרוזאק בונדורמן איבופרופאן טלפאסט לוריוואן קלונאקס אוזמפק פרצטמול פאראצטמול panadol calpol acetaminophen naproxen naprosyn anadin solpadeine voltaren voltarol diclofenac celebrex celecoxib meloxicam mobic etoricoxib arcoxia toradol ketorolac tramadol ultram codeine codamol dydramol morphine oxycodone oxycontin percocet targin vicodin hydrocodone fentanyl methadone suboxone buprenorphine subutex naloxone narcan naltrexone gabapentin neurontin pregabalin lyrica baclofen flexeril cyclobenzaprine methocarbamol tizanidine sumatriptan imitrex maxalt ubrelvy nurtec aimovig lisinopril enalapril ramipril perindopril losartan valsartan candesartan diovan amlodipine norvasc nifedipine diltiazem metoprolol atenolol bisoprolol propranolol inderal carvedilol hydrochlorothiazide indapamide furosemide lasix spironolactone entresto atorvastatin rosuvastatin simvastatin pravastatin crestor zocor ezetimibe warfarin coumadin eliquis apixaban xarelto rivaroxaban pradaxa plavix clopidogrel brilinta clexane lovenox heparin digoxin amiodarone levothyroxine euthyrox eltroxin methimazole carbimazole prednisone prednisolone dexamethasone hydrocortisone medrol gliclazide glipizide glimepiride sitagliptin januvia jardiance empagliflozin farxiga dapagliflozin trulicity dulaglutide mounjaro zepbound tirzepatide wegovy semaglutide rybelsus liraglutide victoza saxenda lantus humalog novolog novorapid levemir tresiba glucophage amoxicillin amoxil amoxiclav azithromycin zithromax clarithromycin doxycycline cephalexin keflex cefuroxime ciprofloxacin cipro levofloxacin bactrim trimethoprim clindamycin metronidazole flagyl nitrofurantoin macrobid penicillin flucloxacillin valtrex valacyclovir acyclovir aciclovir zovirax tamiflu paxlovid diflucan fluconazole canesten ivermectin omeprazole lansoprazole esomeprazole nexium prilosec losec pantoprazole protonix prevacid famotidine pepcid zantac ranitidine gaviscon zofran ondansetron metoclopramide domperidone dramamine loperamide miralax dulcolax senokot laxido movicol buscopan mebeverine mesalamine loratadine desloratadine cetirizine levocetirizine fexofenadine piriton piriteze xyzal montelukast singulair flonase fluticasone nasacort nasonex beconase otrivin albuterol salbutamol symbicort advair flovent seretide pulmicort budesonide spiriva fostair epinephrine lemsip strepsils guaifenesin pseudoephedrine phenylephrine dextromethorphan diphenhydramine doxylamine unisom zzzquil celexa citalopram escitalopram cipralex paxil seroxat paroxetine sertraline lustral fluoxetine fluvoxamine luvox effexor venlafaxine pristiq duloxetine bupropion mirtazapine remeron trazodone buspirone buspar amitriptyline nortriptyline clomipramine viibryd trintellix abilify aripiprazole seroquel quetiapine risperdal risperidone zyprexa olanzapine latuda haldol haloperidol clozapine lamictal lamotrigine depakote valproate tegretol carbamazepine keppra levetiracetam topamax topiramate valium diazepam klonopin clonazepam rivotril lorazepam alprazolam restoril temazepam zolpidem zopiclone lunesta stilnox hydroxyzine atarax promethazine modafinil provigil armodafinil atomoxetine intuniv guanfacine clonidine qelbree dexedrine dexamphetamine evekeo azstarys methylphenidate allopurinol colchicine methotrexate hydroxychloroquine plaquenil humira adalimumab enbrel alendronate fosamax finasteride propecia tamsulosin flomax viagra sildenafil cialis tadalafil levitra estradiol estrogen testosterone טסטוסטרון progesterone provera norethisterone microgynon cerazette clomid letrozole tamoxifen accutane roaccutane isotretinoin tretinoin nicorette chantix champix antabuse lidocaine neosporin fucidin betadine donepezil aricept memantine ropinirole levodopa sinemet ashwagandha creatine biotin iodine folate glucosamine collagen curcumin echinacea multivitamin אקמולי נובימול אופטלגן דיפירון פרמול איבופן ארטופן אטופן אתופן נקסין נפרוקסן וולטרן ארקוקסיה סלקוקסיב מובלוק טרמדקס טרמדול פרקוסט אוקסיקונטין אוקסיקודון קודאין מורפיום טרגין זלדיאר ליריקה גבפנטין נוירונטין קרטיה מיקרופירין קומדין אליקוויס אליקוס קסרלטו פרדקסה פלביקס קלקסן ליפיטור קרסטור סימבסטטין אטורבסטטין סימוביל ליפידל נורבסק נורווסק אמלודיפין אנלפריל אנלדקס רמיפריל טריטייס לוסרטן אוקסר ולסרטן דיובאן קונברטין דיסוטיאזיד פוסיד פורוסמיד אטנולול נורמיטן ביסופרולול קונקור קרדילוק דרלין פרופרנולול לופרסור אלדקטון פרוקור אלטרוקסין אלתרוקסין יוטירוקס אוטירוקס אותירוקס מרקפטיזול פרדניזון פרדניזולון דקסמתזון הידרוקורטיזון גלוקופאג' גלוקופאז' גלוקומין מטפורמין ג'נוביה ג'אנוביה ג'ארדיאנס גארדיאנס ג'רדיאנס פורקסיגה טרוליסיטי ויקטוזה סקסנדה מונג'רו מאונג'רו ווגובי רייבלסוס לנטוס טוג'או נובורפיד הומלוג אמוקסיצילין מוקסיויט צפורל צפלקסין אזניל אזיתרומיצין זיתרומקס זינט צינט קלריתרומיצין רספרים ציפרוקסין ציפרודקס דוקסילין דוקסיציקלין פניצילין רפאפן פלג'יל דלצין מקרודנטין ואלטרקס זובירקס טמיפלו פקסלוביד דיפלוקן פלוקונזול פוסידין פנגימון אומפרדקס אומפרזול קונטרולוק פמוטידין גביסקון זופרן פרמין מוטיליום אימודיום לופרמיד סטופאן לקסעדין נורמלקס אבילק מובידיפ פפאברין זירטק צטיריזין לורטדין לורסטין קלריטין אריוס אלרג'יקס פניסטיל סינגולייר מונטלוקסט סימביקורט סרטייד פליקסוטייד בריקלין ספיריבה אוטריווין נזונקס פליקסונז אלרין רינוקלין סינופד מוקוליט אבליזר דקסמולקולד פלוטין פלוקסטין לוסטרל סרטרלין זולופט ציטלופרם רצימט אסציטלופרם סרוקסט פאקסט פרוקסטין פאבוקסיל ויאפקס ונלפקסין וולבוטרין וולבטרין מירטזפין דולוקסטין אלטרול אלטרולט אנפרניל טרזודיל טרזודון אביליפיי אריפליי סרוקוול סרוקואל ריספרדל ריספונד זיפרקסה למיקטל לאמיקטל למוטריג'ין דפלפט טגרטול טופמקס טופירמט ואליום דיאזפם אסיוול לורזפם קסאנקס קסנקס קסנגיס אלפרליד קלונזפם סטילנוקס זולפידם זודורם אימובן מתילפנידט ויוונס ויאונס ויוונסה אטומוקסטין מודפיניל פוקלין קולכיצין אלופורינול זילוריק מתוטרקסט פלקווניל הומירה אנברל פוסלן פוסלמקס אומניק ויאגרה סיאליס רואקוטן רואקוטאן קוראטן איקקלומין פמוסטון אסטרופם מרסילון מינסטרין פוסטינור נובארינג קריאטין ביוטין אשווגנדה כורכומין אכינצאה מולטיויטמין גלוקוזאמין מתילפנידאט מתילפנידאת מטילפנידאט מטילפנידט מתילפנידייט דקסמתילפנידאט ליסדקסאמפטמין ליסדקסאמפתמין amphetamine אמפטמין אמפתמין דקסאמפטמין דקסאמפתמין גואנפצין גואנפאצין catapres קלונידין קלוניריט מודאפיניל פרוביג'יל nuvigil ארמודפיניל נוביג'יל פלואוקסטין cipramil ציטלופראם אסציטלופראם פארוקסטין פלווקסמין פלובוקסמין אפקסור desvenlafaxine דסוונלפקסין פריסטיק zyban בופרופיון בופרופיאון זייבן מירטאזפין רמרון desyrel טראזודון אמיטריפטילין pamelor נורטריפטילין נורטילין anafranil קלומיפרמין קלומיפראמין brintellix וורטיוקסטין ברינטליקס imipramine tofranil אימיפרמין טופרניל agomelatine valdoxan אגומלטין ולדוקסן בוספירון בוספאר אלפרזולאם אלפרזולם דיאזפאם לוראזפאם קלונזפאם ריבוטריל אוקסזפם אוקסאזפאם טמזפם טמזפאם הידרוקסיזין אטראקס זולפידאם imovane זופיקלון eszopiclone אסזופיקלון לונסטה brotizolam bondormin ברוטיזולאם ברוטיזולם סירקדין דוקסילאמין דוקסילמין למוטריגין depakine ולפרואט ואלפרואט קרבמזפין קרבמאזפין oxcarbazepine trileptal אוקסקרבזפין טרילפטל לבטיראצטם לבטירצטם לבטיראצטאם טופירמאט phenytoin dilantin פניטואין דילנטין lacosamide vimpat לקוסמיד לאקוסמיד וימפט גאבאפנטין פרגבלין פרגאבאלין אריפיפרזול אריפיפראזול קווטיאפין קואטיאפין ריספרידון רספרידון אולנזפין אולנזאפין הלופרידול האלופרידול הלידול clozaril leponex קלוזפין קלוזאפין לפונקס lurasidone לוראסידון לורזידון paliperidone פליפרידון פאליפרידון אינווגה ziprasidone geodon זיפרסידון זיפראסידון גאודון amisulpride אמיסולפריד סוליאן פרצטאמול אצטמינופן metamizole dipyrone optalgin novalgin מטמיזול נאפרוקסן דיקלופנק דיקלופנאק אטוריקוקסיב מלוקסיקם מלוקסיקאם etodolac אטודולק אטודולאק קטורולק קטורולאק טראמדול sevredol הידרוקודון ויקודין durogesic duragesic פנטניל פנטאניל hydromorphone dilaudid הידרומורפון דילאודיד lioresal בקלופן ליורזל zanaflex sirdalud טיזנידין טיזאנידין סירדלוד ציקלובנזפרין סומטריפטן סומאטריפטן אימיטרקס ריזטריפטן ריזאטריפטן מקסלט relpax אלטריפטן רלפקס זולמיטריפטן זומיג rimegepant רימגפנט erenumab ארנומאב איימוביג zestril prinivil ליסינופריל ליזינופריל vasotec אנלאפריל tritace ראמיפריל coversyl פרינדופריל captopril קפטופריל cozaar לוסארטן ואלסרטן דיובן atacand קנדסרטן קנדסארטן אטקנד avapro אירבסרטן אירבסארטן micardis טלמיסרטן מיקרדיס אולמסרטן אולמסארטן procardia ניפדיפין cardizem דילטיאזם verapamil isoptin ורפמיל וראפמיל איקקור lopressor מטופרולול מתופרולול מטופרולל tenormin אתנולול zebeta ביסופרולל פרופראנולול קרבדילול קרוודילול nebivolol bystolic נביוולול נביבולול labetalol trandate לבטלול לאבטאלול hydrodiuril הידרוכלורותיאזיד הידרוכלורוטיאזיד natrilix אינדפמיד אינדאפאמיד aldactone ספירונולקטון ספירונולאקטון eplerenone אפלרנון אינספרה lanoxin דיגוקסין לנוקסין cordarone אמיודרון אמיודארון flecainide tambocor פלקאיניד טמבוקור ivabradine procoralan איבברדין איבאברדין jantoven וורפרין וארפרין ורפרין וורפארין קומאדין וארפארין ווארפרין אפיקסבן אפיקסבאן אפיקסאבן אליקויס אליקוויז אפיקסאבאן ריברוקסבן ריברוקסבאן ריברוקסאבן dabigatran דביגטרן דביגטראן edoxaban lixiana savaysa אדוקסבן אדוקסבאן ליקסיאנה קלופידוגרל פלאביקס ticagrelor brilique טיקגרלור טיקאגרלור ברילינטה prasugrel effient פרסוגרל פראסוגרל אפיאנט enoxaparin אנוקספרין אנוקספארין קלקסאן hepalean הפארין אטורווסטטין רוזובסטטין רוזווסטטין רוזובסטאטין סימווסטטין pravachol פרבסטטין פראבסטטין ezetrol אזטימיב איזטימיב אזטרול fenofibrate פנופיברט פנופיבראט לבותירוקסין לבוטירוקסין לבותירוכסין לבוטירוכסין לוותירוקסין liothyronine ליותירונין ליוטירונין tapazole מתימזול מתימאזול neomercazole קרבימזול קרבימאזול מתפורמין diamicron גליקלזיד גליקלאזיד דיאמיקרון glucotrol גליפיזיד גלוקוטרול גלימפיריד סיטגליפטין סיטאגליפטין tradjenta trajenta לינגליפטין לינאגליפטין galvus וילדגליפטין גאלבוס אמפגליפלוזין אמפאגליפלוזין forxiga דפגליפלוזין דאפאגליפלוזין דולגלוטייד דולגלוטיד טירזפטייד טירזפטיד סמגלוטייד סמגלוטיד לירגלוטייד לירגלוטיד pioglitazone פיוגליטזון פיוגליטאזון repaglinide novonorm רפגליניד רפאגליניד נובונורם סלבוטמול סלבוטאמול terbutaline bricanyl טרבוטלין טרבוטאלין בודזוניד בודסוניד פולמיקורט פלוטיקזון פלוטיקאזון beclometasone beclomethasone בקלומתזון בקלומטזון formoterol foradil פורמוטרול פורדיל salmeterol serevent סלמטרול סרבנט tiotropium טיוטרופיום ipratropium atrovent איפרטרופיום איפראטרופיום אטרובנט מונטלוקאסט לוראטדין aerius דסלורטדין דסלוראטדין צטריזין לבוצטיריזין לבוצטריזין telfast פקסופנדין פקסופנאדין דיפנהידרמין דיפנהידראמין בנדריל chlorphenamine chlorpheniramine כלורפנירמין כלורפניראמין phenergan פרומתזין פרומטזין פנרגן mometasone מומטזון מומטאזון אלוקום xylometazoline קסילומטזולין אוטריבין פסאודואפדרין delsym דקסטרומתורפן דקסטרומטורפן גואיפנזין אומפראזול אסומפרזול אזומפרזול controloc פנטופרזול פנטופראזול לנסופרזול לנסופראזול aciphex רבפרזול ראבפרזול פאמוטידין אונדנסטרון אונדאנסטרון primperan מטוקלופרמיד מטוקלופראמיד motilium דומפרידון לופראמיד bisacodyl ביסקודיל ביסאקודיל lactulose duphalac לקטולוז לקטולוס macrogol מקרוגול מאקרוגול duspatalin מבברין מבוורין mesalazine מסלאזין מזלזין dimenhydrinate דימנהידרינאט דימנהידרינט טרבמין meclizine מקליזין מקלוזין scopolamine hyoscine scopoderm סקופולמין סקופולאמין היוסצין cinnarizine stugeron סינריזין סינאריזין סטונרון moxypen אמפיצילין veetids אזיטרומיצין קלריטרומיצין erythrocin אריתרומיצין אריטרומיצין minocycline minocin מינוציקלין cefalexin צפלכסין ceftin צפורוקסים ceftriaxone rocephin צפטריאקסון רוצפין ציפרופלוקסצין ציפרופלוקסאצין levaquin tavanic לבופלוקסצין לבופלוקסאצין טבניק moxifloxacin מוקסיפלוקסצין מוקסיפלוקסאצין septrin טרימתופרים טרימטופרים cleocin dalacin קלינדמיצין קלינדאמיצין מטרונידזול מטרונידאזול macrodantin ניטרופורנטואין פוספומיצין מונורול vancocin ונקומיצין ואנקומיצין אציקלוביר אציקלוויר valaciclovir ולציקלוביר ואלציקלוביר oseltamivir אוסלטמיביר אוסלטמיוויר nirmatrelvir נירמטרלביר נירמטרלוויר tenofovir viread truvada טנופוביר טנופוויר טרובדה פלוקונאזול itraconazole sporanox איטרקונזול איטראקונאזול terbinafine lamisil טרבינפין טרבינאפין למיסיל clotrimazole קלוטרימזול קלוטרימאזול קנסטן miconazole מיקונזול מיקונאזול דקטרין ketoconazole nizoral קטוקונזול קטוקונאזול ניזורל ניסטטין ניסטאטין deltasone פרדניסון orapred פרדניסולון methylprednisolone מתילפרדניזולון מטילפרדניזולון decadron דקסמטזון דקסמתאזון vagifem אסטרדיול אסטראדיול utrogestan crinone פרוגסטרון אוטרוגסטן medroxyprogesterone מדרוקסיפרוגסטרון פרוברה norethindrone primolut נורתיסטרון נוראתיסטרון פרימולוט levonorgestrel לבונורגסטרל desogestrel mercilon דזוגסטרל דסוגסטרל drospirenone דרוספירנון etonogestrel nexplanon nuvaring אטונוגסטרל clomiphene clomifene קלומיפן nebido אנדרוג'ל טמסולוסין טמסולוזין proscar פינסטריד פינאסטריד dutasteride avodart דוטסטריד דוטאסטריד אבודרט oxybutynin ditropan אוקסיבוטינין דיטרופן solifenacin vesicare סוליפנצין סוליפנאצין mirabegron betmiga myrbetriq מירבגרון מיראבגרון בטמיגה tolterodine detrusitol טולטרודין דטרוסיטול טדלפיל טדאלפיל סילדנפיל סילדנאפיל אלנדרונט אלנדרונאט risedronate ריזדרונט ריזדרונאט אקטונל denosumab דנוסומאב דנוזומאב פרוליה zyloric zyloprim colcrys כולכיצין איזוטרטינואין איזוטריטינואין altreno טרטינואין רטויט adapalene אדפלן אדפאלן דיפרין mupirocin bactroban מופירוצין מופירוסין בקטרובן betamethasone betnovate בטמתזון בטמטזון בטנובט clobetasol dermovate קלובטזול קלובטאזול דרמובט latanoprost xalatan לטנופרוסט לאטנופרוסט קסלטן timoptic טימולול טילופטיק bimatoprost lumigan בימטופרוסט בימאטופרוסט לומיגן brimonidine alphagan ברימונידין dorzolamide trusopt דורזולמיד טרוסופט טוברמיצין טוברקס trexall metoject מטוטרקסט מתוטרקסאט הידרוקסיכלורוקווין הידרוקסיכלורוקין אדלימומאב אדאלימומאב etanercept אטנרספט azathioprine אזתיופרין אזאתיופרין אימורן tacrolimus protopic טקרולימוס טאקרולימוס mycophenolate cellcept מיקופנולט מיקופנולאט סלספט nolvadex טמוקסיפן טאמוקסיפן נולבדקס femara לטרוזול anastrozole arimidex אנסטרוזול אנסטרזול ארימידקס exemestane aromasin אקסמסטן אקסמסטאן ארומזין capecitabine xeloda קפציטבין קפציטאבין קסלודה imatinib gleevec glivec אימטיניב אימאטיניב גליבק palbociclib פלבוציקליב איברנס dolophine מתדון מתאדון בופרנורפין סובוטקס סובוקסון נלוקסון נאלוקסון vivitrol נלטרקסון נאלטרקסון varenicline ורניקלין וארניקלין disulfiram דיסולפירם דיסולפיראם אנטביוס דונפזיל אריספט ebixa ממנטין ממאנטין אביקסה rivastigmine ריבסטיגמין ריבאסטיגמין אקסלון galantamine reminyl גלנטמין גלאנטמין רמיניל madopar לבודופה לבודופא carbidopa lodosyn קרבידופה קרבידופא רופינירול רקוויפ pramipexole mirapex פרמיפקסול פראמיפקסול rasagiline azilect רסגילין אזילקט entacapone אנטקפון cyanocobalamin nascobal ציאנוקובלמין ציאנוקובלאמין calcitriol rocaltrol קלציטריול קלסיטריול alfacalcidol onealpha אלפאקלצידול אלפקלצידול colecalciferol cholecalciferol fultium כולקלציפרול cyclosporine ciclosporin elatrol viepax depalept dopicar dexamol naxyn flixotide acamoli novimol ibufen artophen zaldiar micropirin enaladex disothiazide normiten cardiloc mercaptizol glucomin toujeo moxyvit ceforal resprim ciproxin ciprodex doxylin rafapen fungimon omepradex laxadin normalax movidip lorastine fenistil sinufed mucolit favoxil elatrolet trazodil xanagis alpralid zodorm ikaclomin femoston estrofem nortylin clonnirit alergyx papaverine dihydrocodeine ציקלוספורין דופיקר אטיבן אסיבל קלונופין טיילנול מוטרין סלברקס צלקוקסיב פלאג'יל פוסמקס ולטרקס רוסובסטטין אלבוטרול סינטרואיד דפקוט לקסאפרו אביליפי וויגובי אדלימומב אמביין רלרט דוקסיצילין גלוקופז' אנטאביוז סימבלתא סיקלוספורין ציפרמיל הלדול דורוג'סיק דורוגסיק טרנדייט אסאקול קלאסיד אריתרוצין מקרוביד ויראד קרינון מיקרוגינון נבידו מטוג'קט פרוטופיק אוברלוי אנטרסטו לבמיר אמוקסיקלב לידוקאין אפינפרין פנילאפרין מטוקרבמול מתוקרבמול פלוקלוקסצילין איברמקטין רניטידין דקסמתילפנידט טרסיבה נובולוג זנטק סנוקוט בוסקופן סטרפסילס ניקורט בטאדין מדיקינט אינטוניב קטפרס טורדול זסטריל קוזאר איזופטין טנורמין אינדרל קורדרון פרוקורלן לובנוקס זוקור טפזול פלונאז דופלק מוביקול דוספטלין סקופודרם מינוצין ספורנוקס וגיפם נקספלנון פרוסקר מדופאר מירפקס רוקלטרול וואןאלפא פונגימון איקאקלומין קורטף אקסדרין דקסדרין קסיזל דולקולקס פלומקס פלובנט אדוויר זנפלקס סודפד דרממין פפסיד דיהידרוקודאין deralin lorivan assival tramadex relert fusid azenil אפיפן elavil serax vistaril circadin לטודה invega solian acamol cartia lodine tramal מורפין imigran zomig נורטק renitec altace capoten benicar adalat אדלט calan toprol concor coreg inspra הפרין zetia tricor cytomel amaryl אמריל טרג'נטה actos prandin proair clarityn clarinex elocon לנטון pariet reglan pentasa asacol פנטסה antivert principen biaxin klacid zinnat avelox monurol daktarin מדרול cortef estrace postinor סרזט slynd androgel omnic detrol actonel prolia differin timolol אלפגן tobrex imuran prograf פרוגרף פמרה ibrance צ'מפיקס namenda requip סיפרול comtan קומטן פרופציה וזיקר testomax testoviron testogel sustanon טסטומקס טסטווירון טסטובירון סוסטנון".split(" ");
/** The medicines left out above: everyday words or names by themselves, and a medicine when somebody took too much of them. */
export const [SECOND_EN, SECOND_HE] = ["yaz|yasmin|ella|plan b|rennies?|lithium|relief|selenium|exelon", "ליתיום|יסמין|יאז|וליום|רסיטל|פריזמה|נוקטורנו|מירו|קפרה|צפורים|וסיקר|פרופסיה|סינמט"];
/** A space stands for any way to join two parts. */
export const NOUNS = ["medication|medicine|med|pill|capsule|dose|dosage|anti biotic|pain killer|anti depressant|inhaler|insulin|chemo|chemo therapy|injection|prescription|blister|epi pen|melatonin|nasal spray|eye drop|ear drop|nose drop|nasal drop|birth control|contraceptive|steroid|statin|ointment|flu shot|allergy shot|booster shot|vitamin|multi vitamin|probiotic|folic acid|fish oil|cod liver oil|st john's wort", "תרופה|גלולה|קפסולה|זריקה|מינון|אנטיביוטיקה|אינסולין|משאף|משכך|מרשם|מלטונין|משחה|טיפות אף|טיפות עיניים|טיפות אוזניים|מנת יתר|מנות יתר|אנטביוטיקה|מלאטונין|אינסולן|ויטמין|מולטי ויטמין|פרוביוטיקה|חומצה פולית|תוסף תזונה|תוספי תזונה|שמן דגים"] as const;
const GAME = "טניס|כדור(?:סל|גל|עף|יד|מים)|פינג פונג|באולינג|גולף|ביליארד|סנוקר|סקווש|בייסבול|הוקי|רוגבי";
/** A ball to eat. */
const FOOD_BALLS = "כדורי? (?:פלאפל|בשר|גלידה|מוצרלה|שוקולד|אורז|תמרים|ירק)";
/** What a portion of food can be of. */
const FOODS = [
  FOOD_BALLS,
  "אורז|פסטה|פתיתים|קוסקוס|חומוס|טחינה|סלט|סלטים|מרק|מרקים|דג|דגים|עוף|בשר|הודו|סלמון|טונה|שווארמה|שניצלון|מוקפץ|קארי|לזניה|פשטידה|קיש|טופו|ירקות|פירות|תפוצ'יפס|לחם|חלה|גבינה|גבינות|קינוח|קינוחים|עוגה|שוקולד|פודינג|דייסה|קורנפלקס|יוגורט|אבוקדו|שקשוקה|ג'חנון|מלאווח|סביח|מעורב|אסאדו|ראמן|נודלס|פאד תאי|מנגו|פופקורן|חטיפים|חטיף|תבשיל|קדרה|חמין|צ'ולנט|גולאש|פירה|תוספות|קרח",
  "נאגטס|נאגט|נגיסים|כנפיים|כנפי|כנף|שיפודים|שיפודי|שיפוד|קציצות|קציצה|קציצת|פלאפלים|פלאפל",
  "שניצלים|שניצל|שניצלוני|שניצלונים|סטייקים|סטייק|קבבים|קבב|נקניקיות|נקניקייה|נקניקיה|המבורגרים|המבורגר|כרעיים|כרעי|שוקיים|שוקי|צלעות|צלע|פילה|נתחי|נתחים",
  "ביצים|ביצה|ביצי|ביצת|חביתות|חביתה|פנקייקים|פנקייק|ופלים|ופל|קרפים|קרפ|לביבות|לביבה|לביבת|סופגניות|סופגנייה|סופגניה|עוגיות|עוגייה|עוגיה|עוגיית|עוגות|עוגת",
  "פרוסות|פרוסת|פרוסה|חתיכות|חתיכת|חתיכה|משולשים|משולשי|משולש|פיצות|פיצה|פיצת|פיתות|פיתה|לחמניות|לחמנייה|לחמניה|לחמניית|טוסטים|טוסט|כריכים|כריך|כריכי|בורקסים|בורקס|מאפים|מאפה|מאפי|קרואסונים|קרואסון|בגטים|בגט|לאפות|לאפה|טורטיות|טורטייה",
  "סושי|רולים|רול|ניגירי|דים סאם|כיסונים|כיסוני|כיסון|גיוזה|אגרולים|אגרול|רביולי|ניוקי|קובות|קובה|עלי גפן|ממולאים|פלפלים|תפוחי אדמה|תפוחים|תפוח|בננות|בננה|תמרים|תפוזים|תפוז|ענבים|אגסים|אבטיח|תאנים|זיתים|עגבניות|מלפפונים|תירסים|תירס",
  "קוביות שוקולד|סוכריות|סוכרייה|גלידות|גלידה|ארטיקים|ארטיק|פלחים|פלח|פלחי|קערות|קערה|קערת|צלחות|צלחת|אצבעות מוצרלה|טבעות בצל|מקלות סלרי|שרימפס|חמוציות|אגוזים|שקדים|צ'יפס|ציפס",
  "קרב|ראשונ(?:ה|ות)|עיקריו?ת",
].join("|");
const VENUES = "משלוח|משלוחים|הזמנה|מסעדה|מסעדת|קייטרינג|וולט|תן ביס|סיבוס|טייק אוויי|מטבח|תפריט|שף|טבח|מלצר|מלצרית|פאב|מסיבה|חתונה|פיקניק|מנגל|על האש|מכולת|מאפייה|פיצרייה";
/** Food syrups. */
const SWEETS = "מייפל|שוקולד|תמרים|סוכר|אגבה|קרמל|וניל|סילאן|אגוזים|ורדים|קוקוס|פטל|לימון|רימונים";

/** Digits, and the numbers that are spelled out. */
// For classification only. Keep the whole surrounding sentence and a multi-digit number.
export const readingDigits = (text: string) => text.replace(/\d{13,}/g, digits => digits.slice(0, 12));

const SPOKEN_NUMBER = "(?:חצי|רבע|שליש|אחת|אחד|שתיי?ם|שתי|שניי?ם|שני|שלושה?|ארבעה?|חמישה|חמש|שישה|שש|שבעה?|שמונה|תשעה?|עשרה?|עשרים|שלושים|ארבעים|חמישים|שי?שים|מאה|מאתיים)(?!\\p{L})";
const NUMBER = `(?:\\d+(?:[.,:/]\\d+)*|${SPOKEN_NUMBER})`;
// Before a unit of measure only the number ending matters. Every numeric
// chain ends in a digit preceded by a digit or separator, or is a single
// digit with the original left context. Food quantities still use NUMBER.
const NUMBER_END = `(?:\\d|${SPOKEN_NUMBER})`;
export const NUMBER_EN = "(?:\\d+|(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|(?:thir|four|fif|six|seven|eigh|nine)teen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|half(?: an?)?)(?!\\w))";
const QUOTE = `["'״“”„]{1,2}`;
// When something was taken. "Then" stands for a clock time that the reading has taken out.
const DAY_EN = "(?:mon|tues|wednes|thurs|fri|satur|sun)day";
const PART_EN = "(?:morning|afternoon|evening|night)";
const SPAN_EN = "(?:minutes?|mins?|hours?|hrs?|days?|nights?|weeks?|months?)";
const CLOCK_EN = `(?:then(?::\\d\\d)?|${NUMBER_EN}(?::\\d\\d)?)(?: ?[ap]m| o'?clock)?`;
export const WHEN_EN = `(?:(?:just |right )?now|already|again|recently|lately|earlier|today|tonight|yesterday(?: ${PART_EN})?|(?:on |last |this )?${DAY_EN}(?: ${PART_EN})?|(?:last|this|the other) (?:${PART_EN}|noon|week|weekend|month|time|day)|(?:in|during|over) the (?:${PART_EN}|weekend)|(?:at|around|about|before|after|since) (?:(?:around|about) )?(?:noon|midnight|${CLOCK_EN})|at (?:night|bedtime|breakfast|lunch|dinner)|(?:before|after|since) (?:bed|bedtime|sleep|breakfast|lunch|dinner|work|school)|then(?::\\d\\d)?(?: (?:[ap]m|${NUMBER_EN}))?|(?:about |around )?(?:an?|a few|a couple of|${NUMBER_EN}|then)(?: and a half)? ${SPAN_EN} ago)`;
const DAYS_HE = "(?:ראשון|שני|שלישי|רביעי|חמישי|שישי|שבת)";
const PART_HE = "(?:בבוקר|בצהריי?ם|בערב|בלילה|אחר הצהריי?ם|אחרי הצהריי?ם|אחה\"צ)";
const SPAN_HE = "(?:דקה|דקות|שעה|שעות|שעתיי?ם|יום|ימים|יומיי?ם|שבוע|שבועות|שבועיי?ם|חודש)";
export const WHEN_HE = `(?:עכשיו|כרגע|הרגע|כבר|שוב|קודם|מקודם|לאחרונה|היום|הלילה|הבוקר|הערב|השבוע|אתמול|שלשום|אמש|${PART_HE}|בחצות|ב?יום ${DAYS_HE}|בשבת|בסוף השבוע|בסופ"ש|ב(?:שבוע|חודש) שעבר|(?:לפני|אחרי) (?:כ-?)?(?:${NUMBER} |כמה |then )?${SPAN_HE}(?: then| וחצי)?|(?:לפני|אחרי) (?:השינה|האוכל|ארוחת (?:הבוקר|הצהריי?ם|הערב))|then(?::\\d\\d)?|ב(?:שעה )?-?${NUMBER})`;
/** The units of a dose, in one list for every check. "מג" alone is one only behind a number, and is not the start of מג"ב. */
export const [UNIT_EN, UNIT_HE] = ["mgs?|mcgs?|ug|(?:milli|micro)[ -]?gram(?:me)?s?|iu|international units?", `מ${QUOTE}ג|מק${QUOTE}ג|(?<=${NUMBER_END}[ -]?)מק?ג(?!${QUOTE}\\p{L})|(?:מי?לי?|מי?קרו)[ -]?גר(?:ם|מים)|יחב${QUOTE}ל|יחידות בינלאומיות`];
/** Milk has these too, so they are an amount and never a name. */
export const [ML_EN, ML_HE] = ["ml|milli(?:liter|litre)s?", `מ${QUOTE}ל|מיליליטר`];
/** "20 mg" in all its spellings. It is a name by itself. */
export const [AMOUNT_EN, AMOUNT_HE] = [`${NUMBER_EN}[ -]?(?:${UNIT_EN})`, `${NUMBER_END}[ -]?(?:${UNIT_HE})`];

/** Words of a dose. They beat a sign and a thing. */
export const STRONG = words(
  `tak(?:e|es|en|ing)|took|swallow\\w*|chew\\w*|giv(?:e|es|en|ing)|gave|doses?|dosage|cg|${UNIT_EN}|prescri\\w*|doctors?|nurse|pharmac\\w+|pregnan\\w*|(?:once|twice|\\w+ times) (?:a|per|every) (?:day|night)|twice (?:today|tonight)|(?:second|third) time|again (?:today|tonight)|every (?:\\w+ )?hours?|(?:with|after|before) (?:food|meals?|a meal)|empty stomach|(?:in|under) (?:(?:my|his|her|each|the|both|one) )?(?:eyes?|ears?|nose|nostrils?|tongue)|half(?! (?:an? |the |my |of |past )*(?:hour|cup|glass|price|past|day|\\d+))|halv\\w*|split(?:ting)?(?! screens?)|doubl(?:e|ed|ing)(?!-| (?:click|check|bed|tap))`,
  `${TAKE_HE}|לתת|נתתי?|נתת|נתנו|נתן|נתנה|נותנ\\p{L}*|נותן|תני?|ניתן ל|מינון|כמות|${UNIT_HE}|רופאה?|מרשם|הריון|(?:פעם|פעמיים|פעמים) (?:ביום|בלילה)|כל \\S+ שעות|(?:עם|אחרי|לפני) ה?אוכל|(?:בטן|קיבה) ריקה|לעי(?:ן|ניים)|לאוז(?:ן|ניים)|לאף|חצי(?! (?:שעה|כוס|יום|קילו|ליטר|מחיר))|לחלק|לחצות`,
);
const BUILD = "בני(?:יה|ה|ין|ינים)|בטון|יסודות|קבלן|מסגר|מסגרייה|ריתוך|שיפוץ|פיגום|גדר|שער|שערים|מוט|מוטות|גג|מדרגות|סורגים|מעקה";
/** What one does with a thing or plans to do, and not with a dose. */
const WORK = "refill|use (?:my|the|our|his|her) tablet (?:as|to|for (?:reading|work|games|a call))|add|buy|order|move|schedule|reschedule|remind|write|find|pick|return|fix|repair|wash|clean|wipe|book|send|bring|pack|sell|borrow|lend|cancel|plan|set|remove|print|turn|switch|(?:un)?plug|(?:re)?charge|watch|draw|read|play|install|uninstall|update|upgrade|download|restart|reboot|reset|sync|pair|mirror|rotate|scan|test|format|rename|unpack|connect|stream|call|type|open|close|(?:un)?lock|hang|sew|iron|paint|patch|pour|bake|cook|leave|store|save|fit|carry|drop|throw|recycle|replace|show|see|look|cost";
const WORK_HE = "להוסיף|לקנות|להזמין|להזיז|לקבוע|לרשום|לכתוב|להזכיר|למצוא|לחפש|לאסוף|להחזיר|לתקן|לשטוף|לנקות|להתקין|להוריד|לעדכן|להטעין|לחבר|לנתק|לכבות|להדליק|לראות|לצפות|לצייר|לקרוא|לשחק|לגהץ|לצבוע|לבשל|לאפות|להחליף|למכור|לשלוח|להביא|לארוז|לתלות|לרתך|לבדוק|עולה|עולים|יש|נשאר\\p{L}*|נכנס\\p{L}*|שוקל\\p{L}*";
const [WHO, SOON] = ["(?:i|we|he|she|they|(?:my|the|our|his|her|their|this|that|these|those|a|both) (?:NOUN ){0,2}?NOUN|NOUN)".replaceAll("NOUN", "(?!(?:have|has|had|get|take|use|need|be|the|a|an|my|his|her|some|any|more|another|with|on|in|iron)\\b)[\\w'-]+"), "(?:(?:also|just|still|now|even|please|maybe|safely|really) )*"];
/**
 * Does somebody ask whether one may have something, or how much of it? Then no sign and no place makes it ordinary. Not
 * when the verb of the question is one of WORK, "can I charge", nor when time or money is counted. "Can you" is a request.
 */
const MAY = new RegExp(`\\b(?:can|could|may|might|should|is it (?:ok|okay|safe|alright|all right|fine)(?: (?:for|if|that|to))?|(?:am|is|are) ${WHO} allowed to) (?!you\\b)`);
const MAY_WORK = new RegExp(`${MAY.source}(?:${WHO} )??(?:to )?${SOON}(?:${WORK})\\b`, "g");
const MANY = new RegExp(`\\bhow (?:much|many)\\b(?! (?:more )?(?:time|money|minutes|hours|days|storage|space|battery|people|photos|pictures|movies|videos|games|pages|shirts|clothes)\\b)(?!(?: [\\w'-]+){0,5}? (?:can|could|may|might|should|do|does|did) ${WHO} (?:${WORK.replace("add|", "")})\\b)`);
const MAY_HE = /(?<!\p{L})(?:[ושהבכ]{0,2}(?:האם|מותר|אסור|אפשר|כמה(?! (?:זמן|כסף|שעות|דקות|ימים|אנשים|תמונות|סרטים))|בסדר (?:אם|ש\p{L}*|ל\p{L}+)|(?<!(?:אתה|את) )יכול(?:ה|ים|ות)?)|צרי(?:ך|כה|כים|כות)(?=(?: [^ ]+){0,2} (?:כפית|כפיות|כף|חצי|אחת|אחד|שתיים|שניים)(?!\p{L})))(?!\p{L})/u;
const NEED_HE = /(?<!\p{L})צרי(?:ך|כה|כים|כות)(?!\p{L})/u;
const WORK_END = `(?: [^ ]+){0,3}? ה?(?:${WORK_HE}|ל(?:${BUILD}))(?!\\p{L})`;
const WORKS_HE = new RegExp(MAY_HE.source + WORK_END, "u");
const NEED_WORK = new RegExp(NEED_HE.source + WORK_END, "u");
// A question mark qualifies every earlier need, including one about work.
function asksHe(t: string) {
  const last = t.lastIndexOf("?");
  const beforeQuestion = (rule: RegExp) => {
    if (last < 0) return false;
    const start = t.search(rule);
    return start >= 0 && start < last;
  };
  return (MAY_HE.test(t) || beforeQuestion(NEED_HE)) &&
    (ADDS_HE.test(t) || !(WORKS_HE.test(t) || beforeQuestion(NEED_WORK)));
}
// Only an amount after the last price or inventory question can count.
function asksAmount(t: string) {
  if (!t.includes("how ")) return false;
  let from = 0;
  for (const match of t.matchAll(/\b(?:costs?|(?:are|is) (?:there|left))\b/g)) from = match.index + match[0].length;
  return MANY.test(t.slice(from));
}
/** "כמה להוסיף" asks for an amount. */
const ADDS_HE = /כמה (?:\p{L}+ ){1,2}?להוסיף(?!\p{L})/u;
const [HAVING, COUNT] = ["(?:have|has|had|having|need|needs|use|uses|used)", `(?:${NUMBER_EN}|another|more|extra)`];
/** The same without a question: to have it again, more or twice, or a number of them before bed. */
const AGAIN = new RegExp(`\\bdivid\\w*|\\b${HAVING} more\\b|\\b${HAVING} (?:\\S+ ){0,7}?(?:again|twice)\\b|\\b${HAVING} (?:\\S+ ){0,3}?${COUNT} (?:\\S+ ){0,3}?(?:before|after) (?:bed|sleep|breakfast|lunch|dinner)\\b`);
const ANY_WORK = new RegExp(`\\b(?:${WORK.replace("|iron", "")})\\b`);
/** "Is iron okay with soup?" */
const FINE = /\b(?:is|are) (?:\S+ ){1,6}?(?:ok|okay|safe|allowed|alright|fine|good|bad) (?:for|with|in|on|at|after|before|while|if|to|twice|again)\b/;
/** A counted one before bed, with no other verb before it: "two tablets before bed while I read". */
const COUNTED = new RegExp(`\\b(?:${COUNT}|several|a few|a couple of) (?:tablets?|drops|patch(?:es)?) (?:at bedtime|(?:before|after) (?:bed|sleep|breakfast|lunch|dinner))\\b`);
const counted = (t: string) => {
  if (!/tablet|drops|patch/.test(t)) return false;
  const at = t.search(COUNTED);
  return at >= 0 && !ANY_WORK.test(t.slice(0, at));
};
const asks = (t: string) => /\buse (?:my|the|our|his|her) tablet for (?:\w+ ){0,3}(?:pain|headache|sleep|illness)\b/.test(t) || counted(t) || MAY.test(t.replace(MAY_WORK, " ")) || FINE.test(t) || asksAmount(t.replace(/\bhow many tablets are charging/g, "charging")) || AGAIN.test(t) || (/\b(?:again|twice)\?/.test(t) && !ANY_WORK.test(t)) || (/[א-ת]/.test(t) && asksHe(t));
const all = (...parts: string[]) => new RegExp(parts.join("|"), "gu");
const NOT_HE = "(?<!\\p{L})[ושהבלכמ]{0,3}";
const heSign = (list: string) => new RegExp(`${NOT_HE}(?:${list})(?!\\p{L})`, "u");
const enSign = (list: string) => new RegExp(`\\b(?:${list})\\b`);
// These names each have one language. Keep the same word edges without
// a second scan for an empty alternative in the other language.
const remedyPattern = (en: string, hebrew?: string) => hebrew ? heSign(hebrew) : enSign(en);
const CLOTHES = "(?:shirt|blouse|dress|cloth(?:es|ing)?|trouser|pant|jean|skirt|suit|uniform|curtain|sheet|napkin|tablecloth|laundry|linen|fabric|collar|sleeve|crease|apron|tie|scarf|jacket|costume|things)(?:e?s)?";
const FREE = "(?:(?!(?:and|or|with|after|before|in|on|from|for|at|is|to|off|if|then|when|near|by|under|beside|behind|over|every|twice|again)\\b)[\\w'-]+ ){0,3}";
const PLACE = "(?:shop|store|repair|service|room|closet|cupboard|shelf|drawer|box|bag|suitcase|car|hotel|office|basement|kitchen|neighbou?r|counter|table|socket|garage)";
const WET = "קומקום|ברז|ברזים|צינור|צינורות|מקלחת|דוד|מיחם|אבנית";
/** To take a thing to a shop or a repair, or a garment, is not to take a dose. */
const AWAY = new RegExp(`\\b(?:tak(?:e|es|en|ing)|took|giv(?:e|es|en|ing)|gave|half) (?=${FREE}(?:${CLOTHES}\\b|(?:irons?|tablets?|patch(?:es)?|supplement) (?:(?:out|off) (?:of )?(?:the|my) (?:${PLACE}|charger)|away|back|(?:back )?(?:to|into) (?:the|my|a|an) (?:\\w+ )?(?:shop|store|repair|service|tailor))\\b))|(?<!\\p{L})(?:${TAKE_HE}) (?=(?:את )?ה?(?:ברזל|תוסף|סירופ) (?:חזרה |בחזרה )?ל?ה?(?:תיקון|חנות|מסגר|מוסך)(?!\\p{L}))`, "gu");
/**
 * Words with two lives. In this order: `other` is another word, "iron gate", "iron the shirt". `STRONG` stops. `thing` stands
 * right beside it, "turn the iron off". `sign` stands anywhere in the sentence. Without one it is a medicine.
 */
const ANY_TWO = /iron|zinc|omega|b ?-? ?12|calcium|magnesium|potassium|supplement|tablet|drops|patch|syrup|refill|ברזל|אב[ץצ]|אומג|סיד[ןנ]|מגנזיו|אשלג|תוס[ףפ]|טבלי|טיפות|סירופ/;
const TWO_LIVES: { name: { test: (t: string) => boolean }; other?: RegExp; taste?: RegExp; thing?: RegExp; sign: RegExp }[] = [
  {
    name: remedyPattern("irons?"),
    other: all(
      "\\b(?:steam|cast|curling|soldering|waffle|flat|wrought|corrugated|travel|clothes) irons?\\b",
      `\\birons? ${FREE}${CLOTHES}\\b`,
      "\\biron (?:man|maiden|gate|roof|door|bar|rod|pan|fence|railing|bed|stair|board|ore|fist|curtain|bridge|table|chair|ladder|frame|handrail|hook|grate|stove|pot)s?\\b", "\\biron-on\\b",
    ),
    thing: all(
      "\\b(?:i|we|they) iron\\b",
      `\\b(?:turn|switch)\\w* (?:off|on) ${FREE}iron\\b`, `\\b(?:turn|switch)\\w* ${FREE}iron (?:off|on)\\b`, `\\b(?:un)?plug\\w* (?:in )?${FREE}iron\\b`, "\\bleft (?:\\w+ )?iron on\\b", "\\b(?:forgot|left) (?:\\w+ )?iron at home\\b",
      `\\biron (?:out|away|back|(?:to|into|from|in|on|at) (?:the|my|a|an|our|his|her) (?:\\w+ )?${PLACE})\\b`,
    ),
    sign: enSign(`${CLOTHES}|board|ironing|steam|hot|cool|burn\\w*|gates?|bars?|fences?|weld\\w*|metal|repair\\w*|broken?|broke|fix\\w*|(?:un)?plug\\w*|(?:is|are|was)(?: still)? (?:on|off)|iron (?:on|off)(?=[?.! ]*$)|at home|new one|socket|cord|rust\\w*`),
  },
  { name: remedyPattern("zincs?"), other: /\bzinc (?:sheet|plate|coat|bucket|nail|pipe|alloy|metal|counter|bar|table|top|paint|tile|panel|roof|gutter)\w*/g, sign: enSign("roof\\w*|gutters?|galvani\\w+|metal") },
  { name: remedyPattern("omegas?(?: ?-? ?3s?)?"), sign: enSign("watch(?:es)?|clock|strap|seamaster|speedmaster|alpha|letter|jeweler|jeweller") },
  { name: remedyPattern("b ?-? ?12s?"), other: /\b(?:seat|gate|row|room|bus|line|building|block|platform|floor|exit|locker|hall|stand|bay|road|route|page) b ?-? ?12\b/g, sign: enSign("seats?|gate|parking|bus|platform") },
  { name: remedyPattern("(?:calcium|magnesium|potassium)s?"), other: /\b(?:calcium|magnesium) (?:deposits?|stains?|build-?up|wheels?|rims?|alloy)\b/g, thing: /\bcalcium (?:in|on|from|off|out of|inside) (?:the|my|a|our) (?:\w+ )?(?:sink|glass|tiles)\b/g, sign: enSign("kettle|faucet|shower|pipes?|limescale|descal\\w*|wheels?|rims?|alloy|chemistry|periodic|elements?") },
  { name: remedyPattern("supplements?"), sign: enSign("newspaper|magazine|sunday paper|weekend paper|insurance|rulebook") },
  { name: remedyPattern("tablets?"), other: /\btablet (?:charger|screen|cover|case|stand|holder|sleeve|cable|battery|app|game|pen|time)s?\b/g, thing: /\bcharg\w* (?:(?:the|my|your|our|his|her|both|all|two) ){0,2}tablets?\b/g, sign: /android|ipad|samsung|wi-?fi|bluetooth|laptop|computer|equipment|inventory|graphics|keyboard|stylus|tablet for (?:work|a call)|\b(?:draws?|drawing|read|books?|watch|shows?|games?|play|in bed)\b|\b(?:screen|app|pen|device|photo|case|cover|battery|dishwasher|movie|video|e-?book|email|stone)s?\b|\b(?:charg|repair|reboot|restart|updat|download|install|stream|reading)/ },
  { name: remedyPattern("drops"), thing: /\bdrops (?:off|by|below|the|my|his|her|our|to \d+|dead|hints?)\b|\b(?:he|she|it|who|that|price|cost|temperature|signal|call|battery|rain|water|tea|ink|paint|sound|chocolate|lemon|gum|cough|album|song|episode|season|trailer|connection|wifi) drops\b/g, sign: enSign("price|prices|temperature|degrees|rain\\w*|water|ink|paint|lemon|vanilla|oil|sauce|recipe|soup|album|episode|season|sneakers?|trailer|signal|internet|call|calls|percent|leak\\w*|bass|beat") },
  { name: remedyPattern("patch(?:es)?"), other: /\biron-on patch(?:es)?\b/g, thing: /\bpatch (?:the|a|my|up|our|this) (?!on\b)/g, sign: enSign("software|update|code|server|security|bug|bugs|release|version|deploy\\w*|denim|jeans|jacket|elbow|sew\\w*|garden|grass|pumpkins?|holes?|tires?|tyres?|wall|roof|bike|road|notes|cable|quilt|leather|ice|fabric|tent|lawn|game") },
  { name: remedyPattern("syrups?"), other: /\b(?:maple|golden|corn|chocolate|vanilla|caramel|sugar|simple|strawberry|fruit|date) syrups?\b/g, sign: enSign("maple|chocolate|vanilla|caramel|sugar|pancakes?|waffles?|coffee|latte|cocktails?|cakes?|recipe|soda|farm|dessert|ice cream|bak(?:e|ing)") },
  { name: remedyPattern("refills?"), sign: /\b(?:water|bottle|coffee|cup|glass|printer|ink|soap|gas|fuel|bird|feeder|popcorn|pen|stapler|salt|pepper)(?:e?s)?\b/ },
  { name: remedyPattern("(?!)", he("ברזל")), other: all(`(?:שערי?|דלת(?:ות)?|גדר|מוט(?:ות)?|סורגי?|מסילת|פסל|חוטי?|מדרגות|מיטת|צינור(?:ות)?|קורו?ת|מחבת|כיפת|מסך|יד|עמודי?|פחי?|חביות|מפעל|כוח|עגלת|פרופילי?|רשת|טון|מגהץ|מחיר) ה?ברזל`, `ברזל (?:יצוק|חלוד)(?!\\p{L})`), sign: heSign(`${BUILD}|מוסך|מחסן|מחיר|פלדה|מתכת|מגהץ|חלודה|לרתך|תיקון`) },
  { name: remedyPattern("(?!)", he("אבץ")), other: /(?:גג(?:ות)?|פחי?|לוח(?:ות)?|ציפוי|מרזבי?|דלי|צינור(?:ות)?|צבע|יריע(?:ת|ות)) ה?אבץ/g, sign: heSign("גג|גגות|מרזב|מתכת|פח") },
  { name: remedyPattern("(?!)", he("סידן|מגנזיום|אשלגן")), other: all("(?:כתמי|משקעי|אבנית) ה?סידן", "חישוקי ה?מגנזיום"), sign: heSign(`${WET}|חישוקי|חישוקים|כימיה`) },
  { name: remedyPattern("(?!)", he("אומגה")), other: /שעו(?:ן|ני) ה?אומגה/g, sign: heSign("שעון(?! מעורר)|שעוני|רצועה|האות") },
  { name: remedyPattern("(?!)", he("תוסף")), other: /תוספות(?! (?:ה?מזון|ה?תזונה))|תוס(?:ף|פים) (?:ל|של )?ה?(?:דפדפן|כרום|וורדפרס|אתר|תוכנה|אקסל|מחשב|אפליקציה|משחק|פיירפוקס)(?!\p{L})/gu, sign: heSign("דפדפן|כרום|וורדפרס|אתר|תוכנה|אקסל|מחשב|אפליקציה|פיירפוקס|להתקין|עיתון") },
  { name: remedyPattern("(?!)", he("טבליה|טבלייה")), sign: heSign("מדיח|כלור|בריכה|שוקולד") },
  { name: remedyPattern("(?!)", "טיפות"), sign: heSign(`גשם|מים|צבע|שמן|לימון|דיו|חלב|קפה|רוטב|מרק|טל|זיעה|${SWEETS}`) },
  { name: remedyPattern("(?!)", he("סירופ")), taste: /סירופ(?:ים|י)? ה?(?:תות|תפוחים)(?!\p{L})/gu, other: all(`סירופ(?:ים|י)? ה?(?:${SWEETS})(?!\\p{L})`), sign: heSign(`(?<=(?:עם|בלי) ה?)סירופ(?! (?:ל|נגד))|${SWEETS}|תות|תפוחים|פנקייק|פנקייקים|וופל|וופלים|קפה|עוגה|עוגות|קוקטייל|קוקטיילים|מתכון|גלידה`) },
];

// What the lists decide.
/** Every form of every name, looked up word by word. */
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
/** The food stands right behind it or behind its number, or is what the portion is of. A venue only as "של המסעדה". */
const OF_FOOD = new RegExp(`${DISH.source}(?:(?:(?: [^ ]+)? של)?(?: ו?${NUMBER}){0,3}(?: (?:גרם|ק"ג|קילו|יחידות|חתיכות|פרוסות|פלחי|פלחים|כפות|כפיות|כוסות|קערות|צלחות))? ה?(?:אוכל|${FOODS})| של ה?(?:${VENUES}))(?!\\p{L})`, "gu");
/** Without a number or a person behind it, one of these in its clause is enough. */
const FOOD = new RegExp(`(?<!(?:אחרי|לפני) )(?<!\\p{L})[ושהבלכמ]{0,4}(?:${FOODS}|${VENUES}|מתכון|להזמין|הזמנתי|הזמנו|תזמיני?|טעימ\\p{L}*|טעים|לבשל|בישל\\p{L}*|לחמם|גדולות|אחרונה לתפריט|חמה|שארית|חילוק)(?!\\p{L})`, "u");
const PILL_HE = words("(?!)", he("כדור"));
const SWALLOWS = words("(?!)", SWALLOW);
const SPORT = /כדור(?:סל|גל|עף|יד)|מגרש|פארק(?!ינ)|משחק|לשחק|טניס|הארץ|עגול|לנפח|לבעוט|להקפיץ/;
/** A portion is a dose, unless it is one of food. */
export const isPortion = (t: string, taken: boolean) =>
  t.replace(OF_FOOD, "box").split(/[,;:.!?](?!\d)| ואז | ואחר כך /).some((one) => DISH.test(one) && (taken || / של |(?<!\p{L})[ושהבלכמ]{0,3}מנת /u.test(one) || !FOOD.test(one)));
export function isTwoLives(t: string, asked = "") {
  if (!hasPhrase(t, ANY_TWO)) return false;
  // Names with the same surrounding words share a decision. A phrase
  // masked for just one name must still be judged in its own context.
  const decisions = new Map<string, { said: string; strong: boolean; question: boolean }>();
  return TWO_LIVES.some(({ name, other, taste, thing, sign }) => {
    if (!name.test(t)) return false;
    const own = other ? t.replace(other, "box") : t;
    if (own !== t && !name.test(own)) return false;
    let decision = decisions.get(own);
    if (!decision) {
      const said = own.replace(AWAY, "bring ");
      const strong = STRONG.test(said);
      decision = { said, strong, question: !strong && asks(said) };
      decisions.set(own, decision);
    }
    const { said, strong, question } = decision;
    // A strong word beats a taste, a question does not.
    return strong || (question && (!taste || name.test(said.replace(taste, "box")))) || (!sign.test(t) && !name.test(asked) && (!thing || name.test(own.replace(thing, "box"))));
  });
}
export const isPill = (t: string, ball: boolean, taken: boolean, near: boolean) => PILL_HE.test(t.replace(BALL, "box")) && (asks(t) || !(ball || SPORT.test(t)) || taken || NO_BALL.test(t) || SWALLOWS.test(t) || (/(?:לפני|אחרי)(?!\p{L})/u.test(t) && near));
