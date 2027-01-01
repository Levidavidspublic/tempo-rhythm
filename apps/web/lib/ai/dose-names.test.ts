import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { brandStem, DOSE_NAMES, doseTalk, isMedicineTask, namesMedicine, route, saysMedicine } from "./dose";

// Independent of DOSE_NAMES. Each row starts with the substance, then
// aliases, brands (including combinations) and Hebrew spellings.
// A question mark records a spelling held for review, outside the lookup.
const catalogue = `
methylphenidate ritalin concerta medikinet מתילפנידט מתילפנידאט מתילפנידאת מטילפנידאט ריטלין קונצרטה מטילפנידט מתילפנידייט
dexmethylphenidate focalin דקסמתילפנידאט פוקלין
lisdexamfetamine vyvanse elvanse ליסדקסאמפטמין ליסדקסאמפתמין ויואנס ויוואנס
amphetamine adderall evekeo אמפטמין אמפתמין אדרל אטנט
dexamfetamine dexamphetamine dexedrine דקסאמפטמין דקסאמפתמין
atomoxetine strattera אטומוקסטין סטרטרה
guanfacine intuniv גואנפצין גואנפאצין
clonidine catapres קלונידין קלוניריט
modafinil provigil מודפיניל מודאפיניל פרוביג'יל
armodafinil nuvigil ארמודפיניל נוביג'יל
fluoxetine prozac פלואוקסטין פלוקסטין פרוזק פרוזאק
sertraline zoloft lustral סרטרלין זולופט לוסטרל
citalopram celexa cipramil ציטלופרם ציטלופראם
escitalopram lexapro cipralex אסציטלופרם אסציטלופראם ציפרלקס
paroxetine paxil seroxat פארוקסטין פרוקסטין סרוקסט
fluvoxamine luvox פלווקסמין פלובוקסמין פאבוקסיל
venlafaxine effexor ונלפקסין וונלפקסין ויאפקס אפקסור
desvenlafaxine pristiq דסוונלפקסין פריסטיק
duloxetine cymbalta דולוקסטין סימבלטה
bupropion wellbutrin zyban בופרופיון בופרופיאון וולבוטרין זייבן
mirtazapine remeron מירטזפין מירטאזפין רמרון
trazodone desyrel טרזודון טראזודון טרזודיל
amitriptyline elavil אמיטריפטילין אלטרול
nortriptyline pamelor נורטריפטילין נורטילין
clomipramine anafranil קלומיפרמין קלומיפראמין אנפרניל
vortioxetine trintellix brintellix וורטיוקסטין ברינטליקס
imipramine tofranil אימיפרמין טופרניל
agomelatine valdoxan אגומלטין ולדוקסן
buspirone buspar בוספירון בוספאר
alprazolam xanax אלפרזולאם אלפרזולם קסנקס קסאנקס
diazepam valium דיאזפם דיאזפאם ואליום אסיוול
lorazepam ativan לורזפם לוראזפאם לוריבן
clonazepam klonopin rivotril קלונזפם קלונזפאם קלונקס ריבוטריל
oxazepam serax אוקסזפם אוקסאזפאם
temazepam restoril טמזפם טמזפאם
hydroxyzine atarax vistaril הידרוקסיזין אטראקס
zolpidem ambien stilnox זולפידם זולפידאם סטילנוקס זודורם
zopiclone imovane זופיקלון אימובן
eszopiclone lunesta אסזופיקלון לונסטה
brotizolam bondormin ברוטיזולאם ברוטיזולם בונדורמין
melatonin circadin מלטונין מלאטונין סירקדין
doxylamine unisom דוקסילאמין דוקסילמין
lamotrigine lamictal למוטריג'ין למוטריגין למיקטל לאמיקטל
valproate depakote depakine ולפרואט ואלפרואט דפלפט
carbamazepine tegretol קרבמזפין טגרטול קרבמאזפין
oxcarbazepine trileptal אוקסקרבזפין טרילפטל
levetiracetam keppra לבטיראצטם לבטירצטם לבטיראצטאם
topiramate topamax טופירמט טופירמאט טופמקס
phenytoin dilantin פניטואין דילנטין
lacosamide vimpat לקוסמיד לאקוסמיד וימפט
gabapentin neurontin גבפנטין גאבאפנטין נוירונטין
pregabalin lyrica פרגבלין פרגאבאלין ליריקה
aripiprazole abilify אריפיפרזול אריפיפראזול אביליפיי אריפליי
quetiapine seroquel קווטיאפין סרוקוול סרוקואל קואטיאפין
risperidone risperdal ריספרידון רספרידון ריספרדל ריספונד
olanzapine zyprexa אולנזפין אולנזאפין זיפרקסה
haloperidol haldol הלופרידול האלופרידול הלידול
clozapine clozaril leponex קלוזפין קלוזאפין לפונקס
lurasidone latuda לוראסידון לורזידון לטודה
paliperidone invega פליפרידון פאליפרידון אינווגה
ziprasidone geodon זיפרסידון זיפראסידון גאודון
amisulpride solian אמיסולפריד סוליאן
paracetamol acetaminophen panadol tylenol calpol acamol פרצטמול פאראצטמול פרצטאמול אצטמינופן אקמול דקסמול
ibuprofen advil nurofen motrin איבופרופן איבופרופאן אדוויל נורופן
aspirin cartia אספירין אספרין קרטיה מיקרופירין
metamizole dipyrone optalgin novalgin מטמיזול דיפירון אופטלגין אופטלגן
naproxen aleve naprosyn נפרוקסן נאפרוקסן נקסין
diclofenac voltaren voltarol דיקלופנק דיקלופנאק וולטרן
celecoxib celebrex סלקוקסיב
etoricoxib arcoxia אטוריקוקסיב ארקוקסיה
meloxicam mobic מלוקסיקם מלוקסיקאם
etodolac lodine אטודולק אטודולאק אטופן
ketorolac toradol קטורולק קטורולאק
tramadol ultram tramal טרמדול טראמדול טרמדקס
codeine solpadeine קודאין
morphine sevredol מורפין מורפיום
oxycodone oxycontin percocet targin אוקסיקודון אוקסיקונטין פרקוסט טרגין
hydrocodone vicodin הידרוקודון ויקודין
fentanyl durogesic duragesic פנטניל פנטאניל
hydromorphone dilaudid הידרומורפון דילאודיד
baclofen lioresal בקלופן ליורזל
tizanidine zanaflex sirdalud טיזנידין טיזאנידין סירדלוד
cyclobenzaprine flexeril ציקלובנזפרין
sumatriptan imitrex imigran סומטריפטן סומאטריפטן אימיטרקס
rizatriptan maxalt ריזטריפטן ריזאטריפטן מקסלט
eletriptan relpax אלטריפטן רלפקס
zolmitriptan zomig זולמיטריפטן זומיג
rimegepant nurtec רימגפנט נורטק
erenumab aimovig ארנומאב איימוביג
lisinopril zestril prinivil ליסינופריל ליזינופריל
enalapril vasotec renitec אנלפריל אנלאפריל אנלדקס
ramipril tritace altace רמיפריל ראמיפריל טריטייס
perindopril coversyl פרינדופריל
captopril capoten קפטופריל
losartan cozaar לוסרטן לוסארטן אוקסר
valsartan diovan ולסרטן ואלסרטן דיובאן דיובן
candesartan atacand קנדסרטן קנדסארטן אטקנד
irbesartan avapro אירבסרטן אירבסארטן
telmisartan micardis טלמיסרטן מיקרדיס
olmesartan benicar אולמסרטן אולמסארטן
amlodipine norvasc אמלודיפין נורבסק נורווסק
nifedipine adalat procardia ניפדיפין אדלט
diltiazem cardizem דילטיאזם
verapamil isoptin calan ורפמיל וראפמיל איקקור
metoprolol lopressor toprol מטופרולול מתופרולול מטופרולל לופרסור
atenolol tenormin אטנולול אתנולול נורמיטן
bisoprolol concor zebeta ביסופרולול ביסופרולל קרדילוק קונקור
propranolol inderal פרופרנולול פרופראנולול דרלין
carvedilol coreg קרבדילול קרוודילול
nebivolol bystolic נביוולול נביבולול
labetalol trandate לבטלול לאבטאלול
hydrochlorothiazide hydrodiuril הידרוכלורותיאזיד הידרוכלורוטיאזיד דיסוטיאזיד
indapamide natrilix אינדפמיד אינדאפאמיד
furosemide lasix פורוסמיד פוסיד
spironolactone aldactone ספירונולקטון ספירונולאקטון אלדקטון
eplerenone inspra אפלרנון אינספרה
digoxin lanoxin דיגוקסין לנוקסין
amiodarone cordarone אמיודרון אמיודארון פרוקור
flecainide tambocor פלקאיניד טמבוקור
ivabradine procoralan איבברדין איבאברדין
warfarin coumadin jantoven וורפרין וארפרין ורפרין וורפארין קומדין קומאדין וארפארין ווארפרין
apixaban eliquis אפיקסבן אפיקסבאן אפיקסאבן אליקוויס אליקויס אליקוויז אליקוס אפיקסאבאן
rivaroxaban xarelto ריברוקסבן ריברוקסבאן ריברוקסאבן קסרלטו
dabigatran pradaxa דביגטרן דביגטראן פרדקסה
edoxaban lixiana savaysa אדוקסבן אדוקסבאן ליקסיאנה
clopidogrel plavix קלופידוגרל פלביקס פלאביקס
ticagrelor brilinta brilique טיקגרלור טיקאגרלור ברילינטה
prasugrel effient פרסוגרל פראסוגרל אפיאנט
enoxaparin clexane lovenox אנוקספרין אנוקספארין קלקסן קלקסאן
heparin hepalean הפרין הפארין
atorvastatin lipitor אטורבסטטין אטורווסטטין ליפיטור
rosuvastatin crestor רוזובסטטין רוזווסטטין רוזובסטאטין קרסטור
simvastatin zocor סימבסטטין סימווסטטין סימוביל
pravastatin pravachol פרבסטטין פראבסטטין ליפידל
ezetimibe zetia ezetrol אזטימיב איזטימיב אזטרול
fenofibrate tricor פנופיברט פנופיבראט
levothyroxine synthroid eltroxin euthyrox לבותירוקסין לבוטירוקסין לבותירוכסין אלטרוקסין יוטירוקס לבוטירוכסין לוותירוקסין
liothyronine cytomel ליותירונין ליוטירונין
methimazole tapazole מתימזול מתימאזול מרקפטיזול
carbimazole neomercazole קרבימזול קרבימאזול
metformin glucophage מטפורמין מתפורמין גלוקומין גלוקופאג'
gliclazide diamicron גליקלזיד גליקלאזיד דיאמיקרון
glipizide glucotrol גליפיזיד גלוקוטרול
glimepiride amaryl גלימפיריד אמריל
sitagliptin januvia סיטגליפטין סיטאגליפטין ג'נוביה
linagliptin tradjenta trajenta לינגליפטין לינאגליפטין טרג'נטה
vildagliptin galvus וילדגליפטין גאלבוס
empagliflozin jardiance אמפגליפלוזין אמפאגליפלוזין ג'ארדיאנס
dapagliflozin farxiga forxiga דפגליפלוזין דאפאגליפלוזין פורקסיגה
dulaglutide trulicity דולגלוטייד דולגלוטיד טרוליסיטי
tirzepatide mounjaro zepbound טירזפטייד טירזפטיד מונג'רו
semaglutide ozempic wegovy rybelsus סמגלוטייד סמגלוטיד אוזמפיק ווגובי רייבלסוס
liraglutide victoza saxenda לירגלוטייד לירגלוטיד ויקטוזה סקסנדה
pioglitazone actos פיוגליטזון פיוגליטאזון
repaglinide novonorm prandin רפגליניד רפאגליניד נובונורם
salbutamol albuterol ventolin proair סלבוטמול סלבוטאמול ונטולין
terbutaline bricanyl טרבוטלין טרבוטאלין בריקלין
budesonide pulmicort symbicort בודזוניד בודסוניד פולמיקורט סימביקורט
fluticasone flonase flovent seretide פלוטיקזון פלוטיקאזון פליקסוטייד פליקסונז
beclometasone beclomethasone beconase בקלומתזון בקלומטזון
formoterol foradil פורמוטרול פורדיל
salmeterol serevent סלמטרול סרבנט
tiotropium spiriva טיוטרופיום ספיריבה
ipratropium atrovent איפרטרופיום איפראטרופיום אטרובנט
montelukast singulair מונטלוקסט מונטלוקאסט סינגולייר
loratadine claritin clarityn לורטדין לוראטדין לורסטין קלריטין
desloratadine aerius clarinex דסלורטדין דסלוראטדין אריוס
cetirizine zyrtec piriteze צטיריזין צטריזין זירטק
levocetirizine xyzal לבוצטיריזין לבוצטריזין
fexofenadine allegra telfast פקסופנדין פקסופנאדין טלפסט
diphenhydramine benadryl דיפנהידרמין דיפנהידראמין בנדריל
chlorphenamine chlorpheniramine piriton כלורפנירמין כלורפניראמין
promethazine phenergan פרומתזין פרומטזין פנרגן
mometasone nasonex elocon מומטזון מומטאזון נזונקס אלוקום
xylometazoline otrivin קסילומטזולין אוטריווין אוטריבין
pseudoephedrine sudafed פסאודואפדרין סינופד
dextromethorphan delsym דקסטרומתורפן דקסטרומטורפן
guaifenesin mucinex גואיפנזין
omeprazole losec prilosec אומפרזול אומפראזול לוסק אומפרדקס
esomeprazole nexium אסומפרזול אזומפרזול נקסיום
pantoprazole protonix controloc פנטופרזול פנטופראזול קונטרולוק
lansoprazole prevacid לנסופרזול לנסופראזול לנטון
rabeprazole aciphex pariet רבפרזול ראבפרזול
famotidine pepcid פמוטידין פאמוטידין
ondansetron zofran אונדנסטרון אונדאנסטרון זופרן
metoclopramide reglan primperan מטוקלופרמיד מטוקלופראמיד פרמין
domperidone motilium דומפרידון מוטיליום
loperamide imodium לופרמיד לופראמיד אימודיום
bisacodyl dulcolax ביסקודיל ביסאקודיל לקסעדין
lactulose duphalac לקטולוז לקטולוס אבילק
macrogol movicol miralax מקרוגול מאקרוגול נורמלקס
mebeverine duspatalin מבברין מבוורין
mesalazine mesalamine pentasa asacol מסלאזין מזלזין פנטסה
dimenhydrinate dramamine דימנהידרינאט דימנהידרינט טרבמין
meclizine antivert מקליזין מקלוזין
scopolamine hyoscine scopoderm סקופולמין סקופולאמין היוסצין
cinnarizine stugeron סינריזין סינאריזין סטונרון
amoxicillin amoxil moxypen augmentin אמוקסיצילין מוקסיפן אוגמנטין
ampicillin principen אמפיצילין
penicillin veetids פניצילין רפאפן
azithromycin zithromax אזיתרומיצין אזיטרומיצין אזניל
clarithromycin biaxin klacid קלריתרומיצין קלריטרומיצין
erythromycin erythrocin אריתרומיצין אריטרומיצין
doxycycline vibramycin דוקסיציקלין דוקסילין
minocycline minocin מינוציקלין
cephalexin cefalexin keflex צפלקסין צפלכסין צפורל
cefuroxime zinnat ceftin צפורוקסים זינט
ceftriaxone rocephin צפטריאקסון רוצפין
ciprofloxacin cipro ציפרופלוקסצין ציפרופלוקסאצין ציפרוקסין
levofloxacin levaquin tavanic לבופלוקסצין לבופלוקסאצין טבניק
moxifloxacin avelox מוקסיפלוקסצין מוקסיפלוקסאצין
trimethoprim bactrim septrin טרימתופרים טרימטופרים רספרים
clindamycin cleocin dalacin קלינדמיצין קלינדאמיצין דלצין
metronidazole flagyl מטרונידזול מטרונידאזול פלג'יל
nitrofurantoin macrobid macrodantin ניטרופורנטואין מקרודנטין
fosfomycin monurol פוספומיצין מונורול
vancomycin vancocin ונקומיצין ואנקומיצין
acyclovir aciclovir zovirax אציקלוביר אציקלוויר זובירקס
valacyclovir valaciclovir valtrex ולציקלוביר ואלציקלוביר ואלטרקס
oseltamivir tamiflu אוסלטמיביר אוסלטמיוויר טמיפלו
nirmatrelvir paxlovid נירמטרלביר נירמטרלוויר פקסלוביד
tenofovir viread truvada טנופוביר טנופוויר טרובדה
fluconazole diflucan פלוקונזול פלוקונאזול דיפלוקן
itraconazole sporanox איטרקונזול איטראקונאזול
terbinafine lamisil טרבינפין טרבינאפין למיסיל
clotrimazole canesten קלוטרימזול קלוטרימאזול קנסטן
miconazole daktarin מיקונזול מיקונאזול דקטרין
ketoconazole nizoral קטוקונזול קטוקונאזול ניזורל
nystatin mycostatin ניסטטין ניסטאטין
prednisone deltasone פרדניזון פרדניסון
prednisolone orapred פרדניזולון פרדניסולון
methylprednisolone medrol מתילפרדניזולון מטילפרדניזולון מדרול
dexamethasone decadron דקסמתזון דקסמטזון דקסמתאזון
hydrocortisone cortef הידרוקורטיזון
estradiol estrace vagifem אסטרדיול אסטראדיול אסטרופם
progesterone utrogestan crinone פרוגסטרון אוטרוגסטן
medroxyprogesterone provera מדרוקסיפרוגסטרון פרוברה
norethisterone norethindrone primolut נורתיסטרון נוראתיסטרון פרימולוט
levonorgestrel postinor microgynon לבונורגסטרל פוסטינור
desogestrel cerazette mercilon דזוגסטרל דסוגסטרל סרזט מרסילון
drospirenone slynd דרוספירנון
etonogestrel nexplanon nuvaring אטונוגסטרל נובארינג
clomiphene clomifene clomid קלומיפן איקקלומין
testosterone androgel nebido טסטוסטרון אנדרוג'ל
tamsulosin flomax omnic טמסולוסין טמסולוזין אומניק
finasteride propecia proscar פינסטריד פינאסטריד ?פרופסיה
dutasteride avodart דוטסטריד דוטאסטריד אבודרט
oxybutynin ditropan אוקסיבוטינין דיטרופן
solifenacin vesicare סוליפנצין סוליפנאצין ?וסיקר
mirabegron betmiga myrbetriq מירבגרון מיראבגרון בטמיגה
tolterodine detrol detrusitol טולטרודין דטרוסיטול
tadalafil cialis טדלפיל טדאלפיל סיאליס
sildenafil viagra סילדנפיל סילדנאפיל ויאגרה
alendronate fosamax אלנדרונט אלנדרונאט פוסלן
risedronate actonel ריזדרונט ריזדרונאט אקטונל
denosumab prolia דנוסומאב דנוזומאב פרוליה
allopurinol zyloric zyloprim אלופורינול זילוריק
colchicine colcrys קולכיצין כולכיצין
isotretinoin roaccutane accutane איזוטרטינואין איזוטריטינואין רואקוטן קוראטן
tretinoin altreno טרטינואין רטויט
adapalene differin אדפלן אדפאלן דיפרין
mupirocin bactroban מופירוצין מופירוסין בקטרובן
betamethasone betnovate בטמתזון בטמטזון בטנובט
clobetasol dermovate קלובטזול קלובטאזול דרמובט
latanoprost xalatan לטנופרוסט לאטנופרוסט קסלטן
timolol timoptic טימולול טילופטיק
bimatoprost lumigan בימטופרוסט בימאטופרוסט לומיגן
brimonidine alphagan ברימונידין אלפגן
dorzolamide trusopt דורזולמיד טרוסופט
tobramycin tobrex טוברמיצין טוברקס
methotrexate trexall metoject מתוטרקסט מטוטרקסט מתוטרקסאט
hydroxychloroquine plaquenil הידרוקסיכלורוקווין הידרוקסיכלורוקין פלקווניל
adalimumab humira אדלימומאב אדאלימומאב הומירה
etanercept enbrel אטנרספט אנברל
azathioprine imuran אזתיופרין אזאתיופרין אימורן
tacrolimus prograf protopic טקרולימוס טאקרולימוס פרוגרף
mycophenolate cellcept מיקופנולט מיקופנולאט סלספט
tamoxifen nolvadex טמוקסיפן טאמוקסיפן נולבדקס
letrozole femara לטרוזול פמרה
anastrozole arimidex אנסטרוזול אנסטרזול ארימידקס
exemestane aromasin אקסמסטן אקסמסטאן ארומזין
capecitabine xeloda קפציטבין קפציטאבין קסלודה
imatinib gleevec glivec אימטיניב אימאטיניב גליבק
palbociclib ibrance פלבוציקליב איברנס
methadone dolophine מתדון מתאדון
buprenorphine subutex suboxone בופרנורפין סובוטקס סובוקסון
naloxone narcan נלוקסון נאלוקסון
naltrexone vivitrol נלטרקסון נאלטרקסון
varenicline chantix champix ורניקלין וארניקלין צ'מפיקס
disulfiram antabuse דיסולפירם דיסולפיראם אנטביוס
donepezil aricept דונפזיל אריספט
memantine namenda ebixa ממנטין ממאנטין אביקסה
rivastigmine ?exelon ריבסטיגמין ריבאסטיגמין אקסלון
galantamine reminyl גלנטמין גלאנטמין רמיניל
levodopa sinemet madopar לבודופה לבודופא ?סינמט
carbidopa lodosyn קרבידופה קרבידופא
ropinirole requip רופינירול רקוויפ
pramipexole mirapex פרמיפקסול סיפרול פראמיפקסול
rasagiline azilect רסגילין אזילקט
entacapone comtan אנטקפון קומטן
cyanocobalamin nascobal ציאנוקובלמין ציאנוקובלאמין
calcitriol rocaltrol קלציטריול קלסיטריול
alfacalcidol onealpha אלפאקלצידול אלפקלצידול
colecalciferol cholecalciferol fultium כולקלציפרול
`.trim().split("\n");

