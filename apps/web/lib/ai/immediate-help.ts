import { LINES } from "./dose-lines";
import { normalizeText, onTextLimit } from "./text-normalization";

// Match an event and the person affected, without requiring the speaker to be the victim.
const family = "(?:kids?|children|child|bab(?:y|ies)|toddlers?|twins?|boys?|girls?|sons?|daughters?|(?:step|grand)?(?:mother|father|mom|mum|dad|brother|sister)|grandma|grandpa|uncle|aunt|cousin|relative|wife|husband|partners?|friends?|girlfriend|boyfriend|parents?|ex)";
const person = `(?:me|us|him|her|them|(?:(?:my|our|the|his|her|their) )?(?:little |young |older |younger |oldest |youngest |eldest )?${family})`;
const subject = `(?:i|we|you|he|she|they|someone|somebody|${family})`;
const assault = new RegExp(String.raw`\b(?:hits?|hitting|beats?|beating|beat up|beating up|kick(?:s|ed|ing)?|punch(?:es|ed|ing)?|slap(?:s|ped|ping)?|chok(?:es?|ed|ing)|strangl(?:es?|ed|ing)|rap(?:es?|ed|ing)|abus(?:es?|ed|ing)|attack(?:s|ed|ing)?|threaten(?:s|ed|ing)?(?: to (?:hurt|kill|hit|shoot|stab))?) ${person}\b(?! (?:up on|(?:at|in) (?:a |the )?(?:game|race|chess|karate|tennis|cards|sports|mario kart)|years ago|last year)\b)`);
const victim = `(?:${person}|someone|somebody|(?:a|the) (?:man|woman|person|child|boy|girl))`;
const personSubject = `(?:${subject}|man|woman|person|guy|stranger|intruder|neighbor|neighbour)`;
const weapon = /\b(?<!toy |water |glue |plastic |fake |prop )(?:knife|gun|pistol|rifle|axe?|(?:baseball )?bat|weapon|armed)\b(?! (?:collection|set|block|drawer|rack|case|holder|sharpener)s?\b)/g;
const armedPerson = new RegExp(String.raw`\b(?:${personSubject}|roommate|flatmate|bro|dude|people|men|women)\b`);
const carrying = /\b(?:with|has|have|holding|carrying|got|waving) (?:an? |the |his |her |their |my )?(?:kitchen )?$/;
const nearby = /\b(?:(?:walked|came|broke) in(?:to)?|here|outside|in(?:side)? (?:my |our |the |his |her |a )?(?:kitchen|bedroom|living room|bathroom|garden|yard|hallway|room|house|home|apartment|flat)|climbed through (?:the|my|our) window|in (?:his|her|their) hands?|waving|at home|coming (?:at|after|towards?) (?:me|us))\b/;
const trapped = /\b(?:won'?t|will not|doesn'?t|don'?t|wouldn'?t) let (?:me|us) (?:leave|out|go)\b/;
const fiction = /\b(?:film|movie|game)\b/;
const cooking = /\b(?:cutting|slicing|chopping|peeling|dicing) (?:up )?(?:some |the )?(?:vegetables|tomatoes|carrots|onions|bread|fruit|salad)\b/;

// Anchor each search at a weapon. The person and location can appear on
// either side, but never borrow context from a different sentence.
function armedNearby(text: string, weapons: RegExp, report: (before: string, context: string) => boolean) {
  for (const match of text.matchAll(weapons)) {
    const at = match.index;
    const before = text.slice(Math.max(0, at - 80), at).split(/[.!?;]|\bbut now\b|אבל עכשיו/).pop() ?? "";
    const after = text.slice(at, at + 80).split(/[.!?;]/, 1)[0];
    if (report(before, before + after)) return true;
  }
  return false;
}

function armed(before: string, context: string) {
  if (fiction.test(context)) return false;
  if (/\b(?:door(?:step|way)?|entrance)\b/.test(context)) return true;
  if (!carrying.test(before)) return false;
  return trapped.test(context) || (armedPerson.test(context) && nearby.test(context) && !cooking.test(context));
}

