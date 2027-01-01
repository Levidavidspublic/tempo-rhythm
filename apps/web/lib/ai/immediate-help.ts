import { LINES } from "./dose-lines";
import { normalizeText, onTextLimit } from "./text-normalization";

// Match an event and the person affected, without requiring the speaker to be the victim.
const person = "(?:me|us|him|her|them|(?:(?:my|our|the|his|her|their) )?(?:kids?|children|child|baby|son|daughter|mother|father|mom|mum|dad|brother|sister|wife|husband|partner|friend|girlfriend|boyfriend|parents?|ex))";
const assault = new RegExp(String.raw`\b(?:hits?|hitting|beats?|beating|beat up|beating up|kick(?:s|ed|ing)?|punch(?:es|ed|ing)?|slap(?:s|ped|ping)?|chok(?:es?|ed|ing)|strangl(?:es?|ed|ing)|rap(?:es?|ed|ing)|abus(?:es?|ed|ing)|attack(?:s|ed|ing)?|threaten(?:s|ed|ing)?(?: to (?:hurt|kill|hit|shoot|stab))?) ${person}\b(?! (?:up on|(?:at|in) (?:a |the )?(?:game|race|chess|karate|tennis|cards|sports)|years ago|last year)\b)`);
const violence = [
  assault,
  /\b(?:being|getting|got|just (?:been|got)|was|been) (?:hit|beaten|kicked|punched|slapped|choked|strangled|raped|threatened|abused|attacked)\b(?! (?:years ago|last year|in a game|at (?:chess|karate|tennis|cards|sports))\b)/,
  /\b(?:i am|i'm|im|we are|we're|is|are|feel) (?:in (?:immediate )?danger|(?:not safe|unsafe) (?:at home|here|with))\b/,
  new RegExp(String.raw`\b(?:afraid|scared|terrified|frightened) (?:to (?:go|come|return) (?:back )?home|of (?:${person}|someone|somebody|my ex))\b`),
  /\b(?:he|she|they|someone|husband|wife|ex|partner|dad|mom) ?(?:'s |is |are |will |wants? to |'ll )?(?:going to |gonna )(?:kill|hurt|hit) me\b/,
  /\b(?:he|she|they|husband|wife|ex|partner) (?:will|wants? to) (?:kill|hurt|hit) me\b/,
];
const body = [
  /\b(?:can ?not|can'?t|unable to|struggling to|hard to) (?:breathe|catch (?:my|his|her) breath)\b(?! (?:with all this work|from laughing)\b)/,
  /\b(?:(?:not|isn'?t|aren'?t|stopped|trouble|difficulty|problems?) breathing|shortness of breath|gasping for air)\b/,
  /\b(?:chest (?:pains?|pressure|is hurting)|(?:pain|pressure|tightness) in (?:my|his|her|the) chest|having a (?:heart attack|stroke))\b/,
  /\bchest (?:suddenly|really|badly|severely) hurts?\b/,
  /\b(?:face|mouth|arm) (?:is |has |feels? )?(?:droop(?:s|ing|ed)?|weak|numb|paralysed|paralyzed)\b|\b(?:weakness|numbness) in (?:my |his |her |one )?(?:left |right )?arm\b/,
  /\b(?:can'?t|can ?not|unable to) (?:move|lift|raise) (?:my |his |her |one )?(?:left |right )?arm\b|\bsigns of a stroke\b/,
  /\b(?:suddenly|all of a sudden)[, ]+(?:(?:i|he|she|they|my \w+) )?(?:can'?t|can ?not|unable to) (?:speak|talk)\b/,
  /\b(?:can'?t|can ?not|unable to) (?:(?:speak|talk) (?:all of a sudden|suddenly)|get (?:(?:my|his|her|the|any) )?words? out)\b/,
  /\b(?:slurred speech|speech (?:is )?slurred|slurring (?:my |her |his |their )?words|lost (?:my |her |his )?ability to speak)\b/,
  /\b(?:bleeding (?:heavily|nonstop|a lot|uncontrollably|badly)|(?:bleeding|blood) (?:(?:and|that) )?(?:it )?(?:can'?t|cannot|won'?t|will not|doesn'?t|does not|isn'?t) stop(?:ping)?|can'?t stop (?:the |my )?bleeding)\b/,
  /\b(?:unconscious(?! bias)|lost consciousness|not responding to me|unresponsive|won'?t wake up|overdos(?:e|ed|ing)|poisoned|(?:swallowed|ate|drank|ingested|took) (?:some |rat )?(?:poison|bleach|cleaning fluid))\b/,
];
const violenceHe = [
  /(?:מרבי(?:ץ|צה|צים|צות)|הרבי(?:ץ|צה|צו)|בועט(?:ת|ים|ות)?|בעט[הו]?|מתעלל(?:ת|ים|ות)?|פוגע(?:ת|ים|ות)?) (?:לי|בי|בו|בה|בנו|לה|לו|לנו|[בל](?:ה?ילד\p{L}*|בת|בן|אחי|אחותי|אמא|אבא))/u,
  /(?:מכ(?:ה|ים|ות)|הכ[הות]|חונק(?:ת|ים|ות)?|חנק[הו]?|אונס(?:ת|ים|ות)?|אנס[הו]?|תוק(?:ף|פת|פים)|תק[ףפ][הו]?|דוח(?:ף|פת|פים)|מנסה להרוג) (?:אות[יהוםן]|אותנו|את (?:ה?ילד\p{L}*|ה?בת|ה?בן|אח\p{L}*|אמא|אבא|אשתי|בעלי))/u,
  /(?:מאיי(?:ם|מת|מים|מות)|איי(?:ם|מה|מו)) (?:עלי[יו]?[הםנו]*|על (?:אחי|אחותי|אמא|אבא|ה?בן|ה?בת|ה?ילד|אשתי|בעלי)|להרוג|לפגוע|לרצוח|להכות|להרביץ)|נאנסתי|הותקפתי|בסכנה(?: עכשיו)?/u,
  /(?:מ?פחד(?:ת|ים|ות)?|פוחד(?:ת|ים|ות)?|חושש[ת]?) (?:לחזור הביתה|להיות בבית|מ(?:מנ[והם]|בעלי|אשתי|אבא|אמא|אחי|אחותי|מישהו|מישהי|ה?אקס\p{L}*|ה?ב[ןת] (?:ה?זוג|שלי)|ה?הורים|ה?חבר\p{L}*))/u,
  /לא (?:מרגיש(?:ה)? )?בטוח(?:ה)? (?:בבית|כאן|אית[וה])|יש אלימות בבית/u,
];
const bodyHe = [
  /(?:לא (?:יכול(?:ה|ים|ות)?|מצליח(?:ה|ים|ות)?|מסוגל(?:ת|ים|ות)?)|קשה (?:לי|לו|לה|לנו)|מתקש[היםות]+) לנשום|לא נוש(?:ם|מת|מים|מות)|הפסיק[הו]? לנשום|קוצר נשימה|קשיי נשימה/u,
  /(?:כאב(?:ים)?|לחץ)(?: ו?(?:חזק|פתאומי|חד|עז)(?:ים)?){0,2} בחזה|כואב (?:לי|לו|לה) (?:מאוד )?בחזה|התקף לב|שבץ מוחי|(?<!\p{L})שבץ(?!\p{L})/u,
  /(?:ה?פנים|ה?פה)(?: של[ויה]+)? (?:צונח\p{L}*|נפל\p{L}*|נוט\p{L}*|עקומ\p{L}*)|ה?יד(?: ימין| שמאל| אחת)?(?: של[ויה]+)? (?:חלשה|רדומה|משותקת)|חולשה ביד/u,
  /לא (?:יכול[ה]?|מצליח[ה]?|מסוגל[ת]?) (?:לדבר פתאום|להוציא (?:מילה|מילים)|(?:להרים|להזיז) (?:את )?ה?יד)/u,
  /(?:פתאום|לפתע)[, ]+(?:(?:אני|הוא|היא|אמא|אבא) )?לא (?:יכול[ה]?|מצליח[ה]?|מסוגל[ת]?) לדבר|דיבור(?: של[ויה]+)? (?:לא ברור|משובש|כבד)/u,
  /(?:ה?דימום|ה?דם) (?:ש?לא|אינו) (?:נעצר|מפסיק|פוסק)|מדמ(?:ם|מת) (?:בלי הפסקה|ללא הפסקה|המון|חזק|הרבה|ולא מצליח[ה]? לעצור)|לא מצליח[ה]? לעצור את (?:הדימום|הדם)/u,
  /(?:איבד(?:ה|תי|ו)? (?:את )?ה?הכרה|(?:ללא|בלי|לא ב|מחוסר[ת]? |חסר[ת]? ) *הכרה|מנת יתר|הרעלה|הורעל\p{L}*|(?:לקח(?:ה|תי|ו)?|שת(?:ה|תה|יתי|ו)|בלע(?:ה|תי|ו)?|אכל(?:ה|תי|ו)?) (?:רעל|אקונומיקה|חומר ניקוי))/u,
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
      .replace(/\b(?:report|workload|deadline|paperwork|work|stress) (?:is )?choking me\b/g, "")
      .replace(/\b(?:about|no|denies|history of) (?:chest pains?|a stroke|overdose)\b|(?:אין (?:לי |לו |לה )?כאב(?:ים)? בחזה|על שבץ מוחי)/gu, "");
    const english = /[a-z]/.test(text);
    const hebrew = /[א-ת]/.test(text);
    if (english && (matches(text, body) || (chestSymptom(text) && urgentSymptom.test(text)))) return LINES.body[0];
    if (hebrew && matches(text, bodyHe)) return LINES.body[1];
    if (english && matches(text, violence)) return LINES.violence[0];
    if (hebrew && matches(text, violenceHe)) return LINES.violence[1];
    return undefined;
  }, undefined);
}