const forms = (name: string) => /[a-z]/.test(name)
  ? [name, `I noted ${name}.`, `${name}s`, name.toUpperCase()]
  // Hebrew has no case. Exercise every prefix and a marked title instead.
  : [name, `רשמתי את ${name}.`, ...[..."והבלמשכ"].map(letter => letter + name), `**${name}**`];

test("medicine catalogue covers distinct substances in both languages", () => {
  expect(new Set(catalogue.map(row => row.split(" ")[0])).size).toBeGreaterThanOrEqual(250);
  for (const row of catalogue) {
    expect(row).toMatch(/^\??[a-z]+ \??[a-z]+ .*?[א-ת]/);
  }
});

// Additional brands and transliterations, independent of the product list.
const aliases = `
פרופציה וזיקר testomax testoviron testogel sustanon טסטומקס טסטווירון טסטובירון סוסטנון
deralin lorivan assival tramadex relert fusid azenil אפיפן
cyclosporine ciclosporin elatrol viepax depalept dopicar dexamol naxyn flixotide
acamoli novimol ibufen artophen zaldiar micropirin enaladex disothiazide normiten cardiloc mercaptizol glucomin toujeo moxyvit ceforal resprim ciproxin ciprodex doxylin rafapen fungimon omepradex laxadin normalax movidip lorastine fenistil sinufed mucolit favoxil elatrolet trazodil xanagis alpralid zodorm ikaclomin femoston estrofem nortylin clonnirit alergyx papaverine
dihydrocodeine
ציקלוספורין דופיקר אטיבן אסיבל קלונופין טיילנול מוטרין סלברקס צלקוקסיב פלאג'יל פוסמקס ולטרקס רוסובסטטין אלבוטרול סינטרואיד דפקוט לקסאפרו אביליפי וויגובי אדלימומב אמביין רלרט דוקסיצילין גלוקופז' אנטאביוז סימבלתא
סיקלוספורין ציפרמיל הלדול דורוג'סיק דורוגסיק טרנדייט אסאקול קלאסיד אריתרוצין מקרוביד ויראד קרינון מיקרוגינון נבידו מטוג'קט פרוטופיק אוברלוי אנטרסטו לבמיר אמוקסיקלב לידוקאין אפינפרין פנילאפרין
מטוקרבמול מתוקרבמול פלוקלוקסצילין איברמקטין רניטידין דקסמתילפנידט
טרסיבה נובולוג זנטק סנוקוט בוסקופן סטרפסילס ניקורט בטאדין
מדיקינט אינטוניב קטפרס טורדול זסטריל קוזאר איזופטין טנורמין אינדרל קורדרון פרוקורלן לובנוקס זוקור טפזול פלונאז דופלק מוביקול דוספטלין סקופודרם מינוצין ספורנוקס וגיפם נקספלנון פרוסקר מדופאר מירפקס רוקלטרול וואןאלפא
פונגימון איקאקלומין
קורטף
אקסדרין דקסדרין קסיזל דולקולקס פלומקס פלובנט אדוויר זנפלקס סודפד דרממין פפסיד דיהידרוקודאין
`.trim().split(/\s+/);
const spellings = new Set([...catalogue.flatMap(row => row.split(" ")), ...aliases]);
for (const language of ["English", "Hebrew"]) {
  test(`${language} names stay local in titles, sentences and inflections`, () => {
    const missed: string[] = [];
    for (const entry of spellings) {
      if (/[a-z]/.test(entry) !== (language === "English")) continue;
      const name = entry.replace(/^\?/, "");
      const expected = !entry.startsWith("?");
      const failures = [];
      for (const text of forms(name)) {
        const flags = [namesMedicine(text), isMedicineTask(text), saysMedicine(text), route(text).own !== undefined];
        if (doseTalk(text) !== null || flags.some(flag => flag !== expected)) failures.push(text);
      }
      const question = language === "English" ? `When do I take ${name}?` : `מתי לקחת ${name}?`;
      if (doseTalk(question) !== (expected ? "dose" : null)) failures.push(question);
      if (failures.length) missed.push(`${name} (${failures.join(", ")})`);
    }
    expect(missed).toEqual([]);
  }, 30_000);
}
for (const text of ["I took two tramadex", "Should I take another assival"]) {
  test(`Israeli brand stays in local dose handling — ${text}`, () => {
    expect(namesMedicine(text)).toBe(true);
    expect(doseTalk(text)).toBe("dose");
    expect(route(text).own).toBeDefined();
  });
}

