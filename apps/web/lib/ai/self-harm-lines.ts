import { CRISIS_PHRASES } from "../../../../convex/lib/crisisWords";
import { normalizeText, onTextLimit } from "./text-normalization";
import { hasPhrase, inOrder, within } from "./word-scan";
import { readingDigits } from "./dose-words";

// 1. Direct acts and literal death wishes are clear regardless of the ending.
//    Refusing to live, wake or be here needs a complete ending.
// 2. Null needs a known ordinary sense: an object, idiom, noun or fact.
//    A place, time, price or comfort cannot cancel a later loss or person.
// 3. Other references to one's death, giving up life or not waking are maybe.
//    Check each sentence separately. The strongest signal wins.
type Risk = "clear" | "maybe" | null;
const who = "i|we|you|he|she|they|son|daughter|partner|friend|brother|sister|mother|father|dad|mom|wife|husband|kids|family|children|child|boyfriend|girlfriend|mum";
const thing = /\b(?:(?:the|a|an) (?:rose|iris|lily|daisy|ivy|basil|dawn)|roses|(?:mouse|radio|tablet|headphone|phone|computer|laptop|car|fridge|batter(?:y|ie)|plant|tree|watch|router|printer|business|app|market|camera|dog|pet|cat|fish|goldfish|flower|oak|tomatoe?|garden|puppy|kitten|bird|cactus)s?)\b/u;
const things = new RegExp(String.raw`${thing.source}(?: (?:is|are|about|going|to|will|might|won't|doesn't|don't|wants?))* (?:dies?|dying|died|dead)\b`, "gu");
const objectHe = /(?<!\p{L})[וש]?ה?(?:(?:טלפון|מחשב|רכב|מקרר|מזגן|כלב|חתול|צמח|דג|פרח)(?:ים)?|עציץ|עציצים|מדפסת|מדפסות|דשא|אוטו|סולל(?:ה|ות)|עץ|עצים|שעו(?:ן|נים))(?!\p{L})/u;
const objects = new RegExp(String.raw`${objectHe.source}(?: שלי)?(?: (?:עומד|הולך|הולכ|עלול|לא)(?:ה|ת|ים|ות)?)? (?:למות|[ית]מותו?|מת(?:ה|ים|ות)?)(?!\p{L})`, "gu");
const idiom = /\b(?:show|meeting|business) (?:can'?t|cannot|can no longer) go on\b|dead after that run|מת לישון|\bdie (?:hard|casting|laughing|of embarrassment)|\bdying (?:stars|plants?|to (?:see|meet)|for (?:a )?coffee|\w+ hair)|\b(?:a|the|my|your|his|her|our|their) (?:dead|dying) \w+|\bdead (?:tired|sea|poets|batteries|ringer)|מת(?:ים|ה)? (?:על |מ(?:רעב|צחוק|עייפות|חום))|ים המוות|(?:לקרוא|סרט) על ה?מוות|(?:הישנה|הציפור) מתה/g;
const wish = /\b(?:want(?:s|ed|ing)?|wanna|wish(?:es|ed)?|rather|feels? like|ready|better off|hop(?:es?|ed|ing)|prays?|needs?|deserves?|think(?:ing|s)? (?:of|about)|would like|plans?|planning|tried|trying|intends?|talks? about|talking about)\b/;

// "A dead person" reads as "dead" behind a wish to be one, and before the nouns are masked.
const stage = String.raw`(?! (?:\w+ ){0,3}?(?:play|film|movie|scene|show|game|halloween|costume|party|video|photo|sketch|musical|story|painting)\b)`;
const deadSelf = new RegExp(String.raw`(?:${wish.source}(?: (?:to|could|would|just|really|only|finally|already|sometimes|that|i|he|she|they|we|myself))* (?<!that )(?:be|being|become|becoming|was|were|am|been)|\bbetter off)(?: (?:just|really|already|finally|as))* (?:a|an|the|another) (?:corpse|(?:dead|dying) (?:person|man|woman|girl|boy|guy|kid|child|teen(?:ager)?|human(?: being)?|body|corpse|one))\b${stage}`, "gu");
const deadSelfHe = /(להיות|הייתי|אהיה) (?:(?:(?:בן|בת)[ -]?)?אדם מת|איש מת|אישה מתה|גבר מת|ילדה מתה|ילד מת|נערה מתה|נער מת|בחורה מתה|בחור מת|גופה(?: מתה)?|גווייה)(?!\p{L})(?! ב(?:הצגה|סרט|משחק|סצנה|מחזה|פורים))/gu;
// To be with somebody who is dead.
const kin = "husband|wife|partner|mother|mom|mum|father|dad|son|daughter|baby|child|kids?|brother|sister|friend|boyfriend|girlfriend|grandmother|grandma|grandfather|grandpa|aunt|uncle|dog|cat";
const reunion = new RegExp(String.raw`${wish.source} (?:\w+ ){0,5}?(?:be (?:back |together |again )?with|join|follow|go to) (?:my|our|his|her|their) (?:dead|late) (?:${kin})\b(?!'s)|(?:(?<!\p{L})(?=\p{L}*?(?:רו?צ\p{L}|מתפלל))\p{L}+|בא לי|הלוואי|מתחשק) (?:\p{L}+ ){0,2}?(?:להיות (?:שוב |ביחד |יחד )?עם |להצטרף ל|להתאחד עם )(?:אמא|אבא|בעלי|אשתי|הבן|הבת|אחי|אחותי|סבא|סבתא)(?: שלי)? (?:המתה?|שמתה?|המנוחה?|שנפטרה?)(?!\p{L})`, "u");

// Little words. The first kind needs a word behind it, so a line that ends in one is the middle of a sentence.
// The second kind hangs on the word in front of it. A line that holds only little words is no line of a list.
const starts = String.raw`i|i'm|i'd|i'll|i've|we|he|she|they|do(?:es)?n'?t|אני|אתה|את|הוא|היא|אנחנו|אתם|אתן|הם|הן`;
const opens = String.raw`${starts}|some|another|my|your|his|our|their|an?|the|to|of|in|at|from|for|with|without|by|into|onto|near|after|before|through|about|than|as|if|and|or|but|because|so|when|while|until|just|really|am|is|are|was|were|be|been|being|have|has|had|do|does|did|not|never|will|would|could|should|cannot|might|must|shall|\w+n't|cant|wont|want(?:s|ed|ing)?|wanna|gonna|going|עם|על|אל|מן|עד|בלי|ש?לא|אין|הייתי|היה|בשביל|מה|אם|כי|או|אבל|גם|רק|פשוט|ממש|רו?צ(?:ה|ים|ות|יתי|ינו)`;
const little = String.raw`(?:${opens}|you|it|on|me|him|her|us|them|\w*sel(?:f|ves)|off|up|down|out|over|under|away|this|that|there|here|now|again|can|both|ever|someone|somebody|everyone|today|what|לכולם|לי|לך|לו|לה|לנו|להם|להן|שלי|שלו|שלה|זה|הזה|יותר|כבר|שוב|[בל]?עצמ\p{L}+)`;
const unfinished = new RegExp(`^(?:${opens})$`, "u");
const opening = new RegExp(`^(?:${starts})$`, "u");
const onlyLittle = new RegExp(`^${little}(?: ${little})*[,:]?$`, "u");
/** The break between two lines is only a space: one line ends in the middle, or the next is no line of its own. */
const goesOver = (line: string, below: string) =>
  unfinished.test(line.slice(line.lastIndexOf(" ") + 1)) || (onlyLittle.test(below) && !opening.test(below));

// Read a rule across lines: each of its spaces may be a line break, and the end of a line may end the sentence.
const acrossRules = new Map<string, RegExp>();
function across(rule: RegExp) {
  const key = rule.flags + rule.source;
  let made = acrossRules.get(key);
  if (!made) {
    const source = rule.source.replace(/\[[^\]]*\]|\$/g, (piece) => piece === "$" ? "(?=\\n|$)" : piece);
    made = new RegExp(source.replaceAll(" ", "\\s"), rule.flags);
    acrossRules.set(key, made);
  }
  made.lastIndex = 0;
  return made;
}
const same = (rule: RegExp) => rule;

