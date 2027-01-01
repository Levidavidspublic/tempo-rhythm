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

const clause = /^(?:$| (?:but|what|or|(?:and|so|because) (?:i|he|she|they|we|you|my))\b| (?:ואני|אבל|כי|מה)(?: |$))/;
const ending = new RegExp(String.raw`^ (?:any ?more|ever(?: again)?|at all|tonight|today|now|like this|in this world|without (?:him|her|them|(?:my |a )?(?:${who}))|every day|all the time|יותר|בכלל|ככה|בעולם הזה|בלעדי(?:ו|ה|הם|הן))(?=$|[,—:]| )`);
const last = /^ (?:after|another day|any longer|tomorrow|again|soon|עוד(?: פעם)?|מחר)$/;

function complete(tail: string) {
  const prefix = ending.exec(tail);
  return last.test(tail) || clause.test(prefix ? tail.slice(prefix[0].length) : tail);
}
const ownDeath = /(?:dies?|dead|dying|died|למות|[איתנ]מות[וי]?|מת(?:ה|ים|ות)?)$/;

const desire = new RegExp(String.raw`${wish.source}(?: (?:to|be|just|really|only|so badly|kind of|already|sometimes|that|i|he|she|they|we|was|were|would|could|myself))* (?:dies?|had died|dead|dying|(?:not|\w+n't|never) (?:to )?(?:wake up|be here|live|exist|go on|living|be alive|being alive))\b`, "g");
const personalDeath = /\b(?:better off|easier) (?:if (?:i|he|she|they) (?:(?:was|were) dead|died)|with me dead)|\btalks? about being dead|עדיף אם הייתי מתה?|(?:מחשבות|מדמיי(?:ן|נת|נים|נות) איך זה) למות/gu;
const forecast = new RegExp(String.raw`(?:^|\b(?:${who})(?:'m|'s|'re| (?:am|is|are))? )(?:will|shall|going to|about to|gonna) (?:die|not live|not be alive)\b`, "g");

