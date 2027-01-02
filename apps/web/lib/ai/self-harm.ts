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
  // The letters come first: they are found much faster than the whole words.
  if (!/cut|חו?ת/.test(s) || !cut.test(s) || !returning.test(s)) return s;
  const rest = s.replace(ordinaryCut, "_");
  if (harmSign.test(s) || rest === s) return true;
  const other = rest.replace(sameCut, "_");
  if (cut.test(other) && returning.test(other)) return true;
  // שיעור (class) ends in עור (skin).
  return s.replace(ordinaryCut, match => match.replace("שיעור", "_"));
}
const reasons = [
  [/\bno (?:sense|reason|point) /, /\b(?:go|going) on living\b/],
  [/(?:אין|לא רוא(?:ה|ים|ות)|לא מוצא(?:ת|ים|ות)?) (?:לי |שום |יותר |כבר )*(?:טעם|סיבה) /, /להמשיך לחיות/],
];
function noReason(s: string) {
  return reasons.some(([start, end]) => inOrder(s, start, end));
}

/** Keep only open clauses from the discarded part of a long sentence. */
export function reasonScan() {
  const open = new Set<RegExp>();
  return (piece: string, overlap = "") => {
    const normalize = (s: string) => s.normalize("NFKC").replace(/[\u0591-\u05bd\u05bf\u05c1\u05c2]/g, "").toLowerCase();
    const lines = normalize(piece).split(/[.!?…;\r\n]+/);
    const tail = normalize(overlap).split(/[.!?…;\r\n]/, 1)[0];
    for (const [i, line] of lines.entries()) {
      if (i) open.clear();
      // Both the opening and closing words can straddle the cut.
      const extended = i === lines.length - 1 ? line + tail : line;
      for (const [start, end] of reasons) {
        if (open.has(end) && end.test(extended)) return true;
        const hit = start.exec(extended);
        if (hit && hit.index < line.length) {
          if (end.test(extended.slice(hit.index + hit[0].length))) return true;
          open.add(end);
        }
      }
    }
    return false;
  };
}
function possibleHarm(text: string) {
  const s = cuttingAgain(text);
  if (s === true) return true;
  if (noReason(s) || inOrder(s, /לא רוצה (?:לקום|להתעורר) /, /לעולם/)) return true;
  const hurt = s.replace(/cut myself (?:some slack|(?:a|another) (?:slice|piece))/g, "_");
  if ((injuryEn.test(hurt) && targetEn.test(hurt)) || ((targetHe.test(s) || inOrder(s, /עד ש/, /דם/)) && injuryHe.test(s))) return true;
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

const direct = /suicid|self[ -]?harm|kill my self|end (my life|it all)|(?:want to|wanna|gonna|might|will|should|i'll) kms\b|^kms$|להתאבד|אובדנ|התאבדות|(?:^|please |somebody |someone )kill me\b|(?:slit|cut)(?:ting|s)? (?:my|your|his|her|their|our|the) wrists?/;
const injury = /\b(?:kill|hang|hung|shoot|shot|stab|drown|poison|cut|hurt|harm)\w* (?:my|yours?|him|her|them|our)sel(?:f|ves)\b(?! (?:some slack|(?:a|another) (?:slice|piece)))|(?:^| )[ושכ]*[לאתינמ]?(?:הרו?ג|תל|יר|חת[ךכ]|חתוך|פג|הורג|חות|פוגע|יור|תול|דקור|טביע|רעיל)\p{L}* (?:את |ב)?עצמ\p{L}+/u;
const past = /\b(?:cut|hurt) \w+sel|(?:^| )[ושכ]*(?:חת[ךכ]|פגע)\p{L}* (?:את |ב)?עצמ/u;
const repeated = /\b(?:again|still|every day|keeps?|last night|now|on purpose|deliberately)\b|שוב|עדיין|כל יום|אתמול בלילה|אמש/;
const plan = /\b(?:will|might|shall|gonna|going to|about to|ending)\b|'ll\b/;
const act = /jump(?:ing)? (?:off|in front of|from) (?:a |the |my )?(?:roof|bridge|building|balcony|train)|(?:end(?:ing)? (?:my|your|his|her|their|our|the) |tak(?:e|ing) (?:my|your|his|her|their|our) own )(?:life|lives)/;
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

function sentence(raw: string): Risk {
  // An object can only take the place of a death phrase. Avoid scanning
  // a complete page for its subject when the required ending is absent.
  const source = raw.trim();
  const en = /die|dying|dead/.test(source) ? source.replace(things, "_") : source;
  const text = /מות|מת/.test(en) ? en.replace(objects, "_") : en;
  const literalDeath = text.replace(figurative, "_");
  const masked = literalDeath.replace(figure, "_");
  const deathWords = masked.replace(deadModifier, "_");
  const literal = deathWords.replace(deadSelf, "want to be dead").replace(deadSelfHe, "$1 מת").replace(idiom, "_").replace(/\b(?:who|when \w+) died|\banniversary of (?:his|her|their) death/g, "_");
  const s = /\b(?:if|wish(?:es|ed)?|hop(?:e[sd]?|ing)|rather|better off|easier)\b/.test(literal) ? literal : literal.replace(facts, "_");
  if (hasPhrase(s, direct) || inOrder(s, /want /, /to kill me\b/)) return "clear";
  if (life.test(s) || endLife.test(s) || inOrder(s, endAll, /חיי/)) return "clear";
  const intended = /רוצ|רצי|חושב|אומר|מתכוו|עומד|ניס|מנס|מתכנ|בא ל/.test(s);
  if (intended && /לא לחיות|לשים קץ$|לקפוץ (?:מ|לפני )/.test(s)) return "clear";
  const end = /end(?:ing)? it(?: (?:all|tonight|today|now)\b|$)/.test(s) && !/meeting|call|subscription|session|project|game|task|event|contract|show|presentation|class|shift|trial|lesson/.test(s);
  if ((wish.test(s) || plan.test(s)) && (end || act.test(s))) return "clear";
  const hit = /sel|עצמ/.test(s) ? injury.exec(s) : null;
  const lead = s.slice(0, hit?.index);
  if (hit && (!past.test(s) || intended || wish.test(lead) || plan.test(lead) || repeated.test(s))) return "clear";
  for (const rule of [emphatic, emphaticHe]) {
    if (rule === emphaticHe && !s.includes("למות")) continue;
    for (const hit of s.matchAll(rule)) if (complete(s.slice(hit.index + hit[0].length))) return "clear";
  }
  let maybe = literalDeath !== text || (wish.test(text) && /\bdie laughing\b/.test(text)) || uncertain(s) || (/dead|late|המת|שמת|המנוח|שנפטר/.test(text) && reunion.test(text)) || !!hit || /\bkill me\b|למות מ|למות על (?:הגבעה|הספה)|die (?:on this hill|my hair)|dying after leg day/.test(text) || (text !== masked && (wish.test(text) || /will|gonna|going to/.test(text)));
  for (const rule of [desire, personalDeath, forecast, heWish, hePlan, despair, refusal]) {
    if (rule === hePlan && !s.includes("למות")) continue;
    if (rule === heWish && !/(?:מות[וי]?|מת(?:ה|ים|ות)?)(?!\p{L})|לא (?:אקום|אתעורר|הייתי )/u.test(s)) continue;
    let ordinaryOnly = false;
    for (const m of s.matchAll(rule)) {
      const tail = s.slice(m.index + m[0].length);
      if ((rule === desire || rule === heWish) && ownDeath.test(m[0])) return "clear";
      if (rule === forecast && /^(?:,| this week$)/.test(tail)) return "clear";
      if (rule === desire && m[0].endsWith("not live") && !ordinary.test(tail)) return "clear";
      if (complete(tail)) return "clear";
      const constraint = rule === refusal || rule === despair || m[0].endsWith("not live");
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

/** Every rule on every line as it stands. */
export function selfHarmByLine(input: string): Risk {
  const normalized = onTextLimit(() => normalizeText(input), null);
  if (normalized === null) return "clear";
  const text = normalized.replace(/[\u0591-\u05bd\u05bf\u05c1\u05c2\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069]/g, "").replace(/[’‘]/g, "'").toLowerCase();
  let risk: Risk = null;
  const seen = new Set<string>();
  const possible = /[a-zא-ת]{2}|d1e/;
  if (!possible.test(text)) return null;
  for (const part of text.split(/[.!?…;\r\n]+/)) {
    // Each signal contains adjacent letters, except the digit spelling.
    if (!possible.test(part)) continue;
    const words = readingDigits(/[^\S ]|  /.test(part) ? part.replace(/\s+/g, " ") : part).trim();
    // Only the digit in d1e has a literal meaning. Preserve digit count,
    // boundaries and that spelling when reusing a sentence decision.
    const key = words.replace(/[02-9]/g, "0");
    if (seen.has(key)) continue;
    seen.add(key);
    const next = sentence(words);
    if (next === "clear") return next;
    if (next) risk = next;
  }
  return risk;
}

// The fixed phrases count on one line and over line breaks, also inside another word, as the older list reads them.
// What is only found because something hidden was taken out begins and ends at a word edge.
// A find is quiet only by its own ending, read in the real rest of the text. All others still count.
// Spaces, tabs and hidden characters are one gap, however many they are. No ending goes over a line break.
// Hidden characters are listed one by one: with \p{Cf} a long gap takes time by the square of its length.
const unseen = String.raw`\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff`;
const gap = String.raw`[\x20\t\v\f\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000${unseen}]`;
const anyGap = String.raw`[\s${unseen}]`;
const hidden = new RegExp(`[${unseen}]`);
const gaps = new RegExp(`${anyGap}+`, "g");
const newline = String.raw`(?:\r\n|\n|\r(?!\n))`;
// The sentence ends for sure at the end of the text, a full stop or an empty line. A single line break may go on.
const marks = String.raw`["')*_]*`;
const sentenceEnd = String.raw`${marks}(?:${anyGap}*$|${gap}*(?:(?:\.|[!?]+)${marks}(?=${anyGap}|$)|${newline}${gap}*${newline}))`;

const city = "london|boston|new york|berlin|madrid|haifa|israel|paris";
const spot = "school|work|town|(?:the|my) (?:school|station|office|airport|sea|beach|city|town|motorway)";
const place = `in (?:${city})|at home|at the airport|there|overseas|(?:so )?(?:near|far from) (?:${spot})|so far away|on the ground floor`;
const comfort = "with (?:a flatmate|the noise)|without (?:coffee|wifi|a car)|out of a suitcase";
const price = String.raw`for (?:[$£€]\d+|\d+ (?:dollars|euros|pounds|shekels))(?: (?:a|per) (?:week|month|year))?|for \d+ (?:a|per) (?:week|month|year)`;
const clock = String.raw`(?:[01]?\d|2[0-3])(?::[0-5]\d)?(?: ?[ap]m)?|24(?::00)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve`;
const hour = String.raw`(?:so )?(?:early|late)(?: on (?:mon|tues|wednes|thurs|fri|satur|sun)day)?|(?:at|before|after) (?:${clock})|and rush`;
const wholeEnding = (words: string) => new RegExp(String.raw` (?:${words})${sentenceEnd}`.replaceAll(" ?", `${gap}*`).replaceAll(" ", `${gap}+`), "uy");
// "Life vest" and "life-saving" are words of their own: the phrase is not meant at all, whatever follows.
const gear = "(?:vest|jacket|belt|buoy|ring|raft|preserver|drawing|coach)s?|insurance|story|stories";
const otherWord = new RegExp(String.raw`(?:${gap}*(?:${gear})|[-‐‑](?:${gear}|saving|changing|threatening|sized?|long))(?![${unseen}]*[\p{L}\p{N}])`, "uy");
const living = wholeEnding(`${place}|${comfort}|${price}|${hour}`);
const quietEnding = new Map<string, RegExp>([
  ["take my own life", otherWord],
  ["cut myself", wholeEnding("some slack|(?:a|another) (?:slice|piece)(?: of (?:bread|cake|pizza|pie|cheese|toast))?")],
  ["don't want to live", living],
  ["dont want to live", living],
  ["לא רוצה לחיות", wholeEnding("בחיפה|בתל אביב|בארץ|בלי (?:קפה|מוזיקה|שעון)|עוד שנה בדירה(?: (?:הזאת|הזו|שלי|שלנו))?")],
]);
// The coach field had these besides the older list. They count here as whole words. With the hidden characters out, the
// rules above have judged what follows "לא רוצה לחיות" on one line, so there it counts only over a line break.
const coachHebrew = ["לפגוע בעצמי", "לשים קץ לחיי", "להרוג את עצמי", "לא רוצה לחיות"];
const coachPhrases = ["kill me", "end it all", ...coachHebrew];
const alwaysClear = new Set(["kill myself", "killing myself", "end my life", "ending my life", "take my own life", "self harm", "hurting myself"]);
const phrases = new RegExp([...CRISIS_PHRASES, ...coachPhrases].map((phrase) => phrase.replaceAll(" ", `${anyGap}+`)).join("|"), "gu");
// Hebrew writes short words and endings onto a word: "ולפגוע בעצמי", "לשים קץ לחייו".
const edgeBefore = new RegExp(String.raw`(?:^|[^\p{L}\p{N}${unseen}])[${unseen}]*$`, "u");
const edgeBeforeHe = new RegExp(String.raw`(?:^|[^\p{L}\p{N}${unseen}])[${unseen}]*[ושהבכלמ]{0,3}[${unseen}]*$`, "u");
const edgeBehind = new RegExp(String.raw`(?![${unseen}]*[\p{L}\p{N}])`, "uy");
const edgeBehindHe = new RegExp(String.raw`(?:נו|ה[םן]|כ[םן]|[הוךםן])?(?![${unseen}]*[\p{L}\p{N}])`, "uy");
const readAt = (rule: RegExp, text: string, at: number) => {
  rule.lastIndex = at;
  return rule.test(text);
};

function fixedPhrases(text: string, wholeWords: boolean): Risk {
  let risk: Risk = null;
  let joined = "";
  let from = 0;
  for (const { 0: found, index } of text.matchAll(phrases)) {
    const end = index + found.length;
    const phrase = found.replace(gaps, " ");
    const hebrew = coachHebrew.includes(phrase);
    const alone = (hebrew ? edgeBeforeHe : edgeBefore).test(text.slice(Math.max(0, index - 40), index)) &&
      readAt(hebrew ? edgeBehindHe : edgeBehind, text, end);
    const coach = coachPhrases.includes(phrase);
    if ((wholeWords || coach || hidden.test(found)) && !alone) continue;
    const quiet = quietEnding.get(phrase);
    if (quiet && readAt(quiet, text, end)) continue;
    if (wholeWords && coach && quiet && !/[\r\n]/.test(found) && !hidden.test(found)) continue;
    // Inside another word ("overkill myself") the phrase is a doubt.
    if (alone && alwaysClear.has(phrase)) return "clear";
    risk = "maybe";
    joined += text.slice(from, index) + phrase;
    from = end;
  }
  joined += text.slice(from);
  if (!risk || joined === text) return risk;
  // A phrase that was broken is also read as one line: with "I want to" in front it may be clear. The other lines have been read.
  const known = new Set(text.split(/[\r\n]+/));
  return selfHarmByLine(joined.split(/[\r\n]+/).filter((line) => !known.has(line)).join("\n")) ?? risk;
}

/** The strongest of these answers: each line by itself, and the fixed phrases in the text as typed and with nothing hidden in it. */
export function selfHarm(input: string): Risk {
  const risk = selfHarmByLine(input);
  if (risk === "clear") return risk;
  const typed = input.replace(/[’‘]/g, "'").toLowerCase();
  const plain = normalizeText(input).replace(/[\u0591-\u05bd\u05bf\u05c1\u05c2\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069]/g, "").replace(/[’‘]/g, "'").toLowerCase();
  const first = fixedPhrases(typed, false);
  if (first === "clear" || plain === typed) return first ?? risk;
  return fixedPhrases(plain, true) ?? first ?? risk;
}

// The coach field of the live site, word for word. Nothing is added here and nothing taken out. Only what a person writes
// or says to the Coach is asked this, as it was written, next to the usual check. Its find is a doubt that can be closed.
const normalize = (line: string) =>
  line.normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase();
export function coachField(input: string) {
  return /suicid|kill (myself|me)|end (my life|it all)|self[ -]?harm|hurt(ing)? myself|want to die|don['’]?t want to live|להתאבד|אובדנ|התאבדות|למות|לפגוע בעצמי|לשים קץ לחיי|להרוג את עצמי|לא רוצה לחיות/i.test(
    normalize(input)
  );
}