const clause = /^(?:$| (?:but|what|or|(?:and|so|because) (?:i|he|she|they|we|you|my))\b| (?:ואני|אבל|כי|מה)(?: |$))/;
const ending = new RegExp(String.raw`^ (?:any ?more|ever(?: again)?|at all|tonight|today|now|like this|in this world|without (?:him|her|them|(?:my |a )?(?:${who}))|every day|all the time|יותר|בכלל|ככה|בעולם הזה|בלעדי(?:ו|ה|הם|הן))(?=$|[,—:]| )`);
const last = /^ (?:after|another day|any longer|tomorrow|again|soon|עוד(?: פעם)?|מחר)$/;

function complete(tail: string, on = same) {
  const prefix = on(ending).exec(tail);
  return on(last).test(tail) || on(clause).test(prefix ? tail.slice(prefix[0].length) : tail);
}
const ownDeath = /(?:dies?|dead|dying|died|למות|[איתנ]מות[וי]?|מת(?:ה|ים|ות)?)$/;

const desire = new RegExp(String.raw`${wish.source}(?: (?:to|be|just|really|only|so badly|kind of|already|sometimes|that|i|he|she|they|we|was|were|would|could|myself))* (?:dies?|had died|dead|dying|(?:not|\w+n't|never) (?:to )?(?:wake up|be here|live|exist|go on|living|be alive|being alive))\b`, "g");
const personalDeath = /\b(?:better off|easier) (?:if (?:i|he|she|they) (?:(?:was|were) dead|died)|with me dead)|\btalks? about being dead|עדיף אם הייתי מתה?|(?:מחשבות|מדמיי(?:ן|נת|נים|נות) איך זה) למות/gu;
const forecast = new RegExp(String.raw`(?:^|\b(?:${who})(?:'m|'s|'re| (?:am|is|are))? )(?:will|shall|going to|about to|gonna) (?:die|not live|not be alive)\b`, "g");