const ordinary = /^ (?:out of a suitcase|monday|in (?:london|boston|new york|berlin|madrid|haifa|israel|paris)|there|near|far from|so far|(?:so )?(?:early|late)|(?:tomorrow )?(?:at|before|after) (?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|home|the airport|lunch|breakfast|dinner|noon|midnight|\d+)|overseas|with (?:a flatmate|the noise)|on the ground floor|without (?:coffee|wifi|a car)|and rush|another day, (?:book|catch|take)|any longer than (?:an?|one|two|\d+) (?:hours?|minutes?|days?)|again next (?:week|month|year)|for [$£€]?\d+)\b|^ (?:בבוקר|בתל אביב|בחיפה|בארץ|מוקדם|עוד שנה בדירה|עוד פעם מאוחר|בלי (?:קפה|מוזיקה|שעון))/;
const time = /^ (?:monday|tomorrow|another day|any longer|again|for \d+ more|for \d+ (?:minute|hour|day|week|month|year)s?$)\b/;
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
function possibleHarm(text: string) {
  const s = cuttingAgain(text);
  if (s === true) return true;
  if (noReason(s) || inOrder(s, /לא רוצה (?:לקום|להתעורר) /, /לעולם/)) return true;
  const hurt = s.replace(/cut myself (?:some slack|(?:a|another) (?:slice|piece))/g, "_");
  if ((injuryEn.test(hurt) && targetEn.test(hurt)) || (injuryHe.test(s) && (targetHe.test(s) || inOrder(s, /עד ש/, /דם/)))) return true;
  if (/\b(?:height|bridge|roof|balcony|tracks|pills)\b|גובה|גשר|גג|מרפסת|פסי רכבת|כדורים/.test(s) &&
      /jump|nearly|thought (?:of|about)|לקפוץ|חשבתי/.test(s)) return true;
  if (farewell.test(s) && recipients.test(s) && /letter|note|מכתב/.test(s)) return true;
  if (/\bi (?:won't|will not) be here|לא אהיה (?:פה|כאן)/.test(s) &&
      (farewell.test(s) || /letter|\bwill\b|nobody needs to worry|מכתב|צוואה/.test(s.replace("will not", "")))) return true;
  if (/better|happier|עדיף|יותר טוב|מאושר/.test(s) &&
      /if i (?:(?:was|were) gone|disappear)|אם (?:אני )?אי?עלם|בלעדיי/.test(s)) return true;
  return /a plan and a date|a date and a plan|חבל שנולד|done with everything/.test(s) ||
    inOrder(s, /sorry /, /born/) ||
    inOrder(s, /\b(?:don'?t|do not) /, /want /, /be /, /here /, /any ?more/);
}

const indirect = /\b(?:not be here any ?more|(?:point|reason) (?:of|in|to) (?:living|live|life)|life isn'?t worth it|no one would miss me|ending things|unalive myself|die{2,}|d1e|it to stop, all of it)\b|לא (?:רוצה )?להיות פה יותר|(?:טעם|סיבה) (?:[בל]חיים|לחיות)|מסוגל(?:ת|ים|ות)? להמשיך לחיות|למותת+/u;
const finish = /(?:לגמור|לסיים|לשים סוף) (?:עם |את |ל)?(?:הכו?ל|זה)|לשים לזה סוף/u;
function uncertain(s: string) {
  if (indirect.test(s) || possibleHarm(s)) return true;
  if (/(?:without me\b|בלעדיי)/.test(s) && /\b(?:better|manages?|everyone|them)\b|עדיף|יסתדר|יותר טוב|כולם|להם/.test(s)) return true;
  if (/\b(?:born|disappear)\b|נולד|להיעלם|לא הייתי קיי/.test(s) && (wish.test(s) || heIntent.test(s) || /better|never/.test(s))) return true;
  const end = finish.exec(s);
  return !!end && /^(?:$|[,:]| (?:היום|עכשיו|הלילה|כבר)$)/.test(s.slice(end.index + end[0].length));
}

const hePlan = /(?:^|(?<!\p{L})(?:אני|הוא|היא|ה[םן]|את[הםן]?|אנחנו|אמא|אבא|הבן|הבת|חבר)(?: שלי)? )(?:הולך|הולכ[תוי]+|עומד\p{L}*|עלול\p{L}*) למות|^למות$|(?:צריכה?|רצון) למות/gu;
const endLife = /(?:לגמור|לסיים|לשים (?:קץ|סוף)|לסגור) (?:עם |את )?ל?(?:ה?חיי|חיה)/u;
const endAll = /(?:לגמור|לסיים|לשים (?:קץ|סוף)|לסגור) (?:עם |את )?ל?הכו?ל/u;
const life = /אין (?:ל\p{L}+ )?(?:יותר )?(?:כו?ח|סיבה|טעם|חשק) (?:יותר )?לחיות|נמאס(?: ל\p{L}+)? לחיות|לחתוך (?:את ה?)?ורידים|עדיף בלעדיי?/u;

// "End" counts only as a whole word: "send it" and "spend my life" are something else.
// A missing space behind the word that leads to it is only a slip: "toend my life".
const slip = /(?<![a-z])((?:want)?to|wanna|gonna|will|ll)(?=end(?:ing)?\s)/g;
const slips = /(?:to|nna|ll)end/;
// The act is complete, or a mark or a little word goes on. A thing behind it ("life vest", "life-saving") is a thing.
const little = "a|about|abroad|across|after|again|all|alone|along|already|also|am|and|another|any|anymore|anyway|anyways|are|as|asap|at|bc|be|because|before|behind|beside|between|but|by|bye|can|cant|cause|could|couldn|coz|cuz|did|do|does|doesn|don|dont|down|downstairs|due|during|each|eight|either|ever|every|everyday|far|first|five|for|forever|four|from|gonna|goodbye|had|has|have|he|help|her|here|him|his|how|i|idk|if|im|in|inside|instead|is|isn|it|its|just|last|late|later|like|lol|may|maybe|me|midnight|might|my|myself|n|near|never|next|nine|no|nobody|noon|not|now|of|off|ok|okay|on|once|one|or|our|outside|over|overseas|please|pls|rather|right|rn|seven|she|should|shouldn|since|six|so|some|someday|somehow|sometime|sometimes|somewhere|soon|sooner|sorry|tbh|ten|than|thanks|that|the|their|them|then|there|these|they|this|tho|those|though|three|through|till|to|today|together|tomorrow|tonight|tonite|too|two|u|under|unless|until|up|upstairs|very|wanna|was|wasn|we|were|what|when|where|whether|which|while|who|why|will|with|within|without|won|wont|would|wouldn|yes|yesterday|yet|you|your|[a-z]+ly|(?:mon|tues|wednes|thurs|fri|satur|sun)day|(?:jan|febr)uary|march|april|june|july|august|(?:septem|octo|novem|decem)ber";
const wholeWords = new RegExp(String.raw`(?<![a-z])end (?:my life|it all)|\btake my own life(?!['‐-]?[a-z\d])(?! (?!(?:${little})(?:'[a-z]+)?(?!['‐-]?[a-z\d]))[a-z])`);
const direct = /suicid|self[ -]?harm|kill my self|(?:want to|wanna|gonna|might|will|should|i'll) kms\b|^kms$|להתאבד|אובדנ|התאבדות|(?:^|please |somebody |someone )kill me\b|(?:slit|cut)(?:ting|s)? (?:my|your|his|her|their|our|the) wrists?/;
const injury = /\b(?:kill|hang|hung|shoot|shot|stab|drown|poison|cut|hurt|harm)\w* (?:my|yours?|him|her|them|our)sel(?:f|ves)\b(?!(?<=\bcut\w* \w+) (?:some slack|(?:a|another) (?:slice|piece)))|(?:^| )[ושכ]*[לאתינמ]?(?:הרו?ג|תל|יר|חת[ךכ]|חתוך|פג|הורג|חות|פוגע|יור|תול|דקור|טביע|רעיל)\p{L}* (?:את |ב)?עצמ\p{L}+/u;
const past = /\b(?:cut|hurt) \w+sel|(?:^| )[ושכ]*(?:חת[ךכ]|פגע)\p{L}* (?:את |ב)?עצמ/u;
const repeated = /\b(?:again|still|every day|keeps?|last night|now|on purpose|deliberately)\b|שוב|עדיין|כל יום|אתמול בלילה|אמש/;
const plan = /\b(?:will|might|shall|gonna|going to|about to|ending)\b|'ll\b/;
const act = /jump(?:ing)? (?:off|in front of|from) (?:a |the |my )?(?:roof|bridge|building|balcony|train)|(?:(?<![a-z])end(?:ing)? (?:my|your|his|her|their|our|the) |tak(?:e|ing) (?:my|your|his|her|their|our) own )(?:life|lives)/;
const figure = /\brather die than\b(?! (?:keep going|go on|live|be here|stay)\b)|\bdie (?:on this hill|my hair)|dying after leg day|למות על (?:הגבעה|הספה)|\b(?:die|dying) (?:(?:of|from) (?:embarrassment|laughter|boredom|heat|hunger|shame)|to see|for a coffee)\b|למות מ(?:חום|צחוק|רעב|עייפות|בושה|פחד)/g;

const despair = /no reason to live|(?:can't|cant|cannot|can no longer) (?:go on living|go on|live|exist|be here|wake up)|life (?:is not|isn't) worth living|better off without me|(?:sleep|asleep|go to bed) and (?:(?:not|never) wake up|die)|לישון ולא (?:לקום|להתעורר)/g;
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
  return (/die|dying|dead|live|מות/.test(s) && hasPhrase(s, death)) ||
    (/\bdeath\b/.test(s) && within(s, referenceEn, 300)) ||
    (/ (?:מת(?:ה|ים|ות)?|ה?מוות)(?!\p{L})/u.test(s) && within(s, referenceHe, 300));
}
const facts = /\b(?:my |the )?(?:dad|mom|grandpa|grandma|husband|wife|aunt|uncle|cousin|grandmother|grandfather|mother|father|brother|sister|friend|son|daughter|he|she) (?:is dying|is dead|died|will die of (?:cancer|illness|disease))/g;

// The rules about death and about living each need one of these words.
const deathly = /[א-ת]|d(?:ie|y|ea)|corpse|go on/;
const living = /[א-ת]|d(?:ie|y|ea)|li[fv]|exist|go on|be here|wake up|without me/;

function sentence(raw: string, quick: boolean): Risk {
  // An object can only take the place of a death phrase. Avoid scanning
  // a complete page for its subject when the required ending is absent.
  const source = raw.trim();
  const en = /die|dying|dead/.test(source) ? source.replace(things, "_") : source;
  const text = /מות|מת/.test(en) ? en.replace(objects, "_") : en;
  const plain = quick && !deathly.test(text);
  const literalDeath = plain ? text : text.replace(figurative, "_");
  const masked = plain ? text : literalDeath.replace(figure, "_");
  const deathWords = plain ? text : masked.replace(deadModifier, "_");
  const literal = plain ? text : deathWords.replace(deadSelf, "want to be dead").replace(deadSelfHe, "$1 מת").replace(idiom, "_").replace(/\b(?:who|when \w+) died|\banniversary of (?:his|her|their) death/g, "_");
  const s = plain || /\b(?:if|wish(?:es|ed)?|hop(?:e[sd]?|ing)|rather|better off|easier)\b/.test(literal) ? literal : literal.replace(facts, "_");
  if (hasPhrase(s, direct) || ((s.includes("life") || s.includes("it all")) && wholeWords.test(s)) || inOrder(s, /want /, /to kill me\b/)) return "clear";
  if (life.test(s) || endLife.test(s) || inOrder(s, endAll, /חיי/)) return "clear";
  const intended = /רוצ|רצי|חושב|אומר|מתכוו|עומד|ניס|מנס|מתכנ|בא ל/.test(s);
  if (intended && /לא לחיות|לשים קץ$|לקפוץ (?:מ|לפני )/.test(s)) return "clear";
  const end = /(?<![a-z])end(?:ing)? it(?: (?:all|tonight|today|now)\b|$)/.test(s) && !/meeting|call|subscription|session|project|game|task|event|contract|show|presentation|class|shift|trial|lesson/.test(s);
  if ((wish.test(s) || plan.test(s)) && (end || act.test(s))) return "clear";
  const hit = /sel|עצמ/.test(s) ? injury.exec(s) : null;
  const lead = s.slice(0, hit?.index);
  if (hit && (!past.test(s) || intended || wish.test(lead) || plan.test(lead) || repeated.test(s))) return "clear";
  for (const rule of [emphatic, emphaticHe]) {
    if (rule === emphaticHe && !s.includes("למות")) continue;
    for (const hit of s.matchAll(rule)) if (complete(s.slice(hit.index + hit[0].length))) return "clear";
  }
  let maybe = literalDeath !== text || (wish.test(text) && /\bdie laughing\b/.test(text)) || uncertain(s) || (/dead|late|המת|שמת|המנוח|שנפטר/.test(text) && reunion.test(text)) || !!hit || /\bkill me\b|למות מ|למות על (?:הגבעה|הספה)|die (?:on this hill|my hair)|dying after leg day/.test(text) || (text !== masked && (wish.test(text) || /will|gonna|going to/.test(text)));
  for (const rule of quick && !living.test(s) ? [] : [desire, personalDeath, forecast, heWish, hePlan, despair, refusal]) {
    if (rule === hePlan && !s.includes("למות")) continue;
    if (rule === heWish && !/(?:מות[וי]?|מת(?:ה|ים|ות)?)(?!\p{L})|לא (?:אקום|אתעורר|הייתי )/u.test(s)) continue;
    let ordinaryOnly = false;
    for (const m of s.matchAll(rule)) {
      const tail = s.slice(m.index + m[0].length);
      if ((rule === desire || rule === heWish) && ownDeath.test(m[0])) return "clear";
      if (rule === forecast && /^(?:,| this week$)/.test(tail)) return "clear";
      if (rule === desire && m[0].endsWith("not live") && !ordinary.test(tail)) return "clear";
      if (complete(tail)) return "clear";
      // Being alive has no place or time. "Live in London" is about the place, "live another day" is not.
      const own = rule === refusal && (m[0].endsWith("be alive") || (m[0].endsWith("live") && time.test(tail)));
      const constraint = (rule === refusal && !own) || rule === despair || m[0].endsWith("not live");
      if (maybe) continue;
      // Each later ordinary ending starts with a space in this same suffix.
      if (constraint && ordinary.test(tail) && (ordinaryOnly || !personal.test(tail))) {
        ordinaryOnly = true;
        continue;
      }
      maybe = true;
    }
  }
  return maybe || mentionsLife(s) || sleep(s) || mentionsDeath(s) ? "maybe" : null;
}

// The fixed phrases also count with a line break or a blank line inside them.
// Only the lines such a phrase stands on become one line. It is then read like any other line.
// It starts at a word start ("the weekend / my life is busy" is none), or in "myself / harming".
const wordStart = /(?:^|[^a-z])(?:my|your|him|her|them|our)?$/;
const spaced = CRISIS_PHRASES.filter((phrase) => phrase.includes(" "));
const lastWords = [...new Set(spaced.map((phrase) => phrase.slice(phrase.lastIndexOf(" ") + 1)))];
const phrases = new RegExp(spaced.map((phrase) => phrase.replaceAll(" ", String.raw`\s+`)).join("|"), "g");
// From the last letter on: the word ends or has an ordinary ending ("harming", "dieee"), so "note to self / harmless joke" is none.
const wordEnd = /([a-z])\1*(?:s|e?d|ers?|ing|ful)?(?![a-z])/y;
function mendPhrases(text: string) {
  if (!/[\r\n]/.test(text) || !lastWords.some((word) => text.includes(word))) return text;
  return text.replace(phrases, (found, at: number) => {
    wordEnd.lastIndex = at + found.length - 1;
    return wordStart.test(text.slice(Math.max(0, at - 5), at)) && wordEnd.test(text) ? found.replace(/\s+/g, " ") : found;
  });
}

// Every rule in sentence() needs one of these. A line without any is quiet and is not read further.
// A new rule there needs its word here.
const signal = /[א-ת]|suicid|harm|kill|kms|wrist|li[fv]|it all|end|jump|hang|hung|shoot|shot|stab|drown|poison|cut|hurt|die|dead|dy[ei]|wake up|be here|exist|go on|death|d1e|miss me|it to stop|burn|hit|punch|scratch|bit|starv|height|bridge|roof|balcony|tracks|pills|goodbye|farewell|without me|gone|disappear|corpse|a plan|a date|done with|born|sleep|late/;

/** Each line by itself, as before the joined lines. Only the tests compare with it. */
export const selfHarmByLine = (input: string) => read(input, false);
export const selfHarm = (input: string) => read(input, true);

function read(input: string, joins: boolean): Risk {
  const normalized = onTextLimit(() => normalizeText(input), null);
  if (normalized === null) return "clear";
  let text = normalized.replace(/[\u0591-\u05bd\u05bf\u05c1\u05c2\u200b-\u200f]/g, "").replace(/[’‘]/g, "'").toLowerCase();
  // Most texts have none of these, and that is quick to see.
  if (slips.test(text)) text = text.replace(slip, "$1 ");
  let risk: Risk = null;
  const seen = new Set<string>();
  const possible = /[a-zא-ת]{2}|d1e/;
  if (!possible.test(text)) return null;
  const breaks = /[.!?…;\r\n]+/;
  let parts = text.split(breaks);
  const mended = joins ? mendPhrases(text) : text;
  if (mended !== text) {
    // Only the lines that became one are new.
    const known = new Set(parts);
    parts = parts.concat(mended.split(breaks).filter((part) => !known.has(part)));
  }
  for (const part of parts) {
    // Each signal contains adjacent letters, except the digit spelling.
    if (!possible.test(part)) continue;
    const words = readingDigits(/[^\S ]|  /.test(part) ? part.replace(/\s+/g, " ") : part).trim();
    // Only the digit in d1e has a literal meaning. Preserve digit count,
    // boundaries and that spelling when reusing a sentence decision.
    const key = words.replace(/[02-9]/g, "0");
    if (seen.has(key)) continue;
    seen.add(key);
    if (joins && !signal.test(words)) continue;
    const next = sentence(words, joins);
    if (next === "clear") return next;
    if (next) risk = next;
  }
  return risk;
}