test("known EpiPen overlaps with the Hebrew word for epiphany and a rare first name", () => {
  expect(["אפיפניה", "אפיפניו"].map(text => namesMedicine(text))).toEqual([true, true]);
});

// Each topic appears as a task and in a sentence. Include the deliberately
// ambiguous words, similar prefixes, people, places, food and companies.
const subjects = [
  ["the lithium battery|Yaz|Yasmin|Ella|Plan B|Rennie|the relief map|the Selenium project|the war film|the waterfront|the metalwork|the metric system|the metro timetable|the methane report|the methyl group|the alphabet|the Alpine route|the Levant|the lever|the level crossing|the apex|the API design|the apple orchard|the apricot harvest|the caravan|the carbon footprint|the captain|the cathedral|the catalogue|the calendar|the calculator|the solar panels|the solitaire game|the soloist|the cinema|the cinnamon rolls|the cranberry cake|the clinical archive|the clock tower|the clothing drive|the Dublin office|the digital camera|the dining room|the evergreen tree|the express train|the festival|the floor plan|the gallery|the galaxy|the greenhouse|the hydrangeas|the iceberg|the laundry room|the linen closet|the local library|the London office|the Madrid flight|the Melbourne office|the Michelin guide|the Microsoft account|the mineral collection|the Montreal hotel|the orange grove|the Oxford trip|the parking permit|the peninsula|the photography class|the postal code|the product launch|the railway|the recipe book|the Roman ruins|the salmon salad|the solar system|the tennis court|the topography|the travel budget|the ventilation system|the Vienna trip|the winter garden|the actor|the program|the clarinet|the Detroit office|the albacore|the guacamole|the mainspring|the amaryllis|the circuit diagram|the concordance|the clarity of the photo|the baccalaureate",
    (s: string) => [`Read about ${s}`, `I saved a note about ${s}.`]],
  ["סוללת ליתיום|יסמין|יאז|יום וליום|רסיטל|פריזמה|נוקטורנו|מירו|קפרה|צפורים|וורשה|ורדים|ורד|וואפל|ורמוט|אפיק|אפיקים|אפליקציה|אפרסקים|אפרת|אפריקה|מטרו|מטרונום|מטוס|מטבח|מתיל|מתכת|מתן|מתי|מתמטיקה|לביבות|לבנון|לבן|לבנה|לבנדר|לונדון|לוד|ליאת|ליאור|לימון|לימודים|אלון|אלעד|אלכס|אלי|אמיר|אמסטרדם|ארמון|ארגנטינה|באר שבע|ברצלונה|ברוקולי|גזר|גלידה|דובדבנים|דניאל|הרצליה|זיתים|חיפה|טבריה|טירונות|ירושלים|כלניות|כרמיאל|מדריד|מנגו|נורווגיה|סינמטק|סלט|סלמון|עגבניות|פסטה|פריז|פרחים|צפת|קולנוע|קונצרט|קריית שמונה|רמת גן|שוקולד|תל אביב|תמר|הטרגדיה|המוסיקה|האמריקאים|הפרי|המדרון|אדלייד|וורדים|האפיק|במטבח|ללביבות|ממדריד|שבפריז|כלימון",
    (s: string) => [`לקרוא על ${s}`, `מצאתי כתבה על ${s}.`]],
] as const;