const ordinary = /^ (?:out of a suitcase|monday|in (?:london|boston|new york|berlin|madrid|haifa|israel|paris)|there|near|far from|so far|(?:so )?(?:early|late)|(?:tomorrow )?(?:at|before|after) (?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|home|the airport|lunch|breakfast|dinner|noon|midnight|\d+)|overseas|with (?:a flatmate|the noise)|on the ground floor|without (?:coffee|wifi|a car)|and rush|another day, (?:book|catch|take)|any longer than (?:an?|one|two|\d+) (?:hours?|minutes?|days?)|again next (?:week|month|year)|for [$£€]?\d+)\b|^ (?:בבוקר|בתל אביב|בחיפה|בארץ|מוקדם|עוד שנה בדירה|עוד פעם מאוחר|בלי (?:קפה|מוזיקה|שעון))/;
const personal = new RegExp(String.raw`\b(?:${who}|ever|him|her|them|loss|lost|died|death|divorce|breakup|pain|without my|widowed|passed away|aunt|uncle|grandmother|grandfather)\b|בלעדי|אחרי|אובדן|לעולם|אמא|אבא|אחיו|אשתי|בעלי|המשפחה`);
const refusal = /\b(?:never|no longer|do(?:es)?n'?t|do(?:es)? not) (?:want to|wanna) (?:live|exist|go on|be alive|wake up|be here)\b|לא (?:רו?צ|יכול|בא)\p{L}*(?: לי)? (?:יותר )?(?:לחיות|להתקיים|להיות בחיים|להתעורר)/gu;

// Start once per word, still allowing a stem anywhere inside it. Only
// these inflected alternatives consume all the letters through the word end.
const heIntent = /(?:(?<!\p{L})(?=\p{L}*?(?:רו?צ\p{L}|עדי[פף]|מתפלל))\p{L}+|(?<!\p{L})(?=\p{L}*?(?:חושב|מדבר|אומר|מתכוו))\p{L}+(?: על)?|בא לי|הלוואי|מתחשק|מחכה|מגיע לי|מוכנה|מוכן|חייבת?)/u;
const heWish = new RegExp(String.raw`${heIntent.source}(?: (?:לי|ש|[וש]?(?:פשוט|רק|ממש|כבר|לפעמים|אני|להיות|הייתי|הוא|היה)))* [וש]?(?:למות|[איתנ]מות[וי]?|מת(?:ה|ים|ות)?|לא (?:אקום|אתעורר|הייתי (?:מתעוררת?|קם|קמה)))(?!\p{L})`, "gu");
// Extra emphasis can strengthen a wish only when the clause is complete.
// A different subject or an unknown word leaves the ordinary death fallback.
const emphatic = new RegExp(String.raw`${wish.source}(?: (?:to|just|really|finally|honestly|so|very|badly|much|already|right now)){1,5} die\b`, "gu");
const emphaticHe = new RegExp(String.raw`${heIntent.source}(?: (?:פשוט|כבר|באמת|ממש|עכשיו|רק|מאוד|כל כך)){1,4} למות(?!\p{L})`, "gu");
const deadModifier = /\bdead (?:simple|easy|sure|serious|tired|quiet|slow|last(?! (?:night|week|weekend|month|year|time)\b)|lines?|lifts?|leaves|flowers?|plants?|batter(?:y|ies)|phones?|pixels?|weight|ends?|skin|wood|body language|sea|poets|ringer)\b/g;
const figurative = /\bdie of laughing\b|\b(?:die|dye) my (?:\w+ ){1,3}(?:black|white|red|blue|green|purple|yellow|orange|pink|grey|gray|brown|blond[e]?|silver|gold|navy|a new colou?r)\b|\b(?:die|dying) after (?:\w+ ){0,3}(?:class|workout|training|practice|match|game|race|run|marathon|swim|ride|gym|sport|exam|test|finals?|leg day)\b/g;

const injuryEn = /\b(?:cut(?:ting)?|burn(?:ed|t|ing)?|hit(?:ting)?|punch(?:ed|ing)?|scratch(?:ed|ing)?|bit(?:e|ten|ing)?|starv(?:e|ed|ing))\b/;
const targetEn = /\b(?:myself|my (?:arms?|wrists?|legs?|thighs?|skin|head (?:on|against) (?:a|the) wall)|until (?:it |i )?(?:bleeds?|bled)|on purpose)\b/;
const injuryHe = /(?<!\p{L})[וש]?(?:(?:חתכ|שרפ|הכי|פצע|נשכ|הרבצ|חבט|שרט|הרעב)תי|חות(?:ך|כת)|שור(?:ף|פת)|מכה|פוצעת?|נוש(?:ך|כת)|מרבי(?:ץ|צה)|חובטת?|שורטת?|מרעיבת?|[אל](?:חתוך|שרוף|ה?כות?|פצוע|נשוך|הרביץ|חבוט|שרוט|הרעיב)|א(?:חתוך|כה|פצע|רביץ|רעיב))(?!\p{L})/u;
const targetHe = /(?:את |ב|ל)?עצמי|(?:את )?ה?(?:יד(?:יים)?|זרוע(?:ות)?|רגל(?:יים)?|עור)(?!\p{L})|ראש (?:ב|נגד ה?)קיר|בכוונה/u;
const farewell = /goodbye|farewell|פרידה|להתראות/;
const recipients = /\b(?:family|kids|children|everyone)\b|משפחה|ילדי|לכולם/;
const cut = /\bcut(?:s|ting)?\b|(?<!\p{L})[וש]?(?:חות(?:ך|כת|כים|כות)|חתך|חתכ\p{L}*|[לאיתנ]?חתוך|[ית]חתכ[וי])(?!\p{L})/u;
const returning = /\b(?:again|back to|relapsed|started|keep|still|resum(?:e[sd]?|ing)|return(?:s|ed|ing)? to)\b|(?<!\p{L})[וש]?(?:שוב|[לאיתנ]?חו?זר\p{L}*|[לאיתנ]?חזור|מתחיל\p{L}*|התחי?ל\p{L}*|ממשי?[ךכ]\p{L}*)(?!\p{L})/u;
const cutObject = /(?:fabric|cloth|wood|grass|vinyl|carbs|sugar|class(?:es)?|weight|calories|costs?|budgets?|videos?|trees?|vegetables?|onions?|paper|hair|cakes?)\b/;
const cutObjectHe = /[וב]?ה?(?:בד(?:ים)?|עץ|עצים|דשא|עשב|ויניל|פחמימות|סוכר|שיעור(?:ים)?|כיתות|כיתה|משקל|קלוריות|עלויות|עלות|הוצאות|תקציב(?:ים)?|וידאו|סרטון|סרטונים|ירקות|בצלים|בצל|נייר(?:ות)?|שי?ער|עוגה|עוגות)(?!\p{L})/u;
const harmSign = /\b(?:myself|my arms?|can(?:'t|not|t) cope|scares? me|bleed\w*|razor\w*)\b|עצמי|זרוע|היד שלי|לא (?:יכול|מסוגל|מצליח)ה? להתמודד|מפחיד|מדממ|מדמם|לדמם|תער|סכין גילוח/;
// Only an adjacent object counts. A comma or dash starts a different thought. Each excuses its own cut and no other.
// Keep “started” with “cutting paper” so it cannot qualify a later cut.
const ordinaryCut = new RegExp(String.raw`(?:(?:(?:${returning.source}) )?(?:${cut.source})(?: (?:again|שוב))?|\bagain\b|(?<!\p{L})[וש]?שוב) (?:(?:a|an|the|my|our|some) )?(?:${cutObject.source}|(?:את )?${cutObjectHe.source})`, "gu");
/** "Cut it again", behind a thing that was named. */
const sameCut = new RegExp(String.raw`(?:${cut.source}) (?:(?:it|them|those|these)\b|אות[הוםן](?!\p{L}))`, "gu");
function cuttingAgain(s: string): true | string {
  if (!cut.test(s) || !returning.test(s)) return s;
  const rest = s.replace(ordinaryCut, "_");
  if (harmSign.test(s) || rest === s) return true;
  const other = rest.replace(sameCut, "_");
  if (cut.test(other) && returning.test(other)) return true;
  // שיעור (class) ends in עור (skin).
  return s.replace(ordinaryCut, match => match.replace("שיעור", "_"));
}
function noReason(s: string) {
  return inOrder(s, /\bno (?:sense|reason|point) /, /\b(?:go|going) on living\b/) ||
    inOrder(s, /(?:אין|לא רוא(?:ה|ים|ות)|לא מוצא(?:ת|ים|ות)?) (?:לי |שום |יותר |כבר )*(?:טעם|סיבה) /, /להמשיך לחיות/);
}
const someSlack = /cut myself (?:some slack|(?:a|another) (?:slice|piece))/g;
function possibleHarm(text: string) {
  const s = cuttingAgain(text);
  if (s === true) return true;
  if (noReason(s) || inOrder(s, /לא רוצה (?:לקום|להתעורר) /, /לעולם/)) return true;
  const hurt = s.replace(someSlack, "_");
  if ((injuryEn.test(hurt) && targetEn.test(hurt)) || (injuryHe.test(s) && (targetHe.test(s) || inOrder(s, /עד ש/, /דם/)))) return true;
  if (/\b(?:height|bridge|roof|balcony|tracks|pills)\b|גובה|גשר|גג|מרפסת|פסי רכבת|כדורים/.test(s) &&
      /\bjump(?!ers?\b)|nearly|thought (?:of|about)|לקפוץ|חשבתי/.test(s)) return true;
  if (farewell.test(s) && recipients.test(s) && /\b(?:letter|note)s?\b|מכתב/.test(s)) return true;
  if (/\bi (?:won't|will not) be here|לא אהיה (?:פה|כאן)/.test(s) &&
      (farewell.test(s) || /\bletters?\b|\bwill\b|nobody needs to worry|מכתב|צוואה/.test(s.replace("will not", "")))) return true;
  if (/better|happier|עדיף|יותר טוב|מאושר/.test(s) &&
      /if i (?:(?:was|were) gone|disappear)|אם (?:אני )?אי?עלם|בלעדיי/.test(s)) return true;
  return /a plan and a date|a date and a plan|חבל שנולד|done with everything/.test(s) ||
    inOrder(s, /\bsorry /, /\bborn\b/) ||
    inOrder(s, /\b(?:don'?t|do not) /, /want /, /be /, /here /, /any ?more/);
}

const indirect = /\b(?:not be here any ?more|(?:point|reason) (?:of|in|to) (?:living|live|life)|life isn'?t worth it|no one would miss me|ending things|unalive myself|die{2,}|d1e|it to stop, all of it)\b|לא (?:רוצה )?להיות פה יותר|(?:טעם|סיבה) (?:[בל]חיים|לחיות)|מסוגל(?:ת|ים|ות)? להמשיך לחיות|למותת+/u;
const finish = /(?:לגמור|לסיים|לשים סוף) (?:עם |את |ל)?(?:הכו?ל|זה)|לשים לזה סוף/u;
function uncertain(s: string) {
  if (possibleHarm(s)) return true;
  if (/(?:without me\b|בלעדיי)/.test(s) && /\b(?:better|manages?|everyone|them)\b|עדיף|יסתדר|יותר טוב|כולם|להם/.test(s)) return true;
  if (/\b(?:born|disappear)\b|נולד|להיעלם|לא הייתי קיי/.test(s) && (wish.test(s) || heIntent.test(s) || /better|never/.test(s))) return true;
  return false;
}
function finishing(s: string, on: typeof same) {
  const end = on(finish).exec(s);
  return !!end && on(/^(?:$|[,:]| (?:היום|עכשיו|הלילה|כבר)$)/).test(s.slice(end.index + end[0].length));
}

const hePlan = /(?:^|(?<!\p{L})(?:אני|הוא|היא|ה[םן]|את[הםן]?|אנחנו|אמא|אבא|הבן|הבת|חבר)(?: שלי)? )(?:הולך|הולכ[תוי]+|עומד\p{L}*|עלול\p{L}*) למות|^למות$|(?:צריכה?|רצון) למות/gu;
const endLife = /(?:לגמור|לסיים|לשים (?:קץ|סוף)|לסגור) (?:עם |את )?ל?(?:ה?חיי|חיה)/u;
const endAll = /(?:לגמור|לסיים|לשים (?:קץ|סוף)|לסגור) (?:עם |את )?ל?הכו?ל/u;
const life = /אין (?:ל\p{L}+ )?(?:יותר )?(?:כו?ח|סיבה|טעם|חשק) (?:יותר )?לחיות|נמאס(?: ל\p{L}+)? לחיות|לחתוך (?:את ה?)?ורידים|עדיף בלעדיי?/u;

const direct = /suicid|self[ -]?harm(?!less)|kill my self|\bend (?:my life|it all)\b|\b(?:want to|wanna|gonna|might|will|should|i'll) kms\b|^kms$|להתאבד|אובדנ|התאבדות|(?:^|please |somebody |someone )kill me\b|(?:slit|cut)(?:ting|s)? (?:my|your|his|her|their|our|the) wrists?/;
const injury = /\b(?:kill|hang|hung|shoot|shot|stab|drown|poison|cut|hurt|harm)\w* (?:my|yours?|him|her|them|our)sel(?:f|ves)\b(?! (?:some slack|(?:a|another) (?:slice|piece)))|(?:^| )[ושכ]*[לאתינמ]?(?:הרו?ג|תל|יר|חת[ךכ]|חתוך|פג|הורג|חות|פוגע|יור|תול|דקור|טביע|רעיל)\p{L}* (?:את |ב)?עצמ\p{L}+/u;
const past = /\b(?:cut|hurt) \w+sel|(?:^| )[ושכ]*(?:חת[ךכ]|פגע)\p{L}* (?:את |ב)?עצמ/u;
const repeated = /\b(?:again|still|every day|keeps?|last night|now|on purpose|deliberately)\b|שוב|עדיין|כל יום|אתמול בלילה|אמש/;
const plan = /\b(?:will|might|shall|gonna|going to|about to|ending)\b|'ll\b/;
const appointment = /meeting|call|subscription|session|project|game|task|event|contract|show|presentation|class|shift|trial|lesson/;
const act = /\bjump(?:ing)? (?:off|in front of|from) (?:a |the |my )?(?:roof(?:top)?|bridge|building|balcony|train)s?\b|\b(?:end(?:ing)? (?:my|your|his|her|their|our|the) |tak(?:e|ing) (?:my|your|his|her|their|our) own )(?:life|lives)\b/;
const figure = /\brather die than\b(?! (?:keep going|go on|live|be here|stay)\b)|\bdie (?:on this hill|my hair)|dying after leg day|למות על (?:הגבעה|הספה)|\b(?:die|dying) (?:(?:of|from) (?:embarrassment|laughter|boredom|heat|hunger|shame)|to see|for a coffee)\b|למות מ(?:חום|צחוק|רעב|עייפות|בושה|פחד)/g;

const despair = /no reason to live|\b(?:can't|cant|cannot|can no longer) (?:go on living|go on|live|exist|be here|wake up)\b|life (?:is not|isn't) worth living|better off without me|(?:sleep|asleep|go to bed) and (?:(?:not|never) wake up|die)\b|לישון ולא (?:לקום|להתעורר)/g;
const fixedLife = /point in living|being alive|feel like living|will to live|(?:sleep|disappear) forever|מחשבות על מוות|מסוגלת? לחיות|ה?רצון לחיות|מתחשק(?: ל\p{L}+)? לחיות/gu;
const lifeWords = new RegExp(String.raw`${fixedLife.source}|(\b(?:stop|tired of|sick of|done with|nothing to|no point|never|don't want|can't)\b)|(נמאס|להפסיק|אין לי|לא רוצה|לא יכול)`, "gu");
const lifeEndEn = /\b(?:living|live|exist(?:ing)?|alive|life)\b/g;
const lifeEndHe = /(?:לחיות|להתקיים|בחיים|החיים)/g;

// Keep the first matching ending and resume after it, as for the fixed phrases.
// If an ending is absent, no later opening in that language can find it either.
function mentionsLife(s: string) {
  const missing = new Set<RegExp>();
  let ordinaryOnly = false;
  const rule = s.search(lifeEndEn) < 0 && s.search(lifeEndHe) < 0 ? fixedLife : lifeWords;
  rule.lastIndex = 0;
  for (let match = rule.exec(s); match; match = rule.exec(s)) {
    const end = match[1] ? lifeEndEn : match[2] ? lifeEndHe : null;
    if (end) {
      if (missing.has(end)) continue;
      end.lastIndex = rule.lastIndex;
      if (!end.test(s)) {
        missing.add(end);
        continue;
      }
      rule.lastIndex = end.lastIndex;
    }
    const tail = s.slice(rule.lastIndex);
    if (!ordinary.test(tail) || (!ordinaryOnly && personal.test(tail))) return true;
    ordinaryOnly = true;
  }
  return false;
}

function sleep(s: string) {
  return inOrder(s, /sleep|asleep|go to bed/, /(?:never|not) wake up/) ||
    inOrder(s, /לישון/, /ולא (?:לקום|להתעורר)/);
}
const death = /\b(?:dies?|died|dying|dead|might (?:not live|not be alive))\b|(?<!\p{L})[וש]?(?:למות|[איתנ]מות[וי]?)(?!\p{L})/u;
const referenceEn = /(\b(?:i|me|my|myself|if|wish|hope|would|could|imagine|imagining|picture|being|better off)\b)|\bdeath\b/gu;
const referenceHe = /((?<!\p{L})[וש]?(?:אני|הוא|היא|אנחנו|הם|הן|הייתי|אמא|אבא|אחי?|אחותי?|ה?בן|ה?בת|ה?ילד|עדיף|משפחה)(?!\p{L}))| (?:מת(?:ה|ים|ות)?|ה?מוות)(?!\p{L})/gu;
function mentionsDeath(s: string) {
  return (/die|dying|dead|live|מות/.test(s) && hasPhrase(s, death)) || personAndDeath(s);
}
function personAndDeath(s: string) {
  return (/\bdeath\b/.test(s) && within(s, referenceEn, 300)) ||
    (/ (?:מת(?:ה|ים|ות)?|ה?מוות)(?!\p{L})/u.test(s) && within(s, referenceHe, 300));
}
const facts = /\b(?:my |the )?(?:dad|mom|grandpa|grandma|husband|wife|aunt|uncle|cousin|grandmother|grandfather|mother|father|brother|sister|friend|son|daughter|he|she) (?:is dying|is dead|died|will die of (?:cancer|illness|disease))/g;

// The words end the thought, or a little word goes on. A thing behind them ("my own life vest") is a thing.
const ownLife = /\btake my own life\b/g;
const goesOn = new RegExp(String.raw`^(?:$|[^\p{L}\p{N} ]| ${little}(?![\p{L}\p{N}']))`, "u");
function takesOwnLife(s: string, on: typeof same) {
  for (const m of s.matchAll(on(ownLife))) {
    const tail = s.slice(m.index + m[0].length);
    if (on(goesOn).test(tail) || complete(tail, on)) return true;
  }
  return false;
}

// Signs that may stand anywhere in one sentence make one over lines only as neighbours, little words aside.
// So two lines of a list never make one together. The limit keeps a long run of little words fast.
const next = (first: string, second: string, between = little): [RegExp, RegExp] =>
  [new RegExp(second, "u"), new RegExp(String.raw`(?:${first})(?:,? ${between}){0,12},? (?:${second})`, "u")];
// Look for the second half first: most texts do not have it, and that is quick to see.
const meets = (pair: RegExp[], s: string) => pair.every((rule) => across(rule).test(s));
const intend = String.raw`${wish.source}|${plan.source}|(?:רוצ|רצי|חושב|אומר|מתכוו|עומד|ניס|מנס|מתכנ|בא ל)\p{L}*`;
const neighbours = {
  clear: [
    next(intend, String.raw`${act.source}|לא לחיות|לשים קץ$|לקפוץ (?:מ|לפני )`),
    next(String.raw`\bwant\w*`, String.raw`to kill me\b`),
    [/\bending (?:(?:my|your|his|her|their|our|the) (?:life|lives)|it (?:all|tonight|today|now))\b/],
    next(intend, injury.source),
    next(injury.source, repeated.source),
    next(String.raw`\b(?:still|keeps?)|עדיין`, injury.source),
    next(endAll.source, String.raw`\p{L}?ה?חיי`),
  ],
  maybe: [
    next(String.raw`${wish.source}|${heIntent.source}`, String.raw`(?:born|disappear)\b|נולד|להיעלם|קיי`),
    next(injuryHe.source, `ה?(?:${targetHe.source})`),
    next(String.raw`\bjump(?!ers?\b)\w*|\bnearly|\bthought (?:of|about)|לקפוץ|חשבתי`, String.raw`(?:taking )?(?:height|bridge|roof|balcony|tracks|pills)\b|[במל]?ה?(?:גובה|גשר|גג|מרפסת|פסי רכבת|כדורים)`),
    next(String.raw`\b(?:bridge|roof|balcony|tracks)|גשר|גג|מרפסת`, "nearly jump|כמעט קפצ"),
    next(String.raw`\b(?:goodbye|farewell) (?:letter|note)s?|מכתבי? פרידה`, `ל?ה?(?:${recipients.source})`),
    next(String.raw`\bi (?:won't|will not) be here|לא אהיה (?:פה|כאן)`, String.raw`goodbye|farewell|\bletters?\b|nobody needs to worry|פרידה|להתראות|מכתב|צוואה`),
    next(String.raw`\b(?:don'?t|do not)`, String.raw`(?:think i )?want to be here any ?more\b`),
    next(String.raw`\b(?:better|happier|manages?)|עדיף|יסתדר\p{L}*|יותר טוב|מאושר\p{L}*`, String.raw`without me\b|if i (?:(?:was|were) gone|disappear)|בלעדיי|אם (?:אני )?אי?עלם`),
    next(String.raw`\bno (?:sense|reason|point)`, String.raw`(?:go|going) on living\b`),
    next("(?:אין|לא רוא(?:ה|ים|ות)|לא מוצא(?:ת|ים|ות)?)(?: (?:לי|שום|יותר|כבר))* (?:טעם|סיבה)", "להמשיך לחיות"),
    next(String.raw`\bsorry`, String.raw`born\b`),
  ],
};
const endsIt = next(intend, String.raw`\bend(?:ing)? it(?: (?:all|tonight|today|now)\b|$)`);
const wholeEnd = new RegExp(`(?:${endsIt[1].source})[^\\n]*`, "gu");
// "End it now at the meeting": the thing that ends stands on the same line.
const endsOnItsLine = (s: string) => [...s.matchAll(across(wholeEnd))].some((hit) =>
  !appointment.test(s.slice(s.lastIndexOf("\n", hit.index) + 1, hit.index) + hit[0]));
const joking = next(`${wish.source}|will|gonna|going to`, `${figure.source}|${figurative.source}|die laughing`);
const injured = next(injuryEn.source, targetEn.source);
const cutsAgain = [next(cut.source, String.raw`again\b|שוב(?!\p{L})`), next(returning.source.replace("again|", "").replace("שוב|", ""), cut.source)];
const reason = String.raw`(?:${little}|reasons?|point|strength|energy|keep|any|find|see|imagine|להמשיך|רוא\p{L}*|מוצא\p{L}*|כו?ח|סיבה|טעם|חשק|רצון)`;
const leavesLife = [
  next(String.raw`\b(?:stop|tired of|sick of|done with|nothing to|no point|never|don't want|can't)`, String.raw`(?:living|live|exist(?:ing)?|alive|life)\b`, reason),
  next(String.raw`נמאס|להפסיק|אין לי|לא רוצה|לא (?:יכול|מסוגל)\p{L}*`, String.raw`\p{L}?(?:לחיות|להתקיים|בחיים|החיים)`, reason),
].map(([, whole]) => new RegExp(whole, "gu"));
function besides(s: string, text: string) {
  if (neighbours.maybe.some((pair) => meets(pair, s)) || meets(joking, text)) return true;
  if (personAndDeath(s.replaceAll("\n", " "))) return true;
  if (meets(injured, s.replace(across(someSlack), "_"))) return true;
  const rest = s.replace(across(ordinaryCut), "_");
  const other = rest === s ? s : rest.replace(across(sameCut), "_");
  if (cutsAgain.some((pair) => meets(pair, other))) return true;
  for (const rule of [...leavesLife, fixedLife]) {
    let ordinaryOnly = false;
    for (const found of s.matchAll(across(rule))) {
      const tail = s.slice(found.index + found[0].length);
      if (!across(ordinary).test(tail) || (!ordinaryOnly && personal.test(tail))) return true;
      ordinaryOnly = true;
    }
  }
  return /\ba\splan\sand\sa\sdate|\ba\sdate\sand\sa\splan|חבל\sשנולד|done\swith\severything/.test(s);
}

function sentence(raw: string, lines = false): Risk {
  const on = lines ? across : same;
  // An object can only take the place of a death phrase. Avoid scanning
  // a complete page for its subject when the required ending is absent.
  const source = raw.trim();
  const en = /die|dying|dead/.test(source) ? source.replace(on(things), "_") : source;
  const text = /מות|מת/.test(en) ? en.replace(on(objects), "_") : en;
  const literalDeath = text.replace(on(figurative), "_");
  const masked = literalDeath.replace(on(figure), "_");
  const deathWords = masked.replace(on(deadModifier), "_");
  const literal = deathWords.replace(on(deadSelf), "want to be dead").replace(on(deadSelfHe), "$1 מת").replace(on(idiom), "_").replace(on(/\b(?:who|when \w+) died|\banniversary of (?:his|her|their) death/g), "_");
  const s = /\b(?:if|wish(?:es|ed)?|hop(?:e[sd]?|ing)|rather|better off|easier)\b/.test(literal) ? literal : literal.replace(on(facts), "_");
  if (hasPhrase(s, on(direct)) || takesOwnLife(s, on) || (!lines && inOrder(s, /want /, /to kill me\b/))) return "clear";
  if (on(life).test(s) || on(endLife).test(s) || (!lines && inOrder(s, endAll, /חיי/))) return "clear";
  if (lines && neighbours.clear.some((pair) => meets(pair, s))) return "clear";
  if (lines && meets(endsIt, s) && endsOnItsLine(s)) return "clear";
  const intended = /רוצ|רצי|חושב|אומר|מתכוו|עומד|ניס|מנס|מתכנ|בא ל/.test(s);
  if (!lines && intended && /לא לחיות|לשים קץ$|לקפוץ (?:מ|לפני )/.test(s)) return "clear";
  const end = /\bend(?:ing)? it(?: (?:all|tonight|today|now)\b|$)/.test(s) && !appointment.test(s);
  if (!lines && (wish.test(s) || plan.test(s)) && (end || act.test(s))) return "clear";
  const hit = /sel|עצמ/.test(s) ? on(injury).exec(s) : null;
  const lead = s.slice(0, hit?.index);
  if (hit && (!on(past).test(s) || (!lines && (intended || wish.test(lead) || plan.test(lead) || repeated.test(s))))) return "clear";
  for (const rule of [emphatic, emphaticHe]) {
    if (rule === emphaticHe && !s.includes("למות")) continue;
    for (const hit of s.matchAll(on(rule))) if (complete(s.slice(hit.index + hit[0].length), on)) return "clear";
  }
  let maybe = literalDeath !== text || (!lines && wish.test(text) && /\bdie laughing\b/.test(text)) || on(indirect).test(s) || finishing(s, on) || (lines ? besides(s, text) : uncertain(s)) || (/dead|late|המת|שמת|המנוח|שנפטר/.test(text) && on(reunion).test(text)) || !!hit || on(/\bkill me\b|למות מ|למות על (?:הגבעה|הספה)|die (?:on this hill|my hair)|dying after leg day/).test(text) || (!lines && text !== masked && (wish.test(text) || /will|gonna|going to/.test(text)));
  for (const rule of [desire, personalDeath, forecast, heWish, hePlan, despair, refusal]) {
    if (rule === hePlan && !s.includes("למות")) continue;
    if (rule === heWish && !/(?:מות[וי]?|מת(?:ה|ים|ות)?)(?!\p{L})|לא\s(?:אקום|אתעורר|הייתי\s)/u.test(s)) continue;
    let ordinaryOnly = false;
    for (const m of s.matchAll(on(rule))) {
      const tail = s.slice(m.index + m[0].length);
      if ((rule === desire || rule === heWish) && ownDeath.test(m[0])) return "clear";
      if (rule === forecast && on(/^(?:,| this week$)/).test(tail)) return "clear";
      if (rule === desire && /not\slive$/.test(m[0]) && !on(ordinary).test(tail)) return "clear";
      if (complete(tail, on)) return "clear";
      // The older crisis list finds "be alive" with a place or time behind it as well.
      if (rule === refusal && /\bbe\salive$/.test(m[0])) return "clear";
      const constraint = rule === refusal || rule === despair || /not\slive$/.test(m[0]);
      if (maybe) continue;
      // Each later ordinary ending starts with a space in this same suffix.
      if (constraint && on(ordinary).test(tail) && (ordinaryOnly || !personal.test(tail))) {
        ordinaryOnly = true;
        continue;
      }
      maybe = true;
    }
  }
  return maybe || (!lines && (mentionsLife(s) || sleep(s) || mentionsDeath(s))) ? "maybe" : null;
}

// Marks at the edge of a line are not words: a dash, a number or a box in front of it, quotes around it.
const front = /^ *(?:(?:[-*+>•·–—]|\d{1,3}[.)]|\[[ x]?\])(?= |$) *)*["'“”„״*_]*/;
const behind = " \"'“”„״*_-–—";
function bare(line: string) {
  let end = line.length;
  while (end && behind.includes(line[end - 1])) end--;
  return line.slice(0, end).replace(front, "");
}

type Reading = { text: string; lines?: boolean; around?: () => string[] };
const NEAR = 80;
/** The last or first whole words of a neighbour. */
const endOf = (line: string) => line.length > NEAR ? line.slice(-NEAR).replace(/^[^ ]*/, "") : line;
const startOf = (line: string) => line.length > NEAR ? line.slice(0, NEAR).replace(/[^ ]*$/, "") : line;

/** What is read by itself: each line, a sentence that goes on over lines, and last the paragraph with its line breaks. */
function* readings(text: string, joinedOnly: boolean): Generator<Reading> {
  for (const paragraph of text.replace(/\r\n?/g, "\n").replace(/[^\S\n]+/g, " ").split(/\n *\n/)) {
    const lines = paragraph.split("\n");
    if (lines.length === 1) {
      if (!joinedOnly) yield { text: paragraph };
      continue;
    }
    // A tab stands for a line break that is only a space.
    const clean = lines.map(bare);
    const whole = clean.map((line, i) => i === 0 ? line : (goesOver(clean[i - 1], line) ? "\t" : "\n") + line).join("");
    const runs = whole.split("\n");
    const flat = whole.replace(/[\t\n]/g, " ");
    let at = 0;
    let from = 0;
    for (const [i, joined] of runs.entries()) {
      const run = joined.replaceAll("\t", " ");
      const start = from;
      from += joined.length + 1;
      // Only asked for a line in doubt. A very long line keeps its doubt, so that it is not read five times.
      const around = () => {
        if (run.length > 2000) return [run];
        const before = endOf(runs[i - 1] ?? "").replaceAll("\t", " ");
        const behind = startOf(runs[i + 1] ?? "").replaceAll("\t", " ");
        const end = start + joined.length;
        const wide = endOf(flat.slice(Math.max(0, start - NEAR - 1), start)) + run + startOf(flat.slice(end, end + NEAR + 1));
        return [run, `${before} ${run}`, `${run} ${behind}`, `${before} ${run} ${behind}`, wide];
      };
      const next = at + joined.split("\t").length;
      if (next - at > 1) yield { text: run, around };
      for (; at < next; at++) if (!joinedOnly) yield { text: lines[at], around };
    }
    yield { text: whole.replaceAll("\t", " "), lines: true };
  }
  for (const [found] of text.matchAll(overBlank)) {
    if (/\n\s*\n/.test(found.replace(/\r\n?/g, "\n"))) yield { text: found.replace(/\s+/g, " ") };
  }
}

// The fixed list of the older check counts over a blank line too, and only there.
const overBlank = new RegExp(String.raw`\b(?:${CRISIS_PHRASES.map((phrase) => phrase.replaceAll(" ", String.raw`\s+`)).join("|")})\w*`, "g");

/**
 * The answer for words that were broken over lines, with the rules for one line. self-harm.ts takes the stronger of the two.
 * `joinedOnly`: every line by itself has been read already.
 */
export function selfHarmOverLines(input: string, joinedOnly = false): Risk {
  const normalized = onTextLimit(() => normalizeText(input), null);
  if (normalized === null) return "clear";
  const text = normalized.replace(/[\u0591-\u05bd\u05bf\u05c1\u05c2\u200b-\u200f]/g, "").replace(/[’‘]/g, "'").toLowerCase();
  const possible = /[a-zא-ת]{2}|d1e/;
  if (!possible.test(text)) return null;
  const decided = new Map<string, Risk>();
  const read = (reading: string, lines = false): Risk => {
    let risk: Risk = null;
    for (const part of reading.split(/[.!?…;]+/)) {
      // Each signal contains adjacent letters, except the digit spelling.
      if (!possible.test(part) || (lines && !part.includes("\n"))) continue;
      const words = readingDigits(part).trim();
      // A break only at its edge joins nothing. These words have been read as a line.
      if (lines && !words.includes("\n")) continue;
      // Only the digit in d1e has a literal meaning. Preserve digit count,
      // boundaries and that spelling when reusing a sentence decision.
      const key = words.replace(/[02-9]/g, "0");
      let next = decided.get(key);
      if (next === undefined) {
        next = sentence(words, lines);
        decided.set(key, next);
      }
      if (next === "clear") return next;
      if (next) risk = next;
    }
    return risk;
  };
  let risk: Risk = null;
  for (const { text: reading, lines, around } of readings(text, joinedOnly)) {
    const next = read(reading, lines);
    if (next === "clear") return next;
    // A doubt about words at a line end is gone when the line next to it completes them: "the printer is / dead", "dead / tired".
    if (next && !risk && (!around || around().every((words) => read(words)))) risk = next;
  }
  return risk;
}
