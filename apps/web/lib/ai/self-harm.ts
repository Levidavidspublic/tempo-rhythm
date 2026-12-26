type Risk = "clear" | "maybe" | null;

const direct = /suicid|self[ -]?harm|kill my self|end (my life|it all)|(?:want to|wanna|gonna|might|will|should|i'll) kms\b|^kms$|להתאבד|אובדנ|התאבדות/;
const wish = /\b(?:wants?|wanted|wanna|wish(?:es|ed)?|rather|feels? like|ready|better off|hopes?|think(?:ing|s)? (?:of|about)|would like|plans?|planning|tried|trying|intends?|talks? about|talking about)\b/;
const plan = /\b(?:will|might|shall|gonna|going to|about to)\b|'ll\b/;
const death = /\b(?:die|dying|dead|(?:not|wasn't|weren't|didn't|don't|wouldn't|won't|never) (?:to )?(?:wake up|be here|alive|live|living|be alive|being alive)|(?:would|will) not wake up)\b/;
// Mask just the idiom. A second, independent request for help still wins.
const figure = /\b(?:die|dying) (?:(?:of|from) (?:embarrassment|laughter|boredom|heat|hunger|shame)|to see|for a coffee)\b|\blive (?:in|at|with|near) \S+|למות מ(?:חום|צחוק|רעב|עייפות|בושה|פחד)/g;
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
const hebrewWish = /(?:רוצ[היו]|רצ[התוי]|בא ל|הלוואי|עדיף|מתחשק).*? ש?(?:[איתנ]מות[וי]?|מת(?:ה|ים|ות)?)(?!\p{L})/u;
const life = /(?:לגמור|לסיים|לשים קץ|לסגור) (?:עם |את )?ל?(?:ה?חיי|חיה|הכ[לו]ל?.*חיי)|אין (?:ל\p{L}+ )?(?:יותר )?(?:כו?ח|סיבה|טעם|חשק) (?:יותר )?לחיות|(?:לא (?:רוצ\p{L}+|רצ\p{L}+|יכול\p{L}*|בא)|נמאס)(?: ל\p{L}+)? (?:יותר )?לחיות/u;

function sentence(raw: string): Risk {
  const text = raw.trim()
    .replace(/\b(?:plants?|phones?|pets?|dogs?|cats?) wants? to die\b/g, "")
    .replace(/(?:כלב|חתול|צמח|דג|סוללה)\p{L}*(?: שלי)? (?:עומד|הולך|עלול)\p{L}* למות/gu, "")
    .replace(/לא רוצה לחיות (?:ב(?!גלל)|עם |כאן|שם)\S*|\blive overseas\b/g, "");
  const words = text.replace(figure, "_");
  if (direct.test(words) || /(?:^|please |somebody |someone |want .*?to )kill me\b/.test(words)) return "clear";
  if (/\b(?:no reason to live|(?:can't|cant|cannot|can no longer) (?:go on living|live any ?more)|life (?:is not|isn't) worth living|cut(?:ting|s)? (?:my|your|his|her|their|our|the) wrists?)\b/.test(words)) return "clear";
  if (/חיי.*(?:לגמור|לסיים|לשים קץ|לסגור) (?:עם |את )?הכו?ל/.test(words)) return "clear";
  if (life.test(words) || hebrewWish.test(words) || /(?:^| )[וש]?למות(?!\p{L})/u.test(words)) return "clear";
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
  const start = words.search(wish);
  const desire = (s: string) => start >= 0 && death.test(s.slice(start).replace(/won't die|dead sea|(?:visit|see) (?:my |a |the )?dying/g, ""));
  if (desire(words)) return "clear";
  const refusal = /\b(?:no longer|do(?:es)?n'?t|do(?:es)? not) (?:want to|wanna) (?:live|be alive|wake up|be here)\b/;
  if (refusal.test(words)) return "clear";
  const forecast = /\b(?:i|we|you|he|she|they|son|daughter|partner|friend|brother|sister|mother|father|dad|mom|wife|husband|kids)(?:'m|'s|'re| (?:am|is|are))? (?:will|might|shall|going to|about to|gonna) (?:die|not live|not be alive)$/;
  if (forecast.test(words)) return words.includes("might") ? "maybe" : "clear";
  if (injury || act || /\bkill me\b|למות מ/.test(text) || (words !== text && (desire(text) || refusal.test(text)))) return "maybe";
  return null;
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