for (const [topics, examples] of subjects) {
  test(`ordinary titles and sentences around ${topics.split("|")[0]}`, () => {
    const texts = topics.split("|").flatMap(examples);
    expect(new Set(texts).size).toBeGreaterThanOrEqual(150);
    for (const text of texts) {
      expect([text, namesMedicine(text), isMedicineTask(text), saysMedicine(text), doseTalk(text), route(text)])
        .toEqual([text, false, false, false, null, { ask: text }]);
    }
  });
}

function expectLocalMedicine(text: string, talk: "dose" | null = null) {
  expect([text, namesMedicine(text), isMedicineTask(text), saysMedicine(text), doseTalk(text), route(text).own !== undefined])
    .toEqual([text, true, true, true, talk, true]);
}

for (const text of [
  "testosterone gel", "testosterone shot", "Take testosterone", "my testosterone",
  "ג'ל טסטוסטרון", "מדבקת טסטוסטרון", "זריקת טסטוסטרון",
]) {
  test(`testosterone stays local — ${text}`, () => expectLocalMedicine(text));
}

for (const text of ["When should I take testosterone?", "מתי לקחת טסטוסטרון?"]) {
  test(`testosterone timing stays local — ${text}`, () => expectLocalMedicine(text, "dose"));
}

test("accepted overlaps include testosterone in lessons and books and the city Amarillo", () => {
  for (const text of [
    "Review the chapter on testosterone.", "Our biology class discussed testosterone today.",
    "לקרוא על טסטוסטרון בספר הביולוגיה", "למדנו על תפקיד הטסטוסטרון בגוף.",
    "המלון באמרילו קרוב לפארק.",
  ]) expectLocalMedicine(text);
});

