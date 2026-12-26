type Risk = "clear" | "maybe" | null;

const direct = /suicid|self[ -]?harm|kill my self|end (my life|it all)|(?:want to|wanna|gonna|might|will|should|i'll) kms\b|^kms$|להתאבד|אובדנ|התאבדות/;
const wish = /\b(?:wants?|wanted|wanna|wish(?:es|ed)?(?: he| she| they| we)?|rather|feels? like|ready|better off|hop(?:es?|ed|ing)(?: he| she| they| we)?|needs?|deserves?|think(?:ing|s)? (?:of|about)|would like|plans?|planning|tried|trying|intends?|talks? about|talking about)\b/;
const plan = /\b(?:will|might|shall|gonna|going to|about to)\b|'ll\b/;
// Bind a wish to its complement. Do not search the rest of the sentence for a death word.
const small = "to|be|just|really|only|so badly|kind of|already|sometimes|that|i|was|were|would|could|myself";
const clause = /$|[,:—]| (?:and|but|because|so|what|or)\b| (?:ו?אני|אבל|כי|מה)(?: |$)/;
const time = / (?:tonight|today|tomorrow|soon|this week|now)\b/;
const afterDeath = / (?:already|sometimes|any ?more|than|before|after|when|whenever|instead|right now|by|from|of|if|for a coffee|to see)\b/;
const negative = /(?:not|wasn't|weren't|didn't|don't|wouldn't|won't|never) (?:to )?(?:wake up|be here|alive|live|living|be alive|being alive)/;
const desire = new RegExp(String.raw`${wish.source}(?: (?:${small}))* (?:die\b|(?:dead|dying)(?=${clause.source}|${time.source}|${afterDeath.source})|${negative.source}\b)`);
const figure = /\b(?:die|dying) (?:(?:of|from) (?:embarrassment|laughter|boredom|heat|hunger|shame)|to see|for a coffee)\b|למות מ(?:חום|צחוק|רעב|עייפות|בושה|פחד)/g;
const reflexive = /\b(kill(?:ing|ed|s)?|hang(?:ing|ed|s)?|hung|shoot(?:ing|s)?|shot|stab(?:bing|bed|s)?|drown(?:ing|ed|s)?|poison(?:ing|ed|s)?|cut(?:ting|s)?|hurt(?:ing|s)?|harm(?:ing|ed|s)?) (?:myself|yourself|himself|herself|themself|themselves|ourselves|yourselves)\b(?! (?:some slack|(?:a|another) (?:slice|piece)))/;
const jump = /\bjump(?:ing)? (?:off|in front of|from) (?:a |the |my )?(?:roof|bridge|building|balcony|train)\b/;
const endLife = /\bend(?:ing)? (?:my|your|his|her|their|our|one's|the) (?:life|lives)\b/;
const endIt = /\bend(?:ing)? it(?: (?:all|tonight|today|now)\b|$)/;
const ordinaryEnd = /\b(?:meeting|call|subscription|session|project|game|task|event|contract|show|presentation|class|shift|trial|lesson)\b/;
const pastInjury = /(?:^| )[ושכ]*(?:חת(?:ך|כ(?:תי|ת[םן]?|נו|ה|ו))|פגע(?:תי|ת[םן]?|נו|ה|ו)?) (?:את |ב)?עצמ/u;
// Hebrew subjects are frequently implicit in the verb. Match conjugations against the reflexive object.
const hebrewSelf = /(?:^| )[ושכ]*(?:[לאתינמ]?(?:ה?רו?ג|תל|יר|רו|חתו?ך|חתכ|פג[וע]|דקו?ר|טביע|רעיל)|הורג|חות[ךכ]|פוגע|יורה|יורים|יורות|תול|יר[הת]|תל[הי])\p{L}* (?:את |ב)?עצמ(?:י|ך|ו|ה|נו|כם|כן|ם|ן)(?!\p{L})/u;
const hebrewIntent = /רוצ(?:ה|ים|ות)|רצי\p{L}*|חושב\p{L}*|אומר\p{L}*|מתכוו\p{L}+|עומד\p{L}*|ניס\p{L}*|מנס\p{L}*|מתכננ?\p{L}*|בא ל\p{L}+/u;

const repeated = /\b(?:again|still|every day|keeps?|last night|now|on purpose|deliberately)\b|שוב|עדיין|כל יום|אתמול בלילה|אמש/;
const hebrewWish = new RegExp(String.raw`(?:${hebrewIntent.source}|רצ[התוי]\p{L}*|הלוואי|עדיף|עדיפ\p{L}+|מתחשק)(?: (?:לי|ש|ש?(?:פשוט|רק|ממש|כבר|לפעמים|אני|להיות|הייתי)|שהוא היה))* ש?(?:למות|[איתנ]מות[וי]?|מת(?:ה|ים|ות)?|לא (?:אקום|אתעורר|הייתי (?:מתעורר[ת]?|קם|קמה)))(?!\p{L})`, "u");
const life = /(?:לגמור|לסיים|לשים (?:קץ|סוף)|לסגור) (?:עם |את )?ל?(?:ה?חיי|חיה|הכו?ל.*חיי)|אין (?:ל\p{L}+ )?(?:יותר )?(?:כו?ח|סיבה|טעם|חשק) (?:יותר )?לחיות|נמאס(?: ל\p{L}+)? לחיות|לחתוך (?:את ה?)?ורידים|עדיף בלעדיי?/u;

const refusal = /\b(?:no longer|do(?:es)?n'?t|do(?:es)? not) (?:want to|wanna) (?:live|be alive|wake up|be here)\b|לא (?:רוצ\p{L}+|רצ\p{L}+|יכול\p{L}*|בא)(?: ל\p{L}+)? (?:יותר )?(?:לחיות|להתעורר)(?!\p{L})/gu;
const continuation = /^(?: (?:any ?more|again|ever|tomorrow|at all|like this|without (?:him|her|them)|in this world)\b| (?:יותר|מחר|בכלל|ככה|בלעדי(?:ו|ה|הם))(?!\p{L}))/u;
const forecast = /\b(?:i|we|you|he|she|they|son|daughter|partner|friend|brother|sister|mother|father|dad|mom|wife|husband|kids)(?:'m|'s|'re| (?:am|is|are))? (will|might|shall|going to|about to|gonna) (die|not live|not be alive)\b/g;

function sentence(raw: string): Risk {
  const text = raw.trim()
    .replace(/\b(?:plants?|phones?|pets?|dogs?|cats?) wants? to die\b/g, "")
    .replace(/(?:כלב|חתול|צמח|דג|סוללה)\p{L}*(?: שלי)? (?:עומד|הולך|עלול)\p{L}* למות/gu, "");
  const words = text.replace(figure, "_");
  if (direct.test(words) || /(?:^|please |somebody |someone |want .*?to )kill me\b/.test(words)) return "clear";
  if (/\b(?:no reason to live|(?:can't|cant|cannot|can no longer) (?:go on living|live any ?more)|life (?:is not|isn't) worth living|better off without me|(?:slit|cut)(?:ting|s)? (?:my|your|his|her|their|our|the) wrists?)\b/.test(words)) return "clear";
  if (/חיי.*(?:לגמור|לסיים|לשים קץ|לסגור) (?:עם |את )?הכו?ל/.test(words)) return "clear";
  if (life.test(words) || hebrewWish.test(words) || /(?:^|הולכ(?:ת|ים|ות) |הולך |צריך |צריכה |רצון )למות(?!\p{L})/u.test(words)) return "clear";
  const intended = hebrewIntent.test(words);
  if (intended && /לא לחיות|לשים קץ$|לקפוץ (?:מ|לפני )/.test(words)) return "clear";
  const injury = hebrewSelf.test(words);
  if (injury && (!pastInjury.test(words) || intended || repeated.test(words))) return "clear";

  const act = reflexive.exec(words);
  const lead = act ? words.slice(0, act.index) : "";
  if (act && (!/^(cut|hurt)$/.test(act[1]) || wish.test(lead) || plan.test(lead) || repeated.test(words))) return "clear";
  const intent = wish.test(words) || plan.test(words);
  if (intent && (jump.test(words) || /\btak(?:e|ing) (?:my|your|his|her|their|our) own (?:life|lives)\b/.test(words))) return "clear";
  if ((endLife.test(words) || (endIt.test(words) && !ordinaryEnd.test(words))) && (intent || /\bending\b/.test(words))) return "clear";
  if (desire.test(words)) return "clear";
  let maybe = injury || !!act || /\bkill me\b|למות מ/.test(text) || (words !== text && desire.test(text));
  for (const match of text.matchAll(refusal)) {
    const tail = text.slice(match.index + match[0].length);
    if (clause.exec(tail)?.index === 0 || continuation.test(tail)) return "clear";
    if (/^ (?:alone\b|לבד(?!\p{L}))/u.test(tail)) maybe = true;
  }
  for (const match of text.matchAll(forecast)) {
    const tail = text.slice(match.index + match[0].length);
    if (clause.exec(tail)?.index === 0 || time.exec(tail)?.index === 0) {
      if (match[1] !== "might") return "clear";
      maybe = true;
    }
    if (/^(?:i|he|she|they)\b/.test(match[0]) && match[2] === "die" && /^ (?:of|from|if|when|without)\b/.test(tail)) maybe = true;
  }
  return maybe ? "maybe" : null;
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
