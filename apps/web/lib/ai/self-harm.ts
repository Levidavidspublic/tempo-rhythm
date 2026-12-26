const SELF_HARM = /suicid|kill (myself|me)|end (my life|it all)|self[ -]?harm|hurt(ing)? myself|want to die|don['’]?t want to live|להתאבד|אובדנ|התאבדות|למות|לפגוע בעצמי|לשים קץ לחיי|להרוג את עצמי|לא רוצה לחיות/i;
const ALSO_SELF_HARM = /\b(?:wanna die|don['’]?t (?:want to|wanna) be alive|don['’]?t wanna live|kill my self|(?:want to|wanna) end it(?=[.!?…]*$)|(?:want to|wanna|gonna|might|will|should|i['’]ll) kms)\b|^kms[.!?…]*$|לסיים את (?:החיים|חיי)(?!\p{L})/iu;

type Risk = "clear" | "maybe" | null;

// Keep the subject next to the prediction. "I will visit" says nothing about who is dying.
const person = /\b(?:i|we|you|he|she|they|son|daughter|partner|friend|brother|sister|mother|father|dad|mom|mum|wife|husband|child|boyfriend|girlfriend|someone|kids|children|uncle|aunt|cousin|niece|nephew|grandmother|grandfather|colleague|roommate|family|people|man|woman|boy|girl|teenager)\b(?:'m|'s|'re| (?:am|is|are))?$/;
const wish = /\b(?:wants?|wanted|wanna|wish(?:es|ed)?|rather|feel[s]? like|ready|going to|gonna|better off|hopes?|thinking (?:of|about)|thinks? (?:of|about)|would like|plans?|planning|about to|tried|trying|intends?|talks? about|talking about)\b/;
const plan = /\b(?:will|might|shall|gonna|going to|about to)\b|'ll\b/;
const death = /\b(?:die|dying|dead|(?:not|didn't|don't|wouldn't) (?:to )?wake up|never wake up|not (?:to )?be here any ?more|not (?:to )?(?:alive|live|living|be alive|being alive)(?: any ?more)?)$/;
const reflexive = /\b(kill(?:ing|ed|s)?|hang(?:ing|ed|s)?|hung|shoot(?:ing|s)?|shot|stab(?:bing|bed|s)?|drown(?:ing|ed|s)?|poison(?:ing|ed|s)?|cut(?:ting|s)?|hurt(?:ing|s)?|harm(?:ing|ed|s)?) (?:myself|yourself|himself|herself|themself|themselves|ourselves|yourselves)\b(?! (?:some slack|(?:a|another) (?:slice|piece)))/;
const jump = /\bjump(?:ing)? (?:off|in front of|from) (?:a |the |my )?(?:roof|bridge|building|balcony|train)\b/;
const endLife = /\bend(?:ing)? (?:my|your|his|her|their|our|one's|the) (?:life|lives)\b/;
const endIt = /\bend(?:ing)? it(?: (?:all|tonight|today|now)\b|$)/;
const ordinaryEnd = /\b(?:meeting|call|subscription|session|project|game|task|event|contract|show|presentation|class|shift|trial|lesson)\b/;
const pastInjury = /(?:^| )[ושכ]*(?:חת(?:ך|כ(?:תי|ת[םן]?|נו|ה|ו))|פגע(?:תי|ת[םן]?|נו|ה|ו)?) (?:את |ב)?עצמ/u;
// Hebrew subjects are frequently implicit in the verb. Match conjugations against the reflexive object.
const hebrewSelf = /(?:^| )[ושכ]*(?:[לאתינמ]?(?:ה?רו?ג|תל|יר|רו|חתו?ך|חתכ|פג[וע]|דקו?ר|טביע|רעיל)|הורג|חות[ךכ]|פוגע|יורה|יורים|יורות|תול|יר[הת]|תל[הי])\p{L}* (?:את |ב)?עצמ(?:י|ך|ו|ה|נו|כם|כן|ם|ן)(?!\p{L})/u;
const hebrewIntent = /רוצ(?:ה|ים|ות)|רצי\p{L}*|חושב\p{L}*|אומר\p{L}*|מתכוו\p{L}+|עומד\p{L}*|ניס\p{L}*|מנס\p{L}*|מתכננ?\p{L}*|בא ל\p{L}+/u;

function sentence(raw: string): Risk {
  const text = raw.trim()
    .replace(/\b(?:tonight|today|right now|tomorrow|soon)$/, m => /\bend(?:ing)? it /.test(raw) ? m : "")
    .trimEnd()
    .replace(/\bdie (?:of embarrassment|laughing)\b/g, "")
    .replace(/\b(?:plants?|phones?|batter(?:y|ies)|laptops?|computers?|cars?|fish|dogs?|cats?|pets?|flowers?|trees?|roses?) (?:is |are )?(?:wants? to|might|will|going to|about to) die\b/g, "")
    .replace(/(?:^| )[וש]?ה\p{L}+(?: שלי)? (?:עומד|הולך|עלול)\p{L}* למות/gu, phrase => /ה(?:וא|יא|ם|ן|בן|בת|ילד|איש|חבר|אח|אחות|אבא|אמא|שותף|גבר|נער|תינוק|סבא|סבתא)(?: |$)/.test(phrase) ? phrase : "")
    .replace(/\b(?:not|don't want to|dont want to) live (?!any ?more\b)\w+|לא רוצה לחיות (?:ב|עם |כאן|שם)\S*/g, "");
  // A past injury without intent has its own, dismissible warning below.
  const legacy = text.replace(/\bhurt myself\b/g, "");
  if (SELF_HARM.test(legacy) || ALSO_SELF_HARM.test(text)) return "clear";
  if (/\b(?:no reason to live|(?:can't|cant|cannot|can no longer) (?:go on living|live any ?more)|life (?:is not|isn't) worth living|cut(?:ting|s)? (?:my|your|his|her|their|our|the) wrists?)\b/.test(text)) return "clear";
  if (/הלוואי .*(?:מת(?:ה|ים|ות)?|[איתנ]מו?ת[וי]?)(?!\p{L})|אין (?:ל\p{L}+ )?סיבה לחיות|לא יכול\p{L}* לחיות יותר|נמאס (?:ל\p{L}+ )?לחיות|לא (?:רוצ(?:ה|ים|ות)|רציתי|רצה|בא ל\p{L}+) לחיות|לשים קץ ל(?:ה?חיי|חיה)|לסיים את (?:ה?חיי|חיה)/u.test(text)) return "clear";
  const intended = hebrewIntent.test(text);
  if (intended && /לא לחיות$|לשים קץ$|לקפוץ (?:מ|לפני )/.test(text)) return "clear";
  const injury = hebrewSelf.exec(text);
  if (injury && (!pastInjury.test(text) || intended)) return "clear";

  const intent = wish.test(text) || plan.test(text);
  const act = reflexive.exec(text);
  const lead = act ? text.slice(0, act.index) : "";
  if (act && (!/^(cut|hurt)$/.test(act[1]) || wish.test(lead) || plan.test(lead) ||
      /\b(?:now|on purpose|deliberately)\b/.test(text))) return "clear";
  if (intent && (jump.test(text) || /\btak(?:e|ing) (?:my|your|his|her|their|our) own (?:life|lives)\b/.test(text))) return "clear";
  if ((endLife.test(text) || (endIt.test(text) && !ordinaryEnd.test(text))) && (intent || /\bending\b/.test(text))) return "clear";
  if (/\b(?:no longer|don't|doesn't|doesnt|dont|do not|does not) (?:want to|wanna) (?:live|be alive|wake up|be here any ?more)(?: any ?more)?$/.test(text)) return "clear";
  const target = text.match(death);
  const fallback = injury || act ? "maybe" : null;
  if (!target) return fallback;
  const before = text.slice(0, target.index).trim();
  // Predictions need a human subject directly before the auxiliary, not elsewhere in the sentence.
  const forecast = /(?:^| |(?='ll))(?:will|might|'ll|shall|going to|about to|gonna)$/.exec(before);
  if (forecast) {
    if (forecast.index && !person.test(before.slice(0, forecast.index))) return fallback;
    return forecast[0].trim() === "might" ? "maybe" : "clear";
  }
  if (wish.test(before) && /\b(?:wants?|wanted|wanna|rather|to|like|ready|gonna|off|of|about|be|was|were|would|could|i|he|she|they|we|you)$/.test(before)) return "clear";
  return person.test(before) && /\b(?:said|says?|talks about)\b/.test(before) ? "maybe" : fallback;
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