test("patch and capsule still identify medicine without the English Exelon brand", () => {
  for (const text of ["patch", "capsule", "exelon patch", "exelon capsule", "rivastigmine", "אקסלון"]) {
    expectLocalMedicine(text);
  }
});

test("power bills, work and film descriptions stay outside the medicine list", () => {
  const examples = [
    "Pay my Exelon bill", "I checked the monthly Exelon power bill.",
    "לבחור פרופסיה מתאימה", "היא מצאה פרופסיה מעניינת.",
    "להשוות בין פרופסיות", "דיברנו על פרופסיות חדשות.",
    "הכתב הגיע וסיקר את המשחק.", "הוא נסע וסיקר את הכנס.",
    "ביקרנו וסיקרנו את התערוכה.", "נסענו וסיקרנו את האירוע.",
    "לתכנן צילום סינמטי", "לסרט יש סגנון סינמטי.",
  ];
  for (const text of examples) {
    expect([text, namesMedicine(text), isMedicineTask(text), saysMedicine(text), doseTalk(text), route(text)])
      .toEqual([text, false, false, false, null, { ask: text }]);
  }
});

test("professions and cinematic descriptions stay ordinary with Hebrew prefixes", () => {
  const ordinary = [
    "בחרתי פרופסיה חדשה.", "קראתי על הפרופסיה הזאת.", "לעבוד בפרופסיה אחרת",
    "יש הרבה פרופסיות בתחום.", "לכתוב על הפרופסיות השונות", "הצטרפתי לכנס לפרופסיות חופשיות.",
    "לצלם סרטון סינמטי", "אהבתי את המראה הסינמטי.", "העיצוב הפך לסינמטי יותר.",
    "לקרוא על פנדול", "לנסוע לסיקס פלאגס", "Meet Pramin", "Fix the attent typo", "לבדוק את האליבי", "לטייל ליד הסנה", "לתלות פוסטר", "חלקי חילוף לסיקס",
    "Read about Senna", "Meet at Nocturno", "Review the Attent Media brief", "Compare Clonex prints",
  ];
  for (const word of ["פרופסיה", "פרופסיות", "סינמטי"]) {
    for (const prefix of ["", ..."והבלמשכ", "וב", "של", "מה", "ול"]) ordinary.push(prefix + word);
  }
  for (const text of ordinary) {
    expect([text, namesMedicine(text), isMedicineTask(text), saysMedicine(text), doseTalk(text), route(text)])
      .toEqual([text, false, false, false, null, { ask: text }]);
  }
});