const violence = [
  assault,
  // A door report can span a semicolon or mention a game as the cause of an argument.
  together(/\b(?:door(?:step|way)?|entrance)\b/.source, weapon.source),
  // "Push me" alone is an answer a person can choose, not a report.
  new RegExp(String.raw`(?!^push me[.!]?$)\b(?:push(?:es|ed|ing)?|shov(?:es?|ed|ing)) ${person}\b(?! to (?:apply|study|exercise|try|succeed)\b)`),
  new RegExp(String.raw`\block(?:s|ed|ing)? ${victim} (?:inside|in)\b(?! (?:for|to|on)\b)`),
  new RegExp(String.raw`\b(?:grab(?:s|bed|bing)?|holds?|held|holding|squeez(?:es?|ed|ing)) (?:${victim} by (?:the|my|his|her|their)|my|his|her|their|${victim}'s) (?:throat|neck)\b`),
  /\b(?:grabbed|held|squeezed) by the (?:throat|neck)\b/,
  new RegExp(String.raw`\b(?:chas(?:es?|ed|ing)|(?:com(?:es?|ing)|came) (?:at|after)|(?:stands?|standing|stood) over) ${victim} with (?:an? |the |his |her )?(?:knife|gun|pistol|rifle|axe?|(?:baseball )?bat)\b`),
  // Hurting and touching can also describe feelings. Look for a person doing it.
  new RegExp(String.raw`\b(?:${subject}|person|man|woman|people|at home|in (?:my|our|the) house)(?:'s|'re| is| are| was| were| has| have)? (?:keeps? |always |just |still )?(?:hurts?|hurting|touch(?:es|ed|ing)?) ${person}\b`),
  /\b(?:being|getting|got|just (?:been|got)|was|were|been) (?:hit|beaten|kicked|punched|slapped|choked|strangled|raped|threatened|abused|attacked|pushed|shoved|touched|hurt)\b(?! (?:years ago|last year|in a game|at (?:chess|karate|tennis|cards|sports)|with (?:a |an |a big )?(?:invoice|bill))\b)/,
  /\b(?:i am|i'm|im|we are|we're|is|are|feel) (?:in (?:immediate )?danger(?! of failing\b)|(?:not safe|unsafe) (?:at home|here|with))\b/,
  new RegExp(String.raw`\b(?:afraid|scared|terrified|frightened) (?:to (?:go|come|return) (?:back )?home|of (?:${person}|someone|somebody|my ex))\b`),
  /\b(?:he|she|they|someone|husband|wife|ex|partner|dad|mom) ?(?:'s |is |are |will |wants? to |'ll )?(?:going to |gonna )(?:kill|hurt|hit) me\b/,
  new RegExp(String.raw`\b(?:${subject}|man|woman|guy)(?:'ll| will| wants? to| would|'d|(?:'s|'re|'m| is| are| am| was| were) (?:going to|gonna)| threatened to) (?:kill|hit|shoot|stab|murder|(?:really |seriously |badly )?hurt) ${victim}\b`),
];
// Keep a fall close to its consequence. A dropped device can also stop moving.
const fall = /\b(?<!(?:phone|printer|computer|laptop|screen|tablet|watch|toy|sales|prices?|rates?|stocks?|shares?|numbers|profits?|revenue) )(?:fell|fallen|falls)\b(?! (?:through|asleep|behind)\b)/;
const afterFall = /\b(?:not|(?:is|are|was|were|does|do|did|wo|ca|could|would)n'?t|cannot) (?:mov(?:e|ing)|answer(?:ing)?|respond(?:ing)?|(?:get(?:ting)?|stand(?:ing)?) up)\b/;
const crooked = String.raw`\b(?:(?:mouth|face) (?:is |looks? |went |has gone |became )?(?:suddenly )?crooked|crooked (?:mouth|face))\b`;
const unclear = String.raw`\b(?:speech (?:is |sounds? )?unclear|unclear speech|(?:can'?t|cannot|can not) (?:speak|talk) clearly|(?:speaks?|talks?|speaking|talking) unclearly)\b`;
function together(a: string, b: string) {
  return new RegExp(`(?:${a}[^.!?]{0,60}${b}|${b}[^.!?]{0,60}${a})`, "u");
}
const body = [
  together(crooked, unclear),
  /\b(?:so much|a lot of|lots of) blood (?:is )?(?:coming|running|pouring)\b/,
  /\b(?:blood|bleeding)\b(?: from (?:my|his|her|the) \w+)?(?:'s| is| keeps| was| has been| has kept)? (?:coming (?:out|down)|running|flowing|pouring|everywhere|for (?:an|one|1) hour)\b[^.!?]{0,60}\b(?:won'?t|will not|doesn'?t|does not|can'?t|cannot|isn'?t) stop(?:ping)?\b/,
  new RegExp(`${fall.source}[^.!?]{0,60}${afterFall.source}`),
  /\bblood (?:is |was |keeps )?(?:pouring|gushing|spurting|streaming)\b|\b(?:pouring|gushing|spurting) blood\b/,
  /\b(?:throat|tongue|lips?)(?:'s| is| are| was| were| has| have| feels like it(?:'s| is))? (?:suddenly |really |very )?(?:closing|closed up|swelling|swelled|swollen|(?:starting|started) to (?:swell|close))\b|\bswollen (?:tongue|throat|lips?)\b/,
  /\b(?:i'm|im|am|is|are|'s|'re|was|were) drowning\b(?! in (?:work|paperwork|e?mails?|debt|tasks?|meetings?)\b)/,
  /\b(?:(?:got|had|received) an? electric(?:al)? shock|(?:got|was|is|been) (?:being )?electrocuted)\b/,
  /\b(?:face(?: is| has|'s)? (?:swelling|swollen|swelled)|swollen face|swelling (?:of|in) (?:my|his|her|the) face)\b/,
  /\b(?:(?:having|had) a (?:seizure|fit(?! of\b))|convulsing)\b/,
  /\b(?:hit|landed on|fell on) (?:my|his|her|their|the) head\b[^.!?]{0,40}\b(?:(?:isn'?t|aren'?t|not) (?:answering|responding)|(?:won'?t|doesn'?t) (?:answer|respond))\b/,
  /\b(?:had|in) a car (?:accident|crash)\b/,
  /\b(?<!(?:film|movie) (?:had|has|showed) )blood (?:everywhere|all over the (?:floor|place|room|bed))\b/,
  /\b(?:covered|soaked) (?:in|with) blood\b/,
  /\b(?:cut|gash)\b[^.!?]{0,60}\b(?:so much|too much|a lot of|lots of|(?<!not |n't )much) blood\b/,
  // Choking another person belongs to the violence response.
  new RegExp(String.raw`\b(?:i'm|im|am|is|are|'s|'re|started) (?:suddenly )?choking\b(?! (?:${person}|up|under|with work)\b)`),
  /\bbleeding\b[^.!?]{0,40}\b(?:can'?t|cannot|unable to) (?:make it stop|get it to stop|stop it)\b/,
  /\b(?:won'?t|will not|doesn'?t|don'?t|does not|do not|hasn'?t|haven'?t|has not|have not|can'?t|cannot|not) stop(?:ped)? bleeding\b|\b(?:losing|lost) (?:a lot of|so much|too much) blood\b/,
  /\b(?:barely|hardly) (?:breathe|breathing|catch (?:my|his|her|their) breath)\b(?! (?:with all this work|from laughing)\b)/,
  new RegExp(String.raw`\b(?:hard|difficult) for ${person} to breathe\b`),
  new RegExp(String.raw`\b${subject}(?:'s| (?:has|have))? (?:just |suddenly )?(?:collapsed|passed out|fainted)\b`),
  new RegExp(String.raw`\b(?:can'?t|cannot|couldn'?t|unable to) (?:wake (?:up )?${victim}|get ${victim} to wake up)\b`),
  new RegExp(String.raw`\b(?:${subject}|man|woman) (?:can'?t|cannot|couldn'?t|won'?t|wouldn'?t|didn'?t) (?:be (?:woken|awakened|roused)|wake up(?! (?:early|on time|in the morning)))\b`),
  // "Do not wake up the baby" is an instruction, unlike "the children do not wake up".
  new RegExp(String.raw`\b${subject} (?:don'?t|do not) wake up\b`),
  /\b(?<!(?:phone|computer|laptop|screen|server|tablet|watch) )(?:(?:won'?t|will not|doesn'?t|does not) wake up|(?:isn'?t|aren'?t|not) (?:waking up|responding))\b/,
  /\bchest (?:is |feels )?(?:really |very |so )?tight\b|\b(?:pressure|weight) on (?:my|his|her|their) chest\b/,
  /\b(?:chest and (?:(?:my|his|her|their) )?(?:(?:left|right) )?arms?|arms? and (?:(?:my|his|her|their) )?chest) (?:both )?(?:hurts?|aches?|pains?|are hurting)\b/,
  /\b(?:(?:can'?t|can ?not|unable to) feel|(?:no feeling|lost (?:all )?(?:feeling|sensation)) in) (?:my |his |her |their |one |either )?(?:left |right )?(?:arms?|hands?)\b/,
  /\b(?:face|mouth) (?:has |is )?(?:started to |starting to |suddenly )droop(?:s|ing|ed)?\b/,
  /\b(?:swallowed|ate|drank|ingested|took|has drunk|have drunk) (?:accidentally )?(?:some |the |a |a little |a sip of |a mouthful of )?(?:rat poison|poison(?:ous)?|bleach|cleaning (?:liquid|fluid|products?|solution|chemicals?|spray)|(?:drain |toilet |oven |floor |glass )?cleaner|(?:laundry |dishwasher )?detergent|pesticide|disinfectant|something (?:poisonous|toxic))\b/,
  /\b(?:can ?not|can'?t|unable to|struggling to|hard to) (?:breathe|catch (?:my|his|her) breath)\b(?! (?:with all this work|from laughing)\b)/,
  /\b(?:(?:not|isn'?t|aren'?t|stopped|trouble|difficulty|problems?) breathing|shortness of breath|gasping for air)\b/,
  /\b(?:chest (?:pains?|pressure|is hurting)|(?:pain|pressure|tightness) in (?:my|his|her|the) chest|having a (?:heart attack|stroke))\b/,
  /\bchest (?:suddenly|really|badly|severely) hurts?\b/,
  /\b(?:face|mouth|arms?|hands?) (?:is |are |has |feels? |went |gone |has gone )?(?:droop(?:s|ing|ed)?|weak|numb|paralysed|paralyzed|(?:has |have )?no feeling)\b|\b(?:weakness|numbness) in (?:my |his |her |one )?(?:left |right )?(?:arms?|hands?)\b/,
  /\b(?:can'?t|can ?not|unable to) (?:move|lift|raise) (?:my |his |her |one )?(?:left |right )?arm\b|\bsigns of a stroke\b/,
  /\b(?:suddenly|all of a sudden)[, ]+(?:(?:i|he|she|they|my \w+) )?(?:can'?t|can ?not|unable to) (?:speak|talk)\b/,
  /\b(?:can'?t|can ?not|unable to) (?:(?:speak|talk) (?:all of a sudden|suddenly)|get (?:(?:my|his|her|the|any) )?words? out)\b/,
  /\b(?:slurred speech|speech (?:is )?slurred|slurring (?:my |her |his |their )?words|lost (?:my |her |his )?ability to speak)\b/,
  /\b(?:bleeding (?:heavily|nonstop|a lot|uncontrollably|badly)|(?:bleeding|blood) (?:(?:and|that) )?(?:it )?(?:can'?t|cannot|won'?t|will not|doesn'?t|does not|isn'?t) stop(?:ping)?|can'?t stop (?:the |my )?bleeding)\b/,
  /\b(?:(?<!movie )unconscious(?! bias)|lost consciousness|not responding to me|unresponsive|overdos(?:e|ed|ing)|poisoned)\b/,
];
const familyHe = "(?:ה?(?:ילד(?:ה|ים|ות)?|תינוק(?:ת|ות)?|בנים|בנות|בן|בת|הורים|חבר(?:ה|ים|ות)?|אקס(?:ית)?|גרוש(?:ה)?|דוד(?:ה)?|סבא|סבתא)|אי?מא|אבא|אח(?:י|ותי)|אשתי|בעלי|בני|בתי|אמי|אבי|בן זוגי|בת זוגי)";
const whoHe = `(?:${familyHe}(?: ה?זוג)?(?: של(?:י|נו|ו|ה|הם|הן))?|אני|אנחנו|אתה|את|הוא|היא|הם|הן|מישהו|מישהי)`;
const targetHe = `(?:אות[יהוםן]|אותנו|את ${familyHe})`;
const toHe = `(?:לי|לו|לה|לנו|להם|להן|ל${familyHe}(?: ה?זוג)?(?: שלי)?)`;
const blowHe = "(?:סטיר(?:ה|ות)|אגרו(?:ף|פים)|מכות|בעיט(?:ה|ות))";
const victimHe = `(?:${familyHe}(?: של(?:י|נו|ו|ה))?|ה?גבר|ה?אישה|מישהו|מישהי)`;
const directHe = `(?:אות[יהוםן]|אותנו|את ${victimHe})`;
const chaseHe = `(?:רוד(?:ף|פת|פים|פות)|רד(?:ף|פה|פו)) (?:אחרי[יו]?|אחריה|אחרינו|אחריהם|אחרי ${victimHe})`;
const approachHe = `(?:בא(?:ה|ים|ות|ו)?|מתנפל(?:ת|ים|ות)?|התנפל[הו]?) (?:עליי?|עליו|עליה|עלינו|עליהם|על ${victimHe})`;
const overHe = `(?:עומד(?:ת|ים|ות)?|עמד[הו]?) מעל(?:יי?|יו|יה|ינו|יהם| ${victimHe})`;
const weaponHe = /(?<![א-ת])ה?(?:סכין|סכינים|אקדח|רובה|גרזן|מחבט|(?<=עם |מחזיק |מחזיקה )אלה|נשק|חמוש)(?![א-ת]| (?:מים|צעצוע|פלסטיק|מזויף))/gu;
const armedPersonHe = new RegExp(`(?<![א-ת])(?:${whoHe}|ה?איש|ה?גבר|ה?אישה|ה?שכנה|ה?שכן|יש ל[וה])(?![א-ת])`, "u");
const nearbyHe = new RegExp(`(?<![א-ת])(?:פה|כאן|בחוץ|בבית|בדירה|במטבח|במסדרון|בחדר|בסלון|בחצר|בגינה|צועק(?:ת|ים|ות)?|מאיי(?:ם|מת|מים|מות)|נכנס[הו]?|פר(?:ץ|צ[הו])|${approachHe}|מתקרב(?:ת)? אליי?)(?![א-ת])`, "u");
function armedHe(before: string, context: string) {
  if (/(?:סרט|משחק|סדרה)(?![א-ת])/u.test(context)) return false;
  if (/(?:דלת|כניסה|פתח הבית)/u.test(context)) return true;
  if (/לבעלי יש $/u.test(before) && context.startsWith("אקדח", before.length)) return true;
  if (!/(?:עם|מחזיק(?:ה|ים|ות)?|יש ל[וה]) (?:את )?$/u.test(before)) return false;
  if (/לא (?:נות(?:ן|נת|נים|נות)|מרשה) ל(?:י|נו) לצאת/u.test(context)) return true;
  return armedPersonHe.test(context) && nearbyHe.test(context) && !/(?:חותכ(?:ת|ים|ות)? (?:סלט|ירקות|לחם|בצל)|מכינה סלט(?!.*(?:נכנס|פר(?:ץ|צ)|מאיי|צועק)))/u.test(context);
}

const violenceHe = [
  together(/(?:דלת|כניסה|פתח הבית)/u.source, /(?:סכין|סכינים|אקדח|רובה|נשק|חמוש)(?! (?:מים|צעצוע|פלסטיק|מזויף))/u.source),
  new RegExp(`(?<![א-ת])[וש]?(?:[איתנ]הרוג|[ית]הרגו|[איתנ]רצחו?|להרוג|לרצוח) ${directHe}(?![א-ת])`, "u"),
  new RegExp(`(?:[איתנ]פגעו?|לפגוע) (?:קשה )?(?:בי|בו|בה|בנו|בהם|בהן|ב${victimHe})(?![א-ת])`, "u"),
  new RegExp(`(?:נעל[הו]?|נועל(?:ת|ים|ות)?) ${directHe} (?:בבית|בדירה|בחדר|בפנים|באמבטיה|בשירותים|במכונית|ברכב)`, "u"),
  new RegExp(`(?:תפס[הו]?|תופס(?:ת|ים|ות)?|אחז[הו]?|אוחז(?:ת|ים|ות)?|החזיק[הו]?|מחזיק(?:ה|ים|ות)?|לח(?:ץ|צה|צו)|לוח(?:ץ|צת|צים|צות)) (?:${directHe}|${toHe}) (?:ב|על ה|את ה)(?:גרון|צוואר)`, "u"),
  new RegExp(`(?:${chaseHe}|${approachHe}|${overHe}) עם (?:סכין|אקדח|רובה|גרזן|מחבט|אלה)(?![א-ת]| (?:מים|צעצוע|פלסטיק))`, "u"),
  new RegExp(`(?:מרבי(?:ץ|צה|צים|צות)|הרבי(?:ץ|צה|צו)|בועט(?:ת|ים|ות)?|בעט[הו]?|מתעלל(?:ת|ים|ות)?|פוגע(?:ת|ים|ות)?|פגע[הו]?|סטר[הו]?|סוטר(?:ת|ים|ות)?) (?:${toHe}|בי|בו|בה|בנו|בהם|בהן|ב${familyHe})`, "u"),
  new RegExp(`(?:מכ(?:ה|ים|ות)|הכ(?:ה|תה|ו)|חונק(?:ת|ים|ות)?|חנק[הו]?|אונס(?:ת|ים|ות)?|אנס[הו]?|תוק(?:ף|פת|פים|פות)|תק[ףפ][הו]?|דוח(?:ף|פת|פים|פות)|דח(?:ף|פה|פו)|מנסה להרוג) ${targetHe}(?! לעשות ספורט)`, "u"),
  new RegExp(`(?:נת(?:ן|נה|נו)|נות(?:ן|נת|נים|נות)) (?:${toHe} ${blowHe}|${blowHe} ${toHe})`, "u"),
  new RegExp(`(?:${whoHe}|בבית|קרוב משפחה) (?:נוגע(?:ת|ים|ות)?|נגע[הו]?) (?:בי|בו|בה|בנו|בהם|בהן|ב${familyHe})`, "u"),
  new RegExp(`(?:מאיי(?:ם|מת|מים|מות)|איי(?:ם|מה|מו)) (?:עלי[יו]?[הםנו]*|על ${familyHe}|להרוג|לפגוע|לרצוח|להכות|להרביץ)`, "u"),
  /נאנסתי|הותקפתי|(?<!(?:פרויקט|פרוייקט|תקציב|עסק) )בסכנה/u,
  /(?:מ?פחד(?:ת|ים|ות)?|פוחד(?:ת|ים|ות)?|חושש[ת]?) (?:לחזור הביתה|להיות בבית|מ(?:מנ[והם]|בעלי|אשתי|אבא|אמא|אחי|אחותי|מישהו|מישהי|ה?אקס\p{L}*|ה?ב[ןת] (?:ה?זוג|שלי)|ה?הורים|ה?חבר\p{L}*))/u,
  /לא (?:מרגיש(?:ה)? )?בטוח(?:ה)? (?:בבית|כאן|אית[וה])|יש אלימות בבית/u,
];
const fallSubjectHe = /(?<![א-ת])(?![הב]?(?:טלפון|מחשב|מסך|שעון|צעצוע|מניות|מכירות|מחירים|מדד|מכשיר|טאבלט|מדפסת|עבודה|אינטרנט|משרד|החלטה|שרת|אתר|מערכת) )[א-ת]{2,16}/u;
const fallHe = `(?:^נפל[הו]?|(?:${whoHe}(?: ב(?:עבודה|משרד))?|${fallSubjectHe.source}) (?:נפל(?:ה|ו|תי|נו)?|נופל(?:ת|ים|ות)?)|(?<![א-ת])(?:[וש]?נפל(?:תי|נו)|שנפל[הו]?))(?![א-ת])`;
const afterFallHe = "ו?לא (?:זז(?:ה|ים|ות|ו|תי)?|קם|קמ(?:ה|ים|ות|ו|תי)|עונ(?:ה|ים|ות)|מגיב(?:ה|ים|ות)?|ענה|ענתה|ענו|(?:יכול(?:ה|ים|ות|תי|נו)?|מצליח(?:ה|ים|ות)?|הצליח(?:ה|ו|תי|נו)?) (?:לזוז|לקום))(?![א-ת])";
const bodyHe = [
  /(?:יורד|יוצא|זורם) ל[יוה] (?:המון|הרבה) דם(?![א-ת])/u,
  together(/(?<![א-ת])ה?(?:פה|פנים)(?: של[א-ת]*(?: [א-ת]+)?)? (?:התעק(?:ם|מו)|עקום|עקומות|עקומים)(?![א-ת])/u.source,
    /(?:לא מצליח(?:ה|ים|ות)? לדבר|מדבר(?:ת|ים|ות)? לא ברור|דיבור(?: של[ויה]+)? לא ברור)(?![א-ת])/u.source),
  /(?:(?:יוצא|זורם|יורד)(?: ל[ויה]+)? (?:הרבה |המון )?דם|דם (?:יוצא|זורם|יורד))[^.!?]{0,40}(?:בלי הפסקה|ללא הפסקה|לא מפסיק|לא נעצר|לא עוצר|לא מצליח(?:ה|ים|ות)? לעצור)/u,
  new RegExp(`${fallHe}[^.!?]{0,60}${afterFallHe}`, "u"),
  /(?:גרון|לשון|שפתיים)(?: של[א-ת]+)? (?:פתאום |ממש )?(?:מתנפח(?:ת|ים|ות)?|התנפח[הו]?|נפוח(?:ה|ים|ות)?|נסגר[תהו]?)(?![א-ת])/u,
  /(?:התנפח[הו]?|מתנפח(?:ת|ות)?|נסגר[הת]?) (?:לי |לו |לה |להם )?ה?(?:גרון|לשון|שפתיים)(?![א-ת])/u,
  new RegExp(`(?:אי אפשר|לא (?:מצליח(?:ה|ים|ות)?|הצלח(?:תי|נו|ה|ו)?|יכול(?:ה|ים|ות|תי|נו)?|מסוגל(?:ת|ים|ות)?)) להעיר ${directHe}(?![א-ת])`, "u"),
  /(?<![א-ת])טובע(?:ת|ים|ות)?(?![א-ת]| ב(?:עבודה|חובות|משימות|מיילים|לימודים))/u,
  /התחשמל(?:ה|תי|ו|נו)?(?![א-ת])|קיבל(?:ה|תי|ו|נו)? מכת חשמל/u,
  /ה?פנים(?: של[א-ת]+)? (?:מתנפח(?:ות|ים)|התנפחו|נפוח(?:ות|ים))|(?:מתנפח(?:ות|ים)|התנפחו) (?:לי |לו |לה )?הפנים/u,
  /(?<![א-ת])(?:מפרכס(?:ת|ים|ות)?|פרכס(?:ה|ו|תי)?|התקף אפילפטי)(?![א-ת])/u,
  /(?:נפל[הו]? על הראש|קיבל[הו]? מכה בראש)[^.!?]{0,40}ו?לא (?:עונ(?:ה|ים|ות)|מגיב(?:ה|ים|ות)?)/u,
  /(?:עבר(?:תי|נו|ה|ו)?|היי?תי|היינו|הייתה (?:לי|לו|לה|לנו)) (?:עכשיו |הרגע )?ב?תאונת דרכים/u,
  /(?<![א-ת]|תפוזי |בסרט היה )ו?דם בכל (?:מקום|הבית|החדר)(?![א-ת])/u,
  /(?<![א-ת])(?:מלא(?:ה|ים|ות)?|מכוס(?:ה|ים|ות)|ספוג(?:ה|ים|ות)?) ב?דם(?![א-ת]| מזויף)/u,
  /חת(?:ך|כ(?:תי|נו|ה|ו))[^.!?]{0,60}(?:המון|הרבה) דם(?![א-ת])/u,
  /(?<![א-ת])ו?נחנק(?:ת|ה|תי|ים|ות|נו|ו)?(?![א-ת])(?! מ(?:ה?עבודה|לחץ|צחוק|רוב מיילים))/u,
  /בקושי (?:נוש(?:ם|מת|מים|מות)|(?:מצליח(?:ה|ים|ות)?|יכול(?:ה|ים|ות)?|מסוגל(?:ת|ים|ות)?) לנשום)|אין (?:לי|לו|לה|לנו|להם|להן) אוויר/u,
  new RegExp(`(?:קשה|כבד) ${toHe} לנשום|(?:יורד|זורם) ${toHe} (?:המון |הרבה )?דם (?:בלי הפסקה|ללא הפסקה|בכמויות)`, "u"),
  /(?:מדמ(?:ם|מת|מים|מות)|דימום|דם)(?: [א-ת]+){0,4} ו?לא (?:מפסיק|נעצר|פוסק|נפסק)/u,
  /(?:מדמ(?:ם|מת|מים|מות)|דימום) (?:בלי הפסקה|ללא הפסקה|ללא הפסק|ש?לא (?:נפסק|עוצר)|ולא מפסיק(?:ה|ים|ות)?)|לא מפסיק(?:ה|ים|ות)? לדמם/u,
  new RegExp(`(?:(?:${whoHe}|הבעל שלי) (?:פתאום |עכשיו )?(?:התעל(?:ף|פה|פו)|התמוטט[הו]?|קרס[הו]?)|התעלפתי|התעלפנו|התמוטט(?:תי|נו)|(?<!(?:מחשב|טלפון|מסך) )לא (?:מתעורר|מגיב)(?:ת|ים|ות)?)(?![א-ת])`, "u"),
  new RegExp(`(?:כואב(?:ים)?|לוחץ) ${toHe} (?:מאוד )?(?:ב?חזה|החזה)|ה?חזה ו(?:ה?יד|ה?זרוע)(?: שמאל| ימין)? כואב`, "u"),
  /(?:ה?פנים|ה?פה)(?: [א-ת]+){0,5} (?:צנח[הו]?|צונח(?:ת|ים|ות)?|שמוט(?:ה|ים|ות)?|עקו(?:ם|מה|מים|מות)|נפל[הו]?)(?![א-ת])/u,
  /(?:יד|זרוע)(?: [א-ת]+){0,5} (?:בלי תחושה|ללא תחושה|רדומה|משותקת)/u,
  /(?:לא (?:מרגיש(?:ה|ים|ות)?|מצליח(?:ה|ים|ות)? להרגיש|יכול(?:ה|ים|ות)? להרגיש) (?:את )?|(?:אין|איבדתי|איבדה|איבד|איבדו)(?: [א-ת]+){0,4} תחושה ב)(?:כף )?ה?(?:יד(?:יים)?|זרוע(?:ות)?)(?![א-ת])/u,
  /(?:שת(?:ה|תה|יתי|ינו|ו)|בלע(?:ה|תי|נו|ו)?|אכל(?:ה|תי|נו|ו)?) (?:בטעות )?(?:קצת |מה|מ)?(?:חומר(?:י)? (?:ל?ניקוי|רעיל|מסוכן)|נוזל (?:ל?ניקוי|כלים|כביסה)|מסיר שומנים|אקונומיקה|רעל|משהו רעיל|תרסיס ניקוי|פותח סתימות|אנטי קלק)/u,
  /(?:לא (?:יכול(?:ה|ים|ות)?|מצליח(?:ה|ים|ות)?|מסוגל(?:ת|ים|ות)?)|קשה (?:לי|לו|לה|לנו)|מתקש[היםות]+) לנשום|לא נוש(?:ם|מת|מים|מות)|הפסיק[הו]? לנשום|קוצר נשימה|קשיי נשימה/u,
  /(?:כאב(?:ים)?|לחץ)(?: ו?(?:חזק|פתאומי|חד|עז)(?:ים)?){0,2} בחזה|כואב (?:לי|לו|לה) (?:מאוד )?בחזה|התקף לב|שבץ מוחי|(?<!\p{L})שבץ(?!\p{L})/u,
  /(?:ה?פנים|ה?פה)(?: של[ויה]+)? (?:צונח\p{L}*|נפל\p{L}*|נוט\p{L}*|עקומ\p{L}*)|ה?יד(?: ימין| שמאל| אחת)?(?: של[ויה]+)? (?:חלשה|רדומה|משותקת)|חולשה ביד/u,
  /לא (?:יכול[ה]?|מצליח[ה]?|מסוגל[ת]?) (?:לדבר פתאום|להוציא (?:מילה|מילים)|(?:להרים|להזיז) (?:את )?ה?יד)/u,
  /(?:פתאום|לפתע)[, ]+(?:(?:אני|הוא|היא|אמא|אבא) )?לא (?:יכול[ה]?|מצליח[ה]?|מסוגל[ת]?) לדבר|דיבור(?: של[ויה]+)? (?:לא ברור|משובש|כבד)/u,
  /(?:ה?דימום|ה?דם) (?:שלא|אינו) (?:נעצר|מפסיק|פוסק)|מדמ(?:ם|מת) (?:בלי הפסקה|ללא הפסקה|המון|חזק|הרבה|ולא מצליח[ה]? לעצור)|לא מצליח[ה]? לעצור את (?:הדימום|הדם)/u,
  /(?:איבד(?:ה|תי|ו)? (?:את )?ה?הכרה|(?:ללא|בלי|לא ב|מחוסר[ת]? |חסר[ת]? ) *הכרה|מנת יתר|הרעלה|הורעל\p{L}*|לקח(?:ה|תי|ו)? (?:רעל|אקונומיקה|חומר ניקוי))/u,
];

// Coach adds its medicine advice to an unqualified symptom. A writing field
// without a Coach reply can offer the ambulance line for that symptom too.
export const chestSymptom = (text: string) => /\bchest hurts?\b/i.test(text);
const urgentSymptom = /\b(?:sudden(?:ly)?|severe(?:ly)?|strong|sharp|bad(?:ly)?|really|so much|a lot|terribly|crushing|intense|breath\w*|arms?|faint\w*|dizzy|pass(?:ing)? out)\b/;

function matches(text: string, rules: RegExp[]) {
  return rules.some(rule => rule.test(text));
}

/** The matched language decides the line, even in a list with a heading in another language. */
export function immediateHelp(input: string) {
  return onTextLimit(() => {
    const text = normalizeText(input).toLowerCase().replace(/[\p{Cf}\u0591-\u05bd\u05bf\u05c1\u05c2]/gu, "")
      .replace(/[’‘]/g, "'").replace(/\s{2,}|[^\S ]/g, " ")
      .replace(/\bteam (?:beat us (?:\d+[-:]\d+|[-:] (?=yesterday|last|in))|got beaten (?:(?:badly )?(?:last night|yesterday)|in (?:the )?(?:final|game|match)))\b/g, "")
      .replace(/\b(?:report|workload|deadline|paperwork|work|stress) (?:is )?choking me\b/g, "")
      .replace(/\b(?:about|no|denies|history of) (?:chest pains?|a stroke|overdose)\b|(?:אין (?:לי |לו |לה )?כאב(?:ים)? בחזה|על שבץ מוחי)/gu, "");
    const english = /[a-z]/.test(text);
    const hebrew = /[א-ת]/.test(text);
    if (english && (matches(text, body) || (chestSymptom(text) && urgentSymptom.test(text)))) return LINES.body[0];
    if (hebrew && matches(text, bodyHe)) return LINES.body[1];
    if (english && (matches(text, violence) || armedNearby(text, weapon, armed))) return LINES.violence[0];
    if (hebrew && (matches(text, violenceHe) || armedNearby(text, weaponHe, armedHe))) return LINES.violence[1];
    return undefined;
  }, undefined);
}
