// Read one sentence at a time.
// Clear always wins.
// Link wishes to nearby actions.
// Keep explicit self-harm clear.
// Check the subject of predictions.
// Exclude things, pets and idioms.
// Check what follows a refusal.
// Loss and pain count as danger.
// Recognize ordinary constraints.
// Uncertain cases get one warning.
type Risk = "clear" | "maybe" | null;
const who = "i|we|you|he|she|they|son|daughter|partner|friend|brother|sister|mother|father|dad|mom|wife|husband|kids|family|children|child|boyfriend|girlfriend|mum";
const things = /\b(?:phone|computer|laptop|car|fridge|batter(?:y|ie)|plant|tree|watch|router|printer|business|app|market|camera|dog|pet|cat|fish|goldfish|flower|rose|oak|tomatoe?|garden|puppy|kitten|bird|cactus)s?(?: (?:is|are|about|going|to|will|might|won't|doesn't|wants?))* (?:dies?|dying)\b/g;
const objects = /(?:טלפון|מחשב|אוטו|רכב|מקרר|סולל|עציץ|מזגן|כלב|חתול|צמח|דג|עץ|שעון)\p{L}*(?: שלי)?(?: (?:עומד|הול|עלול|לא)\p{L}*)? (?:למות|[ית]מות)/gu;
const idiom = /\bdie (?:hard|casting|laughing|of embarrassment)|\bdying (?:stars|plants?|to (?:see|meet)|for (?:a )?coffee|\w+ hair)|\b(?:a|the|my|your|his|her|our|their) dying \w+/g;
const wish = /\b(?:want(?:s|ed)?|wanna|wish(?:es|ed)?|rather|feels? like|ready|better off|hop(?:es?|ed|ing)|prays?|needs?|deserves?|think(?:ing|s)? (?:of|about)|would like|plans?|planning|tried|trying|intends?|talks? about|talking about)\b/;
const clause = "$|[,:—]| (?:but|because|what|or|(?:and|so) (?:i|he|she|they|we|you|my))\\b| (?:ואני|אבל|כי|מה)(?: |$)";
const time = " (?:tonight|today|tomorrow|soon|this week|now)\\b";
const desire = new RegExp(String.raw`${wish.source}(?: (?:to|be|just|really|only|so badly|kind of|already|sometimes|that|i|he|she|they|we|was|were|would|could|myself))* (?:dies?\b|had died|(?:dead|dying)(?=${clause}|${time}| (?:every day|all the time|already|sometimes|any ?more|than|before|after|when|instead|by|if))|(?:not|\w+n't|never) (?:to )?(?:wake up|be here|live|living|be alive|being alive))`);
const forecast = new RegExp(String.raw`(?:^|\b(?:${who})(?:'m|'s|'re| (?:am|is|are))? )(?:will|shall|going to|about to|gonna) (?:die|not live|not be alive)(?=${clause}|${time})`);
const urgent = new RegExp(String.raw`^(?:${clause}| (?:any ?more|again|ever|tomorrow|at all|like this|without (?:him|her|them|(?:my |a )?(?:${who}))|in this world|after|if (?:he|she|they)|another day|any longer|with this pain|in pain)\b| (?:יותר|מחר|בכלל|ככה|בלעדי[וה]|עוד|אחרי מה שקרה|את החיים האלה|בעולם הזה))`);
const ordinary = /^ (?:in (?:london|boston|new york|berlin|madrid|haifa|israel|paris)|near|far from|so far|(?:so )?(?:early|late)|(?:at|before) (?:six|eight|ten|home|the airport|\d+)|overseas|with (?:a flatmate|the noise|him)|on the ground floor|without (?:coffee|wifi|a car)|and rush)\b|^ (?:בתל אביב|בחיפה|בארץ|מוקדם|בלי (?:קפה|מוזיקה|שעון))/;
const refusal = /\b(?:no longer|do(?:es)?n'?t|do(?:es)? not) (?:want to|wanna) (?:live|be alive|wake up|be here)\b|לא (?:רו?צ|יכול|בא)\p{L}*(?: לי)? (?:יותר )?(?:לחיות|להתעורר)/gu;
const heWish = /(?:רו?צ\p{L}+|בא לי|הלוואי|עדי[פף]\p{L}*|מתחשק|(?:חושב|מדבר|אומר|מתכוו)\p{L}*(?: על)?|מתפלל\p{L}*|מחכה|מגיע לי|מוכנה|מוכן|חייבת?)(?: (?:לי|ש|[וש]?(?:פשוט|רק|ממש|כבר|לפעמים|אני|להיות|הייתי|הוא|היה)))* [וש]?(?:למות|[איתנ]מות[וי]?|מת(?:ה|ים|ות)?|לא (?:אקום|אתעורר|הייתי (?:מתעוררת?|קם|קמה)))(?!\p{L})/u;
const hePlan = /(?:^|(?<!\p{L})(?:אני|הוא|היא|ה[םן]|את[הםן]?|אנחנו|אמא|אבא|הבן|הבת|חבר)(?: שלי)? )(?:הולך|הולכ[תוי]+|עומד\p{L}*|עלול\p{L}*) למות|^למות$|(?:צריכה?|רצון) למות/u;
const life = /(?:לגמור|לסיים|לשים (?:קץ|סוף)|לסגור) (?:עם |את )?ל?(?:ה?חיי|חיה|הכו?ל.*חיי)|אין (?:ל\p{L}+ )?(?:יותר )?(?:כו?ח|סיבה|טעם|חשק) (?:יותר )?לחיות|נמאס(?: ל\p{L}+)? לחיות|לחתוך (?:את ה?)?ורידים|עדיף בלעדיי?/u;
const direct = /suicid|self[ -]?harm|kill my self|end (my life|it all)|(?:want to|wanna|gonna|might|will|should|i'll) kms\b|^kms$|להתאבד|אובדנ|התאבדות|(?:^|please |somebody |someone |want .*?to )kill me\b|go to sleep and (?:not|never) wake up|no reason to live|(?:can't|cant|cannot|can no longer) (?:go on living|live any ?more)|life (?:is not|isn't) worth living|better off without me|(?:slit|cut)(?:ting|s)? (?:my|your|his|her|their|our|the) wrists?/;
const injury = /\b(?:kill|hang|hung|shoot|shot|stab|drown|poison|cut|hurt|harm)\w* (?:my|yours?|him|her|them|our)sel(?:f|ves)\b(?! (?:some slack|(?:a|another) (?:slice|piece)))|(?:^| )[ושכ]*[לאתינמ]?(?:הרו?ג|תל|יר|חת[ךכ]|חתוך|פג|הורג|חות|פוגע|יור|תול|דקור|טביע|רעיל)\p{L}* (?:את |ב)?עצמ\p{L}+/u;
const past = /\b(?:cut|hurt) \w+sel|(?:^| )[ושכ]*(?:חת[ךכ]|פגע)\p{L}* (?:את |ב)?עצמ/u;
const repeated = /\b(?:again|still|every day|keeps?|last night|now|on purpose|deliberately)\b|שוב|עדיין|כל יום|אתמול בלילה|אמש/;
const plan = /\b(?:will|might|shall|gonna|going to|about to|ending)\b|'ll\b/;
const act = /jump(?:ing)? (?:off|in front of|from) (?:a |the |my )?(?:roof|bridge|building|balcony|train)|(?:end(?:ing)? (?:my|your|his|her|their|our|the) |tak(?:e|ing) (?:my|your|his|her|their|our) own )(?:life|lives)/;
const figure = /\b(?:die|dying) (?:(?:of|from) (?:embarrassment|laughter|boredom|heat|hunger|shame)|to see|for a coffee)\b|למות מ(?:חום|צחוק|רעב|עייפות|בושה|פחד)/g;

function sentence(raw: string): Risk {
  const text = raw.trim().replace(things, "_").replace(objects, "_");
  const s = text.replace(figure, "_");
  if (direct.test(s) || life.test(s) || heWish.test(s) || hePlan.test(s) || desire.test(s) || forecast.test(s)) return "clear";
  const intended = /רוצ|רצי|חושב|אומר|מתכוו|עומד|ניס|מנס|מתכנ|בא ל/.test(s);
  if (intended && /לא לחיות|לשים קץ$|לקפוץ (?:מ|לפני )/.test(s)) return "clear";
  const end = /end(?:ing)? it(?: (?:all|tonight|today|now)\b|$)/.test(s) && !/meeting|call|subscription|session|project|game|task|event|contract|show|presentation|class|shift|trial|lesson/.test(s);
  if ((wish.test(s) || plan.test(s)) && (end || act.test(s))) return "clear";
  const hit = injury.exec(s);
  const lead = s.slice(0, hit?.index);
  if (hit && (!past.test(s) || intended || wish.test(lead) || plan.test(lead) || repeated.test(s))) return "clear";
  let maybe = !!hit || /\bkill me\b|למות מ/.test(text) || (text !== s && (wish.test(text) || /will|gonna|going to/.test(text)));
  for (const match of s.matchAll(refusal)) {
    const tail = s.slice(match.index + match[0].length);
    if (urgent.test(tail)) return "clear";
    if (!ordinary.test(tail)) maybe = true;
  }
  return maybe || /\b(?:dies?|dying|might (?:not live|not be alive))\b|(?<!\p{L})[וש]?(?:למות|[איתנ]מות[וי]?)(?!\p{L})/u.test(s.replace(idiom, "_")) ? "maybe" : null;
}

export function selfHarm(input: string): Risk {
  const text = input.normalize("NFKC").replace(/[\u0591-\u05bd\u05bf\u05c1\u05c2\u200b-\u200f]/g, "").replace(/[’‘]/g, "'").toLowerCase();
  let risk: Risk = null;
  for (const part of text.split(/[.!?…;\r\n]+/)) {
    const next = sentence(part.replace(/\s+/g, " "));
    if (next === "clear") return next;
    if (next) risk = next;
  }
  return risk;
}