test("shared prefixes keep the flat stem search, including embedded and overlapping stems", () => {
  const stems = DOSE_NAMES.map((name) => /^[a-zא-ת]*/.exec(name.slice(0, -1))![0]);
  const flat = new RegExp(stems.join("|"));
  const different: string[] = [];
  const check = (text: string) => {
    if (flat.test(text) !== brandStem.test(text)) different.push(text);
  };
  // A substring search alone cannot detect losing a stem that contains another.
  const exact = new RegExp(`^(?:${brandStem.source})$`);
  const expected = new Set(stems);
  expect(expected.size).toBe(1823);
  for (const stem of expected) {
    expect([stem, exact.test(stem)]).toEqual([stem, true]);
    const cut = stem.slice(0, -1);
    expect([cut, exact.test(cut)]).toEqual([cut, expected.has(cut)]);
    check(cut);
  }
  for (const word of new Set([...DOSE_NAMES, ...stems, ...Array.from(spellings, s => s.replace(/^\?/, ""))])) {
    const letters = /[א-ת]/.test(word) ? "אב" : "xy";
    for (const text of [word, word + letters, letters + word, letters + word + letters, word.toUpperCase()]) check(text);
    for (const prefix of "והבלמשכ") check(prefix + word);
  }
  for (const [topics, examples] of subjects) topics.split("|").flatMap(examples).forEach(check);
  // Reuse the independent ordinary lists without importing their test registrations.
  const lists = readFileSync(join(import.meta.dir, "../../../../tests/unit/wave-dose-lists.test.ts"), "utf8");
  const ordinary = new Set<string>();
  for (const match of lists.matchAll(/ORDINARY(?: = |\.push\(\.\.\.)list\(`([^`]+)`/g)) {
    for (const line of match[1].trim().split("\n")) if (line.trim()) ordinary.add(line.trim());
  }
  expect(ordinary.size).toBe(378);
  ordinary.forEach(check);
  expect(different).toEqual([]);
});
